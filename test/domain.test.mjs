import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  slugify, uniqueSlug, isValidEmail, validatePassword, validateEventInput,
  normalizeTags, validateTierInput, tierAvailability, decideRegistration,
  waitlistQueue, waitlistPosition, planPromotions, hasActiveRegistration,
  makeCheckinCode, verifyCheckinCode, formatPrice, searchEvents,
  expandRecurrence, agendaConflicts, toICalendar, registrationsToCsv,
  eventAnalytics, platformAnalytics, canManageEvent, validateFeedback,
} from '../src/domain.mjs';

const event = (overrides = {}) => ({
  id: 'evt_1', title: 'Demo Night', summary: 'Talks', description: 'Long text',
  category: 'meetup', tags: ['community'], status: 'published',
  startsAt: '2026-12-20T17:00:00.000Z', endsAt: '2026-12-20T20:00:00.000Z',
  capacity: 2, ownerId: 'usr_1', createdAt: '2026-12-17T00:00:00.000Z', ...overrides,
});
const tier = (overrides = {}) => ({
  id: 'tier_1', eventId: 'evt_1', name: 'General', priceCents: 0, currency: 'USD',
  quantity: 2, salesStart: null, salesEnd: null, ...overrides,
});
const reg = (overrides = {}) => ({
  id: 'reg_1', eventId: 'evt_1', tierId: 'tier_1', name: 'A', email: 'a@example.org',
  status: 'confirmed', createdAt: '2026-12-17T01:00:00.000Z', checkinCode: 'ABCD1234',
  checkedInAt: null, ...overrides,
});

test('slugify normalizes titles', () => {
  assert.equal(slugify('Open Source: Maintainers Meetup!'), 'open-source-maintainers-meetup');
  assert.equal(slugify('  Café   Night  '), 'cafe-night');
  assert.equal(slugify(''), 'event');
});

test('uniqueSlug appends a counter on collision', () => {
  assert.equal(uniqueSlug('Demo', new Set()), 'demo');
  assert.equal(uniqueSlug('Demo', new Set(['demo', 'demo-2'])), 'demo-3');
});

test('email validation', () => {
  assert.equal(isValidEmail('a@b.org'), true);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail('not an email'), false);
  assert.equal(isValidEmail(null), false);
});

test('password validation', () => {
  assert.deepEqual(validatePassword('long-enough'), []);
  assert.equal(validatePassword('short').length, 1);
});

test('event validation catches bad input', () => {
  assert.deepEqual(validateEventInput(event()), []);
  assert.ok(validateEventInput(event({ title: 'x' })).length > 0);
  assert.ok(validateEventInput(event({ category: 'party' })).length > 0);
  assert.ok(validateEventInput(event({ endsAt: '2026-12-20T16:00:00.000Z' })).length > 0);
  assert.ok(validateEventInput(event({ capacity: 0 })).length > 0);
  assert.ok(validateEventInput(null).length > 0);
});

test('normalizeTags dedupes and cleans', () => {
  assert.deepEqual(normalizeTags([' Open Source ', 'open-source', 'Talks', '']), ['open-source', 'talks']);
  assert.deepEqual(normalizeTags('nope'), []);
});

test('tier validation', () => {
  assert.deepEqual(validateTierInput(tier()), []);
  assert.ok(validateTierInput(tier({ quantity: 0 })).length > 0);
  assert.ok(validateTierInput(tier({ priceCents: -5 })).length > 0);
  assert.ok(validateTierInput(tier({ currency: 'dollars' })).length > 0);
  assert.ok(validateTierInput(tier({ salesStart: '2026-12-20T00:00:00Z', salesEnd: '2026-12-19T00:00:00Z' })).length > 0);
});

