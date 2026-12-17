import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';

let server;
let base;
let adminToken;
let organizerToken;
let eventSlug;
let tierId;
let registrationId;
let checkinCode;

async function call(path, { method = 'GET', token, apiKey, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(apiKey ? { 'x-api-key': apiKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = text; }
  return { status: res.status, payload, headers: res.headers };
}

before(async () => {
  const app = createApp({ dataFile: null, secret: 'test-secret' });
  server = app.server;
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('health and meta respond', async () => {
  const health = await call('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.payload.ok, true);
  const meta = await call('/api/meta');
  assert.ok(meta.payload.categories.includes('meetup'));
  assert.ok(meta.payload.stats.publishedEvents >= 6);
});

test('seeded events are listed and searchable', async () => {
  const list = await call('/api/events?upcoming=1');
  assert.equal(list.status, 200);
  assert.ok(list.payload.events.length >= 6);
  const search = await call('/api/events?q=accessibility');
  assert.ok(search.payload.events.some((e) => e.title.includes('Accessibility')));
  const byCategory = await call('/api/events?category=hackathon');
  assert.ok(byCategory.payload.events.every((e) => e.category === 'hackathon'));
});

test('login with seeded organizer and admin accounts', async () => {
  const organizer = await call('/api/auth/login', {
    method: 'POST', body: { email: 'maya@example.org', password: 'organizer-demo' },
  });
  assert.equal(organizer.status, 200);
  organizerToken = organizer.payload.token;
  const admin = await call('/api/auth/login', {
    method: 'POST', body: { email: 'admin@assembleos.local', password: 'assemble-admin' },
  });
  assert.equal(admin.status, 200);
  adminToken = admin.payload.token;
  const bad = await call('/api/auth/login', {
    method: 'POST', body: { email: 'maya@example.org', password: 'wrong-password' },
  });
  assert.equal(bad.status, 401);
});

test('registration of a new account validates input and duplicates', async () => {
  const created = await call('/api/auth/register', {
    method: 'POST', body: { name: 'New Person', email: 'new@example.org', password: 'a-good-password' },
  });
  assert.equal(created.status, 201);
  const duplicate = await call('/api/auth/register', {
    method: 'POST', body: { name: 'Copy', email: 'new@example.org', password: 'a-good-password' },
  });
  assert.equal(duplicate.status, 409);
  const weak = await call('/api/auth/register', {
    method: 'POST', body: { name: 'Weak', email: 'weak@example.org', password: 'short' },
  });
  assert.equal(weak.status, 400);
});

test('creating events requires auth and validates', async () => {
  const anonymous = await call('/api/events', { method: 'POST', body: { title: 'Nope Event' } });
  assert.equal(anonymous.status, 401);
  const invalid = await call('/api/events', {
    method: 'POST', token: organizerToken,
    body: { title: 'Backwards', startsAt: '2027-01-02T10:00:00Z', endsAt: '2027-01-01T10:00:00Z' },
  });
  assert.equal(invalid.status, 400);
});

test('full event lifecycle: create, tier, register, waitlist, promote, check in', async () => {
  const created = await call('/api/events', {
    method: 'POST', token: organizerToken,
    body: {
      title: 'Tiny Test Meetup', summary: 'Two seats only', category: 'meetup',
      startsAt: '2027-02-01T17:00:00Z', endsAt: '2027-02-01T20:00:00Z', capacity: 2,
      tags: ['test'],
    },
  });
  assert.equal(created.status, 201);
  eventSlug = created.payload.event.slug;
  const eventId = created.payload.event.id;

  const tierRes = await call(`/api/events/${eventId}/tiers`, {
    method: 'POST', token: organizerToken,
    body: { name: 'General', quantity: 2, priceCents: 0 },
  });
  assert.equal(tierRes.status, 201);
  tierId = tierRes.payload.tier.id;

  const first = await call(`/api/events/${eventId}/register`, {
    method: 'POST', body: { tierId, name: 'First', email: 'first@example.org' },
  });
  assert.equal(first.payload.registration.status, 'confirmed');
  registrationId = first.payload.registration.id;
  checkinCode = first.payload.registration.checkinCode;

  const duplicate = await call(`/api/events/${eventId}/register`, {
    method: 'POST', body: { tierId, name: 'First Again', email: 'first@example.org' },
  });
  assert.equal(duplicate.status, 409);

  await call(`/api/events/${eventId}/register`, {
    method: 'POST', body: { tierId, name: 'Second', email: 'second@example.org' },
  });
  const third = await call(`/api/events/${eventId}/register`, {
    method: 'POST', body: { tierId, name: 'Third', email: 'third@example.org' },
  });
  assert.equal(third.payload.registration.status, 'waitlisted');
  assert.equal(third.payload.registration.waitlistPosition, 1);

  // Cancelling the first seat promotes the waitlisted attendee.
  const cancel = await call(`/api/registrations/${registrationId}/cancel`, {
    method: 'POST', token: organizerToken,
  });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.payload.promoted, 1);

  const attendees = await call(`/api/events/${eventId}/attendees`, { token: organizerToken });
  const thirdNow = attendees.payload.attendees.find((a) => a.email === 'third@example.org');
  assert.equal(thirdNow.status, 'confirmed');

  // Check in with the promoted attendee's code; second attempt is idempotent.
  const checkin = await call(`/api/events/${eventId}/checkin`, {
    method: 'POST', token: organizerToken, body: { code: thirdNow.checkinCode },
  });
  assert.equal(checkin.payload.registration.status, 'checked_in');
  const again = await call(`/api/events/${eventId}/checkin`, {
    method: 'POST', token: organizerToken, body: { code: thirdNow.checkinCode },
  });
  assert.equal(again.payload.alreadyCheckedIn, true);
  const bogus = await call(`/api/events/${eventId}/checkin`, {
    method: 'POST', token: organizerToken, body: { code: 'ZZZZZZZZ' },
  });
  assert.equal(bogus.status, 404);
});

test('organizer-only endpoints reject other users', async () => {
  const detail = await call(`/api/events/${eventSlug}`);
  const eventId = detail.payload.event.id;
  const attendees = await call(`/api/events/${eventId}/attendees`);
  assert.equal(attendees.status, 403);
  const analytics = await call(`/api/events/${eventId}/analytics`, { token: organizerToken });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.payload.analytics.seatsTaken, 2);
  const csv = await call(`/api/events/${eventId}/attendees.csv`, { token: organizerToken });
  assert.equal(csv.status, 200);
  assert.match(csv.payload, /name,email,ticket,status/);
  assert.match(csv.payload, /third@example\.org/);
});

test('agenda, announcements, feedback, favorites', async () => {
  const detail = await call(`/api/events/${eventSlug}`);
  const eventId = detail.payload.event.id;
  const session = await call(`/api/events/${eventId}/agenda`, {
    method: 'POST', token: organizerToken,
    body: {
      title: 'Opening', speaker: 'Maya', room: 'Hall',
      startsAt: '2027-02-01T17:00:00Z', endsAt: '2027-02-01T17:30:00Z',
    },
  });
  assert.equal(session.status, 201);
  const announcement = await call(`/api/events/${eventId}/announcements`, {
    method: 'POST', token: organizerToken, body: { title: 'Doors at 16:30', body: 'See you there.' },
  });
  assert.equal(announcement.status, 201);
  const feedback = await call(`/api/events/${eventId}/feedback`, {
    method: 'POST', body: { rating: 5, name: 'Guest', comment: 'Great evening.' },
  });
  assert.equal(feedback.status, 201);
  const badFeedback = await call(`/api/events/${eventId}/feedback`, {
    method: 'POST', body: { rating: 9 },
  });
  assert.equal(badFeedback.status, 400);
  const favorite = await call(`/api/events/${eventId}/favorite`, { method: 'POST', token: organizerToken });
  assert.equal(favorite.payload.isFavorite, true);
  const unfavorite = await call(`/api/events/${eventId}/favorite`, { method: 'POST', token: organizerToken });
  assert.equal(unfavorite.payload.isFavorite, false);
});

test('clone-series creates future occurrences with tiers', async () => {
  const detail = await call(`/api/events/${eventSlug}`);
  const eventId = detail.payload.event.id;
  const cloned = await call(`/api/events/${eventId}/clone-series`, {
    method: 'POST', token: organizerToken, body: { frequency: 'weekly', count: 3 },
  });
  assert.equal(cloned.status, 201);
  assert.equal(cloned.payload.created.length, 2);
  const copy = await call(`/api/events/${cloned.payload.created[0]}`);
  assert.equal(copy.payload.event.tiers.length, 1);
});

test('calendar export is iCalendar', async () => {
  const res = await fetch(`${base}/api/events/${eventSlug}/calendar.ics`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/calendar/);
  const body = await res.text();
  assert.match(body, /BEGIN:VEVENT/);
  assert.match(body, /Tiny Test Meetup/);
});

test('API tokens authenticate and can be revoked', async () => {
  const created = await call('/api/me/api-tokens', {
    method: 'POST', token: organizerToken, body: { name: 'test token' },
  });
  assert.equal(created.status, 201);
  assert.ok(created.payload.token.startsWith('aos_'));
  const me = await call('/api/me', { apiKey: created.payload.token });
  assert.equal(me.status, 200);
  assert.equal(me.payload.user.email, 'maya@example.org');
  const revoked = await call(`/api/me/api-tokens/${created.payload.id}`, {
    method: 'DELETE', token: organizerToken,
  });
  assert.equal(revoked.status, 200);
  const afterRevoke = await call('/api/me', { apiKey: created.payload.token });
  assert.equal(afterRevoke.status, 401);
});

test('admin overview and role management', async () => {
  const forbidden = await call('/api/admin/overview', { token: organizerToken });
  assert.equal(forbidden.status, 403);
  const overview = await call('/api/admin/overview', { token: adminToken });
  assert.equal(overview.status, 200);
  assert.ok(overview.payload.users.length >= 3);
  const target = overview.payload.users.find((u) => u.email === 'new@example.org');
  const promoted = await call(`/api/admin/users/${target.id}`, {
    method: 'PATCH', token: adminToken, body: { role: 'organizer' },
  });
  assert.equal(promoted.payload.user.role, 'organizer');
});

test('notifications flow for registered users', async () => {
  const login = await call('/api/auth/login', {
    method: 'POST', body: { email: 'demo@example.org', password: 'attendee-demo' },
  });
  const token = login.payload.token;
  const list = await call('/api/me/notifications', { token });
  assert.ok(list.payload.notifications.length >= 1);
  await call('/api/me/notifications/read', { method: 'POST', token });
  const after = await call('/api/me/notifications', { token });
  assert.equal(after.payload.unread, 0);
  const tickets = await call('/api/me/tickets', { token });
  assert.ok(tickets.payload.tickets.length >= 1);
  assert.ok(tickets.payload.tickets[0].checkinCode);
});

test('draft events are hidden from the public', async () => {
  const created = await call('/api/events', {
    method: 'POST', token: organizerToken,
    body: {
      title: 'Secret Draft Event', category: 'meetup', status: 'draft',
      startsAt: '2027-03-01T17:00:00Z', endsAt: '2027-03-01T20:00:00Z',
    },
  });
  const slug = created.payload.event.slug;
  const anonymous = await call(`/api/events/${slug}`);
  assert.equal(anonymous.status, 404);
  const owner = await call(`/api/events/${slug}`, { token: organizerToken });
  assert.equal(owner.status, 200);
  const listed = await call('/api/events?q=Secret+Draft');
  assert.equal(listed.payload.events.length, 0);
});

test('static UI and SPA fallback are served', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /AssembleOS/);
  const deep = await fetch(`${base}/some/client/route`);
  assert.equal(deep.status, 200);
  const traversal = await fetch(`${base}/../src/server.mjs`);
  const body = await traversal.text();
  assert.doesNotMatch(body, /createApp/);
});

test('unknown API routes 404 as JSON', async () => {
  const res = await call('/api/nope');
  assert.equal(res.status, 404);
  assert.ok(res.payload.error);
});
