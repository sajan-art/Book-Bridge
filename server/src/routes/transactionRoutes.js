import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Book } from '../models/Book.js';
import {
  BorrowTransaction,
  ACTIVE_BORROWER_STATUSES,
  ACTIVE_RESERVATION_STATUSES,
} from '../models/BorrowTransaction.js';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';
import {
  assertParticipant,
  assertTransition,
  createTimelineEntry,
} from '../services/transactionStateMachine.js';
import {
  generateVerificationChallenge,
  verifyChallengeInput,
} from '../services/verificationService.js';
import { createNotification } from '../services/notificationService.js';
import { syncDueReminders } from '../services/reminderService.js';
import { serializeTransaction } from '../services/transactionPresenter.js';
import { AppError, asyncHandler, isDuplicateKeyError } from '../utils/errors.js';

const router = express.Router();
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const POPULATE_FIELDS = [
  { path: 'book', select: 'title author coverImageUrl category condition location maxBorrowDuration allowedDurations securityDeposit status activeTransactionId' },
  { path: 'owner', select: 'name email avatarUrl location role' },
  { path: 'borrower', select: 'name email avatarUrl location role' },
];

const createRequestSchema = z.object({
  bookId: z.string().min(1, 'bookId is required'),
  requestedDurationDays: z.coerce
    .number()
    .refine((v) => v === 15 || v === 30, 'Requested duration must be 15 or 30 days'),
  message: z.string().trim().max(500).optional().default(''),
});

const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
});

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
});

const verifyHandoverSchema = z.object({
  otp: z.string().trim().max(20).optional(),
  qrPayload: z.string().trim().max(1000).optional(),
});

const verifyReturnSchema = z.object({
  otp: z.string().trim().max(20).optional(),
  qrPayload: z.string().trim().max(1000).optional(),
  confirmReceipt: z.boolean().refine((v) => v === true, {
    message: 'You must confirm physical receipt of the book before completing the return.',
  }),
});

async function loadPopulatedTx(txId) {
  return BorrowTransaction.findById(txId).populate(POPULATE_FIELDS);
}

function setNoStore(res) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
}

function validateObjectId(id, label = 'Transaction') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(404, `${label} not found.`, 'NOT_FOUND');
  }
}

async function handleFailedAttempt({ txId, fieldPrefix, challenge, now }) {
  const maxAttempts = challenge.maxAttempts || env.verificationMaxAttempts;
  const updated = await BorrowTransaction.findOneAndUpdate(
    { _id: txId, [`${fieldPrefix}.tokenId`]: challenge.tokenId },
    { $inc: { [`${fieldPrefix}.failedAttempts`]: 1 } },
    { new: true }
  ).select(`+${fieldPrefix}.failedAttempts +${fieldPrefix}.maxAttempts`);

  const attempts = updated?.[fieldPrefix]?.failedAttempts || 0;
  if (attempts >= maxAttempts) {
    const lockedUntil = new Date(now.getTime() + env.verificationLockMinutes * 60 * 1000);
    await BorrowTransaction.updateOne(
      { _id: txId, [`${fieldPrefix}.tokenId`]: challenge.tokenId },
      { $set: { [`${fieldPrefix}.lockedUntil`]: lockedUntil } }
    );
    return { attemptsRemaining: 0, locked: true, lockedUntil };
  }
  return { attemptsRemaining: Math.max(0, maxAttempts - attempts), locked: false, lockedUntil: null };
}

