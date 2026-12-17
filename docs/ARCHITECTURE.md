# AssembleOS architecture

AssembleOS is deliberately boring infrastructure: one Node.js process, zero
runtime dependencies, one JSON data file. A community club should be able to
run it on the smallest VPS, back it up by copying one file, and read the whole
codebase in an afternoon.

## Layers

```
Browser PWA (public/) ──REST + SSE──> src/server.mjs ──> src/domain.mjs (pure logic)
                                            │                    ▲
                                            ├──> src/auth.mjs    │ unit tests
                                            └──> src/store.mjs ──┘
CLI (src/cli.mjs) ───────REST──────────> same API
```

- **`src/domain.mjs`** — pure, deterministic business logic: validation,
  slug allocation, ticket availability, registration decisions, waitlist
  promotion planning, check-in codes (HMAC), search, recurrence expansion,
  agenda conflict detection, iCalendar/CSV export, analytics aggregation,
  permission checks. No I/O, fully unit-tested.
- **`src/auth.mjs`** — scrypt password hashing, bearer session tokens and
  API tokens (only SHA-256 hashes are stored), ID generation.
- **`src/store.mjs`** — JSON-file persistence with atomic write-then-rename,
  plus first-boot seed data (admin/organizer/attendee demo accounts, venues,
  six published events).
- **`src/server.mjs`** — `node:http` server: REST routing, auth guards,
  rate limiting on auth endpoints, security headers, static PWA serving with
  SPA fallback, and Server-Sent Events (`/api/stream`) so open pages refresh
  when registrations or events change.
- **`public/`** — dependency-free PWA (vanilla JS/CSS): discover/search,
  event detail with ticket tiers and registration, my tickets with check-in
  codes, organizer tools (attendees, check-in, analytics, tiers, agenda,
  announcements, series cloning), admin overview, notifications, dark mode,
  offline app shell via service worker. On static hosting with no API, the
  same UI runs against an in-browser demo dataset (that is how the GitHub
  Pages demo works).
- **`src/cli.mjs`** — terminal client over the same REST API.

## Data model

Collections in the single JSON file: `users`, `sessions`, `events`, `venues`,
`ticketTiers`, `registrations`, `agenda`, `announcements`, `favorites`,
`feedback`, `notifications`, `audit`, `apiTokens`.

Key invariants, enforced in the domain layer:

1. A registration is `confirmed` only if **both** its ticket tier and the
   whole-event capacity have a free seat; otherwise it is `waitlisted`.
2. The waitlist is a strict FIFO queue per event. When a seat frees
   (cancellation, capacity increase, new tier), `planPromotions` promotes
   the earliest entries whose tier still has room — nobody jumps the queue,
   and a full tier never blocks a later attendee on an open tier.
3. One active registration per email per event.
4. Check-in codes are 8-character HMACs of the registration ID under the
   server secret: unguessable, verifiable offline by the server, and safe to
   print on a ticket. Check-in is idempotent.
5. Draft events are invisible to everyone except their organizer and admins.

## Auth and roles

- Passwords: scrypt (N=16384) with per-user salt.
- Sessions: random 256-bit bearer tokens, 7-day expiry, stored hashed.
- API tokens: `aos_…` tokens for scripts/CLI, stored hashed, revocable,
  shown exactly once at creation.
- Roles: `attendee` → auto-upgraded to `organizer` on first event creation;
  `admin` manages users and sees the audit log. Event management rights come
  from ownership or admin role, checked on every mutating route.

## Scaling notes (honest limits)

The JSON store is the right size for clubs, meetups, and campus communities
(thousands of registrations). It is **not** a stadium ticketing system:
writes are serialized through one process, and there is no payment processing
(ticket prices are recorded for reporting; collect money however your
community already does — cash, bank transfer, mobile money). The domain layer
is storage-agnostic, so swapping `store.mjs` for SQLite/Postgres later does
not touch business logic.

## Configuration

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | HTTP port |
| `ASSEMBLEOS_DATA` | `data/assembleos.json` | Data file path |
| `ASSEMBLEOS_SECRET` | `assembleos-dev-secret` | HMAC secret for check-in codes — **set this in production** |
| `ASSEMBLEOS_ADMIN_PASSWORD` | `assemble-admin` | Seeded admin password on first boot |
