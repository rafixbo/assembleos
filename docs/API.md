# AssembleOS API reference

Base URL: your instance, e.g. `http://localhost:4173`. All responses are
JSON unless noted. Authenticate with `Authorization: Bearer <session-token>`
or `X-Api-Key: aos_<token>` (create API tokens in **Organize → API tokens**).

Errors return `{ "error": "message", "errors": ["..."] }` with a 4xx/5xx status.

## Meta

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | – | Liveness check |
| GET | `/api/meta` | – | Categories and platform statistics |
| GET | `/api/stream` | – | Server-Sent Events (`events`, `registrations`, `announcements`) |

## Auth and account

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | – | `{name, email, password}` → `{token, user}` |
| POST | `/api/auth/login` | – | `{email, password}` → `{token, user}` |
| POST | `/api/auth/logout` | bearer | Invalidate the session |
| GET | `/api/me` | yes | Current user |
| GET | `/api/me/tickets` | yes | My registrations with check-in codes and waitlist positions |
| GET | `/api/me/notifications` | yes | Notifications and unread count |
| POST | `/api/me/notifications/read` | yes | Mark all read |
| GET/POST | `/api/me/api-tokens` | yes | List / create API tokens (value shown once) |
| DELETE | `/api/me/api-tokens/:id` | yes | Revoke a token |

## Events

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/events?q=&category=&tag=&sort=soonest\|newest\|title&upcoming=1` | – | Published events |
| GET | `/api/events?mine=1&status=` | yes | Events you manage |
| POST | `/api/events` | yes | Create event |
| GET | `/api/events/:idOrSlug` | – | Event detail with tiers, agenda, announcements, feedback |
| PATCH | `/api/events/:id` | owner/admin | Update event (incl. publish/unpublish/cancel) |
| DELETE | `/api/events/:id` | owner/admin | Delete event, tiers, agenda, announcements |
| POST | `/api/events/:id/clone-series` | owner/admin | `{frequency: weekly\|biweekly\|monthly, count}` |
| GET | `/api/events/:id/calendar.ics` | – | iCalendar download |

## Tickets and registrations

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/events/:id/tiers` | owner/admin | Add ticket tier |
| DELETE | `/api/events/:id/tiers/:tierId` | owner/admin | Remove unused tier |
| POST | `/api/events/:id/register` | optional | `{tierId, name, email}` → confirmed or waitlisted |
| POST | `/api/registrations/:id/cancel` | owner/organizer | Cancel; promotes the waitlist |
| POST | `/api/events/:id/checkin` | owner/admin | `{code}` → checked-in registration |
| GET | `/api/events/:id/attendees` | owner/admin | Attendee list |
| GET | `/api/events/:id/attendees.csv` | owner/admin | CSV export |
| GET | `/api/events/:id/analytics` | owner/admin | Fill/check-in rates, per-tier and per-day stats |

## Agenda, announcements, feedback, favorites

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/events/:id/agenda` | owner/admin | Add session; response includes room/speaker conflicts |
| DELETE | `/api/events/:id/agenda/:sessionId` | owner/admin | Remove session |
| POST | `/api/events/:id/announcements` | owner/admin | Post announcement; notifies registrants |
| POST | `/api/events/:id/feedback` | optional | `{rating: 1-5, name, comment}` |
| POST | `/api/events/:id/favorite` | yes | Toggle saved event |

## Venues and admin

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/venues` | – | List venues |
| POST | `/api/venues` | yes | Add venue |
| GET | `/api/admin/overview` | admin | Platform stats, users, recent audit log |
| PATCH | `/api/admin/users/:id` | admin | `{role: attendee\|organizer\|admin}` |

## Example

```bash
# Log in and create an event
TOKEN=$(curl -s -X POST localhost:4173/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"maya@example.org","password":"organizer-demo"}' | jq -r .token)

curl -s -X POST localhost:4173/api/events \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"title":"Demo Night","category":"meetup",
       "startsAt":"2027-01-10T17:00:00Z","endsAt":"2027-01-10T20:00:00Z",
       "capacity":80,"tags":["community"]}'
```