// 1. Create a new borrowing request (Borrower)
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = createRequestSchema.parse(req.body);
    validateObjectId(data.bookId, 'Book');

    const book = await Book.findById(data.bookId).populate('owner', 'name');
    if (!book) {
      throw new AppError(404, 'Book not found.', 'BOOK_NOT_FOUND');
    }

    const ownerId = book.owner?._id ?? book.owner;
    if (String(ownerId) === String(req.user._id)) {
      throw new AppError(400, 'You cannot request to borrow your own book.', 'SELF_BORROW_FORBIDDEN');
    }

    if (book.status !== 'available') {
      throw new AppError(
        409,
        book.status === 'reserved'
          ? 'This book is already reserved by another borrower.'
          : book.status === 'borrowed'
          ? 'This book is currently borrowed.'
          : 'This book is currently unavailable for borrowing.',
        'BOOK_NOT_AVAILABLE'
      );
    }

    const allowed = Array.isArray(book.allowedDurations) && book.allowedDurations.length > 0
      ? book.allowedDurations
      : book.maxBorrowDuration === 30
      ? [15, 30]
      : [15];
    if (!allowed.includes(Number(data.requestedDurationDays))) {
      throw new AppError(
        400,
        `This book supports borrowing durations of: ${allowed.join(' or ')} days.`,
        'INVALID_DURATION'
      );
    }

    const duplicate = await BorrowTransaction.findOne({
      book: book._id,
      borrower: req.user._id,
      status: { $in: ACTIVE_BORROWER_STATUSES },
    });
    if (duplicate) {
      throw new AppError(
        409,
        'You already have an active borrowing request for this book.',
        'DUPLICATE_ACTIVE_REQUEST'
      );
    }

    const now = new Date();
    let tx;
    try {
      tx = await BorrowTransaction.create({
        book: book._id,
        owner: ownerId,
        borrower: req.user._id,
        requestedDurationDays: Number(data.requestedDurationDays),
        requestMessage: data.message,
        securityDepositAmount: book.securityDeposit || 0,
        requestDate: now,
        status: 'pending_approval',
        timeline: [
          createTimelineEntry({
            event: 'request_submitted',
            label: 'Request Submitted',
            actorId: req.user._id,
            actorRole: 'borrower',
            timestamp: now,
            note: data.message
              ? `Requested for ${data.requestedDurationDays} days: "${data.message}"`
              : `Requested for ${data.requestedDurationDays} days.`,
          }),
        ],
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new AppError(
          409,
          'You already have an active borrowing request for this book.',
          'DUPLICATE_ACTIVE_REQUEST'
        );
      }
      throw err;
    }

    await createNotification({
      recipient: ownerId,
      sender: req.user._id,
      transaction: tx._id,
      book: book._id,
      type: 'borrow_request_created',
      title: 'New borrowing request',
      message: `${req.user.name} requested to borrow "${book.title}" for ${data.requestedDurationDays} days.`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.status(201).json({
      transaction: serializeTransaction(populated, req.user._id),
    });
  })
);

