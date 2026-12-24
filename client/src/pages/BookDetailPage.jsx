
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Clock,
  Shield,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Send,
} from 'lucide-react';
import { apiRequest, getMediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatCurrency, getInitials } from '../lib/format.js';
import { BookStatusBadge, TransactionStatusBadge } from '../components/StatusBadge.jsx';

export function BookDetailPage() {
  const { id } = useParams();
  const { user, showToast, refreshNotifications } = useAuth();
  const navigate = useNavigate();

  const [book, setBook] = useState(null);
  const [viewerContext, setViewerContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [duration, setDuration] = useState(15);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdTx, setCreatedTx] = useState(null);

  const loadBook = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/books/${id}`);
      setBook(data.book);
      setViewerContext(data.viewerContext);
      const allowed = data.book.allowedDurations || [15];
      if (!allowed.includes(15) && allowed.includes(30)) setDuration(30);
    } catch (err) {
      setError(err.message || 'Book not found.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadBook();
  }, [loadBook, user?._id]);

  const handleRequestBorrow = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth', { state: { from: `/books/${id}` } });
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const data = await apiRequest('/transactions', {
        method: 'POST',
        body: {
          bookId: book._id,
          requestedDurationDays: Number(duration),
          message: message.trim(),
        },
      });
      setCreatedTx(data.transaction);
      showToast('Borrowing request submitted! The owner has been notified.', 'success');
      await refreshNotifications();
      await loadBook();
    } catch (err) {
      setError(err.message || 'Failed to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="bb-card h-96 animate-pulse bg-white/70" />;
  }

  if (!book) {
    return (
      <div className="bb-card p-10 text-center space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Book not found</h2>
        <p className="text-sm text-ink-muted">{error}</p>
        <Link to="/" className="bb-btn-secondary inline-flex">
          Back to Explore Books
        </Link>
      </div>
    );
  }

  const allowedDurations =
    Array.isArray(book.allowedDurations) && book.allowedDurations.length > 0
      ? book.allowedDurations
      : book.maxBorrowDuration === 30
      ? [15, 30]
      : [15];

  return (
    <div className="space-y-6 pb-16">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-forest"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Explore Books
      </Link>

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Cover */}
        <div className="bb-card overflow-hidden">
          <div className="relative aspect-[3/4] bg-forest-900">
            {book.coverImageUrl ? (
              <img
                src={getMediaUrl(book.coverImageUrl)}
                alt={book.title}
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center text-white">
                <BookOpen className="h-14 w-14 text-forest-200" />
                <p className="mt-4 font-display text-2xl font-bold">{book.title}</p>
              </div>
            )}
          </div>
        </div>

        {/* Details & Borrow Request Form */}
        <div className="space-y-5">
          <div className="bb-card p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <BookStatusBadge status={book.status} />
              <span className="rounded-full bg-forest-50 px-3 py-1 text-xs font-semibold text-forest">
                {book.category}
              </span>
              <span className="rounded-full bg-cream-dark px-3 py-1 text-xs font-semibold text-ink-muted">
                Condition: {book.condition}
              </span>
            </div>

            <div>
              <h1 className="font-display text-3xl font-bold text-ink">{book.title}</h1>
              <p className="mt-1 text-base font-medium text-ink-muted">by {book.author}</p>
            </div>

            <p className="text-sm leading-relaxed text-ink-muted">{book.description}</p>

            <div className="grid gap-3 pt-2 sm:grid-cols-3">
              <div className="rounded-xl border border-cream-border bg-cream/50 p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-ink-subtle">
                  <MapPin className="h-3.5 w-3.5 text-forest-500" /> Location
                </span>
                <p className="mt-1 text-sm font-bold text-ink">{book.location}</p>
              </div>
              <div className="rounded-xl border border-cream-border bg-cream/50 p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-ink-subtle">
                  <Clock className="h-3.5 w-3.5 text-forest-500" /> Duration
                </span>
                <p className="mt-1 text-sm font-bold text-ink">
                  {allowedDurations.join(' or ')} days
                </p>
              </div>
              <div className="rounded-xl border border-cream-border bg-cream/50 p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-ink-subtle">
                  <Shield className="h-3.5 w-3.5 text-forest-500" /> Refundable Deposit
                </span>
                <p className="mt-1 text-sm font-bold text-ink">
                  {formatCurrency(book.securityDeposit)}
                </p>
              </div>
            </div>

            {/* Owner box */}
            <div className="flex items-center gap-3 rounded-2xl border border-cream-border bg-cream/35 p-3.5">
              {book.owner?.avatarUrl ? (
                <img
                  src={book.owner.avatarUrl}
                  alt={book.owner.name}
                  className="h-11 w-11 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-forest font-bold text-white">
                  {getInitials(book.owner?.name)}
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                  Listed by
                </p>
                <p className="text-sm font-bold text-ink">{book.owner?.name}</p>
                <p className="text-xs text-ink-muted">{book.owner?.location}</p>
              </div>
            </div>
          </div>

          {/* Request to Borrow Card */}
          <div className="bb-card p-6">
            <h2 className="font-display text-xl font-bold text-ink">Request to Borrow</h2>

            {createdTx && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  Request Submitted Successfully!
                </div>
                <p className="text-xs text-emerald-800">
                  Your {createdTx.requestedDurationDays}-day request is now{' '}
                  <strong>Pending Approval</strong>. Track status updates and handover verification
                  in your Borrower Dashboard.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link to="/borrower" className="bb-btn-primary text-xs">
                    Open Borrower Dashboard
                  </Link>
                  <Link to={`/transactions/${createdTx._id}`} className="bb-btn-secondary text-xs">
                    View Transaction Timeline
                  </Link>
                </div>
              </div>
            )}

            {!user ? (
              <div className="mt-4 space-y-3 rounded-2xl border border-cream-border bg-cream/50 p-4">
                <p className="text-sm text-ink-muted">
                  Please sign in as a borrower (or use the <strong>Demo Student</strong> account)
                  to submit a borrowing request.
                </p>
                <Link to="/auth" className="bb-btn-primary">
                  Sign In to Request This Book
                </Link>
              </div>
            ) : viewerContext?.activeTransaction ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/20 bg-forest-50/60 p-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-ink">You have an active transaction</p>
                  <TransactionStatusBadge status={viewerContext.activeTransaction.status} />
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`/transactions/${viewerContext.activeTransaction._id}`}
                    className="bb-btn-primary text-xs"
                  >
                    Open Transaction
                  </Link>
                  <Link to="/borrower" className="bb-btn-secondary text-xs">
                    Borrower Dashboard
                  </Link>
                </div>
              </div>
            ) : !viewerContext?.canRequestBorrow ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">{viewerContext?.cannotRequestReason}</p>
                  {viewerContext?.isOwner && (
                    <Link to="/owner" className="mt-2 inline-block text-xs font-bold underline">
                      Manage this book in Owner Dashboard
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleRequestBorrow} className="mt-4 space-y-4">
                <div>
                  <label className="bb-label">Select Borrowing Duration</label>
                  <div className="grid grid-cols-2 gap-3 max-w-sm">
                    {[15, 30].map((d) => {
                      const supported = allowedDurations.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={!supported}
                          onClick={() => setDuration(d)}
                          className={`rounded-xl border px-4 py-3 text-sm font-bold transition ${
                            duration === d
                              ? 'border-forest bg-forest text-white shadow-sm'
                              : supported
                              ? 'border-cream-border bg-cream/40 text-ink hover:border-forest/40'
                              : 'cursor-not-allowed border-cream-border bg-stone-100 text-stone-400 line-through'
                          }`}
                        >
                          {d} Days
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="bb-label">Optional Message to Owner</label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="Introduce yourself and share when you can meet for pickup..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="bb-input"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                    {error}
                  </div>
                )}

                <button type="submit" disabled={submitting} className="bb-btn-primary">
                  <Send className="h-4 w-4" />
                  {submitting ? 'Submitting Request...' : 'Request to Borrow'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
