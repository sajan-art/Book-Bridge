import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  MapPin,
  Filter,
  BookOpen,
  ShieldCheck,
  QrCode,
  RotateCcw,
  Sparkles,
  ArrowRight,
  BookPlus,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { BookCard } from '../components/BookCard.jsx';
import { BookFormModal } from '../components/BookFormModal.jsx';

export function ExplorePage() {
  const { user, showToast } = useAuth();
  const [books, setBooks] = useState([]);
  const [facets, setFacets] = useState({ categories: [], locations: [] });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [location, setLocation] = useState('All');
  const [status, setStatus] = useState('All');
  const [showListModal, setShowListModal] = useState(false);

  const loadBooks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category !== 'All') params.set('category', category);
      if (location !== 'All') params.set('location', location);
      if (status !== 'All') params.set('status', status);
      const data = await apiRequest(`/books?${params.toString()}`);
      setBooks(data.books || []);
      setFacets(data.facets || { categories: [], locations: [] });
    } catch (err) {
      showToast(err.message || 'Failed to load books.', 'error');
    } finally {
      setLoading(false);
    }
  }, [q, category, location, status, showToast]);

  useEffect(() => {
    const t = setTimeout(loadBooks, 180);
    return () => clearTimeout(t);
  }, [loadBooks]);

  return (
    <div className="space-y-8 pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-forest px-6 py-10 text-white shadow-soft sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-forest-500/30 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-emerald-300/15 blur-2xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-forest-100 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" /> Genesis Labs · Live Borrowing Demo
            </span>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              Share books locally. Verify every handover with trust.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-forest-100/90 sm:text-base">
              Borrow programming and university books from peers in Tansen, Palpa and beyond —
              powered by atomic reservations, short-lived QR/OTP handovers, and transparent
              return verification.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowListModal(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-forest transition hover:bg-cream"
                  >
                    <BookPlus className="h-4 w-4" /> List a Book
                  </button>
                  <Link
                    to={user.role === 'owner' ? '/owner' : '/borrower'}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
                  >
                    Go to Dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-forest transition hover:bg-cream"
                  >
                    Try Demo Accounts <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a
                    href="#explore"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
                  >
                    Browse Books
                  </a>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            {[
              {
                Icon: ShieldCheck,
                title: 'Atomic Reservations',
                desc: 'One active reservation per book — zero double-booking races.',
              },
              {
                Icon: QrCode,
                title: 'Hashed QR / OTP Handover',
                desc: 'Single-use 15-minute codes hashed with HMAC-SHA256.',
              },
              {
                Icon: RotateCcw,
                title: 'Verified Return Release',
                desc: 'Owner confirms physical receipt before a book becomes Available.',
              },
            ].map(({ Icon, title, desc }) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-forest-100">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{title}</h3>
                  <p className="text-xs leading-snug text-forest-100/80">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Search & Filters */}
      <section id="explore" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">Explore Books</h2>
            <p className="text-sm text-ink-muted">
              Discover available programming, CS, and academic books ready to borrow.
            </p>
          </div>
          <span className="text-xs font-semibold text-ink-subtle">
            {books.length} book{books.length === 1 ? '' : 's'} found
          </span>
        </div>

        <div className="bb-card p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_0.9fr]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title, author, topic, or location..."
                className="bb-input h-11 pl-10"
              />
            </div>

            <div className="relative">
              <Filter className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="bb-input h-11 pl-10 whitespace-nowrap"
                aria-label="Filter by category"
              >
                <option value="All">All Categories</option>
                {facets.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="bb-input h-11 pl-10 whitespace-nowrap"
                aria-label="Filter by location"
              >
                <option value="All">All Locations</option>
                {facets.locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="bb-input h-11 whitespace-nowrap"
              aria-label="Filter by availability"
            >
              <option value="All">All Statuses</option>
              <option value="available">Available</option>
              <option value="reserved">Reserved</option>
              <option value="borrowed">Borrowed</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="bb-card h-80 animate-pulse bg-white/70" />
            ))}
          </div>
        ) : books.length === 0 ? (
          <div className="bb-card flex flex-col items-center justify-center p-12 text-center">
            <BookOpen className="h-10 w-10 text-ink-subtle" />
            <h3 className="mt-3 font-display text-lg font-bold text-ink">No matching books</h3>
            <p className="mt-1 text-sm text-ink-muted">
              Try clearing your filters or list a new book for the community.
            </p>
            <button
              type="button"
              onClick={() => {
                setQ('');
                setCategory('All');
                setLocation('All');
                setStatus('All');
              }}
              className="bb-btn-secondary mt-4 text-xs"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {books.map((book) => (
              <BookCard key={book._id} book={book} />
            ))}
          </div>
        )}
      </section>

      {showListModal && (
        <BookFormModal
          onClose={() => setShowListModal(false)}
          onSaved={() => {
            setShowListModal(false);
            showToast('Book listed and now discoverable on Explore Books!', 'success');
            loadBooks();
          }}
        />
      )}
    </div>
  );
}