// 2. Dashboard snapshot (Owner + Borrower sections)
router.get(
  '/dashboard',
  requireAuth,
  asyncHandler(async (req, res) => {
    const now = new Date();
    await syncDueReminders({ userId: req.user._id, now });

    const [myBooks, ownerTxsRaw, borrowerTxsRaw] = await Promise.all([
      Book.find({ owner: req.user._id })
        .populate('owner', 'name avatarUrl location role')
        .sort({ createdAt: -1 }),
      BorrowTransaction.find({ owner: req.user._id })
        .populate(POPULATE_FIELDS)
        .sort({ updatedAt: -1 }),
      BorrowTransaction.find({ borrower: req.user._id })
        .populate(POPULATE_FIELDS)
        .sort({ updatedAt: -1 }),
    ]);

    const ownerTxs = ownerTxsRaw.map((t) => serializeTransaction(t, req.user._id, now));
    const borrowerTxs = borrowerTxsRaw.map((t) => serializeTransaction(t, req.user._id, now));

    const ownerDashboard = {
      myListedBooks: myBooks,
      availableBooks: myBooks.filter((b) => b.status === 'available'),
      reservedBooks: myBooks.filter((b) => b.status === 'reserved'),
      borrowedBooks: myBooks.filter((b) => b.status === 'borrowed'),
      pendingRequests: ownerTxs.filter((t) => t.status === 'pending_approval'),
      approvedAwaitingHandover: ownerTxs.filter((t) =>
        ['approved', 'ready_for_pickup'].includes(t.status)
      ),
      activeBorrowings: ownerTxs.filter((t) => t.status === 'borrowed'),
      returnRequests: ownerTxs.filter((t) => t.status === 'return_requested'),
      completedTransactions: ownerTxs.filter((t) =>
        ['returned', 'rejected', 'cancelled'].includes(t.status)
      ),
      allTransactions: ownerTxs,
      counts: {
        listed: myBooks.length,
        available: myBooks.filter((b) => b.status === 'available').length,
        reserved: myBooks.filter((b) => b.status === 'reserved').length,
        activeBorrowings: ownerTxs.filter((t) =>
          ['borrowed', 'return_requested'].includes(t.status)
        ).length,
        pendingRequests: ownerTxs.filter((t) => t.status === 'pending_approval').length,
        returnRequests: ownerTxs.filter((t) => t.status === 'return_requested').length,
        completed: ownerTxs.filter((t) => t.status === 'returned').length,
      },
    };

    const currentlyReading = borrowerTxs.filter((t) =>
      ['borrowed', 'return_requested'].includes(t.status)
    );
    const upcomingReturns = currentlyReading.filter(
      (t) =>
        !t.schedule.isOverdue &&
        t.schedule.daysRemaining !== null &&
        t.schedule.daysRemaining <= 3
    );
    const overdueBooks = currentlyReading.filter((t) => t.schedule.isOverdue);

    const borrowerDashboard = {
      myBorrowRequests: borrowerTxs,
      pendingApproval: borrowerTxs.filter((t) => t.status === 'pending_approval'),
      approvedRequests: borrowerTxs.filter((t) =>
        ['approved', 'ready_for_pickup'].includes(t.status)
      ),
      currentlyReading,
      upcomingReturns,
      overdueBooks,
      borrowingHistory: borrowerTxs.filter((t) =>
        ['returned', 'rejected', 'cancelled'].includes(t.status)
      ),
      counts: {
        totalRequests: borrowerTxs.length,
        pending: borrowerTxs.filter((t) => t.status === 'pending_approval').length,
        approved: borrowerTxs.filter((t) =>
          ['approved', 'ready_for_pickup'].includes(t.status)
        ).length,
        reading: currentlyReading.length,
        upcomingReturns: upcomingReturns.length,
        overdue: overdueBooks.length,
        returned: borrowerTxs.filter((t) => t.status === 'returned').length,
      },
    };

    res.json({
      serverTime: now.toISOString(),
      ownerDashboard,
      borrowerDashboard,
    });
  })
);

// 3. List transactions for current user
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const now = new Date();
    await syncDueReminders({ userId: req.user._id, now });

    const { role = 'all', status = '' } = req.query;
    const filter = {};

    if (role === 'owner') {
      filter.owner = req.user._id;
    } else if (role === 'borrower') {
      filter.borrower = req.user._id;
    } else {
      filter.$or = [{ owner: req.user._id }, { borrower: req.user._id }];
    }

    if (status) {
      filter.status = String(status);
    }

    const txs = await BorrowTransaction.find(filter)
      .populate(POPULATE_FIELDS)
      .sort({ updatedAt: -1 });

    res.json({
      serverTime: now.toISOString(),
      transactions: txs.map((t) => serializeTransaction(t, req.user._id, now)),
    });
  })
);

// 4. Get single transaction (Participant-only, NEVER leaks secrets)
router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const now = new Date();

    const tx = await loadPopulatedTx(req.params.id);
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'participant');
    await syncDueReminders({ userId: req.user._id, now });

    res.json({
      serverTime: now.toISOString(),
      transaction: serializeTransaction(tx, req.user._id, now),
    });
  })
);

