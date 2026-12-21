# BorrowTransaction Schema, State Machine & Secure OTP/QR Flow

This document defines the authoritative backend design for **Book Bridge**'s end-to-end book borrowing and returning lifecycle.

---

## 1. Design Principles

1. **Server is the single source of truth** — Frontend never dictates transaction status, borrowing start date, expected return date, overdue status, or book availability.
2. **Atomic single-book lock** — `Book.status` + `Book.activeTransactionId` combined with a MongoDB **unique partial index** on `BorrowTransaction` prevents overlapping active reservations even under concurrent requests.
3. **Zero plaintext secrets in MongoDB or public APIs** — 6-digit OTPs and 256-bit QR secrets are hashed with domain-separated `HMAC-SHA256` bound to `(transactionId, purpose, tokenId)`.
4. **Strict single use & short expiry** — Challenges expire after 15 minutes (`VERIFICATION_TTL_MINUTES`), lock after 5 failed attempts, and atomically transition `usedAt: null → now` while clearing both hashes.
5. **Participant-only authorization** — Every mutation checks authenticated user ID against `tx.owner` or `tx.borrower`. Third parties receive `403 Forbidden`.
6. **Honest verification delivery** — No SMS delivery is claimed unless an SMS provider is explicitly configured; in demo/development mode the issuer sees a clear in-app verification card (`deliveryChannel: "in_app_demo"`, `smsConfigured: false`).

---

## 2. `BorrowTransaction` Mongoose Schema

```js
{
  book: ObjectId (ref: 'Book', required, indexed),
  owner: ObjectId (ref: 'User', required, indexed),
  borrower: ObjectId (ref: 'User', required, indexed),

  requestedDurationDays: Number (enum: [15, 30], required),
  requestMessage: String (trim, max: 500, default: ''),
  rejectionReason: String (trim, max: 500, default: ''),
  securityDepositAmount: Number (min: 0, default: 0), // snapshot from Book at request time

  // Authoritative server timestamps (UTC)
  requestDate: Date (required, default: Date.now),
  approvalDate: Date | null,
  readyForPickupDate: Date | null,
  borrowingStartDate: Date | null,
  expectedReturnDate: Date | null,    // borrowingStartDate + requestedDurationDays * 86400000
  returnRequestedDate: Date | null,
  actualReturnDate: Date | null,
  completedDate: Date | null,
  rejectedDate: Date | null,
  cancelledDate: Date | null,

  // Workflow status
  status: String (enum: [
    'pending_approval',
    'approved',
    'ready_for_pickup',
    'borrowed',
    'return_requested',
    'returned',
    'rejected',
    'cancelled'
  ], required, default: 'pending_approval'),

  // Separate verification subdocuments (same schema, distinct purpose binding)
  handoverVerification: VerificationChallenge,
  returnVerification: VerificationChallenge,

  // Immutable chronological audit trail
  timeline: [{
    event: String,
    label: String,
    actor: ObjectId (ref: 'User'),
    actorRole: 'owner' | 'borrower' | 'system',
    timestamp: Date,
    note: String
  }],

  // Optimistic concurrency counter
  version: Number (default: 0),

  createdAt: Date,
  updatedAt: Date
}
```

### `VerificationChallenge` Subdocument (`_id: false`)

```js
{
  tokenId: String | null (select: false),        // 128-bit random hex challenge ID
  otpHash: String | null (select: false),        // HMAC-SHA256(secret, "v1|txId|purpose|tokenId|otp")
  qrTokenHash: String | null (select: false),    // HMAC-SHA256(secret, "v1|txId|purpose|tokenId|qrSecret")
  issuedAt: Date | null,
  expiresAt: Date | null,                        // issuedAt + 15 minutes
  issuedBy: ObjectId (ref: 'User') | null,
  verified: Boolean (default: false),
  verifiedAt: Date | null,
  verifiedBy: ObjectId (ref: 'User') | null,
  verifiedMethod: 'otp' | 'qr' | null,
  usedAt: Date | null,                           // single-use lock timestamp
  failedAttempts: Number (default: 0),
  maxAttempts: Number (default: 5),
  lockedUntil: Date | null,
  nonce: Number (default: 0)                     // incremented on every (re)issue
}
```

