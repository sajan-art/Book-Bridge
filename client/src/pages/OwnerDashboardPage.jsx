import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookPlus,
  Library,
  CheckCircle2,
  Clock,
  BookOpen,
  RotateCcw,
  BookmarkCheck,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { BookCard } from '../components/BookCard.jsx';
import { BookFormModal } from '../components/BookFormModal.jsx';
import { TransactionCard } from '../components/TransactionCard.jsx';

export function OwnerDashboardPage() {
  const { showToast, refreshNotifications } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('pending');
  const [showListModal, setShowListModal] = useState(false);
  const [editingBook, setEditingBook] = useState(null);

  const loadDashboard = useCallback(async (updatedTx = null) => {
    setLoading(true);
    try {
      const res = await apiRequest('/transactions/dashboard');
      setData(res.ownerDashboard);
      if (updatedTx?.status === 'approved') {
        setActiveTab('handover');
      } else if (updatedTx?.status === 'returned') {
        setActiveTab('completed');
      }
      await refreshNotifications();
    } catch (err) {
      showToast(err.message || 'Could not load owner dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, refreshNotifications]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const counts = data?.counts || {};

  const tabs = [
    { key: 'pending', label: 'Pending Requests', count: data?.pendingRequests?.length || 0 },
    { key: 'handover', label: 'Ready / Approved', count: data?.approvedAwaitingHandover?.length || 0 },
    { key: 'active', label: 'Active Borrowings', count: data?.activeBorrowings?.length || 0 },
    { key: 'returns', label: 'Return Requests', count: data?.returnRequests?.length || 0 },
    { key: 'listed', label: 'My Listed Books', count: data?.myListedBooks?.length || 0 },
    { key: 'available', label: 'Available Books', count: data?.availableBooks?.length || 0 },
    { key: 'reserved', label: 'Reserved Books', count: data?.reservedBooks?.length || 0 },
    { key: 'completed', label: 'Completed Transactions', count: data?.completedTransactions?.length || 0 },
  ];

  const renderEmpty = (title, desc) => (
    <div className="bb-card p-10 text-center space-y-2">
      <p className="font-display text-lg font-bold text-ink">{title}</p>
      <p className="text-sm text-ink-muted">{desc}</p>
    </div>
  );

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">Owner Dashboard</h1>
          <p className="text-sm text-ink-muted">
            Manage listed books, approve requests, generate handover QR/OTP codes, and verify returns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => loadDashboard()} className="bb-btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={() => setShowListModal(true)} className="bb-btn-primary">
            <BookPlus className="h-4 w-4" /> List a Book
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'My Listed', value: counts.listed ?? 0, Icon: Library, tone: 'text-forest bg-forest-50' },
          { label: 'Available', value: counts.available ?? 0, Icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
          { label: 'Reserved', value: counts.reserved ?? 0, Icon: BookmarkCheck, tone: 'text-amber-700 bg-amber-50' },
          { label: 'Pending', value: counts.pendingRequests ?? 0, Icon: Clock, tone: 'text-amber-700 bg-amber-50' },
          { label: 'Active Loans', value: counts.activeBorrowings ?? 0, Icon: BookOpen, tone: 'text-sky-700 bg-sky-50' },
          { label: 'Returns', value: counts.returnRequests ?? 0, Icon: RotateCcw, tone: 'text-indigo-700 bg-indigo-50' },
        ].map(({ label, value, Icon, tone }) => (
          <div key={label} className="bb-card p-4">
            <div className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${tone}`}>
              <Icon className="h-4 w-4" />
            </div>
            <p className="mt-2.5 text-2xl font-bold text-ink">{value}</p>
            <p className="text-xs font-medium text-ink-muted">{label}</p>
          </div>
        ))}
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-2 pb-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === t.key
                ? 'border-forest bg-forest text-white shadow-sm'
                : 'border-cream-border bg-white text-ink-muted hover:border-forest/40 hover:text-forest'
            }`}
          >
            {t.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === t.key ? 'bg-white/20 text-white' : 'bg-cream-dark text-ink-muted'
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {loading && !data ? (
        <div className="bb-card h-64 animate-pulse bg-white/70" />
      ) : (
        <div className="space-y-4">
          {activeTab === 'pending' &&
            ((data?.pendingRequests?.length || 0) === 0
              ? renderEmpty('No pending requests', 'When a borrower requests one of your books, it will appear here.')
              : data.pendingRequests.map((tx) => (
                  <TransactionCard key={tx._id} transaction={tx} role="owner" onUpdated={loadDashboard} />
                )))}

          {activeTab === 'handover' &&
            ((data?.approvedAwaitingHandover?.length || 0) === 0
              ? renderEmpty('No approved handovers waiting', 'Approve a pending request to reserve the book and issue a handover QR/OTP.')
              : data.approvedAwaitingHandover.map((tx) => (
                  <TransactionCard
                    key={tx._id}
                    transaction={tx}
                    role="owner"
                    onUpdated={loadDashboard}
                    defaultExpanded
                  />
                )))}

          {activeTab === 'active' &&
            ((data?.activeBorrowings?.length || 0) === 0
              ? renderEmpty('No active borrowings', 'Books currently out with borrowers will appear here with due dates.')
              : data.activeBorrowings.map((tx) => (
                  <TransactionCard key={tx._id} transaction={tx} role="owner" onUpdated={loadDashboard} />
                )))}

          {activeTab === 'returns' &&
            ((data?.returnRequests?.length || 0) === 0
              ? renderEmpty('No return requests', 'When a borrower clicks Request Return, confirm receipt here with their QR/OTP.')
              : data.returnRequests.map((tx) => (
                  <TransactionCard
                    key={tx._id}
                    transaction={tx}
                    role="owner"
                    onUpdated={loadDashboard}
                    defaultExpanded
                  />
                )))}

          {activeTab === 'listed' &&
            ((data?.myListedBooks?.length || 0) === 0
              ? renderEmpty('No listed books yet', 'Click "List a Book" above to share your first book.')
              : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.myListedBooks.map((book) => (
                    <BookCard
                      key={book._id}
                      book={book}
                      footerActions={
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBook(book)}
                            className="text-xs font-semibold text-forest hover:underline"
                          >
                            Edit
                          </button>
                          <Link to={`/books/${book._id}`} className="text-xs font-semibold text-ink-muted hover:text-forest">
                            View
                          </Link>
                        </div>
                      }
                    />
                  ))}
                </div>
              ))}

          {activeTab === 'available' &&
            ((data?.availableBooks?.length || 0) === 0
              ? renderEmpty('No available books', 'All listed books are currently reserved, borrowed, or unavailable.')
              : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.availableBooks.map((book) => (
                    <BookCard key={book._id} book={book} />
                  ))}
                </div>
              ))}

          {activeTab === 'reserved' &&
            ((data?.reservedBooks?.length || 0) === 0
              ? renderEmpty('No reserved books', 'Books reserved after approval appear here until pickup verification completes.')
              : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.reservedBooks.map((book) => (
                    <BookCard key={book._id} book={book} />
                  ))}
                </div>
              ))}

          {activeTab === 'completed' &&
            ((data?.completedTransactions?.length || 0) === 0
              ? renderEmpty('No completed transactions yet', 'Returned, rejected, and cancelled transactions will be recorded here.')
              : data.completedTransactions.map((tx) => (
                  <TransactionCard key={tx._id} transaction={tx} role="owner" onUpdated={loadDashboard} />
                )))}
        </div>
      )}

      {showListModal && (
        <BookFormModal
          onClose={() => setShowListModal(false)}
          onSaved={() => {
            setShowListModal(false);
            showToast('Book listed successfully and set to Available!', 'success');
            loadDashboard();
          }}
        />
      )}

      {editingBook && (
        <BookFormModal
          initialBook={editingBook}
          onClose={() => setEditingBook(null)}
          onSaved={() => {
            setEditingBook(null);
            showToast('Book listing updated.', 'success');
            loadDashboard();
          }}
        />
      )}
    </div>
  );
}
