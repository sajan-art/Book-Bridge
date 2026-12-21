import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { TransactionCard } from '../components/TransactionCard.jsx';

export function TransactionDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [tx, setTx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/transactions/${id}`);
      setTx(data.transaction);
    } catch (err) {
      setError(err.message || 'Unable to load transaction.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, user?._id]);

  if (loading) return <div className="bb-card h-80 animate-pulse bg-white/70" />;

  if (error || !tx) {
    return (
      <div className="bb-card p-10 text-center space-y-3">
        <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
        <h2 className="font-display text-xl font-bold text-ink">Access Restricted</h2>
        <p className="text-sm text-ink-muted">{error || 'Transaction not found.'}</p>
        <Link to="/" className="bb-btn-secondary inline-flex">
          Back to Explore Books
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-16">
      <Link
        to={tx.viewerRole === 'owner' ? '/owner' : '/borrower'}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-forest"
      >
        <ArrowLeft className="h-4 w-4" /> Back to{' '}
        {tx.viewerRole === 'owner' ? 'Owner Dashboard' : 'Borrower Dashboard'}
      </Link>

      <TransactionCard
        transaction={tx}
        role={tx.viewerRole}
        onUpdated={load}
        defaultExpanded
      />
    </div>
  );
}
