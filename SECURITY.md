# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's
private vulnerability reporting on this repository
(Security tab -> Report a vulnerability) with steps to reproduce and impact.
You will get an acknowledgement as soon as possible.

## Hardening checklist for operators

- Set `ASSEMBLEOS_SECRET` to a long random value (check-in codes derive from it).
- Set `ASSEMBLEOS_ADMIN_PASSWORD` before first boot; remove or re-password
  the seeded demo accounts.
- Serve behind HTTPS (reverse proxy) — session tokens are bearer credentials.
- Back up the data file and restrict its filesystem permissions; it contains
  password hashes and attendee emails.

## Design notes

Passwords use scrypt with per-user salts. Session and API tokens are stored
only as SHA-256 hashes. Check-in codes are HMACs of the registration ID.
Auth endpoints are rate-limited. The server sends `nosniff` and same-origin
referrer headers and never serves files outside `public/`.
