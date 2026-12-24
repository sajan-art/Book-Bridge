
import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Clock, Shield, BookOpen, ArrowRight } from 'lucide-react';
import { BookStatusBadge } from './StatusBadge.jsx';
import { formatCurrency } from '../lib/format.js';
import { getMediaUrl } from '../lib/api.js';

export function BookCard({ book, footerActions = null }) {
  return (
    <article className="bb-card group flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-soft">
      <Link to={`/books/${book._id}`} className="relative block aspect-[4/5] overflow-hidden bg-forest-900">
        {book.coverImageUrl ? (
          <img
            src={getMediaUrl(book.coverImageUrl)}
            alt={book.title}
            className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-forest to-forest-900 p-6 text-center text-white">
            <BookOpen className="h-10 w-10 text-forest-200" />
            <p className="mt-3 font-display text-lg font-semibold leading-tight line-clamp-2">
              {book.title}
            </p>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-forest-50 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
            {book.category}
          </span>
          <BookStatusBadge status={book.status} />
        </div>

        <div className="flex-1">
          <Link to={`/books/${book._id}`}>
            <h3 className="font-display text-lg font-bold leading-snug text-ink transition group-hover:text-forest line-clamp-2">
              {book.title}
            </h3>
          </Link>
          <p className="mt-0.5 text-sm font-medium text-ink-muted">{book.author}</p>

          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-forest-500" />
              {book.location}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-forest-500" />
              Up to {book.maxBorrowDuration}d
            </span>
            <span className="inline-flex items-center gap-1">
              <Shield className="h-3.5 w-3.5 text-forest-500" />
              {formatCurrency(book.securityDeposit)}
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-cream-border/70 pt-3">
          <span className="text-xs font-medium text-ink-subtle">
            {book.owner?.name || 'Book Owner'} · {book.condition}
          </span>
          {footerActions || (
            <Link
              to={`/books/${book._id}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-forest hover:text-forest-600"
            >
              Details <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
