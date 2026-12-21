import mongoose from 'mongoose';

export const BOOK_CATEGORIES = [
  'Programming',
  'Computer Science',
  'Mathematics',
  'Science',
  'Engineering',
  'Literature',
  'Business',
  'History',
  'Self-Help',
  'Other',
];

export const BOOK_CONDITIONS = ['New', 'Like New', 'Good', 'Fair'];
export const BORROW_DURATIONS = [15, 30];
export const BOOK_STATUSES = ['available', 'reserved', 'borrowed', 'unavailable'];

const bookSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    author: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    coverImageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: BOOK_CATEGORIES,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    condition: {
      type: String,
      required: true,
      enum: BOOK_CONDITIONS,
      default: 'Good',
    },
    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    maxBorrowDuration: {
      type: Number,
      enum: BORROW_DURATIONS,
      default: 30,
      required: true,
    },
    allowedDurations: {
      type: [Number],
      default: [15, 30],
      validate: {
        validator(arr) {
          return (
            Array.isArray(arr) &&
            arr.length > 0 &&
            arr.every((d) => BORROW_DURATIONS.includes(Number(d)))
          );
        },
        message: 'Allowed durations must contain 15 and/or 30 days.',
      },
    },
    securityDeposit: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000,
    },
    status: {
      type: String,
      enum: BOOK_STATUSES,
      default: 'available',
      index: true,
    },
    // Atomic single-active-transaction lock pointer
    activeTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BorrowTransaction',
      default: null,
      index: true,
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

bookSchema.index({ status: 1, category: 1, location: 1 });
bookSchema.index({ owner: 1, status: 1, createdAt: -1 });
bookSchema.index({ title: 'text', author: 'text', description: 'text', location: 'text' });

export const Book = mongoose.models.Book || mongoose.model('Book', bookSchema);
