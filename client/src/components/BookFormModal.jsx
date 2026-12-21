import React, { useState } from 'react';
import { X, Upload, BookPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { BOOK_CATEGORIES, BOOK_CONDITIONS } from '../lib/format.js';

export function BookFormModal({ onClose, onSaved, initialBook = null }) {
  const isEdit = Boolean(initialBook);
  const [form, setForm] = useState({
    title: initialBook?.title || '',
    author: initialBook?.author || '',
    category: initialBook?.category || 'Programming',
    description: initialBook?.description || '',
    condition: initialBook?.condition || 'Like New',
    location: initialBook?.location || 'Tansen, Palpa',
    maxBorrowDuration: String(initialBook?.maxBorrowDuration || 15),
    securityDeposit: String(initialBook?.securityDeposit ?? 0),
    coverImageUrl: initialBook?.coverImageUrl || '',
  });
  const [coverFile, setCoverFile] = useState(null);
  const [preview, setPreview] = useState(initialBook?.coverImageUrl || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCoverFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (k === 'coverImageUrl' && coverFile) return;
        fd.append(k, v);
      });
      if (coverFile) {
        fd.append('coverImage', coverFile);
      }

      const data = await apiRequest(isEdit ? `/books/${initialBook._id}` : '/books', {
        method: isEdit ? 'PATCH' : 'POST',
        body: fd,
        isFormData: true,
      });
      onSaved(data.book);
    } catch (err) {
      setError(err.message || 'Could not save book listing.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-cream-border bg-white shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-cream-border bg-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-50 text-forest">
              <BookPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-ink">
                {isEdit ? 'Edit Book Listing' : 'List a Book for Sharing'}
              </h2>
              <p className="text-xs text-ink-muted">
                Saved directly to MongoDB with initial status Available.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-ink-muted hover:bg-cream hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="bb-label">Book Title *</label>
              <input
                required
                className="bb-input"
                placeholder="e.g. You Don't Know JS Yet"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <label className="bb-label">Author *</label>
              <input
                required
                className="bb-input"
                placeholder="e.g. Kyle Simpson"
                value={form.author}
                onChange={(e) => setForm({ ...form, author: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="bb-label">Category *</label>
              <select
                className="bb-input"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {BOOK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="bb-label">Condition *</label>
              <select
                className="bb-input"
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}
              >
                {BOOK_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="bb-label">Location *</label>
              <input
                required
                className="bb-input"
                placeholder="Tansen, Palpa"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="bb-label">Borrowing Duration *</label>
              <div className="grid grid-cols-2 gap-2">
                {['15', '30'].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setForm({ ...form, maxBorrowDuration: days })}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                      form.maxBorrowDuration === days
                        ? 'border-forest bg-forest text-white'
                        : 'border-cream-border bg-cream/40 text-ink hover:border-forest/40'
                    }`}
                  >
                    {days} Days {days === '30' ? '(or 15)' : 'only'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="bb-label">Refundable Security Deposit (Rs.)</label>
              <input
                type="number"
                min="0"
                step="50"
                className="bb-input"
                placeholder="0 for free borrowing"
                value={form.securityDeposit}
                onChange={(e) => setForm({ ...form, securityDeposit: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="bb-label">Description *</label>
            <textarea
              required
              rows={3}
              minLength={10}
              className="bb-input"
              placeholder="Describe the book edition, topics covered, and ideal borrower..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div>
            <label className="bb-label">Cover Image (optional upload)</label>
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-cream-border bg-cream/40 p-4">
              {preview ? (
                <img
                  src={preview}
                  alt="Cover preview"
                  className="h-24 w-20 rounded-lg border border-cream-border object-cover"
                />
              ) : (
                <div className="flex h-24 w-20 items-center justify-center rounded-lg border border-cream-border bg-white text-ink-subtle">
                  <Upload className="h-6 w-6" />
                </div>
              )}
              <div className="flex-1 space-y-2">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFile}
                  className="block w-full text-xs text-ink-muted file:mr-3 file:rounded-lg file:border-0 file:bg-forest-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-forest hover:file:bg-forest-100"
                />
                <p className="text-[11px] text-ink-subtle">
                  JPG, PNG, WebP, or GIF up to 5 MB.
                </p>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-cream-border pt-4">
            <button type="button" onClick={onClose} className="bb-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="bb-btn-primary">
              {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Publish Book'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
