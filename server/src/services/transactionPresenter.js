import { env } from '../config/env.js';
import { computeBorrowingSchedule } from './reminderService.js';
import { STATUS_LABELS } from './transactionStateMachine.js';

function sanitizeChallengeMeta(challenge, { purpose, status, viewerRole, now }) {
  const ch = challenge || {};
  const hasActiveWindow = Boolean(ch.issuedAt && ch.expiresAt && !ch.verified && !ch.usedAt);
  const isExpired = Boolean(
    hasActiveWindow && new Date(ch.expiresAt).getTime() <= now.getTime()
  );
  const isLocked = Boolean(
    ch.lockedUntil && new Date(ch.lockedUntil).getTime() > now.getTime()
  );
  const maxAttempts = ch.maxAttempts || env.verificationMaxAttempts;
  const failedAttempts = ch.failedAttempts || 0;
  const attemptsRemaining = Math.max(0, maxAttempts - failedAttempts);

  const isHandover = purpose === 'handover';
  const expectedIssuerRole = isHandover ? 'owner' : 'borrower';
  const expectedVerifierRole = isHandover ? 'borrower' : 'owner';

  const canIssue = isHandover
    ? viewerRole === 'owner' && ['approved', 'ready_for_pickup'].includes(status)
    : viewerRole === 'borrower' && status === 'return_requested';

  const canVerify = isHandover
    ? viewerRole === 'borrower' && status === 'ready_for_pickup' && hasActiveWindow && !isExpired && !isLocked
    : viewerRole === 'owner' && status === 'return_requested' && hasActiveWindow && !isExpired && !isLocked;

  // NEVER expose tokenId, otpHash, qrTokenHash, or plaintext tokens in GET/list responses.
  return {
    purpose,
    issued: Boolean(ch.issuedAt),
    active: hasActiveWindow && !isExpired && !isLocked,
    issuedAt: ch.issuedAt || null,
    expiresAt: ch.expiresAt || null,
    isExpired,
    verified: Boolean(ch.verified),
    verifiedAt: ch.verifiedAt || null,
    verifiedMethod: ch.verifiedMethod || null,
    used: Boolean(ch.usedAt),
    attemptsRemaining,
    maxAttempts,
    failedAttempts,
    isLocked,
    lockedUntil: ch.lockedUntil || null,
    expectedIssuerRole,
    expectedVerifierRole,
    canIssue,
    canVerify,
    smsConfigured: env.smsConfigured,
  };
}

export function buildCanonicalTimelineSteps(tx) {
  return [
    {
      step: 1,
      key: 'request_submitted',
      label: 'Request Submitted',
      timestamp: tx.requestDate || tx.createdAt || null,
      completed: Boolean(tx.requestDate || tx.createdAt),
    },
    {
      step: 2,
      key: 'owner_approved',
      label: 'Owner Approved',
      timestamp: tx.approvalDate || null,
      completed: Boolean(tx.approvalDate),
    },
    {
      step: 3,
      key: 'ready_for_pickup',
      label: 'Ready for Pickup',
      timestamp: tx.readyForPickupDate || null,
      completed: Boolean(tx.readyForPickupDate),
    },
    {
      step: 4,
      key: 'handover_verified',
      label: 'Handover Verified',
      timestamp: tx.handoverVerification?.verifiedAt || null,
      completed: Boolean(tx.handoverVerification?.verified),
    },
    {
      step: 5,
      key: 'borrowing_started',
      label: 'Borrowing Started',
      timestamp: tx.borrowingStartDate || null,
      completed: Boolean(tx.borrowingStartDate),
    },
    {
      step: 6,
      key: 'return_requested',
      label: 'Return Requested',
      timestamp: tx.returnRequestedDate || null,
      completed: Boolean(tx.returnRequestedDate),
    },
    {
      step: 7,
      key: 'return_verified',
      label: 'Return Verified',
      timestamp: tx.returnVerification?.verifiedAt || null,
      completed: Boolean(tx.returnVerification?.verified),
    },
    {
      step: 8,
      key: 'transaction_completed',
      label: 'Transaction Completed',
      timestamp: tx.completedDate || null,
      completed: tx.status === 'returned' && Boolean(tx.completedDate),
    },
  ].map((s, idx, arr) => {
    const isTerminalAbort = tx.status === 'rejected' || tx.status === 'cancelled';
    const firstIncomplete = arr.findIndex((item) => !item.completed);
    return {
      ...s,
      state: s.completed
        ? 'completed'
        : !isTerminalAbort && idx === firstIncomplete
        ? 'current'
        : 'pending',
    };
  });
}

export function serializeTransaction(txDoc, viewerUserId, now = new Date()) {
  const tx = typeof txDoc.toObject === 'function' ? txDoc.toObject() : txDoc;
  const viewerId = String(viewerUserId);
  const ownerId = String(tx.owner?._id ?? tx.owner);
  const borrowerId = String(tx.borrower?._id ?? tx.borrower);
  const viewerRole = viewerId === ownerId ? 'owner' : viewerId === borrowerId ? 'borrower' : 'none';

  const schedule = computeBorrowingSchedule(tx, now);
  const handover = sanitizeChallengeMeta(tx.handoverVerification, {
    purpose: 'handover',
    status: tx.status,
    viewerRole,
    now,
  });
  const returnVer = sanitizeChallengeMeta(tx.returnVerification, {
    purpose: 'return',
    status: tx.status,
    viewerRole,
    now,
  });

  return {
    _id: String(tx._id),
    book: tx.book,
    owner: tx.owner,
    borrower: tx.borrower,
    viewerRole,
    requestedDurationDays: tx.requestedDurationDays,
    requestMessage: tx.requestMessage || '',
    rejectionReason: tx.rejectionReason || '',
    securityDepositAmount: tx.securityDepositAmount || 0,
    status: tx.status,
    statusLabel: STATUS_LABELS[tx.status] || tx.status,
    requestDate: tx.requestDate,
    approvalDate: tx.approvalDate,
    readyForPickupDate: tx.readyForPickupDate,
    borrowingStartDate: tx.borrowingStartDate,
    expectedReturnDate: tx.expectedReturnDate,
    returnRequestedDate: tx.returnRequestedDate,
    actualReturnDate: tx.actualReturnDate,
    completedDate: tx.completedDate,
    rejectedDate: tx.rejectedDate,
    cancelledDate: tx.cancelledDate,
    schedule,
    handoverVerification: handover,
    returnVerification: returnVer,
    timelineSteps: buildCanonicalTimelineSteps(tx),
    timeline: tx.timeline || [],
    allowedActions: {
      approve: viewerRole === 'owner' && tx.status === 'pending_approval',
      reject: viewerRole === 'owner' && tx.status === 'pending_approval',
      issueHandover: handover.canIssue,
      verifyHandover: handover.canVerify,
      requestReturn: viewerRole === 'borrower' && tx.status === 'borrowed',
      issueReturn: returnVer.canIssue,
      verifyReturn: returnVer.canVerify,
      cancel:
        (viewerRole === 'borrower' && ['pending_approval', 'approved', 'ready_for_pickup'].includes(tx.status)) ||
        (viewerRole === 'owner' && ['approved', 'ready_for_pickup'].includes(tx.status)),
    },
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}
