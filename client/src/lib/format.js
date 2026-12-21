export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const opts = withTime
    ? { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { month: 'short', day: 'numeric', year: 'numeric' };
  return d.toLocaleDateString('en-US', opts);
}

export function formatRelativeTime(value) {
  if (!value) return '';
  const diffSec = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatCurrency(amount) {
  const n = Number(amount || 0);
  if (!n) return 'No deposit';
  return `Rs. ${n.toLocaleString('en-US')}`;
}

export function getInitials(name = 'U') {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

// Issuer-tab-only session cache so the QR/OTP stays visible during a live demo
// without EVER persisting plaintext tokens on the backend or database.
function challengeCacheKey(txId, purpose) {
  return `bb_challenge:${txId}:${purpose}`;
}

export function saveIssuedChallenge(txId, purpose, challenge) {
  try {
    sessionStorage.setItem(challengeCacheKey(txId, purpose), JSON.stringify(challenge));
  } catch {
    // ignore
  }
}

export function loadIssuedChallenge(txId, purpose) {
  try {
    const raw = sessionStorage.getItem(challengeCacheKey(txId, purpose));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.expiresAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearIssuedChallenge(txId, purpose) {
  try {
    sessionStorage.removeItem(challengeCacheKey(txId, purpose));
  } catch {
    // ignore
  }
}

export const BOOK_CATEGORIES = [
  'Programming',
  'Computer Science',
  'Mathematics',
  'Science',
  'Engineering',
  'Literature',
  'Business',
  'History',
  'Self-Help',
  'Other',
];

export const BOOK_CONDITIONS = ['New', 'Like New', 'Good', 'Fair'];
