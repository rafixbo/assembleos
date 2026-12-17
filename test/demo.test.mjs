// Regression tests for the static (GitHub Pages) demo data layer in
// public/app.js. The browser shell is stubbed just enough to load the
// script and drive its demo API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

async function loadDemo() {
  const els = {};
  const el = (sel) => {
    if (!els[sel]) {
      els[sel] = {
        innerHTML: '', textContent: '', hidden: false, dataset: {}, style: {}, value: '',
        classList: { add() {}, toggle() {} },
        addEventListener() {}, appendChild() {}, remove() {}, focus() {},
        querySelector: () => el(sel + '-child'),
        querySelectorAll: () => [],
      };
    }
    return els[sel];
  };
  const store = {};
  const ctx = {
    console, URL, URLSearchParams, Intl, AbortController, Blob,
    navigator: { userAgent: 'node-test' },
    location: { hostname: 'rafixbo.github.io', protocol: 'https:', pathname: '/assembleos/', hash: '' },
    localStorage: {
      getItem: (k) => store[k] || null,
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    },
    document: {
      title: '', documentElement: { dataset: {} },
      querySelector: (s) => el(s), querySelectorAll: () => [],
      createElement: () => el('created-' + Math.random()),
      body: el('body'),
    },
    window: {},
    setTimeout, clearTimeout,
    confirm: () => true,
    fetch: async () => { throw new Error('no api on static hosting'); },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
    + '\n;globalThis.__x = { state, api, post, demoDb };';
  vm.runInContext(src, ctx);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(ctx.__x.state.demo, true);
  return { els, ...ctx.__x };
}

async function login(demo) {
  const { user } = await demo.post('/api/auth/login', { email: 'demo@example.org', password: 'x' });
  demo.state.user = user;
  return user;
}

test('demo venues and API tokens persist in the demo store', async () => {
  const demo = await loadDemo();
  await login(demo);
  await demo.post('/api/venues', { name: 'New Hall', city: 'Dhaka' });
  const { venues } = await demo.api('/api/venues');
  assert.ok(venues.some((v) => v.name === 'New Hall'));
  await demo.post('/api/me/api-tokens', { name: 'door script' });
  const { tokens } = await demo.api('/api/me/api-tokens');
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].name, 'door script');
});

test('demo drafts stay out of Discover, slugs stay unique, venue is kept', async () => {
  const demo = await loadDemo();
  await login(demo);
  const when = {
    startsAt: new Date(Date.now() + 864e5).toISOString(),
    endsAt: new Date(Date.now() + 9e7).toISOString(),
  };
  const { event } = await demo.post('/api/events', {
    title: 'Secret Draft', status: 'draft', venueId: 'ven_demo', coverHue: 10, ...when,
  });
  assert.equal(event.venue.name, 'Riverside Community Hall');
  assert.equal(event.coverHue, 10);
  const discover = await demo.api('/api/events?upcoming=1&sort=soonest');
  assert.ok(!discover.events.some((e) => e.slug === 'secret-draft'));
  const mine = await demo.api('/api/events?mine=1&sort=soonest');
  assert.ok(mine.events.some((e) => e.slug === 'secret-draft'));
  const again = await demo.post('/api/events', { title: 'Secret Draft', status: 'published', ...when });
  assert.equal(again.event.slug, 'secret-draft-2');
});

test('demo registration rejects duplicates and waitlists when full', async () => {
  const demo = await loadDemo();
  await login(demo);
  const event = demo.demoDb.events.find((e) => e.id === 'evt_demo_0');
  const tier = event.tiers[0];
  const first = await demo.post(`/api/events/${event.id}/register`, {
    tierId: tier.id, name: 'A One', email: 'a@example.com',
  });
  assert.equal(first.registration.status, 'confirmed');
  await assert.rejects(
    () => demo.post(`/api/events/${event.id}/register`, { tierId: tier.id, name: 'A One', email: 'a@example.com' }),
    /already has a registration/,
  );
  tier.availability.remaining = 0;
  const waitlisted = await demo.post(`/api/events/${event.id}/register`, {
    tierId: tier.id, name: 'B Two', email: 'b@example.com',
  });
  assert.equal(waitlisted.registration.status, 'waitlisted');
  assert.equal(waitlisted.registration.waitlistPosition, 1);
  const cancelled = await demo.post(`/api/registrations/${first.registration.id}/cancel`);
  assert.equal(cancelled.promoted, 1);
  assert.equal(waitlisted.registration.status, 'confirmed');
});

test('demo check-in rejects cancelled tickets and counts once', async () => {
  const demo = await loadDemo();
  await login(demo);
  const event = demo.demoDb.events.find((e) => e.id === 'evt_demo_0');
  const { registration } = await demo.post(`/api/events/${event.id}/register`, {
    tierId: event.tiers[0].id, name: 'C Three', email: 'c@example.com',
  });
  const checked = await demo.post(`/api/events/${event.id}/checkin`, { code: registration.checkinCode });
  assert.equal(checked.alreadyCheckedIn, false);
  const again = await demo.post(`/api/events/${event.id}/checkin`, { code: registration.checkinCode });
  assert.equal(again.alreadyCheckedIn, true);
  assert.equal(event.counts.checkedIn, 1);
  const other = await demo.post(`/api/events/${event.id}/register`, {
    tierId: event.tiers[0].id, name: 'D Four', email: 'd@example.com',
  });
  await demo.post(`/api/registrations/${other.registration.id}/cancel`);
  await assert.rejects(
    () => demo.post(`/api/events/${event.id}/checkin`, { code: other.registration.checkinCode }),
    /no registration matches/,
  );
});

test('demo clone-series, feedback scoping and admin self-demote guard', async () => {
  const demo = await loadDemo();
  const user = await login(demo);
  const { created } = await demo.post('/api/events/evt_demo_0/clone-series', { frequency: 'weekly', count: 4 });
  assert.equal(created.length, 3);
  const slugs = demo.demoDb.events.map((e) => e.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  await demo.post('/api/events/evt_demo_0/feedback', { rating: 1, name: 'X', comment: 'only event zero' });
  const other = await demo.api('/api/events/evt_demo_1');
  assert.ok(!other.feedback.some((f) => f.comment === 'only event zero'));
  await assert.rejects(
    () => demo.api(`/api/admin/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ role: 'organizer' }) }),
    /cannot demote yourself/,
  );
  const out = await demo.post('/api/auth/logout');
  assert.equal(out.ok, true);
});

test('demo analytics reflect registrations', async () => {
  const demo = await loadDemo();
  await login(demo);
  const event = demo.demoDb.events.find((e) => e.id === 'evt_demo_0');
  await demo.post(`/api/events/${event.id}/register`, {
    tierId: event.tiers[1].id, name: 'E Five', email: 'e@example.com',
  });
  const { analytics } = await demo.api(`/api/events/${event.id}/analytics`);
  assert.equal(analytics.revenueCents, 500);
  assert.equal(analytics.byTier[1].sold, 1);
  assert.equal(analytics.registrationsByDay.length, 1);
  assert.equal(analytics.registrationsByDay[0].count, 1);
});