### MongoDB Indexes (Concurrency & Integrity Invariants)

1. **Duplicate active request prevention (same borrower + same book):**
   ```js
   { book: 1, borrower: 1 }
   unique: true
   partialFilterExpression: {
     status: { $in: ['pending_approval', 'approved', 'ready_for_pickup', 'borrowed', 'return_requested'] }
   }
   ```
2. **Single active reservation/borrowing per book across ALL users:**
   ```js
   { book: 1 }
   unique: true
   partialFilterExpression: {
     status: { $in: ['approved', 'ready_for_pickup', 'borrowed', 'return_requested'] }
   }
   ```
3. **Dashboard & reminder query indexes:**
   - `{ owner: 1, status: 1, createdAt: -1 }`
   - `{ borrower: 1, status: 1, createdAt: -1 }`
   - `{ status: 1, expectedReturnDate: 1 }`

> **Why is `overdue` NOT stored in `status`?**
> Storing `overdue` causes drift when clocks advance. Instead, the backend computes `isOverdue`, `daysRemaining`, `daysOverdue`, and `reminderStage` (`none` | `3_days_before` | `1_day_before` | `due_today` | `overdue`) from `expectedReturnDate` on every read and creates deduplicated reminder notifications (`dedupeKey` unique sparse index).

---

## 3. Status State Machine

```mermaid
stateDiagram-v2
    [*] --> pending_approval : POST /transactions (borrower != owner)
    pending_approval --> approved : POST /approve (owner; atomic book lock)
    pending_approval --> rejected : POST /reject (owner)
    pending_approval --> cancelled : POST /cancel (borrower)

    approved --> ready_for_pickup : POST /handover/issue (owner; generates OTP/QR)
    approved --> cancelled : POST /cancel (owner or borrower; releases book)

    ready_for_pickup --> ready_for_pickup : POST /handover/issue (owner; rotates challenge)
    ready_for_pickup --> borrowed : POST /handover/verify (borrower; valid OTP/QR)
    ready_for_pickup --> cancelled : POST /cancel (owner or borrower; releases book)

    borrowed --> return_requested : POST /return/request (borrower; issues return OTP/QR)

    return_requested --> return_requested : POST /return/issue (borrower; rotates challenge)
    return_requested --> returned : POST /return/verify (owner + confirmReceipt; releases book)

    rejected --> [*]
    cancelled --> [*]
    returned --> [*]
```

### Allowed Transitions & Side Effects

| From | To | Actor | Book State Transition | Verification / Guards |
|---|---|---|---|---|
| *(new)* | `pending_approval` | Authenticated user ≠ `book.owner` | Stays `available` | Book `available`; duration allowed by book; no duplicate active request |
| `pending_approval` | `approved` | `tx.owner` | Atomic `available → reserved` | Unique partial index + `Book.findOneAndUpdate({ status: 'available', activeTransactionId: null })` |
| `pending_approval` | `rejected` | `tx.owner` | Stays `available` (if no other active tx) | Cannot reject non-pending |
| `pending_approval` | `cancelled` | `tx.borrower` | Unchanged | Terminal |
| `approved` | `ready_for_pickup` | `tx.owner` | Stays `reserved` | Issues hashed handover OTP + QR |
| `ready_for_pickup` | `ready_for_pickup` | `tx.owner` | Stays `reserved` | Rotates `tokenId`, resets `failedAttempts`, invalidates prior code |
| `approved` / `ready_for_pickup` | `cancelled` | `tx.owner` or `tx.borrower` | Atomic `reserved → available` | Clears unused verification hashes |
| `ready_for_pickup` | `borrowed` | `tx.borrower` | Atomic `reserved → borrowed` | Valid, unexpired, unused, unlocked handover OTP/QR; sets `borrowingStartDate` & `expectedReturnDate` |
| `borrowed` | `return_requested` | `tx.borrower` | **Stays `borrowed`** | Never frees the book; auto-issues hashed return OTP/QR |
| `return_requested` | `return_requested` | `tx.borrower` | **Stays `borrowed`** | Rotates return `tokenId`, invalidates prior return code |
| `return_requested` | `returned` | `tx.owner` | Atomic `borrowed → available` | `confirmReceipt: true` + valid, unexpired, unused, unlocked return OTP/QR |