// 5. Approve request (Owner only, atomic book reservation lock)
router.post(
  '/:id/approve',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const tx = await BorrowTransaction.findById(req.params.id);
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'owner');
    assertTransition(tx.status, 'approved');

    const now = new Date();

    // Step A: Atomically lock the book only if it is currently available and unlocked.
    const lockedBook = await Book.findOneAndUpdate(
      { _id: tx.book, status: 'available', activeTransactionId: null },
      { $set: { status: 'reserved', activeTransactionId: tx._id } },
      { new: true }
    );

    if (!lockedBook) {
      throw new AppError(
        409,
        'This book is already reserved, borrowed, or unavailable. Overlapping reservations are not allowed.',
        'BOOK_ALREADY_RESERVED'
      );
    }

    // Step B: Atomically transition the transaction to 'approved' (enforced also by partial unique index).
    let updatedTx;
    try {
      updatedTx = await BorrowTransaction.findOneAndUpdate(
        {
          _id: tx._id,
          owner: req.user._id,
          status: 'pending_approval',
        },
        {
          $set: {
            status: 'approved',
            approvalDate: now,
          },
          $inc: { version: 1 },
          $push: {
            timeline: createTimelineEntry({
              event: 'owner_approved',
              label: 'Owner Approved',
              actorId: req.user._id,
              actorRole: 'owner',
              timestamp: now,
              note: `Book reserved for ${tx.requestedDurationDays} days. Ready to generate handover QR/OTP.`,
            }),
          },
        },
        { new: true }
      );
    } catch (err) {
      // Roll back the book lock if unique index blocked the transaction transition.
      await Book.findOneAndUpdate(
        { _id: tx.book, activeTransactionId: tx._id },
        { $set: { status: 'available', activeTransactionId: null } }
      );
      if (isDuplicateKeyError(err)) {
        throw new AppError(
          409,
          'Another transaction already holds an active reservation for this book.',
          'BOOK_ALREADY_RESERVED'
        );
      }
      throw err;
    }

    if (!updatedTx) {
      // Roll back the book lock if transaction status changed concurrently.
      await Book.findOneAndUpdate(
        { _id: tx.book, activeTransactionId: tx._id },
        { $set: { status: 'available', activeTransactionId: null } }
      );
      throw new AppError(409, 'Request is no longer pending approval.', 'STALE_TRANSACTION');
    }

    await createNotification({
      recipient: tx.borrower,
      sender: req.user._id,
      transaction: tx._id,
      book: tx.book,
      type: 'request_approved',
      title: 'Borrowing request approved!',
      message: `${req.user.name} approved your request for "${lockedBook.title}". Wait for handover QR/OTP to pick up the book.`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
    });
  })
);

// 6. Reject request (Owner only)
router.post(
  '/:id/reject',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const { reason } = rejectSchema.parse(req.body || {});
    const tx = await BorrowTransaction.findById(req.params.id);
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'owner');
    assertTransition(tx.status, 'rejected');

    const now = new Date();
    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      { _id: tx._id, owner: req.user._id, status: 'pending_approval' },
      {
        $set: {
          status: 'rejected',
          rejectedDate: now,
          rejectionReason: reason,
        },
        $inc: { version: 1 },
        $push: {
          timeline: createTimelineEntry({
            event: 'request_rejected',
            label: 'Request Rejected',
            actorId: req.user._id,
            actorRole: 'owner',
            timestamp: now,
            note: reason || 'Request was declined by the owner.',
          }),
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(409, 'Request is no longer pending approval.', 'STALE_TRANSACTION');
    }

    // Ensure book remains available if no other active reservation exists.
    const otherActive = await BorrowTransaction.exists({
      book: tx.book,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    });
    if (!otherActive) {
      await Book.findOneAndUpdate(
        { _id: tx.book, status: { $ne: 'unavailable' } },
        { $set: { status: 'available', activeTransactionId: null } }
      );
    }

    const book = await Book.findById(tx.book).select('title');
    await createNotification({
      recipient: tx.borrower,
      sender: req.user._id,
      transaction: tx._id,
      book: tx.book,
      type: 'request_rejected',
      title: 'Borrowing request rejected',
      message: reason
        ? `Your request for "${book?.title || 'the book'}" was declined: ${reason}`
        : `Your request for "${book?.title || 'the book'}" was declined by the owner.`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
    });
  })
);

