import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export const VERIFICATION_PURPOSES = Object.freeze(['handover', 'return']);

export function computeChallengeHash({ txId, purpose, tokenId, value }) {
  const payload = `v1|${String(txId)}|${purpose}|${tokenId}|${String(value)}`;
  return crypto
    .createHmac('sha256', env.verificationSecret)
    .update(payload)
    .digest('hex');
}

export function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length !== hexB.length || hexA.length === 0 || hexA.length % 2 !== 0) return false;
  try {
    const a = Buffer.from(hexA, 'hex');
    const b = Buffer.from(hexB, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function generateVerificationChallenge({
  txId,
  purpose,
  issuedBy,
  previousNonce = 0,
  now = new Date(),
  ttlMinutes = env.verificationTtlMinutes,
}) {
  if (!VERIFICATION_PURPOSES.includes(purpose)) {
    throw new AppError(400, 'Invalid verification purpose.', 'INVALID_PURPOSE');
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  const qrSecret = crypto.randomBytes(32).toString('base64url');
  const tokenId = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  const otpHash = computeChallengeHash({ txId, purpose, tokenId, value: otp });
  const qrTokenHash = computeChallengeHash({ txId, purpose, tokenId, value: qrSecret });

  const qrPayloadObject = {
    v: 1,
    tx: String(txId),
    purpose,
    tid: tokenId,
    token: qrSecret,
  };
  const qrPayload = JSON.stringify(qrPayloadObject);
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 280,
    color: {
      dark: '#1B4332',
      light: '#FFFFFF',
    },
  });

  // Only hashes and metadata are saved in MongoDB.
  const challengeDbFields = {
    tokenId,
    otpHash,
    qrTokenHash,
    issuedAt: now,
    expiresAt,
    issuedBy,
    verified: false,
    verifiedAt: null,
    verifiedBy: null,
    verifiedMethod: null,
    usedAt: null,
    failedAttempts: 0,
    maxAttempts: env.verificationMaxAttempts,
    lockedUntil: null,
    nonce: (previousNonce || 0) + 1,
  };

  // Returned ONLY in the issuance HTTP response with Cache-Control: no-store.
  const clientSecretPayload = {
    purpose,
    tokenId,
    otp,
    qrPayload,
    qrDataUrl,
    issuedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    ttlMinutes,
    deliveryChannel: env.smsConfigured ? 'sms_and_in_app' : 'in_app_demo',
    smsConfigured: env.smsConfigured,
    notice: env.smsConfigured
      ? 'Verification code is active. Share with the other participant at physical exchange.'
      : 'No SMS provider is configured. Show this QR code or 6-digit code in person to the other participant.',
  };

  return { challengeDbFields, clientSecretPayload };
}

export function parseQrPayload(rawInput) {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Support compact JSON payload
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed &&
        parsed.v === 1 &&
        typeof parsed.tx === 'string' &&
        typeof parsed.purpose === 'string' &&
        typeof parsed.tid === 'string' &&
        typeof parsed.token === 'string'
      ) {
        return {
          tx: parsed.tx,
          purpose: parsed.purpose,
          tid: parsed.tid,
          token: parsed.token,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  // Support URI format bookbridge://verify?v=1&tx=...&purpose=...&tid=...&token=...
  if (trimmed.startsWith('bookbridge://verify')) {
    try {
      const u = new URL(trimmed);
      const tx = u.searchParams.get('tx');
      const purpose = u.searchParams.get('purpose');
      const tid = u.searchParams.get('tid');
      const token = u.searchParams.get('token');
      if (tx && purpose && tid && token) {
        return { tx, purpose, tid, token };
      }
      return null;
    } catch {
      return null;
    }
  }

  return null;
}

export function verifyChallengeInput({ txId, purpose, challenge, otp, qrPayload, now = new Date() }) {
  if (!challenge || !challenge.tokenId || (!challenge.otpHash && !challenge.qrTokenHash)) {
    if (challenge?.verified || challenge?.usedAt) {
      return { ok: false, statusCode: 409, code: 'TOKEN_ALREADY_USED', message: 'This verification code has already been used.' };
    }
    return { ok: false, statusCode: 400, code: 'NO_ACTIVE_CHALLENGE', message: 'No active verification code exists for this transaction. Ask the other participant to generate one.' };
  }

  if (challenge.verified || challenge.usedAt) {
    return { ok: false, statusCode: 409, code: 'TOKEN_ALREADY_USED', message: 'This verification code has already been used and cannot be reused.' };
  }

  if (challenge.lockedUntil && new Date(challenge.lockedUntil).getTime() > now.getTime()) {
    return {
      ok: false,
      statusCode: 429,
      code: 'CHALLENGE_LOCKED',
      message: 'Too many failed verification attempts. Please generate a new verification code.',
    };
  }

  if (!challenge.expiresAt || new Date(challenge.expiresAt).getTime() <= now.getTime()) {
    return {
      ok: false,
      statusCode: 400,
      code: 'TOKEN_EXPIRED',
      message: 'This verification code has expired. Please generate a fresh code.',
    };
  }

  const hasOtp = typeof otp === 'string' && otp.trim().length > 0;
  const hasQr = typeof qrPayload === 'string' && qrPayload.trim().length > 0;

  if (!hasOtp && !hasQr) {
    return {
      ok: false,
      statusCode: 400,
      code: 'MISSING_CODE',
      message: 'Provide either the 6-digit verification code (OTP) or the QR payload.',
    };
  }

  if (hasQr) {
    const parsed = parseQrPayload(qrPayload);
    if (!parsed) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_QR_FORMAT',
        message: 'Invalid QR code format.',
        countFailure: true,
      };
    }
    if (parsed.tx !== String(txId) || parsed.purpose !== purpose || parsed.tid !== challenge.tokenId) {
      return {
        ok: false,
        statusCode: 400,
        code: 'QR_CONTEXT_MISMATCH',
        message: 'This QR code does not belong to this active verification step.',
        countFailure: true,
      };
    }
    const candidateHash = computeChallengeHash({
      txId,
      purpose,
      tokenId: challenge.tokenId,
      value: parsed.token,
    });
    if (!timingSafeHexEqual(candidateHash, challenge.qrTokenHash)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_QR_TOKEN',
        message: 'QR verification failed. Please scan the latest QR code.',
        countFailure: true,
      };
    }
    return { ok: true, method: 'qr', tokenId: challenge.tokenId };
  }

  const normalizedOtp = otp.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalizedOtp)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_OTP_FORMAT',
      message: 'Verification code must be a 6-digit number.',
      countFailure: true,
    };
  }

  const candidateHash = computeChallengeHash({
    txId,
    purpose,
    tokenId: challenge.tokenId,
    value: normalizedOtp,
  });

  if (!timingSafeHexEqual(candidateHash, challenge.otpHash)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_OTP',
      message: 'Incorrect verification code. Please check the code and try again.',
      countFailure: true,
    };
  }

  return { ok: true, method: 'otp', tokenId: challenge.tokenId };
}
