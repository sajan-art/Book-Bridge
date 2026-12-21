import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Circle, Clock } from 'lucide-react';
import { formatDate } from '../lib/format.js';

export function TransactionTimeline({ steps = [], auditLog = [], compact = false }) {
  const [showLog, setShowLog] = useState(false);

  return (
    <div className="space-y-4">
      <div className={compact ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-4' : 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'}>
        {steps.map((s) => {
          const done = s.state === 'completed';
          const current = s.state === 'current';
          return (
            <div
              key={s.key}
              className={`relative rounded-xl border p-3 transition-all ${
                done
                  ? 'border-forest/25 bg-forest-50/70'
                  : current
                  ? 'border-amber-300 bg-amber-50/70 shadow-sm'
                  : 'border-cream-border/80 bg-cream/30'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done
                      ? 'bg-forest text-white'
                      : current
                      ? 'bg-amber-500 text-white'
                      : 'bg-cream-dark text-ink-subtle'
                  }`}
                >
                  {done ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : current ? (
                    <Clock className="h-3.5 w-3.5" />
                  ) : (
                    <Circle className="h-2.5 w-2.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Step {s.step}
                  </p>
                  <p className={`text-xs font-semibold leading-snug ${done || current ? 'text-ink' : 'text-ink-muted'}`}>
                    {s.label}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {s.timestamp ? formatDate(s.timestamp, true) : done ? 'Completed' : 'Pending'}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {auditLog.length > 0 && (
        <div className="border-t border-cream-border/70 pt-3">
          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:text-forest-600"
          >
            {showLog ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showLog ? 'Hide' : 'View'} full audit history ({auditLog.length} events)
          </button>
          {showLog && (
            <ul className="mt-3 space-y-2 border-l-2 border-forest/20 pl-4">
              {auditLog.map((entry, idx) => (
                <li key={`${entry.event}-${idx}`} className="text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{entry.label}</span>
                    <span className="rounded bg-cream-dark px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                      {entry.actorRole}
                    </span>
                    <span className="text-ink-subtle">{formatDate(entry.timestamp, true)}</span>
                  </div>
                  {entry.note && <p className="mt-0.5 text-ink-muted">{entry.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
