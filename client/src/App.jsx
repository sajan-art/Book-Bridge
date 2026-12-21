
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { Navbar } from './components/Navbar.jsx';
import { ExplorePage } from './pages/ExplorePage.jsx';
import { BookDetailPage } from './pages/BookDetailPage.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage.jsx';
import { BorrowerDashboardPage } from './pages/BorrowerDashboardPage.jsx';
import { TransactionDetailPage } from './pages/TransactionDetailPage.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="bb-card h-64 animate-pulse bg-white/70" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  return children;
}

function ToastBanner() {
  const { toast, clearToast } = useAuth();

  if (!toast) return null;

  const styles = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    error: 'border-red-200 bg-red-50 text-red-900',
    info: 'border-forest/20 bg-white text-ink',
  };

  const Icon =
    toast.type === 'error'
      ? AlertCircle
      : toast.type === 'info'
        ? Info
        : CheckCircle2;

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm">
      <div
        className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-soft ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="flex-1">{toast.message}</span>

        <button
          type="button"
          onClick={clearToast}
          className="opacity-60 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function AppShell() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 sm:px-6 lg:px-8">
        <Routes>
          <Route path="/" element={<ExplorePage />} />

          <Route path="/books/:id" element={<BookDetailPage />} />

          <Route path="/auth" element={<AuthPage />} />

          <Route
            path="/owner"
            element={
              <ProtectedRoute>
                <OwnerDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/borrower"
            element={
              <ProtectedRoute>
                <BorrowerDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/transactions/:id"
            element={
              <ProtectedRoute>
                <TransactionDetailPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="border-t border-cream-border/70 bg-cream/80 py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-ink-subtle sm:px-6 lg:px-8">
          <span className="font-semibold text-ink-muted">
            Book Bridge · Built by Genesis Labs
          </span>

          <span>
            MongoDB-backed atomic reservations · Hashed single-use QR/OTP verification · Tansen, Palpa
          </span>
        </div>
      </footer>

      <ToastBanner />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter basename="/Book-Bridge">
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}
