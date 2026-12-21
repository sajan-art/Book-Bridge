# Book Bridge — Complete Live Demo (Genesis Labs)

**Book Bridge** is a full-stack peer-to-peer book sharing and borrowing platform designed for hackathon evaluation and live demonstrations. It implements a complete, database-backed borrowing lifecycle between two separate users—from listing a book to QR/OTP-verified handover, due-date tracking, and verified return release.

> **Workspace note:** This repository was scaffolded cleanly as a full-stack monorepo (`server/` + `client/`) using Express, MongoDB/Mongoose, React, Vite, Tailwind CSS, and Lucide icons because the project directory started empty.

---

## Architecture Overview

- **`server/`** — Node.js (ESM) + Express + Mongoose 8 REST API
  - Supports **real MongoDB / Atlas** via `MONGODB_URI`, and automatically falls back to an embedded **`mongodb-memory-server`** instance in development/tests when `MONGODB_URI` is left blank (so judges can run the app with zero external DB setup).
  - Atomic book locks (`Book.status` + `activeTransactionId`) backed by MongoDB **unique partial indexes** guarantee zero overlapping reservations.
  - Cryptographic OTP & QR handover/return challenges hashed with domain-separated `HMAC-SHA256`, 15-minute expiry, 5-attempt lockout, constant-time `timingSafeEqual` checks, and single-use atomic updates.
  - Honest delivery labeling: no SMS delivery is claimed unless `SMS_PROVIDER` is configured.
  - Multer cover image uploads served from `/uploads`, plus custom generated SVG covers for seeded demo books.
- **`client/`** — React 18 + Vite + Tailwind CSS + Lucide icons
  - Forest green (`#1B4332`), warm cream (`#FAF7F0`), white cards, `Fraunces` + `Plus Jakarta Sans` typography.
  - Responsive Explore Books page, Book Details, dedicated **Owner Dashboard** and **Borrower Dashboard**, 8-step visual **Transaction Timeline**, unread notification center, QR code display + camera/paste scanner + OTP verification.
- **`docs/TRANSACTION_DESIGN.md`** — Full `BorrowTransaction` schema, state machine diagram (Mermaid), allowed transitions matrix, and OTP/QR security design.

---

## Safe Development Demo Accounts

Auto-seeded on startup when the database is empty (for local development/demo only):

| Account | Name | Role | Email | Password | Location |
|---|---|---|---|---|---|
| Account A | **Demo Book Owner** | `owner` | `owner@bookbridge.demo` | `DemoOwner123!` | Tansen, Palpa |
| Account B | **Demo Student** | `borrower` | `student@bookbridge.demo` | `DemoStudent123!` | Tansen, Palpa |

Passwords are stored in MongoDB as salted bcrypt hashes.

---

## Quick Start

```bash
# 1. Install dependencies (root workspaces: server + client)
npm install

# 2. (Optional) Configure real MongoDB or custom secrets
cp server/.env.example server/.env

# 3. Start backend API (port 4000) + Vite frontend (port 5173)
npm run dev
```

Open **http://localhost:5173** in your browser.

### Other Scripts

```bash
npm run seed         # Explicitly seed demo accounts & books (idempotent)
npm run test         # Run automated end-to-end, concurrency, and security tests
npm run build        # Build production client bundle (served by server/)
npm run start        # Run backend server (serves API + client/dist if built)
```

---

## Exact Live Demo Script for Judges

Open **two separate browser windows** (e.g., Window A normal, Window B incognito) at `http://localhost:5173`.

1. **Sign in as User A (Book Owner)**
   - In Window A, click **Sign In / Demo** → **Sign In as Demo Book Owner** (`owner@bookbridge.demo`).
   - Optionally click **List a Book** to add a new programming book (or use the seeded **Clean Code** / **The Pragmatic Programmer** books in **Tansen, Palpa**). Verify it appears under **My Listed Books** & **Available Books** with status `Available`.