test('tierAvailability states', () => {
  const now = Date.parse('2026-12-18T00:00:00Z');
  assert.equal(tierAvailability(tier(), [], now).state, 'available');
  assert.equal(tierAvailability(tier(), [reg(), reg({ id: 'reg_2' })], now).state, 'sold_out');
  assert.equal(tierAvailability(tier({ salesStart: '2026-12-19T00:00:00Z' }), [], now).state, 'not_on_sale');
  assert.equal(tierAvailability(tier({ salesEnd: '2026-12-17T00:00:00Z' }), [], now).state, 'sale_ended');
  assert.equal(tierAvailability(tier(), [reg({ status: 'cancelled' })], now).remaining, 2);
});

test('decideRegistration respects tier and event capacity', () => {
  assert.equal(decideRegistration({ event: event(), tier: tier(), registrations: [] }), 'confirmed');
  assert.equal(
    decideRegistration({ event: event(), tier: tier(), registrations: [reg(), reg({ id: 'r2' })] }),
    'waitlisted',
  );
  // Event capacity full even though this tier has room.
  const otherTierRegs = [reg({ tierId: 'tier_9' }), reg({ id: 'r2', tierId: 'tier_9' })];
  assert.equal(
    decideRegistration({ event: event(), tier: tier(), registrations: otherTierRegs }),
    'waitlisted',
  );
  // Unlimited event capacity.
  assert.equal(
    decideRegistration({ event: event({ capacity: null }), tier: tier({ quantity: 5 }), registrations: [reg(), reg({ id: 'r2' })] }),
    'confirmed',
  );
});

test('waitlist queue is FIFO and positions are 1-based', () => {
  const regs = [
    reg({ id: 'w2', status: 'waitlisted', createdAt: '2026-12-17T02:00:00.000Z' }),
    reg({ id: 'w1', status: 'waitlisted', createdAt: '2026-12-17T01:00:00.000Z' }),
    reg({ id: 'c1', status: 'confirmed' }),
  ];
  assert.deepEqual(waitlistQueue(regs, 'evt_1').map((r) => r.id), ['w1', 'w2']);
  assert.equal(waitlistPosition(regs, regs[0]), 2);
  assert.equal(waitlistPosition(regs, regs[2]), null);
});

test('planPromotions promotes fairly within tier and event limits', () => {
  const regs = [
    reg({ id: 'c1' }),
    reg({ id: 'w1', status: 'waitlisted', createdAt: '2026-12-17T01:00:00.000Z' }),
    reg({ id: 'w2', status: 'waitlisted', createdAt: '2026-12-17T02:00:00.000Z' }),
  ];
  // Capacity 2, one seat taken: only the first waitlisted entry fits.
  assert.deepEqual(planPromotions({ event: event(), tiers: [tier()], registrations: regs }), ['w1']);
  // Capacity raised: both fit if tier quantity allows.
  assert.deepEqual(
    planPromotions({ event: event({ capacity: 10 }), tiers: [tier({ quantity: 3 })], registrations: regs }),
    ['w1', 'w2'],
  );
  // Tier full: nobody promotes even with event room.
  assert.deepEqual(
    planPromotions({ event: event({ capacity: 10 }), tiers: [tier({ quantity: 1 })], registrations: regs }),
    [],
  );
});

test('planPromotions skips a full tier but promotes a later open tier', () => {
  const tiers = [tier({ id: 'tier_1', quantity: 1 }), tier({ id: 'tier_2', quantity: 5 })];
  const regs = [
    reg({ id: 'c1', tierId: 'tier_1' }),
    reg({ id: 'w1', tierId: 'tier_1', status: 'waitlisted', createdAt: '2026-12-17T01:00:00.000Z' }),
    reg({ id: 'w2', tierId: 'tier_2', status: 'waitlisted', createdAt: '2026-12-17T02:00:00.000Z' }),
  ];
  assert.deepEqual(planPromotions({ event: event({ capacity: 10 }), tiers, registrations: regs }), ['w2']);
});

test('hasActiveRegistration ignores cancelled', () => {
  assert.equal(hasActiveRegistration([reg()], 'evt_1', 'A@example.org'), true);
  assert.equal(hasActiveRegistration([reg({ status: 'cancelled' })], 'evt_1', 'a@example.org'), false);
  assert.equal(hasActiveRegistration([reg()], 'evt_2', 'a@example.org'), false);
});