// 7. Cancel request/reservation (before handover only)
router.post(
  '/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const { reason } = cancelSchema.parse(req.body || {});
    const tx = await BorrowTransaction.findById(req.params.id);
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    const { role } = assertParticipant(tx, req.user._id, 'participant');
    if (tx.status === 'pending_approval' && role !== 'borrower') {
      throw new AppError(403, 'Owners should reject pending requests instead of cancelling.', 'USE_REJECT');
    }
    assertTransition(tx.status, 'cancelled');

    const now = new Date();
    const wasReserved = ['approved', 'ready_for_pickup'].includes(tx.status);

    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      { _id: tx._id, status: tx.status },
      {
        $set: {
          status: 'cancelled',
          cancelledDate: now,
          'handoverVerification.tokenId': null,
          'handoverVerification.otpHash': null,
          'handoverVerification.qrTokenHash': null,
        },
        $inc: { version: 1 },
        $push: {
          timeline: createTimelineEntry({
            event: 'request_cancelled',
            label: 'Request Cancelled',
            actorId: req.user._id,
            actorRole: role,
            timestamp: now,
            note: reason || `Cancelled by ${role}.`,
          }),
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(409, 'Transaction status changed before cancellation could complete.', 'STALE_TRANSACTION');
    }

    if (wasReserved) {
      await Book.findOneAndUpdate(
        { _id: tx.book, activeTransactionId: tx._id },
        { $set: { status: 'available', activeTransactionId: null } }
      );
    }

    const book = await Book.findById(tx.book).select('title');
    const recipient = role === 'owner' ? tx.borrower : tx.owner;
    await createNotification({
      recipient,
      sender: req.user._id,
      transaction: tx._id,
      book: tx.book,
      type: 'request_cancelled',
      title: 'Borrowing request cancelled',
      message: `${req.user.name} cancelled the request for "${book?.title || 'the book'}".`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
    });
  })
);

// 8. Issue / regenerate handover OTP + QR (Owner only)
router.post(
  '/:id/handover/issue',
  requireAuth,
  asyncHandler(async (req, res) => {
    setNoStore(res);
    validateObjectId(req.params.id);

    const tx = await BorrowTransaction.findById(req.params.id).select(
      '+handoverVerification.nonce'
    );
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'owner');
    assertTransition(tx.status, 'ready_for_pickup');

    const now = new Date();
    const isFirstReady = tx.status === 'approved';
    const { challengeDbFields, clientSecretPayload } = await generateVerificationChallenge({
      txId: tx._id,
      purpose: 'handover',
      issuedBy: req.user._id,
      previousNonce: tx.handoverVerification?.nonce || 0,
      now,
    });

    const timelineEntries = [];
    if (isFirstReady) {
      timelineEntries.push(
        createTimelineEntry({
          event: 'ready_for_pickup',
          label: 'Ready for Pickup',
          actorId: req.user._id,
          actorRole: 'owner',
          timestamp: now,
          note: `Handover verification challenge generated (expires in ${env.verificationTtlMinutes} min).`,
        })
      );
    } else {
      timelineEntries.push(
        createTimelineEntry({
          event: 'handover_token_issued',
          label: 'Handover Code Regenerated',
          actorId: req.user._id,
          actorRole: 'owner',
          timestamp: now,
          note: 'Previous unused handover code invalidated; fresh code issued.',
        })
      );
    }

    const setPayload = {
      status: 'ready_for_pickup',
      handoverVerification: challengeDbFields,
    };
    if (isFirstReady) {
      setPayload.readyForPickupDate = now;
    }

    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      { _id: tx._id, owner: req.user._id, status: { $in: ['approved', 'ready_for_pickup'] } },
      {
        $set: setPayload,
        $inc: { version: 1 },
        $push: { timeline: { $each: timelineEntries } },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(409, 'Cannot issue handover code in current transaction state.', 'STALE_TRANSACTION');
    }

    if (isFirstReady) {
      const book = await Book.findById(tx.book).select('title');
      await createNotification({
        recipient: tx.borrower,
        sender: req.user._id,
        transaction: tx._id,
        book: tx.book,
        type: 'ready_for_pickup',
        title: 'Book ready for pickup',
        message: `"${book?.title || 'Your book'}" is ready for pickup. Meet the owner and verify the handover QR code or 6-digit OTP.`,
      });
    }

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
      verificationChallenge: clientSecretPayload,
    });
  })
);

