
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  Calendar,
  Clock,
  Check,
  X,
  QrCode,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  ExternalLink,
  Shield,
} from 'lucide-react';
import { apiRequest, getMediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  formatDate,
  formatCurrency,
  getInitials,
  saveIssuedChallenge,
  loadIssuedChallenge,
  clearIssuedChallenge,
} from '../lib/format.js';
import { TransactionStatusBadge, ReminderBadge } from './StatusBadge.jsx';
import { TransactionTimeline } from './TransactionTimeline.jsx';
import { QrCodeDisplay } from './QrCodeDisplay.jsx';
import { QrVerifyPanel } from './QrVerifyPanel.jsx';

export function TransactionCard({ transaction: initialTx, role, onUpdated, defaultExpanded = false }) {
  const { showToast, refreshNotifications } = useAuth();
  const [tx, setTx] = useState(initialTx);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [busyAction, setBusyAction] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showVerifyPanel, setShowVerifyPanel] = useState(false);
  const [issuedHandover, setIssuedHandover] = useState(() =>
    loadIssuedChallenge(initialTx._id, 'handover')
  );
  const [issuedReturn, setIssuedReturn] = useState(() =>
    loadIssuedChallenge(initialTx._id, 'return')
  );

  useEffect(() => {
    setTx(initialTx);
  }, [initialTx]);

  const isOwner = role === 'owner';
  const counterparty = isOwner ? tx.borrower : tx.owner;
  const book = tx.book || {};
  const schedule = tx.schedule || {};

  const applyUpdate = async (updatedTx, toastMsg) => {
    setTx(updatedTx);
    if (toastMsg) showToast(toastMsg, 'success');
    await refreshNotifications();
    if (onUpdated) await onUpdated(updatedTx);
  };

  const runAction = async (key, fn) => {
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      showToast(err.message || 'Action failed.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleApprove = () =>
    runAction('approve', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/approve`, { method: 'POST' });
      await applyUpdate(data.transaction, 'Request approved and book reserved!');
    });

  const handleReject = () =>
    runAction('reject', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/reject`, {
        method: 'POST',
        body: { reason: rejectReason.trim() },
      });
      setShowRejectBox(false);
      setRejectReason('');
      await applyUpdate(data.transaction, 'Request rejected and borrower notified.');
    });

  const handleCancel = () =>
    runAction('cancel', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/cancel`, {
        method: 'POST',
        body: { reason: 'Cancelled before handover' },
      });
      clearIssuedChallenge(tx._id, 'handover');
      setIssuedHandover(null);
      await applyUpdate(data.transaction, 'Transaction cancelled.');
    });

  const handleIssueHandover = () =>
    runAction('issueHandover', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/handover/issue`, { method: 'POST' });
      saveIssuedChallenge(tx._id, 'handover', data.verificationChallenge);
      setIssuedHandover(data.verificationChallenge);
      setExpanded(true);
      await applyUpdate(data.transaction, 'Handover QR & OTP generated! Show it to the borrower.');
    });

  const handleVerifyHandover = async (payload) => {
    setBusyAction('verifyHandover');
    try {
      const data = await apiRequest(`/transactions/${tx._id}/handover/verify`, {
        method: 'POST',
        body: payload,
      });
      clearIssuedChallenge(tx._id, 'handover');
      setIssuedHandover(null);
      setShowVerifyPanel(false);
      await applyUpdate(data.transaction, 'Handover verified! Your borrowing period has started.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRequestReturn = () =>
    runAction('requestReturn', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/return/request`, { method: 'POST' });
      saveIssuedChallenge(tx._id, 'return', data.verificationChallenge);
      setIssuedReturn(data.verificationChallenge);
      setExpanded(true);
      await applyUpdate(
        data.transaction,
        'Return requested! Share the new QR or OTP with the owner upon returning the book.'
      );
    });

  const handleRegenerateReturn = () =>
    runAction('issueReturn', async () => {
      const data = await apiRequest(`/transactions/${tx._id}/return/issue`, { method: 'POST' });
      saveIssuedChallenge(tx._id, 'return', data.verificationChallenge);
      setIssuedReturn(data.verificationChallenge);
      await applyUpdate(data.transaction, 'Fresh return QR & OTP generated.');
    });

  const handleVerifyReturn = async (payload) => {
    setBusyAction('verifyReturn');
    try {
      const data = await apiRequest(`/transactions/${tx._id}/return/verify`, {
        method: 'POST',
        body: payload,
      });
      clearIssuedChallenge(tx._id, 'return');
      setIssuedReturn(null);
      setShowVerifyPanel(false);
      await applyUpdate(
        data.transaction,
        'Return verified! Book is now Available again for other readers.'
      );
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="bb-card overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start">
          {/* Book thumbnail */}
          <Link to={`/books/${book._id}`} className="shrink-0">
            {book.coverImageUrl ? (
              <img
                src={getMediaUrl(book.coverImageUrl)}
                alt={book.title}
                className="h-28 w-22 rounded-xl border border-cream-border object-cover sm:h-32 sm:w-24"
              />
            ) : (
              <div className="flex h-28 w-24 items-center justify-center rounded-xl bg-forest text-white">
                <span className="font-display text-xs font-bold px-2 text-center">
                  {book.title || 'Book'}
                </span>
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link
                  to={`/books/${book._id}`}
                  className="font-display text-lg font-bold text-ink hover:text-forest"
                >
                  {book.title}
                </Link>
                <p className="text-xs font-medium text-ink-muted">
                  by {book.author} · {book.category}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <TransactionStatusBadge status={tx.status} isOverdue={schedule.isOverdue} />
                <ReminderBadge schedule={schedule} />
              </div>
            </div>

            {/* Counterparty & request metadata */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-cream-border/70 bg-cream/40 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                {counterparty?.avatarUrl ? (
                  <img
                    src={counterparty.avatarUrl}
                    alt={counterparty.name}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-forest text-[11px] font-bold text-white">
                    {getInitials(counterparty?.name)}
                  </div>
                )}
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                    {isOwner ? 'Borrower' : 'Book Owner'}
                  </span>
                  <span className="font-bold text-ink">{counterparty?.name || 'User'}</span>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-ink-muted">
                <MapPin className="h-3.5 w-3.5 text-forest-500" />
                {counterparty?.location || book.location}
              </span>
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <Clock className="h-3.5 w-3.5 text-forest-500" />
                {tx.requestedDurationDays} days
              </span>
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <Calendar className="h-3.5 w-3.5 text-forest-500" />
                Requested {formatDate(tx.requestDate)}
              </span>
              {tx.securityDepositAmount > 0 && (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Shield className="h-3.5 w-3.5 text-forest-500" />
                  Deposit {formatCurrency(tx.securityDepositAmount)}
                </span>
              )}
            </div>

            {tx.requestMessage && (
              <div className="flex items-start gap-2 text-xs text-ink-muted">
                <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-500" />
                <p className="italic">"{tx.requestMessage}"</p>
              </div>
            )}

            {tx.rejectionReason && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <strong>Rejection reason:</strong> {tx.rejectionReason}
              </p>
            )}

            {/* Borrowing period progress bar */}
            {['borrowed', 'return_requested'].includes(tx.status) && tx.expectedReturnDate && (
              <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Started
                    </span>
                    <span className="font-semibold text-ink">{formatDate(tx.borrowingStartDate)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      Expected Return
                    </span>
                    <span className="font-semibold text-ink">{formatDate(tx.expectedReturnDate)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-ink-subtle">
                      {schedule.isOverdue ? 'Overdue' : 'Remaining'}
                    </span>
                    <span
                      className={`font-bold ${
                        schedule.isOverdue ? 'text-red-700' : 'text-forest'
                      }`}
                    >
                      {schedule.isOverdue
                        ? `${schedule.daysOverdue} day${schedule.daysOverdue === 1 ? '' : 's'} late`
                        : `${schedule.daysRemaining} day${schedule.daysRemaining === 1 ? '' : 's'} left`}
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className={`h-full rounded-full transition-all ${
                      schedule.isOverdue ? 'bg-red-500' : 'bg-forest'
                    }`}
                    style={{ width: `${schedule.progressPercent || 5}%` }}
                  />
                </div>
              </div>
            )}

            {/* Completed summary */}
            {tx.status === 'returned' && (
              <div className="rounded-xl border border-forest/20 bg-forest-50/60 px-3.5 py-2 text-xs text-forest">
                Returned on <strong>{formatDate(tx.actualReturnDate, true)}</strong> · Book is back to{' '}
                <strong>Available</strong> status.
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {tx.allowedActions?.approve && (
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={busyAction === 'approve'}
                  className="bb-btn-primary text-xs"
                >
                  <Check className="h-3.5 w-3.5" />
                  {busyAction === 'approve' ? 'Approving...' : 'Approve & Reserve'}
                </button>
              )}

              {tx.allowedActions?.reject && (
                <button
                  type="button"
                  onClick={() => setShowRejectBox((v) => !v)}
                  className="bb-btn-danger text-xs"
                >
                  <X className="h-3.5 w-3.5" /> Reject
                </button>
              )}

              {tx.allowedActions?.issueHandover && tx.status === 'approved' && (
                <button
                  type="button"
                  onClick={handleIssueHandover}
                  disabled={busyAction === 'issueHandover'}
                  className="bb-btn-primary text-xs"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {busyAction === 'issueHandover'
                    ? 'Generating...'
                    : 'Mark Ready for Pickup & Generate QR/OTP'}
                </button>
              )}

              {tx.allowedActions?.verifyHandover && !tx.handoverVerification?.active && (
                <button
                  type="button"
                  onClick={() => setShowVerifyPanel((v) => !v)}
                  className="bb-btn-primary text-xs"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {showVerifyPanel ? 'Hide Verification Form' : 'Verify Handover (OTP / QR)'}
                </button>
              )}

              {tx.allowedActions?.requestReturn && (
                <button
                  type="button"
                  onClick={handleRequestReturn}
                  disabled={busyAction === 'requestReturn'}
                  className="bb-btn-primary text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {busyAction === 'requestReturn' ? 'Initiating...' : 'Request Return'}
                </button>
              )}

              {tx.allowedActions?.verifyReturn && !tx.returnVerification?.active && (
                <button
                  type="button"
                  onClick={() => setShowVerifyPanel((v) => !v)}
                  className="bb-btn-primary text-xs"
                >
                  <Check className="h-3.5 w-3.5" />
                  {showVerifyPanel ? 'Hide Return Form' : 'Confirm Physical Receipt & Verify Return'}
                </button>
              )}

              {tx.allowedActions?.cancel && (
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={busyAction === 'cancel'}
                  className="bb-btn-secondary text-xs"
                >
                  Cancel Request
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="bb-btn-secondary text-xs ml-auto"
              >
                {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                Timeline
              </button>

              <Link
                to={`/transactions/${tx._id}`}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-forest hover:bg-forest-50"
                title="Open full transaction view"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            {showRejectBox && (
              <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 sm:flex-row">
                <input
                  className="bb-input bg-white text-xs"
                  placeholder="Optional reason for rejection..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={busyAction === 'reject'}
                    className="bb-btn-danger text-xs shrink-0"
                  >
                    Confirm Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(false)}
                    className="bb-btn-secondary text-xs shrink-0"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Inline QR Display for Owner during handover */}
        {isOwner && tx.status === 'ready_for_pickup' && (
          <div className="mt-4">
            <QrCodeDisplay
              title="Handover Verification Code (Owner → Borrower)"
              subtitle="Ask the borrower to scan this QR code or enter the 6-digit OTP when picking up the book."
              challenge={issuedHandover}
              challengeMeta={tx.handoverVerification}
              onRegenerate={handleIssueHandover}
              busy={busyAction === 'issueHandover'}
            />
          </div>
        )}

        {/* Inline QR Display for Borrower during return */}
        {!isOwner && tx.status === 'return_requested' && (
          <div className="mt-4">
            <QrCodeDisplay
              title="Return Verification Code (Borrower → Owner)"
              subtitle="Show this fresh QR code or 6-digit OTP to the owner when handing the book back. The book stays Borrowed until the owner confirms."
              challenge={issuedReturn}
              challengeMeta={tx.returnVerification}
              onRegenerate={handleRegenerateReturn}
              busy={busyAction === 'issueReturn'}
            />
          </div>
        )}

        {/* Inline Verification Input for Borrower (handover) */}
        {!isOwner && tx.status === 'ready_for_pickup' && (showVerifyPanel || tx.handoverVerification?.active) && (
          <div className="mt-4">
            <QrVerifyPanel
              purpose="handover"
              challengeMeta={tx.handoverVerification}
              onVerify={handleVerifyHandover}
              busy={busyAction === 'verifyHandover'}
            />
          </div>
        )}

        {/* Inline Verification Input for Owner (return) */}
        {isOwner && tx.status === 'return_requested' && (showVerifyPanel || tx.returnVerification?.active) && (
          <div className="mt-4">
            <QrVerifyPanel
              purpose="return"
              challengeMeta={tx.returnVerification}
              onVerify={handleVerifyReturn}
              busy={busyAction === 'verifyReturn'}
            />
          </div>
        )}

        {/* Expandable 8-step timeline */}
        {expanded && (
          <div className="mt-5 border-t border-cream-border/70 pt-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-subtle">
              Transaction Timeline
            </h4>
            <TransactionTimeline steps={tx.timelineSteps} auditLog={tx.timeline} compact />
          </div>
        )}
      </div>
    </div>
  );
}
