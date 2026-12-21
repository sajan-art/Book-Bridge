import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.AUTO_SEED_DEMO = 'false';

import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { Book } from '../src/models/Book.js';
import { BorrowTransaction } from '../src/models/BorrowTransaction.js';
import { Notification } from '../src/models/Notification.js';
import { seedDemoData, DEMO_ACCOUNTS } from '../src/seed/seedDemo.js';

let server;
let baseUrl;

async function api(path, { method = 'GET', token = null, body = undefined } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, data: json };
}

async function login(email, password) {
  const r = await api('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(r.status, 200, `Login failed for ${email}: ${JSON.stringify(r.data)}`);
  return { token: r.data.token, user: r.data.user };
}

async function registerUser({ name, email, password = 'Password123!', role = 'borrower' }) {
  const r = await api('/api/auth/register', {
    method: 'POST',
    body: { name, email, password, role, location: 'Tansen, Palpa' },
  });
  assert.equal(r.status, 201, `Register failed: ${JSON.stringify(r.data)}`);
  return { token: r.data.token, user: r.data.user };
}

test.before(async () => {
  await connectDatabase({ forceMemory: true });
  await seedDemoData({ onlyIfEmpty: false });
  const app = createApp();
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
});

test('End-to-end borrowing & returning lifecycle (15-day loan + OTP & QR + reminders)', async () => {
  const owner = await login(DEMO_ACCOUNTS.owner.email, DEMO_ACCOUNTS.owner.password);
  const student = await login(DEMO_ACCOUNTS.borrower.email, DEMO_ACCOUNTS.borrower.password);

  // 1. Owner successfully lists a programming book
  const createBook = await api('/api/books', {
    method: 'POST',
    token: owner.token,
    body: {
      title: 'JavaScript: The Good Parts (Live Demo)',
      author: 'Douglas Crockford',
      category: 'Programming',
      description: 'A crisp guide to core JavaScript language features for students.',
      condition: 'Like New',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 30,
      securityDeposit: 350,
    },
  });
  assert.equal(createBook.status, 201);
  const bookId = createBook.data.book._id;
  assert.equal(createBook.data.book.status, 'available');

  // 2. Borrower discovers the book via search + category + location filters
  const explore = await api('/api/books?q=Good%20Parts&category=Programming&location=Tansen');
  assert.equal(explore.status, 200);
  assert.ok(explore.data.books.some((b) => b._id === bookId));

  // 3. Borrower submits a 15-day request (tries sneaking forged status='borrowed' which must be ignored)
  const reqTx = await api('/api/transactions', {
    method: 'POST',
    token: student.token,
    body: {
      bookId,
      requestedDurationDays: 15,
      message: 'Need this for our hackathon prep!',
      status: 'borrowed',
    },
  });
  assert.equal(reqTx.status, 201);
  const txId = reqTx.data.transaction._id;
  assert.equal(reqTx.data.transaction.status, 'pending_approval');
  assert.equal(reqTx.data.transaction.securityDepositAmount, 350);

  // 4. Owner receives notification and sees pending request in dashboard
  const ownerDash1 = await api('/api/transactions/dashboard', { token: owner.token });
  assert.equal(ownerDash1.status, 200);
  assert.ok(ownerDash1.data.ownerDashboard.pendingRequests.some((t) => t._id === txId));

  const ownerNotifs1 = await api('/api/notifications', { token: owner.token });
  assert.equal(ownerNotifs1.status, 200);
  assert.ok(ownerNotifs1.data.unreadCount >= 1);
  assert.ok(ownerNotifs1.data.notifications.some((n) => n.type === 'borrow_request_created' && n.transaction === txId));

  // 5. Owner approves request -> book becomes reserved
  const approved = await api(`/api/transactions/${txId}/approve`, {
    method: 'POST',
    token: owner.token,
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.data.transaction.status, 'approved');
  assert.ok(approved.data.transaction.approvalDate);

  const reservedBook = await api(`/api/books/${bookId}`);
  assert.equal(reservedBook.data.book.status, 'reserved');

  // 6. Borrower sees approval in dashboard & notification
  const studentDash1 = await api('/api/transactions/dashboard', { token: student.token });
  assert.ok(studentDash1.data.borrowerDashboard.approvedRequests.some((t) => t._id === txId));

  // 7. Owner issues handover QR/OTP -> status becomes ready_for_pickup
  const issuedHandover = await api(`/api/transactions/${txId}/handover/issue`, {
    method: 'POST',
    token: owner.token,
  });
  assert.equal(issuedHandover.status, 200);
  assert.match(issuedHandover.headers.get('cache-control') || '', /no-store/i);
  assert.equal(issuedHandover.data.transaction.status, 'ready_for_pickup');
  const handoverOtp = issuedHandover.data.verificationChallenge.otp;
  const handoverQr = issuedHandover.data.verificationChallenge.qrPayload;
  assert.match(handoverOtp, /^\d{6}$/);
  assert.equal(issuedHandover.data.verificationChallenge.smsConfigured, false);
  assert.ok(issuedHandover.data.verificationChallenge.qrDataUrl.startsWith('data:image/png;base64,'));

  // Secret MUST NOT be stored plaintext in MongoDB or returned via GET
  const rawDbTx = await BorrowTransaction.findById(txId).select(
    '+handoverVerification.otpHash +handoverVerification.qrTokenHash +handoverVerification.tokenId'
  );
  assert.notEqual(rawDbTx.handoverVerification.otpHash, handoverOtp);
  assert.ok(rawDbTx.handoverVerification.otpHash.length === 64);

  const publicGetTx = await api(`/api/transactions/${txId}`, { token: student.token });
  assert.equal(publicGetTx.status, 200);
  const serializedStr = JSON.stringify(publicGetTx.data);
  assert.ok(!serializedStr.includes(handoverOtp), 'OTP must never leak in GET /transactions/:id');
  assert.ok(!serializedStr.includes('otpHash'), 'otpHash must never leak');
  assert.ok(!serializedStr.includes('qrTokenHash'), 'qrTokenHash must never leak');

  // 8. Borrower verifies handover using QR payload -> status becomes borrowed
  const wrongOtp = handoverOtp === '000000' ? '111111' : '000000';
  const badAttempt = await api(`/api/transactions/${txId}/handover/verify`, {
    method: 'POST',
    token: student.token,
    body: { otp: wrongOtp },
  });
  assert.equal(badAttempt.status, 400);

  const verifiedHandover = await api(`/api/transactions/${txId}/handover/verify`, {
    method: 'POST',
    token: student.token,
    body: { qrPayload: handoverQr },
  });
  assert.equal(verifiedHandover.status, 200);
  assert.equal(verifiedHandover.data.transaction.status, 'borrowed');
  assert.equal(verifiedHandover.data.transaction.handoverVerification.verified, true);
  assert.equal(verifiedHandover.data.transaction.handoverVerification.verifiedMethod, 'qr');

  // 9. Expected return date is exactly 15 days after borrowingStartDate
  const startMs = new Date(verifiedHandover.data.transaction.borrowingStartDate).getTime();
  const dueMs = new Date(verifiedHandover.data.transaction.expectedReturnDate).getTime();
  assert.equal(Math.round((dueMs - startMs) / (24 * 60 * 60 * 1000)), 15);

  const borrowedBook = await api(`/api/books/${bookId}`);
  assert.equal(borrowedBook.data.book.status, 'borrowed');

  // Replay of already-used handover QR must fail!
  const replayHandover = await api(`/api/transactions/${txId}/handover/verify`, {
    method: 'POST',
    token: student.token,
    body: { qrPayload: handoverQr },
  });
  assert.equal(replayHandover.status, 409);

  // Trigger overdue reminder check by moving expectedReturnDate into the past
  await BorrowTransaction.updateOne(
    { _id: txId },
    { $set: { expectedReturnDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) } }
  );
  const overdueDash = await api('/api/transactions/dashboard', { token: student.token });
  assert.ok(overdueDash.data.borrowerDashboard.overdueBooks.some((t) => t._id === txId));
  const overdueNotif = await Notification.findOne({
    transaction: txId,
    recipient: student.user._id,
    type: 'book_overdue',
  });
  assert.ok(overdueNotif, 'Overdue notification should be created');

  // 10. Borrower requests return -> book must STILL be borrowed (NOT available!)
  const returnReq = await api(`/api/transactions/${txId}/return/request`, {
    method: 'POST',
    token: student.token,
  });
  assert.equal(returnReq.status, 200);
  assert.equal(returnReq.data.transaction.status, 'return_requested');
  const returnOtp = returnReq.data.verificationChallenge.otp;
  assert.match(returnOtp, /^\d{6}$/);

  const stillBorrowedBook = await api(`/api/books/${bookId}`);
  assert.equal(stillBorrowedBook.data.book.status, 'borrowed');

  // Borrower cannot independently mark the book as returned!
  const selfReturn = await api(`/api/transactions/${txId}/return/verify`, {
    method: 'POST',
    token: student.token,
    body: { otp: returnOtp, confirmReceipt: true },
  });
  assert.equal(selfReturn.status, 403);

  // Owner cannot reuse handover OTP for return!
  const crossPurpose = await api(`/api/transactions/${txId}/return/verify`, {
    method: 'POST',
    token: owner.token,
    body: { otp: handoverOtp, confirmReceipt: true },
  });
  assert.equal(crossPurpose.status, 400);

  // Owner must explicitly confirm physical receipt
  const noConfirm = await api(`/api/transactions/${txId}/return/verify`, {
    method: 'POST',
    token: owner.token,
    body: { otp: returnOtp, confirmReceipt: false },
  });
  assert.equal(noConfirm.status, 400);

  // 11 & 12. Owner verifies return OTP + confirms receipt -> Returned!
  const returnVerified = await api(`/api/transactions/${txId}/return/verify`, {
    method: 'POST',
    token: owner.token,
    body: { otp: returnOtp, confirmReceipt: true },
  });
  assert.equal(returnVerified.status, 200);
  assert.equal(returnVerified.data.transaction.status, 'returned');
  assert.ok(returnVerified.data.transaction.actualReturnDate);
  assert.equal(returnVerified.data.transaction.returnVerification.verified, true);
  assert.equal(returnVerified.data.transaction.returnVerification.verifiedMethod, 'otp');
  assert.equal(
    returnVerified.data.transaction.timelineSteps.every((s) => s.completed),
    true,
    'All 8 timeline milestones should be completed'
  );

  // 13. Book is Available again
  const availableAgain = await api(`/api/books/${bookId}`);
  assert.equal(availableAgain.data.book.status, 'available');
  assert.equal(availableAgain.data.book.activeTransactionId, null);

  // Replaying return OTP after completion must fail
  const replayReturn = await api(`/api/transactions/${txId}/return/verify`, {
    method: 'POST',
    token: owner.token,
    body: { otp: returnOtp, confirmReceipt: true },
  });
  assert.equal(replayReturn.status, 409);

  // Mark notification read works
  const markRead = await api(`/api/notifications/${ownerNotifs1.data.notifications[0]._id}/read`, {
    method: 'PATCH',
    token: owner.token,
  });
  assert.equal(markRead.status, 200);
  assert.equal(markRead.data.notification.read, true);
});

test('Negative & security scenarios: self-borrow, duplicates, concurrency, unauthorized access, expiry', async () => {
  const owner = await login(DEMO_ACCOUNTS.owner.email, DEMO_ACCOUNTS.owner.password);
  const student1 = await login(DEMO_ACCOUNTS.borrower.email, DEMO_ACCOUNTS.borrower.password);
  const student2 = await registerUser({
    name: 'Second Student',
    email: `student2-${Date.now()}@test.local`,
    role: 'borrower',
  });
  const intruder = await registerUser({
    name: 'Unauthorized Outsider',
    email: `intruder-${Date.now()}@test.local`,
    role: 'both',
  });

  // Create fresh test book
  const bookRes = await api('/api/books', {
    method: 'POST',
    token: owner.token,
    body: {
      title: 'Concurrency & Security Book',
      author: 'Security Author',
      category: 'Computer Science',
      description: 'Testing atomic locks, duplicate checks, and token security.',
      condition: 'New',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 15,
      securityDeposit: 200,
    },
  });
  assert.equal(bookRes.status, 201);
  const bookId = bookRes.data.book._id;

  // 1. User cannot borrow their own book
  const selfBorrow = await api('/api/transactions', {
    method: 'POST',
    token: owner.token,
    body: { bookId, requestedDurationDays: 15 },
  });
  assert.equal(selfBorrow.status, 400);
  assert.equal(selfBorrow.data.error.code, 'SELF_BORROW_FORBIDDEN');

  // Duration 30 not allowed on 15-day book
  const badDuration = await api('/api/transactions', {
    method: 'POST',
    token: student1.token,
    body: { bookId, requestedDurationDays: 30 },
  });
  assert.equal(badDuration.status, 400);

  // Student 1 submits valid request
  const tx1Res = await api('/api/transactions', {
    method: 'POST',
    token: student1.token,
    body: { bookId, requestedDurationDays: 15 },
  });
  assert.equal(tx1Res.status, 201);
  const tx1Id = tx1Res.data.transaction._id;

  // 2. Duplicate active request by same user is blocked
  const dupRes = await api('/api/transactions', {
    method: 'POST',
    token: student1.token,
    body: { bookId, requestedDurationDays: 15 },
  });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.data.error.code, 'DUPLICATE_ACTIVE_REQUEST');

  // Student 2 also requests while book is still available (pending_approval doesn't lock)
  const tx2Res = await api('/api/transactions', {
    method: 'POST',
    token: student2.token,
    body: { bookId, requestedDurationDays: 15 },
  });
  assert.equal(tx2Res.status, 201);
  const tx2Id = tx2Res.data.transaction._id;

  // 3. Unauthorized users cannot approve, read, or verify
  const outsiderRead = await api(`/api/transactions/${tx1Id}`, { token: intruder.token });
  assert.equal(outsiderRead.status, 403);

  const borrowerApprove = await api(`/api/transactions/${tx1Id}/approve`, {
    method: 'POST',
    token: student1.token,
  });
  assert.equal(borrowerApprove.status, 403);

  const intruderApprove = await api(`/api/transactions/${tx1Id}/approve`, {
    method: 'POST',
    token: intruder.token,
  });
  assert.equal(intruderApprove.status, 403);

  // 4. Simultaneous approve attempts for TWO borrowers -> EXACTLY ONE succeeds!
  const [approve1, approve2] = await Promise.all([
    api(`/api/transactions/${tx1Id}/approve`, { method: 'POST', token: owner.token }),
    api(`/api/transactions/${tx2Id}/approve`, { method: 'POST', token: owner.token }),
  ]);
  const statuses = [approve1.status, approve2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409], `Expected [200, 409], got ${JSON.stringify(statuses)}`);

  const winnerId = approve1.status === 200 ? tx1Id : tx2Id;
  const winnerToken = approve1.status === 200 ? student1.token : student2.token;
  const loserId = approve1.status === 200 ? tx2Id : tx1Id;

  // Verify database invariant: only 1 active reservation for this book
  const activeReservations = await BorrowTransaction.countDocuments({
    book: new mongoose.Types.ObjectId(bookId),
    status: { $in: ['approved', 'ready_for_pickup', 'borrowed', 'return_requested'] },
  });
  assert.equal(activeReservations, 1);

  // Rejecting the losing request leaves the book RESERVED (because winner holds it!)
  const rejectLoser = await api(`/api/transactions/${loserId}/reject`, {
    method: 'POST',
    token: owner.token,
    body: { reason: 'Already reserved for another student' },
  });
  assert.equal(rejectLoser.status, 200);
  const bookAfterRejectLoser = await api(`/api/books/${bookId}`);
  assert.equal(bookAfterRejectLoser.data.book.status, 'reserved');

  // 5. Issue handover code and test unauthorized verify + expired code
  const issueRes = await api(`/api/transactions/${winnerId}/handover/issue`, {
    method: 'POST',
    token: owner.token,
  });
  assert.equal(issueRes.status, 200);
  const firstOtp = issueRes.data.verificationChallenge.otp;

  const intruderVerify = await api(`/api/transactions/${winnerId}/handover/verify`, {
    method: 'POST',
    token: intruder.token,
    body: { otp: firstOtp },
  });
  assert.equal(intruderVerify.status, 403);

  const ownerSelfVerify = await api(`/api/transactions/${winnerId}/handover/verify`, {
    method: 'POST',
    token: owner.token,
    body: { otp: firstOtp },
  });
  assert.equal(ownerSelfVerify.status, 403);

  // Force challenge expiry in MongoDB and verify it is rejected
  await BorrowTransaction.updateOne(
    { _id: winnerId },
    { $set: { 'handoverVerification.expiresAt': new Date(Date.now() - 60 * 1000) } }
  );
  const expiredVerify = await api(`/api/transactions/${winnerId}/handover/verify`, {
    method: 'POST',
    token: winnerToken,
    body: { otp: firstOtp },
  });
  assert.equal(expiredVerify.status, 400);
  assert.equal(expiredVerify.data.error.code, 'TOKEN_EXPIRED');

  // Regenerating invalidates old OTP and issues a fresh one
  const regen = await api(`/api/transactions/${winnerId}/handover/issue`, {
    method: 'POST',
    token: owner.token,
  });
  assert.equal(regen.status, 200);
  const freshOtp = regen.data.verificationChallenge.otp;

  // Test brute-force lockout after 5 wrong attempts
  const badCode = freshOtp === '999999' ? '888888' : '999999';
  let lastStatus = 0;
  for (let i = 0; i < 5; i += 1) {
    const attempt = await api(`/api/transactions/${winnerId}/handover/verify`, {
      method: 'POST',
      token: winnerToken,
      body: { otp: badCode },
    });
    lastStatus = attempt.status;
  }
  assert.equal(lastStatus, 429, 'Challenge must lock on the 5th failed attempt');

  // Even the correct OTP must be rejected while locked
  const lockedVerify = await api(`/api/transactions/${winnerId}/handover/verify`, {
    method: 'POST',
    token: winnerToken,
    body: { otp: freshOtp },
  });
  assert.equal(lockedVerify.status, 429);

  // Cancelling before handover atomically releases the book back to available
  const cancelled = await api(`/api/transactions/${winnerId}/cancel`, {
    method: 'POST',
    token: winnerToken,
    body: { reason: 'Unable to meet for pickup' },
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.transaction.status, 'cancelled');

  const releasedBook = await api(`/api/books/${bookId}`);
  assert.equal(releasedBook.data.book.status, 'available');
});