// 9. Verify handover OTP or QR (Borrower only, atomic single-use)
router.post(
  '/:id/handover/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const input = verifyHandoverSchema.parse(req.body || {});

    const tx = await BorrowTransaction.findById(req.params.id).select(
      '+handoverVerification.tokenId +handoverVerification.otpHash +handoverVerification.qrTokenHash'
    );
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'borrower');

    if (tx.handoverVerification?.verified || tx.handoverVerification?.usedAt) {
      throw new AppError(409, 'This handover verification code has already been used.', 'TOKEN_ALREADY_USED');
    }
    assertTransition(tx.status, 'borrowed');

    const now = new Date();
    const check = verifyChallengeInput({
      txId: tx._id,
      purpose: 'handover',
      challenge: tx.handoverVerification,
      otp: input.otp,
      qrPayload: input.qrPayload,
      now,
    });

    if (!check.ok) {
      let extra = null;
      if (check.countFailure) {
        extra = await handleFailedAttempt({
          txId: tx._id,
          fieldPrefix: 'handoverVerification',
          challenge: tx.handoverVerification,
          now,
        });
      }
      throw new AppError(
        extra?.locked ? 429 : check.statusCode,
        extra?.locked
          ? 'Too many incorrect attempts. Ask the owner to regenerate a fresh handover code.'
          : check.message,
        extra?.locked ? 'CHALLENGE_LOCKED' : check.code,
        extra
      );
    }

    const borrowingStartDate = now;
    const expectedReturnDate = new Date(now.getTime() + tx.requestedDurationDays * MS_PER_DAY);

    // Atomic conditional update guarantees single-use even under concurrent replay requests.
    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      {
        _id: tx._id,
        borrower: req.user._id,
        status: 'ready_for_pickup',
        'handoverVerification.tokenId': check.tokenId,
        'handoverVerification.verified': false,
        'handoverVerification.usedAt': null,
        'handoverVerification.expiresAt': { $gt: now },
        $or: [
          { 'handoverVerification.lockedUntil': null },
          { 'handoverVerification.lockedUntil': { $lte: now } },
        ],
      },
      {
        $set: {
          status: 'borrowed',
          borrowingStartDate,
          expectedReturnDate,
          'handoverVerification.verified': true,
          'handoverVerification.verifiedAt': now,
          'handoverVerification.verifiedBy': req.user._id,
          'handoverVerification.verifiedMethod': check.method,
          'handoverVerification.usedAt': now,
          'handoverVerification.otpHash': null,
          'handoverVerification.qrTokenHash': null,
        },
        $inc: { version: 1 },
        $push: {
          timeline: {
            $each: [
              createTimelineEntry({
                event: 'handover_verified',
                label: 'Handover Verified',
                actorId: req.user._id,
                actorRole: 'borrower',
                timestamp: now,
                note: `Verified via ${check.method.toUpperCase()} code.`,
              }),
              createTimelineEntry({
                event: 'borrowing_started',
                label: 'Borrowing Started',
                actorId: null,
                actorRole: 'system',
                timestamp: now,
                note: `${tx.requestedDurationDays}-day borrowing period started. Due ${expectedReturnDate.toISOString().slice(0, 10)}.`,
              }),
            ],
          },
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(
        409,
        'Verification code was already used, rotated, or expired.',
        'VERIFICATION_CONFLICT'
      );
    }

    const updatedBook = await Book.findOneAndUpdate(
      { _id: tx.book, activeTransactionId: tx._id },
      { $set: { status: 'borrowed' } },
      { new: true }
    );

    const bookTitle = updatedBook?.title || 'the book';
    await Promise.all([
      createNotification({
        recipient: tx.owner,
        sender: req.user._id,
        transaction: tx._id,
        book: tx.book,
        type: 'handover_completed',
        title: 'Handover verified — book borrowed',
        message: `${req.user.name} verified pickup of "${bookTitle}". Expected return: ${expectedReturnDate.toISOString().slice(0, 10)}.`,
      }),
      createNotification({
        recipient: tx.borrower,
        sender: tx.owner,
        transaction: tx._id,
        book: tx.book,
        type: 'handover_completed',
        title: 'Borrowing started!',
        message: `You now have "${bookTitle}" for ${tx.requestedDurationDays} days. Expected return: ${expectedReturnDate.toISOString().slice(0, 10)}.`,
      }),
    ]);

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
    });
  })
);