2. **Discover & Request as User B (Student)**
   - In Window B, click **Sign In / Demo** → **Sign In as Demo Student** (`student@bookbridge.demo`).
   - On **Explore Books**, filter by Category **Programming** and Location **Tansen, Palpa**.
   - Open the book, select **15 Days**, add an optional message, and click **Request to Borrow**.
   - Verify the **Borrower Dashboard** shows the transaction as **Pending Approval**.
3. **Approve as User A**
   - In Window A, check the notification bell (unread count badge) and open **Owner Dashboard → Pending Requests**.
   - Click **Approve & Reserve**. Notice the book transitions to **Reserved** and prevents overlapping reservations.
   - Open **Ready / Approved** and click **Mark Ready for Pickup & Generate QR/OTP**. A real QR code and 6-digit OTP appear with a 15-minute countdown (and an explicit notice that no SMS provider is configured).
4. **Verify Handover as User B**
   - In Window B, refresh **Borrower Dashboard → Approved Requests** (notification badge updates automatically).
   - Enter the 6-digit OTP or paste the copied QR payload (or scan via camera where supported) and click **Verify Handover & Start Borrowing**.
   - Status immediately transitions to **Borrowed**, borrowing start date & expected return date (15 days later) are recorded by the backend, and the timeline advances through steps 1–5.
5. **Request Return as User B**
   - Click **Request Return** on the active loan. Status becomes **Return Requested** and a brand-new return QR & 6-digit OTP appear. Notice the book **remains `Borrowed`** (not released yet!).
6. **Confirm Return as User A**
   - In Window A, open **Owner Dashboard → Return Requests**.
   - Enter the borrower's new return OTP (or QR payload), check **I confirm that I have physically received and inspected the book**, and click **Confirm Physical Receipt & Complete Return**.
   - Status becomes **Returned**, all 8 timeline steps show completed timestamps, and the book is **Available** again on Explore Books!

---

## Key API Endpoints

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a new account |
| `POST` | `/api/auth/login` | Public | Sign in and receive JWT |
| `GET` | `/api/auth/me` | Bearer | Current user profile |
| `GET` | `/api/auth/demo-accounts` | Public | Safe public demo account metadata |
| `GET` | `/api/books` | Optional | Search & filter books (`q`, `category`, `location`, `status`) |
| `GET` | `/api/books/:id` | Optional | Book details + caller borrow eligibility |
| `POST` | `/api/books` | Bearer | Create listing (JSON or multipart cover upload) |
| `PATCH` | `/api/books/:id` | Owner | Update book listing |
| `POST` | `/api/transactions` | Borrower | Create borrowing request |
| `GET` | `/api/transactions/dashboard` | Bearer | Structured Owner & Borrower dashboard data |
| `GET` | `/api/transactions/:id` | Participant | Transaction detail (no secrets/hashes exposed) |
| `POST` | `/api/transactions/:id/approve` | Owner | Atomically lock book & approve request |
| `POST` | `/api/transactions/:id/reject` | Owner | Reject pending request |
| `POST` | `/api/transactions/:id/cancel` | Participant | Cancel before handover (releases lock if reserved) |
| `POST` | `/api/transactions/:id/handover/issue` | Owner | Transition to `ready_for_pickup` & issue hashed OTP/QR |
| `POST` | `/api/transactions/:id/handover/verify` | Borrower | Single-use handover verification → `borrowed` |
| `POST` | `/api/transactions/:id/return/request` | Borrower | Transition to `return_requested` & issue return OTP/QR |
| `POST` | `/api/transactions/:id/return/issue` | Borrower | Rotate return OTP/QR |
| `POST` | `/api/transactions/:id/return/verify` | Owner | Confirm physical receipt + verify → `returned`, free book |
| `GET` | `/api/notifications` | Bearer | Notifications (syncs due/overdue reminders) + unread count |
| `PATCH` | `/api/notifications/:id/read` | Recipient | Mark notification read |
| `POST` | `/api/notifications/read-all` | Bearer | Mark all notifications read |