test('Due-soon reminders (3 days, 1 day, due today) are deduplicated accurately', async () => {
  const owner = await login(DEMO_ACCOUNTS.owner.email, DEMO_ACCOUNTS.owner.password);
  const borrower = await registerUser({
    name: 'Reminder Tester',
    email: `reminder-${Date.now()}@test.local`,
    role: 'borrower',
  });

  const bookRes = await api('/api/books', {
    method: 'POST',
    token: owner.token,
    body: {
      title: 'Reminder Test Book',
      author: 'Test Author',
      category: 'Programming',
      description: 'Verifies 3-day, 1-day, and due-today reminders.',
      condition: 'Good',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 15,
      securityDeposit: 0,
    },
  });
  const bookId = bookRes.data.book._id;

  const txRes = await api('/api/transactions', {
    method: 'POST',
    token: borrower.token,
    body: { bookId, requestedDurationDays: 15 },
  });
  const txId = txRes.data.transaction._id;
  await api(`/api/transactions/${txId}/approve`, { method: 'POST', token: owner.token });
  const issue = await api(`/api/transactions/${txId}/handover/issue`, { method: 'POST', token: owner.token });
  await api(`/api/transactions/${txId}/handover/verify`, {
    method: 'POST',
    token: borrower.token,
    body: { otp: issue.data.verificationChallenge.otp },
  });

  // 3 days before due date
  await BorrowTransaction.updateOne(
    { _id: txId },
    { $set: { expectedReturnDate: new Date(Date.now() + 2.5 * 24 * 60 * 60 * 1000) } }
  );
  await api('/api/notifications', { token: borrower.token });
  await api('/api/notifications', { token: borrower.token });
  const count3d = await Notification.countDocuments({
    transaction: txId,
    recipient: borrower.user._id,
    type: 'due_soon_3d',
  });
  assert.equal(count3d, 1, '3-day reminder must not duplicate');

  // 1 day before due date
  await BorrowTransaction.updateOne(
    { _id: txId },
    { $set: { expectedReturnDate: new Date(Date.now() + 0.9 * 24 * 60 * 60 * 1000) } }
  );
  await api('/api/notifications', { token: borrower.token });
  const count1d = await Notification.countDocuments({
    transaction: txId,
    recipient: borrower.user._id,
    type: 'due_soon_1d',
  });
  assert.equal(count1d, 1);

  // Due today
  await BorrowTransaction.updateOne(
    { _id: txId },
    { $set: { expectedReturnDate: new Date(Date.now() + 2 * 60 * 60 * 1000) } }
  );
  await api('/api/notifications', { token: borrower.token });
  const countToday = await Notification.countDocuments({
    transaction: txId,
    recipient: borrower.user._id,
    type: 'due_today',
  });
  assert.equal(countToday, 1);
});