---

## 4. Secure OTP / QR Verification Flow

### Dual-Factor Direction of Trust

- **Handover (`purpose = "handover"`):**
  - **Owner** generates & displays the QR/OTP (`POST /handover/issue`).
  - **Borrower** scans QR or enters OTP (`POST /handover/verify`) upon receiving the physical book.
  - Prevents owner from unilaterally declaring a handover complete without borrower participation.
- **Return (`purpose = "return"`):**
  - **Borrower** requests return & displays a **brand-new** QR/OTP (`POST /return/request` or `POST /return/issue`).
  - **Owner** confirms physical receipt AND scans QR or enters OTP (`POST /return/verify`).
  - Prevents borrower from unilaterally releasing the book back to `available`.

### Cryptographic Generation & Storage

```js
otp      = crypto.randomInt(100000, 1000000).toString();     // 6 digits, CSPRNG
qrSecret = crypto.randomBytes(32).toString('base64url');     // 256-bit CSPRNG secret
tokenId  = crypto.randomBytes(16).toString('hex');           // 128-bit challenge ID

computeHash(txId, purpose, tokenId, value) =
  HMAC-SHA256(VERIFICATION_SECRET, `v1|${txId}|${purpose}|${tokenId}|${value}`)
```

- **QR Payload format:**
  `{"v":1,"tx":"<txId>","purpose":"handover|return","tid":"<tokenId>","token":"<qrSecret>"}`
- **Constant-time verification:** `crypto.timingSafeEqual(expectedBuf, providedBuf)`.
- **No plaintext in DB or GET responses:** Plaintext OTP and QR payload are returned **only once** in the issuance HTTP response with `Cache-Control: no-store`. On the frontend, the issuer's active tab optionally caches the challenge in `sessionStorage` so switching views in the same tab keeps it visible during a live demo without ever persisting plaintext on the server.
- **Expiry:** 15 minutes (`VERIFICATION_TTL_MINUTES`), enforced strictly against server UTC clock (`expiresAt > now`).
- **Brute-force protection:** Max 5 wrong attempts per challenge; on the 5th failure, `lockedUntil = now + 15 minutes`. Regenerating creates a new `tokenId` and resets the counter.
- **Single use:** Atomic `findOneAndUpdate` requires `verified: false`, `usedAt: null`, `expiresAt > now`, and matching `tokenId`. Upon success, sets `verified: true`, `usedAt: now`, `otpHash: null`, and `qrTokenHash: null`. Replaying the same OTP/QR returns `409 Conflict` / `400 Bad Request`.
- **Cross-purpose & cross-transaction isolation:** Because `txId`, `purpose`, and `tokenId` are included in the HMAC input, a handover code can never verify a return, and a code from transaction A can never verify transaction B.

---

## 5. Transaction Timeline (8 Milestones)

Every transaction exposes both:
1. **`timelineSteps`**: The canonical 8-step visual progress tracker (with `completed`, `current`, `pending`, and authoritative `timestamp` for each step):
   1. Request Submitted
   2. Owner Approved
   3. Ready for Pickup
   4. Handover Verified
   5. Borrowing Started
   6. Return Requested
   7. Return Verified
   8. Transaction Completed
2. **`timeline`**: Full append-only audit log (including rejections, cancellations, and token rotations).
