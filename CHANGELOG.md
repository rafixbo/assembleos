# Changelog

All notable changes to AssembleOS are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-17

### Added
- Events: create/edit/publish/draft/cancel, categories, tags, venues, online
  URLs, search/filter/sort, favorites, recurring series cloning.
- Ticket tiers with quantity, price recording, and sale windows.
- RSVP with capacity-aware confirmation and a strict FIFO waitlist that
  promotes automatically on cancellation or capacity changes.
- HMAC check-in codes with idempotent door check-in (web UI and CLI).
- Agenda sessions with room/speaker conflict detection.
- Announcements with in-app notifications, attendee feedback (1-5 stars).
- Organizer analytics (fill rate, check-in rate, per-tier, per-day) and
  attendee CSV export; iCalendar export per event.
- Accounts with scrypt passwords, bearer sessions, revocable API tokens,
  attendee/organizer/admin roles, and an audit log.
- Realtime updates over Server-Sent Events; installable PWA with dark mode
  and an offline app shell; static demo mode for GitHub Pages.
- CLI client, Dockerfile, CI matrix (Node 20/22/24 + Docker), Pages demo,
  and tag-based releases with tarball, SHA256SUMS, and GHCR image.
- 45 unit and API integration tests; dependency-free lint with secret scan.