// 10. Request Return (Borrower only; NEVER frees the book; issues fresh return OTP/QR)
router.post(
  '/:id/return/request',
  requireAuth,
  asyncHandler(async (req, res) => {
    setNoStore(res);
    validateObjectId(req.params.id);

    const tx = await BorrowTransaction.findById(req.params.id).select(
      '+returnVerification.nonce'
    );
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'borrower');
    assertTransition(tx.status, 'return_requested');

    const now = new Date();
    const { challengeDbFields, clientSecretPayload } = await generateVerificationChallenge({
      txId: tx._id,
      purpose: 'return',
      issuedBy: req.user._id,
      previousNonce: tx.returnVerification?.nonce || 0,
      now,
    });

    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      { _id: tx._id, borrower: req.user._id, status: 'borrowed' },
      {
        $set: {
          status: 'return_requested',
          returnRequestedDate: now,
          returnVerification: challengeDbFields,
        },
        $inc: { version: 1 },
        $push: {
          timeline: createTimelineEntry({
            event: 'return_requested',
            label: 'Return Requested',
            actorId: req.user._id,
            actorRole: 'borrower',
            timestamp: now,
            note: 'Borrower initiated return and generated a fresh return verification code. Awaiting owner confirmation.',
          }),
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(409, 'Return cannot be requested in current transaction state.', 'STALE_TRANSACTION');
    }

    // Book intentionally REMAINS 'borrowed' until owner verifies physical receipt!
    const book = await Book.findById(tx.book).select('title');
    await createNotification({
      recipient: tx.owner,
      sender: req.user._id,
      transaction: tx._id,
      book: tx.book,
      type: 'return_requested',
      title: 'Return requested',
      message: `${req.user.name} wants to return "${book?.title || 'your book'}". Verify physical receipt using their return QR/OTP code.`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
      verificationChallenge: clientSecretPayload,
    });
  })
);

// 11. Regenerate return OTP/QR (Borrower only while return_requested)
router.post(
  '/:id/return/issue',
  requireAuth,
  asyncHandler(async (req, res) => {
    setNoStore(res);
    validateObjectId(req.params.id);

    const tx = await BorrowTransaction.findById(req.params.id).select(
      '+returnVerification.nonce'
    );
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'borrower');
    if (tx.status !== 'return_requested') {
      throw new AppError(
        409,
        'A return verification code can only be generated while a return is requested.',
        'INVALID_STATE_TRANSITION'
      );
    }

    const now = new Date();
    const { challengeDbFields, clientSecretPayload } = await generateVerificationChallenge({
      txId: tx._id,
      purpose: 'return',
      issuedBy: req.user._id,
      previousNonce: tx.returnVerification?.nonce || 0,
      now,
    });

    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      { _id: tx._id, borrower: req.user._id, status: 'return_requested' },
      {
        $set: { returnVerification: challengeDbFields },
        $inc: { version: 1 },
        $push: {
          timeline: createTimelineEntry({
            event: 'return_token_issued',
            label: 'Return Code Regenerated',
            actorId: req.user._id,
            actorRole: 'borrower',
            timestamp: now,
            note: 'Previous unused return code invalidated; fresh code issued.',
          }),
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(409, 'Transaction state changed before issuing return code.', 'STALE_TRANSACTION');
    }

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
      verificationChallenge: clientSecretPayload,
    });
  })
);