test('check-in codes are deterministic, secret-bound, and verifiable', () => {
  const code = makeCheckinCode('secret', 'reg_1');
  assert.equal(code.length, 8);
  assert.equal(code, makeCheckinCode('secret', 'reg_1'));
  assert.notEqual(code, makeCheckinCode('other-secret', 'reg_1'));
  assert.notEqual(code, makeCheckinCode('secret', 'reg_2'));
  assert.equal(verifyCheckinCode('secret', 'reg_1', code.toLowerCase()), true);
  assert.equal(verifyCheckinCode('secret', 'reg_1', 'ZZZZZZZZ'), false);
  assert.equal(verifyCheckinCode('secret', 'reg_1', ''), false);
});

test('formatPrice', () => {
  assert.equal(formatPrice(0), 'Free');
  assert.equal(formatPrice(1250, 'USD'), '$12.50');
});

test('searchEvents filters and sorts', () => {
  const events = [
    event({ id: 'e1', title: 'Rust Meetup', startsAt: '2026-12-22T17:00:00.000Z', tags: ['rust'] }),
    event({ id: 'e2', title: 'Python Workshop', category: 'workshop', startsAt: '2026-12-21T17:00:00.000Z', tags: ['python'] }),
    event({ id: 'e3', title: 'Draft Thing', status: 'draft' }),
  ];
  assert.deepEqual(searchEvents(events, {}).map((e) => e.id), ['e2', 'e1']);
  assert.deepEqual(searchEvents(events, { query: 'rust' }).map((e) => e.id), ['e1']);
  assert.deepEqual(searchEvents(events, { category: 'workshop' }).map((e) => e.id), ['e2']);
  assert.deepEqual(searchEvents(events, { tag: 'python' }).map((e) => e.id), ['e2']);
  assert.deepEqual(searchEvents(events, { sort: 'title' }).map((e) => e.id), ['e2', 'e1']);
  assert.deepEqual(searchEvents(events, { status: '' }).length, 3);
});

test('expandRecurrence weekly, biweekly, monthly', () => {
  const weekly = expandRecurrence('2026-12-20T17:00:00.000Z', { frequency: 'weekly', count: 3 });
  assert.deepEqual(weekly, [
    '2026-12-20T17:00:00.000Z', '2026-12-27T17:00:00.000Z', '2027-01-03T17:00:00.000Z',
  ]);
  assert.equal(expandRecurrence('2026-12-20T17:00:00.000Z', { frequency: 'biweekly', count: 2 })[1], '2027-01-03T17:00:00.000Z');
  assert.equal(expandRecurrence('2026-12-20T17:00:00.000Z', { frequency: 'monthly', count: 2 })[1], '2027-01-20T17:00:00.000Z');
  assert.throws(() => expandRecurrence('nope', {}));
  assert.throws(() => expandRecurrence('2026-12-20T17:00:00.000Z', { frequency: 'daily' }));
  assert.equal(expandRecurrence('2026-12-20T17:00:00.000Z', { count: 999 }).length, 52);
});

test('agendaConflicts detects room and speaker clashes only', () => {
  const sessions = [
    { id: 's1', title: 'A', speaker: 'Maya', room: 'Hall', startsAt: '2026-12-20T17:00:00Z', endsAt: '2026-12-20T18:00:00Z' },
    { id: 's2', title: 'B', speaker: 'Arif', room: 'Hall', startsAt: '2026-12-20T17:30:00Z', endsAt: '2026-12-20T18:30:00Z' },
    { id: 's3', title: 'C', speaker: 'Maya', room: 'Lab', startsAt: '2026-12-20T17:15:00Z', endsAt: '2026-12-20T17:45:00Z' },
    { id: 's4', title: 'D', speaker: 'Rina', room: 'Hall', startsAt: '2026-12-20T18:30:00Z', endsAt: '2026-12-20T19:30:00Z' },
  ];
  const conflicts = agendaConflicts(sessions);
  assert.ok(conflicts.some((c) => c.a === 's1' && c.b === 's2' && c.reason === 'room'));
  assert.ok(conflicts.some((c) => c.a === 's1' && c.b === 's3' && c.reason === 'speaker'));
  assert.ok(!conflicts.some((c) => c.b === 's4'));
});

