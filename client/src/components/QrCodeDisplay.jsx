import React, { useEffect, useState } from 'react';
import { Copy, Check, RefreshCw, ShieldCheck, Info, Clock } from 'lucide-react';

function formatCountdown(expiresAt) {
  if (!expiresAt) return '00:00';
  const remainingSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const min = Math.floor(remainingSec / 60);
  const sec = remainingSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function QrCodeDisplay({
  title,
  subtitle,
  challenge,
  challengeMeta,
  onRegenerate,
  busy = false,
}) {
  const [countdown, setCountdown] = useState(
    formatCountdown(challenge?.expiresAt || challengeMeta?.expiresAt)
  );
  const [copiedField, setCopiedField] = useState('');

  useEffect(() => {
    const exp = challenge?.expiresAt || challengeMeta?.expiresAt;
    if (!exp) return undefined;
    setCountdown(formatCountdown(exp));
    const timer = setInterval(() => setCountdown(formatCountdown(exp)), 1000);
    return () => clearInterval(timer);
  }, [challenge?.expiresAt, challengeMeta?.expiresAt]);

  const copyText = async (value, field) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      // clipboard blocked in some contexts
    }
  };

  const isExpired =
    (challenge?.expiresAt && new Date(challenge.expiresAt).getTime() <= Date.now()) ||
    challengeMeta?.isExpired;

  return (
    <div className="rounded-2xl border border-forest/20 bg-forest-50/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-forest">
            <ShieldCheck className="h-4 w-4" />
            {title}
          </div>
          <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
        </div>
        {(challenge?.expiresAt || challengeMeta?.expiresAt) && (
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              isExpired
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-forest/20 bg-white text-forest'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {isExpired ? 'Expired' : `Expires in ${countdown}`}
          </div>
        )}
      </div>

      {challenge && !isExpired ? (
        <div className="mt-4 grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
          <div className="mx-auto rounded-2xl border border-cream-border bg-white p-3 shadow-sm">
            <img
              src={challenge.qrDataUrl}
              alt="Transaction verification QR code"
              className="h-44 w-44 rounded-lg"
            />
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-cream-border bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                6-Digit One-Time Code (OTP)
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-2xl font-bold tracking-[0.28em] text-forest sm:text-3xl">
                  {challenge.otp}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(challenge.otp, 'otp')}
                  className="bb-btn-secondary px-3 py-1.5 text-xs"
                >
                  {copiedField === 'otp' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy OTP
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copyText(challenge.qrPayload, 'qr')}
                className="bb-btn-secondary px-3 py-1.5 text-xs"
              >
                {copiedField === 'qr' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" /> QR Payload Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy QR Payload
                  </>
                )}
              </button>
              {onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  disabled={busy}
                  className="bb-btn-secondary px-3 py-1.5 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Regenerate Code
                </button>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 text-xs text-amber-900">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {challenge.notice ||
                  'No SMS provider is configured. Display this QR or 6-digit code in person to the other participant. Only its HMAC hash is stored in MongoDB.'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cream-border bg-white p-4">
          <p className="text-sm text-ink-muted">
            {isExpired
              ? 'This verification code has expired. Generate a fresh single-use QR & OTP code.'
              : 'An active hashed verification code exists on the server. For security, plaintext codes are never stored in MongoDB — regenerate a new code to display it in this tab.'}
          </p>
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={busy}
              className="bb-btn-primary text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              {isExpired ? 'Generate Fresh Code' : 'Regenerate QR & OTP'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
