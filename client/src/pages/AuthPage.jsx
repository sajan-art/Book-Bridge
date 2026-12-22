
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage() {
  const { user, login, register, showToast } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'both',
    location: 'Tansen, Palpa',
  });

  useEffect(() => {
    if (user) {
      navigate(user.role === 'owner' ? '/owner' : '/borrower', {
        replace: true,
      });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const signedIn =
        mode === 'login'
          ? await login(form.email, form.password)
          : await register(form);

      showToast(`Welcome, ${signedIn.name}!`, 'success');

      const from = location.state?.from;

      navigate(
        from || (signedIn.role === 'owner' ? '/owner' : '/borrower')
      );
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl py-6 pb-16">
      <div className="bb-card p-6 sm:p-8 space-y-6">

        {/* Authentication Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-forest text-white">
            <BookOpen className="h-5 w-5" />
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-ink">
              {mode === 'login'
                ? 'Welcome back'
                : 'Create your account'}
            </h1>

            <p className="text-xs text-ink-muted">
              Book Bridge by Genesis Labs · Peer-to-peer book sharing
            </p>
          </div>
        </div>

        {/* Login / Register Switch */}
        <div className="grid grid-cols-2 rounded-xl border border-cream-border bg-cream/60 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-forest text-white shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Sign In
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'register'
                ? 'bg-forest text-white shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Register
          </button>
        </div>

        {/* Authentication Form */}
        <form onSubmit={handleSubmit} className="space-y-4">

          {mode === 'register' && (
            <>
              <div>
                <label className="bb-label">Full Name</label>

                <input
                  required
                  className="bb-input"
                  placeholder="e.g. Aarav Sharma"
                  value={form.name}
                  onChange={(e) =>
                    setForm({ ...form, name: e.target.value })
                  }
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="bb-label">Primary Role</label>

                  <select
                    className="bb-input"
                    value={form.role}
                    onChange={(e) =>
                      setForm({ ...form, role: e.target.value })
                    }
                  >
                    <option value="both">Owner & Borrower</option>
                    <option value="owner">Book Owner</option>
                    <option value="borrower">Student / Borrower</option>
                  </select>
                </div>

                <div>
                  <label className="bb-label">Location</label>

                  <input
                    required
                    className="bb-input"
                    placeholder="Tansen, Palpa"
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="bb-label">Email Address</label>

            <input
              type="email"
              required
              className="bb-input"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) =>
                setForm({ ...form, email: e.target.value })
              }
            />
          </div>

          <div>
            <label className="bb-label">Password</label>

            <input
              type="password"
              required
              minLength={6}
              className="bb-input"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) =>
                setForm({ ...form, password: e.target.value })
              }
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="bb-btn-primary w-full py-3"
          >
            {mode === 'login' ? (
              <>
                <LogIn className="h-4 w-4" />
                {busy ? 'Signing in...' : 'Sign In'}
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                {busy ? 'Creating Account...' : 'Create Account'}
              </>
            )}
          </button>

        </form>
      </div>
    </div>
  );
}