// 12. Verify return & release book (Owner only, physical receipt + valid return OTP/QR)
router.post(
  '/:id/return/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);
    const input = verifyReturnSchema.parse(req.body || {});

    const tx = await BorrowTransaction.findById(req.params.id).select(
      '+returnVerification.tokenId +returnVerification.otpHash +returnVerification.qrTokenHash'
    );
    if (!tx) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    assertParticipant(tx, req.user._id, 'owner');

    if (tx.returnVerification?.verified || tx.returnVerification?.usedAt) {
      throw new AppError(409, 'This return verification code has already been used.', 'TOKEN_ALREADY_USED');
    }
    assertTransition(tx.status, 'returned');

    const now = new Date();
    const check = verifyChallengeInput({
      txId: tx._id,
      purpose: 'return',
      challenge: tx.returnVerification,
      otp: input.otp,
      qrPayload: input.qrPayload,
      now,
    });

    if (!check.ok) {
      let extra = null;
      if (check.countFailure) {
        extra = await handleFailedAttempt({
          txId: tx._id,
          fieldPrefix: 'returnVerification',
          challenge: tx.returnVerification,
          now,
        });
      }
      throw new AppError(
        extra?.locked ? 429 : check.statusCode,
        extra?.locked
          ? 'Too many incorrect attempts. Ask the borrower to regenerate a fresh return code.'
          : check.message,
        extra?.locked ? 'CHALLENGE_LOCKED' : check.code,
        extra
      );
    }

    const updatedTx = await BorrowTransaction.findOneAndUpdate(
      {
        _id: tx._id,
        owner: req.user._id,
        status: 'return_requested',
        'returnVerification.tokenId': check.tokenId,
        'returnVerification.verified': false,
        'returnVerification.usedAt': null,
        'returnVerification.expiresAt': { $gt: now },
        $or: [
          { 'returnVerification.lockedUntil': null },
          { 'returnVerification.lockedUntil': { $lte: now } },
        ],
      },
      {
        $set: {
          status: 'returned',
          actualReturnDate: now,
          completedDate: now,
          'returnVerification.verified': true,
          'returnVerification.verifiedAt': now,
          'returnVerification.verifiedBy': req.user._id,
          'returnVerification.verifiedMethod': check.method,
          'returnVerification.usedAt': now,
          'returnVerification.otpHash': null,
          'returnVerification.qrTokenHash': null,
        },
        $inc: { version: 1 },
        $push: {
          timeline: {
            $each: [
              createTimelineEntry({
                event: 'return_verified',
                label: 'Return Verified',
                actorId: req.user._id,
                actorRole: 'owner',
                timestamp: now,
                note: `Owner confirmed physical receipt and verified via ${check.method.toUpperCase()} code.`,
              }),
              createTimelineEntry({
                event: 'transaction_completed',
                label: 'Transaction Completed',
                actorId: null,
                actorRole: 'system',
                timestamp: now,
                note: 'Book released back to Available status.',
              }),
            ],
          },
        },
      },
      { new: true }
    );

    if (!updatedTx) {
      throw new AppError(
        409,
        'Return code was already used, rotated, or expired.',
        'VERIFICATION_CONFLICT'
      );
    }

    const updatedBook = await Book.findOneAndUpdate(
      { _id: tx.book, activeTransactionId: tx._id },
      { $set: { status: 'available', activeTransactionId: null } },
      { new: true }
    );

    const bookTitle = updatedBook?.title || 'the book';
    await createNotification({
      recipient: tx.borrower,
      sender: req.user._id,
      transaction: tx._id,
      book: tx.book,
      type: 'return_confirmed',
      title: 'Return confirmed — thank you!',
      message: `${req.user.name} confirmed return of "${bookTitle}". Your borrowing transaction is now complete.`,
    });

    const populated = await loadPopulatedTx(tx._id);
    res.json({
      transaction: serializeTransaction(populated, req.user._id, now),
    });
  })
);

export default router;
