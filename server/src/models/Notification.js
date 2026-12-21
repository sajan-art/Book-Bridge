import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'borrow_request_created',
  'request_approved',
  'request_rejected',
  'ready_for_pickup',
  'handover_completed',
  'return_requested',
  'return_confirmed',
  'due_soon_3d',
  'due_soon_1d',
  'due_today',
  'book_overdue',
  'request_cancelled',
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BorrowTransaction',
      default: null,
    },
    book: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    dedupeKey: {
      type: String,
      default: undefined,
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, sparse: true, name: 'unique_notification_dedupe_key' }
);

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
