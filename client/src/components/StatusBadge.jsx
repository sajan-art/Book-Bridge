import React from 'react';
import {
  CheckCircle2,
  Clock,
  BookOpen,
  AlertTriangle,
  XCircle,
  PackageCheck,
  RotateCcw,
  BookmarkCheck,
} from 'lucide-react';

const BOOK_STATUS_MAP = {
  available: { label: 'Available', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  reserved: { label: 'Reserved', cls: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  borrowed: { label: 'Borrowed', cls: 'bg-sky-50 text-sky-800 border-sky-200', dot: 'bg-sky-500' },
  unavailable: { label: 'Unavailable', cls: 'bg-stone-100 text-stone-700 border-stone-200', dot: 'bg-stone-400' },
};

const TX_STATUS_MAP = {
  pending_approval: { label: 'Pending Approval', cls: 'bg-amber-50 text-amber-800 border-amber-200', Icon: Clock },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', Icon: BookmarkCheck },
  ready_for_pickup: { label: 'Ready for Pickup', cls: 'bg-teal-50 text-teal-800 border-teal-200', Icon: PackageCheck },
  borrowed: { label: 'Borrowed', cls: 'bg-sky-50 text-sky-800 border-sky-200', Icon: BookOpen },
  return_requested: { label: 'Return Requested', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200', Icon: RotateCcw },
  returned: { label: 'Returned', cls: 'bg-forest-50 text-forest border-forest/25', Icon: CheckCircle2 },
  rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 border-red-200', Icon: XCircle },
  cancelled: { label: 'Cancelled', cls: 'bg-stone-100 text-stone-700 border-stone-200', Icon: XCircle },
};

export function BookStatusBadge({ status }) {
  const meta = BOOK_STATUS_MAP[status] || BOOK_STATUS_MAP.unavailable;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function TransactionStatusBadge({ status, isOverdue = false }) {
  if (isOverdue && ['borrowed', 'return_requested'].includes(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        Overdue
      </span>
    );
  }
  const meta = TX_STATUS_MAP[status] || {
    label: status,
    cls: 'bg-stone-100 text-stone-700 border-stone-200',
    Icon: Clock,
  };
  const { Icon } = meta;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.cls}`}>
      <Icon className="h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}

export function ReminderBadge({ schedule }) {
  if (!schedule || !schedule.isActiveLoan || schedule.reminderStage === 'none') return null;
  const styles = {
    overdue: 'border-red-200 bg-red-50 text-red-700',
    due_today: 'border-orange-200 bg-orange-50 text-orange-800',
    '1_day_before': 'border-amber-200 bg-amber-50 text-amber-800',
    '3_days_before': 'border-yellow-200 bg-yellow-50 text-yellow-800',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        styles[schedule.reminderStage] || styles['3_days_before']
      }`}
    >
      <AlertTriangle className="h-3 w-3" />
      {schedule.reminderLabel}
    </span>
  );
}
