<p align="center">
  <img src="assets/banner.png" alt="AssembleOS — self-hosted community event OS" width="100%">
</p>

<p align="center">
  <a href="https://github.com/rafixbo/assembleos/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/rafixbo/assembleos/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://rafixbo.github.io/assembleos/"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-brightgreen"></a>
  <img alt="Node.js >= 20" src="https://img.shields.io/badge/node-%3E%3D20-339933">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-blue">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-purple"></a>
</p>

# AssembleOS

**Your community, your events, your server.**

AssembleOS is a self-hosted community event platform: events, ticket tiers,
RSVPs, a fair FIFO waitlist with automatic promotion, door check-in codes,
agendas with conflict detection, announcements, feedback, and organizer
analytics — in **one zero-dependency Node.js app** with a single JSON data
file you can back up by copying it.

No per-ticket fees. No organizer subscription. No attendee data rented back
to you. Built for meetups, clubs, campus societies, workshops, hack nights,
repair cafes, and study bootcamps.

**Live demo:** https://rafixbo.github.io/assembleos/ (static demo data — every
screen works; self-host for the real thing)

<p align="center">
  <img src="assets/screenshot-discover.png" alt="AssembleOS discover page with event cards" width="100%">
</p>

## Feature grid

| Area | What you get |
| --- | --- |
| Events | Create/edit/publish/draft/cancel, categories, tags, venues or online URL, cover colors, search + filters + sorting, favorites |
| Tickets | Multiple tiers per event, free or priced (recorded for reporting), per-tier quantity, sale windows, sold-out states |
| RSVP | Guest or account registration, one active registration per email, capacity-aware confirmation |
| Waitlist | Strict FIFO queue, automatic promotion on cancellation/capacity change, position display, notifications |
| Check-in | 8-character HMAC check-in codes on every ticket, idempotent door check-in (web + CLI) |
| Agenda | Sessions with speaker/room/track, automatic room & speaker conflict warnings |
| Announcements | Organizer posts notify every active registrant in-app |
| Feedback | 1–5 star ratings with comments and averages |
| Analytics | Fill rate, check-in rate, waitlist size, ticket value, per-tier sales, registrations per day |
| Exports | Attendee CSV, iCalendar (.ics) per event |
| Recurring | Clone an event weekly/biweekly/monthly with its tiers |
| Accounts | scrypt passwords, bearer sessions, revocable API tokens, attendee/organizer/admin roles, audit log |
| Realtime | Server-Sent Events refresh open pages when events/registrations change |
| PWA | Installable, offline app shell, dark mode, responsive |
| CLI | `health`, `events`, `event`, `register`, `checkin`, `stats` over the REST API |
| Ops | Docker image (GHCR), one-file backup, seeded demo data, health endpoint |

## Quick start

Requires Node.js 20+. There is nothing to install.

```bash
git clone https://github.com/rafixbo/assembleos.git
cd assembleos
npm start
# open http://localhost:4173
```

Seeded demo accounts (set `ASSEMBLEOS_ADMIN_PASSWORD` before first boot for a
real deployment, and set `ASSEMBLEOS_SECRET` to a long random value):

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@assembleos.local` | `assemble-admin` (or your env value) |
| Organizer | `maya@example.org` | `organizer-demo` |
| Attendee | `demo@example.org` | `attendee-demo` |

### Docker

```bash
docker run -d --name assembleos -p 4173:4173 \
  -v assembleos-data:/data \
  -e ASSEMBLEOS_SECRET="$(openssl rand -hex 32)" \
  -e ASSEMBLEOS_ADMIN_PASSWORD="choose-a-strong-password" \
  ghcr.io/rafixbo/assembleos:latest
```

### CLI

```bash
node src/cli.mjs events
node src/cli.mjs events accessibility
node src/cli.mjs event open-source-maintainers-meetup
ASSEMBLEOS_API_KEY=aos_... node src/cli.mjs checkin open-source-maintainers-meetup AB12CD34
```

## How it works

```
Browser PWA ──REST + SSE──> node:http server ──> pure domain logic
CLI ───────────REST───────>        │             (waitlist, codes, analytics)
                                   └──> one JSON file (atomic writes)
```

- **Zero runtime dependencies** — Node standard library only (`node:http`,
  `node:crypto`, `node:fs`). `npm install` is a no-op.
- **Domain-first** — `src/domain.mjs` holds pure, unit-tested business logic;
  the HTTP layer is a thin shell. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **One-file data** — back up `data/assembleos.json`, restore by copying it back.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | HTTP port |
| `ASSEMBLEOS_DATA` | `data/assembleos.json` | Data file path |
| `ASSEMBLEOS_SECRET` | dev value | HMAC secret for check-in codes — set in production |
| `ASSEMBLEOS_ADMIN_PASSWORD` | `assemble-admin` | Seeded admin password on first boot |

## Documentation

- [Research](docs/RESEARCH.md) — trend signals, competitor analysis, and the gap AssembleOS fills
- [Architecture](docs/ARCHITECTURE.md) — layers, data model, invariants, scaling limits
- [API reference](docs/API.md) — every endpoint with auth requirements
- [Self-hosting guide](docs/guides/self-hosting.md) — Node, Docker, reverse proxy, backups
- [Organizer guide](docs/guides/organizer-guide.md) — tiers, waitlist, check-in, recurring events

## Development

```bash
npm run lint    # syntax check + secret scan (no dependencies)
npm test        # 45 unit + API integration tests (node:test)
npm run build   # static demo bundle into dist/
npm run smoke   # boot the real server and exercise the golden path
npm run dev     # watch mode
```

CI runs lint/tests/build/smoke on Node 20/22/24 plus a Docker build and boot
check. Tagging `v*` publishes a GitHub release (tarball + SHA256SUMS) and a
GHCR Docker image; pushes to `main` deploy the demo to GitHub Pages.

## FAQ

**Does it process payments?** No — deliberately. Ticket prices are recorded
for reporting and tier management; collect money however your community
already does (cash, bank transfer, mobile money) without a payment provider
taking a cut or requiring a business account.

**How many attendees can it handle?** Comfortably thousands of registrations
for clubs and campus communities. The single-file JSON store is a feature
(simple backup, easy audit), not a stadium system — see the honest limits in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Why not pretix / Hi.Events / Mobilizon?** Great projects with different
trade-offs (AGPL + commercial feature gates, heavier stacks, federation-first
design). AssembleOS is MIT, payment-agnostic, community-first, and small
enough to read in an afternoon. The full comparison is in
[docs/RESEARCH.md](docs/RESEARCH.md).

**Can attendees register without an account?** Yes — name + email is enough.
Accounts add tickets, favorites, and notifications.

**Is the demo real?** The GitHub Pages demo runs the same UI against
in-browser demo data. Self-hosted instances use the real API and database.

## Roadmap

- Email notifications (SMTP) for waitlist promotion and announcements
- QR-code rendering of check-in codes
- Multi-organizer teams per event
- SQLite storage backend option for larger instances
- Public organizer pages and event series pages
- Import from CSV / iCalendar feeds

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Security reports: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 rafixbo
