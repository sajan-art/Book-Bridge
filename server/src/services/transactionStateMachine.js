import { AppError } from '../utils/errors.js';

export const STATUS_LABELS = {
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  ready_for_pickup: 'Ready for Pickup',
  borrowed: 'Borrowed',
  return_requested: 'Return Requested',
  returned: 'Returned',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

// Authoritative state machine defining every legal status transition.
export const ALLOWED_TRANSITIONS = Object.freeze({
  pending_approval: ['approved', 'rejected', 'cancelled'],
  approved: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['ready_for_pickup', 'borrowed', 'cancelled'],
  borrowed: ['return_requested'],
  return_requested: ['return_requested', 'returned'],
  returned: [],
  rejected: [],
  cancelled: [],
});

export function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

export function assertTransition(fromStatus, toStatus) {
  if (!canTransition(fromStatus, toStatus)) {
    throw new AppError(
      409,
      `Invalid transaction state transition from "${STATUS_LABELS[fromStatus] || fromStatus}" to "${STATUS_LABELS[toStatus] || toStatus}".`,
      'INVALID_STATE_TRANSITION',
      { fromStatus, toStatus, allowed: ALLOWED_TRANSITIONS[fromStatus] || [] }
    );
  }
}

export function assertParticipant(tx, userId, requiredRole = 'participant') {
  const uid = String(userId);
  const ownerId = String(tx.owner?._id ?? tx.owner);
  const borrowerId = String(tx.borrower?._id ?? tx.borrower);
  const isOwner = uid === ownerId;
  const isBorrower = uid === borrowerId;

  if (!isOwner && !isBorrower) {
    throw new AppError(
      403,
      'You are not authorized to access or modify this borrowing transaction.',
      'NOT_PARTICIPANT'
    );
  }
  if (requiredRole === 'owner' && !isOwner) {
    throw new AppError(
      403,
      'Only the book owner can perform this action.',
      'OWNER_ONLY'
    );
  }
  if (requiredRole === 'borrower' && !isBorrower) {
    throw new AppError(
      403,
      'Only the borrower can perform this action.',
      'BORROWER_ONLY'
    );
  }
  return { isOwner, isBorrower, role: isOwner ? 'owner' : 'borrower' };
}

export function createTimelineEntry({ event, label, actorId = null, actorRole, note = '', timestamp = new Date() }) {
  return {
    event,
    label,
    actor: actorId,
    actorRole,
    timestamp,
    note,
  };
}
