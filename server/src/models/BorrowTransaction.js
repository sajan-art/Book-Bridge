import mongoose from 'mongoose';

export const TRANSACTION_STATUSES = [
  'pending_approval',
  'approved',
  'ready_for_pickup',
  'borrowed',
  'return_requested',
  'returned',
  'rejected',
  'cancelled',
];

export const ACTIVE_BORROWER_STATUSES = [
  'pending_approval',
  'approved',
  'ready_for_pickup',
  'borrowed',
  'return_requested',
];

export const ACTIVE_RESERVATION_STATUSES = [
  'approved',
  'ready_for_pickup',
  'borrowed',
  'return_requested',
];

export const TIMELINE_EVENTS = [
  'request_submitted',
  'owner_approved',
  'ready_for_pickup',
  'handover_token_issued',
  'handover_verified',
  'borrowing_started',
  'return_requested',
  'return_token_issued',
  'return_verified',
  'transaction_completed',
  'request_rejected',
  'request_cancelled',
];

const verificationChallengeSchema = new mongoose.Schema(
  {
    tokenId: { type: String, default: null, select: false },
    otpHash: { type: String, default: null, select: false },
    qrTokenHash: { type: String, default: null, select: false },
    issuedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verified: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedMethod: { type: String, enum: ['otp', 'qr', null], default: null },
    usedAt: { type: Date, default: null },
    failedAttempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    lockedUntil: { type: Date, default: null },
    nonce: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const timelineEntrySchema = new mongoose.Schema(
  {
    event: { type: String, enum: TIMELINE_EVENTS, required: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['owner', 'borrower', 'system'], required: true },
    timestamp: { type: Date, required: true, default: Date.now },
    note: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { _id: false }
);

const borrowTransactionSchema = new mongoose.Schema(
  {
    book: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      required: true,
      index: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    borrower: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    requestedDurationDays: {
      type: Number,
      enum: [15, 30],
      required: true,
    },
    requestMessage: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    securityDepositAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Authoritative server timestamps (UTC)
    requestDate: { type: Date, required: true, default: Date.now },
    approvalDate: { type: Date, default: null },
    readyForPickupDate: { type: Date, default: null },
    borrowingStartDate: { type: Date, default: null },
    expectedReturnDate: { type: Date, default: null },
    returnRequestedDate: { type: Date, default: null },
    actualReturnDate: { type: Date, default: null },
    completedDate: { type: Date, default: null },
    rejectedDate: { type: Date, default: null },
    cancelledDate: { type: Date, default: null },

    status: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: 'pending_approval',
      required: true,
      index: true,
    },

    handoverVerification: {
      type: verificationChallengeSchema,
      default: () => ({}),
    },
    returnVerification: {
      type: verificationChallengeSchema,
      default: () => ({}),
    },

    timeline: {
      type: [timelineEntrySchema],
      default: [],
    },

    version: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        if (ret.handoverVerification) {
          delete ret.handoverVerification.tokenId;
          delete ret.handoverVerification.otpHash;
          delete ret.handoverVerification.qrTokenHash;
        }
        if (ret.returnVerification) {
          delete ret.returnVerification.tokenId;
          delete ret.returnVerification.otpHash;
          delete ret.returnVerification.qrTokenHash;
        }
        return ret;
      },
    },
  }
);

// 1. Prevent duplicate active requests from the same borrower on the same book.
borrowTransactionSchema.index(
  { book: 1, borrower: 1 },
  {
    name: 'unique_active_request_per_borrower_book',
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_BORROWER_STATUSES },
    },
  }
);

// 2. Database-level invariant: at most ONE active reservation/borrowing per book across ALL users.
borrowTransactionSchema.index(
  { book: 1 },
  {
    name: 'unique_active_reservation_per_book',
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    },
  }
);

// 3. Dashboard and reminder query indexes.
borrowTransactionSchema.index({ owner: 1, status: 1, createdAt: -1 });
borrowTransactionSchema.index({ borrower: 1, status: 1, createdAt: -1 });
borrowTransactionSchema.index({ status: 1, expectedReturnDate: 1 });

export const BorrowTransaction =
  mongoose.models.BorrowTransaction ||
  mongoose.model('BorrowTransaction', borrowTransactionSchema);
