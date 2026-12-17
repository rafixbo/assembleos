# Organizer guide

## Create an event

1. Log in (or create an account — your first event upgrades you to organizer).
2. **Organize → Create an event**: title, summary, category, times, capacity,
   venue or online URL, tags. Save as draft while you prepare, publish when ready.
3. Open the event page and use **Organizer tools** to add ticket tiers.
   A tier has a name, quantity, and price (0 = free). Prices are recorded for
   reporting; AssembleOS does not process payments, so collect money the way
   your community already does.

## Ticket tiers and capacity

Two limits apply at once: the tier quantity and the whole-event capacity.
A registration is confirmed only if both have room; otherwise the attendee
joins the waitlist. When someone cancels (or you raise capacity / add a
tier), the waitlist promotes automatically in FIFO order and the promoted
attendee gets an in-app notification.

## Agenda and announcements

- **Add agenda session**: title, speaker, room, times. AssembleOS warns when
  a room or speaker is double-booked.
- **Post announcement**: every active registrant gets a notification.

## Event day: check-in

Each ticket shows an 8-character check-in code. At the door, open
**Organizer tools → Check in by code** and type it. Check-in is idempotent —
scanning the same code twice is safe. The CLI works too:

```bash
ASSEMBLEOS_API_KEY=aos_... node src/cli.mjs checkin my-event-slug AB12CD34
```

## Recurring events

**Repeat this event** clones the event (with its ticket tiers) weekly,
biweekly, or monthly. Registrations are never copied.

## Analytics and export

Organizer tools show seats taken, fill rate, check-in rate, waitlist size,
ticket value, and registrations per day. **Export CSV** downloads the full
attendee list (name, email, ticket, status, check-in code, timestamps) for
spreadsheets or mail tools.

## Feedback

Attendees can leave a 1–5 star rating and comment on the event page; the
average shows next to the feedback heading and in analytics.
