import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Compass,
  Clock,
  BookmarkCheck,
  BookOpen,
  CalendarClock,
  AlertTriangle,
  History,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { TransactionCard } from '../components/TransactionCard.jsx';

export function BorrowerDashboardPage() {
  const { showToast, refreshNotifications } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');

  const loadDashboard = useCallback(async (updatedTx = null) => {
    setLoading(true);
    try {
      const res = await apiRequest('/transactions/dashboard');
      setData(res.borrowerDashboard);
      if (updatedTx?.status === 'borrowed' || updatedTx?.status === 'return_requested') {
        setActiveTab('reading');
      }
      await refreshNotifications();
    } catch (err) {
      showToast(err.message || 'Could not load borrower dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, refreshNotifications]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const counts = data?.counts || {};

  const tabs = [
    { key: 'all', label: 'My Borrow Requests', count: data?.myBorrowRequests?.length || 0 },
    { key: 'pending', label: 'Pending Approval', count: data?.pendingApproval?.length || 0 },
    { key: 'approved', label: 'Approved Requests', count: data?.approvedRequests?.length || 0 },
    { key: 'reading', label: "Books I'm Currently Reading", count: data?.currentlyReading?.length || 0 },
    { key: 'upcoming', label: 'Upcoming Returns', count: data?.upcomingReturns?.length || 0 },
    { key: 'overdue', label: 'Overdue Books', count: data?.overdueBooks?.length || 0 },
    { key: 'history', label: 'Borrowing History', count: data?.borrowingHistory?.length || 0 },
  ];

  const getItems = () => {
    if (!data) return [];
    switch (activeTab) {
      case 'pending':
        return data.pendingApproval;
      case 'approved':
        return data.approvedRequests;
      case 'reading':
        return data.currentlyReading;
      case 'upcoming':
        return data.upcomingReturns;
      case 'overdue':
        return data.overdueBooks;
      case 'history':
        return data.borrowingHistory;
      default:
        return data.myBorrowRequests;
    }
  };

  const items = getItems();

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">Borrower Dashboard</h1>
          <p className="text-sm text-ink-muted">
            Track requests, verify pickup with QR/OTP, monitor due dates, and initiate returns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => loadDashboard()} className="bb-btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <Link to="/" className="bb-btn-primary">
            <Compass className="h-4 w-4" /> Explore Books
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Pending', value: counts.pending ?? 0, Icon: Clock, tone: 'text-amber-700 bg-amber-50' },
          { label: 'Approved', value: counts.approved ?? 0, Icon: BookmarkCheck, tone: 'text-emerald-700 bg-emerald-50' },
          { label: 'Reading', value: counts.reading ?? 0, Icon: BookOpen, tone: 'text-sky-700 bg-sky-50' },
          { label: 'Due Soon', value: counts.upcomingReturns ?? 0, Icon: CalendarClock, tone: 'text-orange-700 bg-orange-50' },
          { label: 'Overdue', value: counts.overdue ?? 0, Icon: AlertTriangle, tone: 'text-red-700 bg-red-50' },
          { label: 'Returned', value: counts.returned ?? 0, Icon: History, tone: 'text-forest bg-forest-50' },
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

      {/* Tabs */}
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

      {/* List */}
      {loading && !data ? (
        <div className="bb-card h-64 animate-pulse bg-white/70" />
      ) : items.length === 0 ? (
        <div className="bb-card p-10 text-center space-y-3">
          <p className="font-display text-lg font-bold text-ink">No transactions in this section</p>
          <p className="text-sm text-ink-muted">
            Browse available books on Explore Books to start a new borrowing request.
          </p>
          <Link to="/" className="bb-btn-secondary inline-flex text-xs">
            Explore Books
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((tx) => (
            <TransactionCard
              key={tx._id}
              transaction={tx}
              role="borrower"
              onUpdated={loadDashboard}
              defaultExpanded={['ready_for_pickup', 'borrowed', 'return_requested'].includes(tx.status)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
