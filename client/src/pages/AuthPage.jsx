import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, LogIn, UserPlus, Sparkles, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';

const DEMO_CREDS_HINTS = {
  'owner@bookbridge.demo': {
    label: 'Account A · Book Owner',
    password: 'DemoOwner123!',
    dest: '/owner',
    badge: 'List & Approve Books',
  },
  'student@bookbridge.demo': {
    label: 'Account B · Borrower',
    password: 'DemoStudent123!',
    dest: '/borrower',
    badge: 'Discover & Borrow Books',
  },
};

export function AuthPage() {
  const { user, login, register, showToast } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [demoAccounts, setDemoAccounts] = useState([]);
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
      navigate(user.role === 'owner' ? '/owner' : '/borrower', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    apiRequest('/auth/demo-accounts')
      .then((d) => setDemoAccounts(d.accounts || []))
      .catch(() => setDemoAccounts([]));
  }, []);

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
      navigate(from || (signedIn.role === 'owner' ? '/owner' : '/borrower'));
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (email) => {
    const hint = DEMO_CREDS_HINTS[email];
    if (!hint) return;
    setBusy(true);
    setError('');
    try {
      const signedIn = await login(email, hint.password);
      showToast(`Signed in as ${signedIn.name}`, 'success');
      navigate(location.state?.from || hint.dest);
    } catch (err) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl py-6 pb-16">
      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Main Auth Card */}
        <div className="bb-card p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-forest text-white">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="text-xs text-ink-muted">
                Book Bridge by Genesis Labs · Peer-to-peer book sharing
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 rounded-xl border border-cream-border bg-cream/60 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login' ? 'bg-forest text-white shadow-sm' : 'text-ink-muted hover:text-ink'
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
                mode === 'register' ? 'bg-forest text-white shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Register
            </button>
          </div>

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
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="bb-label">Primary Role</label>
                    <select
                      className="bb-input"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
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
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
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
                onChange={(e) => setForm({ ...form, email: e.target.value })}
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
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <button type="submit" disabled={busy} className="bb-btn-primary w-full py-3">
              {mode === 'login' ? (
                <>
                  <LogIn className="h-4 w-4" /> {busy ? 'Signing in...' : 'Sign In'}
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" /> {busy ? 'Creating Account...' : 'Create Account'}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Demo Accounts Card */}
        <div className="bb-card flex flex-col justify-between bg-forest-50/50 p-6 sm:p-7 space-y-5">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-forest/10 px-3 py-1 text-xs font-bold text-forest">
              <Sparkles className="h-3.5 w-3.5" /> Live Hackathon Demo Access
            </div>
            <h2 className="font-display text-xl font-bold text-ink">
              Test Both Users Instantly
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Open Book Bridge in two separate browser windows (or an incognito tab) to run the
              real Owner ↔ Borrower workflow end-to-end against MongoDB.
            </p>

            <div className="space-y-3">
              {(demoAccounts.length > 0
                ? demoAccounts
                : [
                    {
                      name: 'Demo Book Owner',
                      email: 'owner@bookbridge.demo',
                      role: 'owner',
                      location: 'Tansen, Palpa',
                    },
                    {
                      name: 'Demo Student',
                      email: 'student@bookbridge.demo',
                      role: 'borrower',
                      location: 'Tansen, Palpa',
                    },
                  ]
              ).map((acc) => {
                const hint = DEMO_CREDS_HINTS[acc.email];
                return (
                  <div
                    key={acc.email}
                    className="rounded-2xl border border-cream-border bg-white p-4 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-forest">
                          {hint?.label || acc.role}
                        </p>
                        <p className="text-sm font-bold text-ink">{acc.name}</p>
                        <p className="text-xs text-ink-muted">{acc.location}</p>
                      </div>
                      <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                        {hint?.badge || acc.role}
                      </span>
                    </div>
                    <div className="rounded-lg bg-cream/60 px-2.5 py-1.5 font-mono text-[11px] text-ink-muted">
                      <div>Email: {acc.email}</div>
                      {hint && <div>Pass: {hint.password}</div>}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => quickDemoLogin(acc.email)}
                      className="bb-btn-primary w-full py-2 text-xs"
                    >
                      Sign In as {acc.name}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-forest/15 bg-white/80 p-3 text-[11px] text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
            <span>
              Demo credentials are strictly for local development and hackathon evaluation. Real
              passwords are stored as salted bcrypt hashes.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
