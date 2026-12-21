import { BorrowTransaction } from '../models/BorrowTransaction.js';
import { createNotification } from './notificationService.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function startOfUtcDay(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function computeBorrowingSchedule(tx, now = new Date()) {
  if (!tx.expectedReturnDate || !['borrowed', 'return_requested', 'returned'].includes(tx.status)) {
    return {
      isActiveLoan: false,
      isOverdue: false,
      daysRemaining: null,
      daysOverdue: 0,
      reminderStage: 'none',
      reminderLabel: null,
      progressPercent: 0,
    };
  }

  const start = tx.borrowingStartDate ? new Date(tx.borrowingStartDate) : null;
  const due = new Date(tx.expectedReturnDate);

  if (tx.status === 'returned') {
    const returnedAt = tx.actualReturnDate ? new Date(tx.actualReturnDate) : now;
    const wasLate = returnedAt.getTime() > due.getTime();
    return {
      isActiveLoan: false,
      isOverdue: false,
      wasReturnedLate: wasLate,
      daysRemaining: 0,
      daysOverdue: wasLate ? Math.ceil((returnedAt.getTime() - due.getTime()) / MS_PER_DAY) : 0,
      reminderStage: 'completed',
      reminderLabel: wasLate ? 'Returned late' : 'Returned on time',
      progressPercent: 100,
    };
  }

  const msDiff = due.getTime() - now.getTime();
  const calendarDayDiff = Math.round((startOfUtcDay(due) - startOfUtcDay(now)) / MS_PER_DAY);
  const isOverdue = msDiff < 0;
  const daysRemaining = isOverdue ? 0 : Math.max(0, Math.ceil(msDiff / MS_PER_DAY));
  const daysOverdue = isOverdue ? Math.max(1, Math.ceil(Math.abs(msDiff) / MS_PER_DAY)) : 0;

  let reminderStage = 'none';
  let reminderLabel = null;

  if (isOverdue) {
    reminderStage = 'overdue';
    reminderLabel = `Overdue by ${daysOverdue} day${daysOverdue === 1 ? '' : 's'}`;
  } else if (calendarDayDiff === 0 || msDiff <= MS_PER_DAY * 0.5) {
    reminderStage = 'due_today';
    reminderLabel = 'Due today';
  } else if (calendarDayDiff === 1 || daysRemaining === 1) {
    reminderStage = '1_day_before';
    reminderLabel = 'Due tomorrow';
  } else if (calendarDayDiff <= 3 || daysRemaining <= 3) {
    reminderStage = '3_days_before';
    reminderLabel = `Due in ${daysRemaining} days`;
  }

  let progressPercent = 0;
  if (start) {
    const total = Math.max(1, due.getTime() - start.getTime());
    const elapsed = Math.max(0, now.getTime() - start.getTime());
    progressPercent = Math.min(100, Math.round((elapsed / total) * 100));
  }

  return {
    isActiveLoan: true,
    isOverdue,
    daysRemaining,
    daysOverdue,
    reminderStage,
    reminderLabel,
    progressPercent,
  };
}

/**
 * Idempotently syncs due-date and overdue notifications based on backend UTC timestamps.
 */
export async function syncDueReminders({ userId = null, now = new Date() } = {}) {
  const filter = {
    status: { $in: ['borrowed', 'return_requested'] },
    expectedReturnDate: { $ne: null },
  };
  if (userId) {
    filter.$or = [{ owner: userId }, { borrower: userId }];
  }

  const activeTxs = await BorrowTransaction.find(filter)
    .populate('book', 'title')
    .select('book owner borrower status borrowingStartDate expectedReturnDate actualReturnDate');

  const todayKey = now.toISOString().slice(0, 10);
  let createdCount = 0;

  for (const tx of activeTxs) {
    const schedule = computeBorrowingSchedule(tx, now);
    const bookTitle = tx.book?.title || 'your borrowed book';
    const stage = schedule.reminderStage;

    if (stage === '3_days_before') {
      const n = await createNotification({
        recipient: tx.borrower,
        transaction: tx._id,
        book: tx.book?._id || tx.book,
        type: 'due_soon_3d',
        title: 'Book due in 3 days',
        message: `"${bookTitle}" is due in ${schedule.daysRemaining} day(s). Plan your return handover.`,
        dedupeKey: `due_3d:${tx._id}:${tx.borrower}`,
      });
      if (n) createdCount += 1;
    } else if (stage === '1_day_before') {
      const n = await createNotification({
        recipient: tx.borrower,
        transaction: tx._id,
        book: tx.book?._id || tx.book,
        type: 'due_soon_1d',
        title: 'Book due tomorrow',
        message: `Reminder: "${bookTitle}" is due tomorrow. Please request a return once finished.`,
        dedupeKey: `due_1d:${tx._id}:${tx.borrower}`,
      });
      if (n) createdCount += 1;
    } else if (stage === 'due_today') {
      const n = await createNotification({
        recipient: tx.borrower,
        transaction: tx._id,
        book: tx.book?._id || tx.book,
        type: 'due_today',
        title: 'Book due today',
        message: `"${bookTitle}" is due today. Please coordinate the return verification with the owner.`,
        dedupeKey: `due_today:${tx._id}:${tx.borrower}:${todayKey}`,
      });
      if (n) createdCount += 1;
    } else if (stage === 'overdue') {
      const bNote = await createNotification({
        recipient: tx.borrower,
        transaction: tx._id,
        book: tx.book?._id || tx.book,
        type: 'book_overdue',
        title: 'Book overdue',
        message: `"${bookTitle}" is overdue by ${schedule.daysOverdue} day(s). Please request return immediately.`,
        dedupeKey: `overdue:${tx._id}:${tx.borrower}:${todayKey}`,
      });
      const oNote = await createNotification({
        recipient: tx.owner,
        transaction: tx._id,
        book: tx.book?._id || tx.book,
        type: 'book_overdue',
        title: 'Lent book overdue',
        message: `"${bookTitle}" is overdue by ${schedule.daysOverdue} day(s). Follow up with the borrower.`,
        dedupeKey: `overdue:${tx._id}:${tx.owner}:${todayKey}`,
      });
      if (bNote) createdCount += 1;
      if (oNote) createdCount += 1;
    }
  }

  return createdCount;
}
