import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Book, BOOK_CATEGORIES, BOOK_CONDITIONS } from '../models/Book.js';
import { BorrowTransaction, ACTIVE_BORROWER_STATUSES } from '../models/BorrowTransaction.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { uploadCover } from '../middleware/upload.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();

const createBookSchema = z.object({
  title: z.string().trim().min(2, 'Book title is required').max(160),
  author: z.string().trim().min(2, 'Author name is required').max(120),
  category: z.enum(BOOK_CATEGORIES),
  description: z.string().trim().min(10, 'Add a short description (min 10 chars)').max(2000),
  condition: z.enum(BOOK_CONDITIONS).default('Good'),
  location: z.string().trim().min(2, 'Location is required').max(120),
  maxBorrowDuration: z.coerce
    .number()
    .refine((v) => v === 15 || v === 30, 'Borrowing duration must be 15 or 30 days')
    .default(15),
  securityDeposit: z.coerce.number().min(0, 'Deposit cannot be negative').max(100000).default(0),
  coverImageUrl: z.string().trim().max(500).optional().default(''),
});

const updateBookSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  author: z.string().trim().min(2).max(120).optional(),
  category: z.enum(BOOK_CATEGORIES).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  condition: z.enum(BOOK_CONDITIONS).optional(),
  location: z.string().trim().min(2).max(120).optional(),
  maxBorrowDuration: z.coerce
    .number()
    .refine((v) => v === 15 || v === 30, 'Borrowing duration must be 15 or 30 days')
    .optional(),
  securityDeposit: z.coerce.number().min(0).max(100000).optional(),
  coverImageUrl: z.string().trim().max(500).optional(),
  availabilityToggle: z.enum(['available', 'unavailable']).optional(),
});

function sanitizeCoverUrl(url) {
  if (!url) return '';
  if (url.startsWith('/uploads/') || url.startsWith('/covers/') || /^https?:\/\//i.test(url)) {
    return url;
  }
  return '';
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { q = '', category = '', location = '', status = '', mine = '', sort = 'newest' } = req.query;
    const filter = {};

    if (mine === 'true') {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to view your listed books.', 'AUTH_REQUIRED');
      }
      filter.owner = req.user._id;
    }

    if (category && category !== 'All') {
      filter.category = String(category);
    }

    if (location && location !== 'All') {
      filter.location = new RegExp(escapeRegex(String(location).trim()), 'i');
    }

    if (status && status !== 'All') {
      filter.status = String(status);
    }

    const search = String(q || '').trim();
    if (search) {
      const re = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ title: re }, { author: re }, { description: re }, { location: re }, { category: re }];
    }

    let sortObj = { createdAt: -1 };
    if (sort === 'title') sortObj = { title: 1 };
    if (sort === 'deposit_asc') sortObj = { securityDeposit: 1, createdAt: -1 };
    if (sort === 'available_first') sortObj = { status: 1, createdAt: -1 };

    const [books, categories, locations] = await Promise.all([
      Book.find(filter)
        .populate('owner', 'name avatarUrl location role')
        .sort(sortObj)
        .limit(100),
      Book.distinct('category'),
      Book.distinct('location'),
    ]);

    res.json({
      books,
      facets: {
        categories: categories.sort(),
        locations: locations.sort(),
        allCategories: BOOK_CATEGORIES,
        allConditions: BOOK_CONDITIONS,
      },
    });
  })
);