test('toICalendar produces a valid VEVENT with escaping', () => {
  const ics = toICalendar(event({ title: 'Demo, Night; Live' }), { venueName: 'Hall, City' });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Demo\\, Night\\; Live/);
  assert.match(ics, /DTSTART:20261220T170000Z/);
  assert.match(ics, /LOCATION:Hall\\, City/);
  assert.match(ics, /END:VCALENDAR/);
});

test('registrationsToCsv escapes cells and includes tier names', () => {
  const csv = registrationsToCsv(
    [reg({ name: 'Doe, Jane', email: 'jane@example.org' })],
    [tier()],
  );
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'name,email,ticket,status,checkin_code,registered_at,checked_in_at');
  assert.match(lines[1], /"Doe, Jane",jane@example\.org,General,confirmed,ABCD1234/);
});

test('eventAnalytics aggregates seats, revenue, tiers, days, ratings', () => {
  const tiers = [tier({ priceCents: 500 }), tier({ id: 'tier_2', name: 'Free', quantity: 10 })];
  const regs = [
    reg({ id: 'r1', status: 'checked_in' }),
    reg({ id: 'r2', tierId: 'tier_2', createdAt: '2026-12-18T01:00:00.000Z' }),
    reg({ id: 'r3', status: 'waitlisted' }),
    reg({ id: 'r4', status: 'cancelled' }),
  ];
  const feedback = [
    { eventId: 'evt_1', rating: 5 }, { eventId: 'evt_1', rating: 3 }, { eventId: 'evt_9', rating: 1 },
  ];
  const stats = eventAnalytics(event({ capacity: 4 }), tiers, regs, feedback);
  assert.equal(stats.seatsTaken, 2);
  assert.equal(stats.fillRate, 50);
  assert.equal(stats.checkedIn, 1);
  assert.equal(stats.checkinRate, 50);
  assert.equal(stats.waitlisted, 1);
  assert.equal(stats.cancelled, 1);
  assert.equal(stats.revenueCents, 500);
  assert.equal(stats.averageRating, 4);
  assert.deepEqual(stats.registrationsByDay, [
    { day: '2026-12-17', count: 2 }, { day: '2026-12-18', count: 1 },
  ]);
});

test('platformAnalytics counts', () => {
  const stats = platformAnalytics(
    [event(), event({ id: 'e2', status: 'draft' })],
    [reg(), reg({ id: 'r2', status: 'checked_in' }), reg({ id: 'r3', status: 'cancelled' })],
    [{ id: 'u1' }, { id: 'u2' }],
  );
  assert.equal(stats.users, 2);
  assert.equal(stats.publishedEvents, 1);
  assert.equal(stats.registrations, 2);
  assert.equal(stats.checkedIn, 1);
  assert.deepEqual(stats.byCategory, { meetup: 1 });
});

test('canManageEvent: owner and admin only', () => {
  assert.equal(canManageEvent({ id: 'usr_1', role: 'attendee' }, event()), true);
  assert.equal(canManageEvent({ id: 'usr_2', role: 'admin' }, event()), true);
  assert.equal(canManageEvent({ id: 'usr_2', role: 'organizer' }, event()), false);
  assert.equal(canManageEvent(null, event()), false);
});

test('validateFeedback', () => {
  assert.deepEqual(validateFeedback({ rating: 5, comment: 'great' }), []);
  assert.ok(validateFeedback({ rating: 0 }).length > 0);
  assert.ok(validateFeedback({ rating: 6 }).length > 0);
  assert.ok(validateFeedback({ rating: 4, comment: 'x'.repeat(1001) }).length > 0);
});