router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }

    const book = await Book.findById(req.params.id).populate(
      'owner',
      'name avatarUrl location role bio'
    );
    if (!book) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }

    let viewerContext = {
      isOwner: false,
      activeTransaction: null,
      canRequestBorrow: false,
      cannotRequestReason: null,
    };

    if (req.user) {
      const isOwner = String(book.owner?._id ?? book.owner) === String(req.user._id);
      const existingActive = await BorrowTransaction.findOne({
        book: book._id,
        borrower: req.user._id,
        status: { $in: ACTIVE_BORROWER_STATUSES },
      }).select('_id status requestedDurationDays expectedReturnDate requestDate');

      viewerContext.isOwner = isOwner;
      viewerContext.activeTransaction = existingActive
        ? {
            _id: String(existingActive._id),
            status: existingActive.status,
            requestedDurationDays: existingActive.requestedDurationDays,
            expectedReturnDate: existingActive.expectedReturnDate,
            requestDate: existingActive.requestDate,
          }
        : null;

      if (isOwner) {
        viewerContext.cannotRequestReason = 'You own this book and cannot borrow it.';
      } else if (existingActive) {
        viewerContext.cannotRequestReason = 'You already have an active request or borrowing for this book.';
      } else if (book.status !== 'available') {
        viewerContext.cannotRequestReason =
          book.status === 'reserved'
            ? 'This book is currently reserved for another borrower.'
            : book.status === 'borrowed'
            ? 'This book is currently borrowed.'
            : 'This book is currently unavailable.';
      } else {
        viewerContext.canRequestBorrow = true;
      }
    } else {
      viewerContext.cannotRequestReason = 'Log in to request this book.';
    }

    res.json({ book, viewerContext });
  })
);

router.post(
  '/',
  requireAuth,
  uploadCover.single('coverImage'),
  asyncHandler(async (req, res) => {
    const parsed = createBookSchema.parse(req.body);
    const maxBorrowDuration = Number(parsed.maxBorrowDuration);
    const allowedDurations = maxBorrowDuration === 30 ? [15, 30] : [15];
    const coverImageUrl = req.file
      ? `/uploads/${req.file.filename}`
      : sanitizeCoverUrl(parsed.coverImageUrl);

    const book = await Book.create({
      owner: req.user._id,
      title: parsed.title,
      author: parsed.author,
      category: parsed.category,
      description: parsed.description,
      condition: parsed.condition,
      location: parsed.location,
      maxBorrowDuration,
      allowedDurations,
      securityDeposit: Number(parsed.securityDeposit || 0),
      coverImageUrl,
      status: 'available',
      activeTransactionId: null,
    });

    await book.populate('owner', 'name avatarUrl location role');
    res.status(201).json({ book });
  })
);

router.patch(
  '/:id',
  requireAuth,
  uploadCover.single('coverImage'),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }

    const book = await Book.findById(req.params.id);
    if (!book) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }
    if (String(book.owner) !== String(req.user._id)) {
      throw new AppError(403, 'Only the owner can update this book listing.', 'OWNER_ONLY');
    }

    const parsed = updateBookSchema.parse(req.body);
    const updates = {};

    for (const field of ['title', 'author', 'category', 'description', 'condition', 'location', 'securityDeposit']) {
      if (parsed[field] !== undefined) updates[field] = parsed[field];
    }

    if (parsed.maxBorrowDuration !== undefined) {
      const dur = Number(parsed.maxBorrowDuration);
      updates.maxBorrowDuration = dur;
      updates.allowedDurations = dur === 30 ? [15, 30] : [15];
    }

    if (req.file) {
      updates.coverImageUrl = `/uploads/${req.file.filename}`;
    } else if (parsed.coverImageUrl !== undefined) {
      updates.coverImageUrl = sanitizeCoverUrl(parsed.coverImageUrl);
    }

    if (parsed.availabilityToggle) {
      if (book.activeTransactionId || ['reserved', 'borrowed'].includes(book.status)) {
        throw new AppError(
          409,
          'Cannot manually change availability while this book has an active reservation or borrowing.',
          'BOOK_LOCKED'
        );
      }
      updates.status = parsed.availabilityToggle;
    }

    const updated = await Book.findByIdAndUpdate(
      book._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).populate('owner', 'name avatarUrl location role');

    res.json({ book: updated });
  })
);

router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }

    const book = await Book.findById(req.params.id);
    if (!book) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }
    if (String(book.owner) !== String(req.user._id)) {
      throw new AppError(403, 'Only the owner can delete this book listing.', 'OWNER_ONLY');
    }
    if (book.activeTransactionId || ['reserved', 'borrowed'].includes(book.status)) {
      throw new AppError(
        409,
        'Cannot delete a book with an active reservation or loan.',
        'BOOK_LOCKED'
      );
    }

    await Book.deleteOne({ _id: book._id });
    res.json({ deleted: true, id: String(book._id) });
  })
);

export default router;
