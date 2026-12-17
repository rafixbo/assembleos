'use strict';
/* AssembleOS web UI. Talks to the REST API when a server is present;
   on static hosting (GitHub Pages demo) it falls back to an in-browser
   demo dataset so every screen stays explorable. */

const state = {
  user: null,
  token: localStorage.getItem('assembleos-token') || null,
  demo: false,
  view: 'discover',
  events: [],
  stats: null,
  categories: [],
  filters: { q: '', category: '', sort: 'soonest' },
  detail: null,
  selectedTier: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('#app');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = message;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function fmtDate(iso) {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

function fmtPrice(cents, currency = 'USD') {
  if (!cents) return 'Free';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  } catch { return `${(cents / 100).toFixed(2)} ${currency}`; }
}

function coverStyle(event) {
  const hue = event.coverHue ?? 262;
  return `background: linear-gradient(120deg, hsl(${hue} 70% 38%), hsl(${(hue + 60) % 360} 75% 45%))`;
}

async function api(path, options = {}) {
  if (state.demo) return demoApi(path, options);
  const res = await fetch(path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload.errors ? `: ${payload.errors.join('; ')}` : '';
    throw new Error(`${payload.error || res.statusText}${detail}`);
  }
  return payload;
}

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

function saveBlob(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Authenticated file download. A plain <a href> cannot send the bearer
   token, so exports must fetch with the token and save the blob. In demo
   mode the file is generated from the in-browser data instead. */
async function downloadExport(kind, event, attendees = []) {
  if (state.demo) {
    if (kind === 'ics') {
      const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      const escIcs = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
      const place = event.venue ? `${event.venue.name}, ${event.venue.city}` : (event.onlineUrl || '');
      saveBlob([
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AssembleOS//Demo//EN', 'BEGIN:VEVENT',
        `UID:${event.id}@assembleos.demo`, `DTSTAMP:${stamp(new Date().toISOString())}`,
        `DTSTART:${stamp(event.startsAt)}`, `DTEND:${stamp(event.endsAt)}`,
        `SUMMARY:${escIcs(event.title)}`, `DESCRIPTION:${escIcs(event.summary || '')}`,
        `LOCATION:${escIcs(place)}`, 'END:VEVENT', 'END:VCALENDAR', '',
      ].join('\r\n'), 'text/calendar', `${event.slug}.ics`);
    } else {
      const cell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const rows = [['name', 'email', 'ticket', 'status', 'checkin_code', 'registered_at'],
        ...attendees.map((a) => [a.name, a.email, a.tierName || '', a.status, a.checkinCode || '', a.createdAt])];
      saveBlob(rows.map((row) => row.map(cell).join(',')).join('\n') + '\n', 'text/csv', `${event.slug}-attendees.csv`);
    }
    toast('Download started.');
    return;
  }
  const path = kind === 'ics'
    ? `/api/events/${event.slug}/calendar.ics`
    : `/api/events/${event.id}/attendees.csv`;
  const res = await fetch(path, {
    headers: state.token ? { authorization: `Bearer ${state.token}` } : {},
  });
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  saveBlob(await res.blob(), res.headers.get('content-type') || 'application/octet-stream',
    kind === 'ics' ? `${event.slug}.ics` : `${event.slug}-attendees.csv`);
  toast('Download started.');
}

/* ---------------- demo dataset (static hosting) ---------------- */
const demoDb = (() => {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const iso = (days, hour) => {
    const d = new Date(now + days * day);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const venue = { id: 'ven_demo', name: 'Riverside Community Hall', address: '12 River Road', city: 'Kishoreganj', capacity: 220 };
  const seeds = [
    ['Open Source Maintainers Meetup', 'meetup', 6, 17, 120, 262, ['open-source', 'community'], 'Lightning talks, release stories, and a help desk for first-time contributors.'],
    ['Hands-on Web Accessibility Workshop', 'workshop', 9, 10, 60, 174, ['accessibility', 'web'], 'Audit a real site with keyboard and screen reader, then fix what you find.'],
    ['Community Hack Night: Civic Data', 'hackathon', 13, 18, 80, 24, ['hackathon', 'data'], 'Build small tools with open civic datasets. Teams formed on the night.'],
    ['Self-Hosting Circle: Own Your Stack', 'community', 4, 19, 200, 210, ['self-hosted', 'online'], 'Show-and-tell of home servers, backups, and tools that replace subscriptions.'],
    ['Study Skills Bootcamp for Exam Season', 'class', 16, 9, 150, 336, ['study', 'students'], 'Spaced repetition, past-paper drills, and a personal revision timetable.'],
    ['Neighborhood Repair Cafe', 'community', 20, 11, 90, 96, ['repair', 'volunteers'], 'Bring a broken lamp, bike, or jacket. Volunteer fixers help you repair it.'],
  ];
  const events = seeds.map(([title, category, days, hour, capacity, hue, tags, summary], i) => ({
    id: `evt_demo_${i}`,
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    ownerId: 'usr_demo', title, summary,
    description: `${summary}\n\nEveryone is welcome. Doors open 30 minutes early; bring your check-in code so entry stays fast.`,
    category, tags, status: 'published', startsAt: iso(days, hour), endsAt: iso(days, hour + 3),
    timezone: 'Asia/Dhaka', venueId: venue.id, onlineUrl: null, capacity, coverHue: hue,
    createdAt: new Date(now - i * day).toISOString(), venue,
    tiers: [
      { id: `tier_demo_${i}_a`, eventId: `evt_demo_${i}`, name: 'General admission', description: 'Free ticket, one per person.', priceCents: 0, currency: 'USD', quantity: capacity, availability: { state: 'available', remaining: capacity - 12 - i * 3 } },
      { id: `tier_demo_${i}_b`, eventId: `evt_demo_${i}`, name: 'Supporter', description: 'Helps cover venue and materials.', priceCents: 500, currency: 'USD', quantity: 20, availability: { state: 'available', remaining: 14 } },
    ],
    counts: { confirmed: 12 + i * 3, waitlisted: i === 1 ? 4 : 0, checkedIn: 0 },
    isFavorite: false, canManage: true,
  }));
  return {
    events,
    venues: [venue],
    tokens: [],
    audit: [],
    tickets: [],
    notifications: [{ id: 'ntf_demo', title: 'Welcome to the demo', body: 'This is static demo data. Self-host AssembleOS for the real thing.', read: false, createdAt: new Date(now).toISOString() }],
    agenda: [
      { id: 'ses_1', title: 'Welcome and community updates', speaker: 'Maya Rahman', startsAt: iso(6, 17), endsAt: iso(6, 17), room: 'Main hall', track: 'Main' },
      { id: 'ses_2', title: 'Shipping a release people trust', speaker: 'Arif Chowdhury', startsAt: iso(6, 18), endsAt: iso(6, 19), room: 'Main hall', track: 'Main' },
    ],
    announcements: [{ id: 'ann_1', title: 'Lightning talk slots open', body: 'Five-minute slots are open for maintainers.', createdAt: new Date(now).toISOString() }],
    feedback: [{ id: 'fbk_1', name: 'Rina', rating: 5, comment: 'Waitlist promotion just worked, no spreadsheet needed.', createdAt: new Date(now).toISOString() }],
    counter: 0,
  };
})();

async function demoApi(path, options = {}) {
  const method = options.method || 'GET';
  const body = options.body ? JSON.parse(options.body) : {};
  const [pathname, queryString] = path.split('?');
  const query = new URLSearchParams(queryString || '');
  const parts = pathname.split('/').filter(Boolean); // ['api', ...]
  const ok = (payload) => payload;
  const fail = (message) => { throw new Error(message); };

  if (pathname === '/api/meta') {
    return ok({
      categories: ['meetup', 'conference', 'workshop', 'hackathon', 'community', 'class', 'performance', 'sports', 'fundraiser', 'other'],
      stats: { users: 128, events: demoDb.events.length, publishedEvents: demoDb.events.length, registrations: 342, checkedIn: 96, byCategory: {} },
    });
  }
  if (pathname === '/api/auth/login' || pathname === '/api/auth/register') {
    return ok({ token: 'demo-token', user: { id: 'usr_demo', name: body.name || 'Demo Organizer', email: body.email || 'demo@example.org', role: 'admin' } });
  }
  if (pathname === '/api/me') return ok({ user: state.user });
  if (pathname === '/api/me/tickets') {
    const seq = (t) => Number(String(t.id).split('_').pop()) || 0;
    return ok({ tickets: [...demoDb.tickets].sort((a, b) => seq(b) - seq(a)) });
  }
  if (pathname === '/api/me/notifications') {
    return ok({ notifications: demoDb.notifications, unread: demoDb.notifications.filter((n) => !n.read).length });
  }
  if (pathname === '/api/me/notifications/read') { demoDb.notifications.forEach((n) => { n.read = true; }); return ok({ ok: true }); }
  if (pathname === '/api/auth/logout') return ok({ ok: true });
  if (pathname === '/api/me/api-tokens' && method === 'GET') return ok({ tokens: demoDb.tokens });
  if (pathname === '/api/me/api-tokens' && method === 'POST') {
    const record = { id: `tok_demo_${++demoDb.counter}`, name: body.name || 'API token', createdAt: new Date().toISOString(), lastUsedAt: null };
    demoDb.tokens.unshift(record);
    return ok({ token: 'aos_demo_token_not_real', id: record.id, name: record.name });
  }
  if (pathname === '/api/venues' && method === 'GET') return ok({ venues: demoDb.venues });
  if (pathname === '/api/venues' && method === 'POST') {
    if (!body.name || String(body.name).trim().length < 2) fail('venue name is required');
    const venue = { id: `ven_${++demoDb.counter}`, name: String(body.name).trim(), city: body.city || '', address: body.address || '', capacity: body.capacity ?? null };
    demoDb.venues.push(venue);
    return ok({ venue });
  }
  if (parts[1] === 'admin' && parts[2] === 'users' && parts[3] && method === 'PATCH') {
    if (!['admin', 'organizer', 'attendee'].includes(body.role)) fail('invalid role');
    if (state.user && parts[3] === state.user.id && body.role !== 'admin') fail('you cannot demote yourself');
    demoDb.audit.unshift({ at: new Date().toISOString(), action: 'user.role-changed', target: parts[3] });
    return ok({ user: { ...(state.user || {}), id: parts[3], role: body.role } });
  }
  if (pathname === '/api/admin/overview') {
    return ok({
      stats: { users: 128, events: demoDb.events.length, publishedEvents: demoDb.events.length, registrations: 342, checkedIn: 96 },
      users: [state.user].filter(Boolean), audit: demoDb.audit,
    });
  }
  if (pathname === '/api/events' && method === 'GET') {
    const mine = query.get('mine') === '1';
    let list = demoDb.events.filter((e) => (mine ? true : e.status === 'published'));
    if (!mine && query.get('upcoming') === '1') list = list.filter((e) => Date.parse(e.endsAt) >= Date.now());
    const q = (query.get('q') || '').toLowerCase();
    if (q) list = list.filter((e) => `${e.title} ${e.summary} ${(e.tags || []).join(' ')}`.toLowerCase().includes(q));
    if (query.get('category')) list = list.filter((e) => e.category === query.get('category'));
    if (query.get('sort') === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (query.get('sort') === 'newest') list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    else list.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    return ok({ events: list.map((e) => ({ ...e, canManage: Boolean(state.user) })) });
  }
  if (pathname === '/api/events' && method === 'POST') {
    if (!body.title || String(body.title).trim().length < 3) fail('title is required');
    const baseSlug = String(body.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
    let slug = baseSlug; let n = 2;
    while (demoDb.events.some((e) => e.slug === slug)) slug = `${baseSlug}-${n++}`;
    const event = {
      ...body, id: `evt_demo_new_${++demoDb.counter}`, slug,
      title: String(body.title).trim(),
      status: body.status === 'draft' ? 'draft' : 'published',
      tags: body.tags || [], coverHue: Number.isInteger(body.coverHue) ? body.coverHue : 262,
      venue: demoDb.venues.find((v) => v.id === body.venueId) || null,
      tiers: [], counts: { confirmed: 0, waitlisted: 0, checkedIn: 0 },
      isFavorite: false, canManage: true, createdAt: new Date().toISOString(),
    };
    demoDb.events.unshift(event);
    return ok({ event });
  }
  if (parts[1] === 'events' && parts[2]) {
    const event = demoDb.events.find((e) => e.id === parts[2] || e.slug === parts[2]);
    if (!event) fail('event not found');
    const action = parts[3];
    if (!action && method === 'GET') {
      if (event.status === 'draft' && !state.user) fail('event not found');
      const scoped = (items) => items.filter((item) => !item.eventId || item.eventId === event.id);
      return ok({
        event: { ...event, canManage: Boolean(state.user) },
        agenda: scoped(demoDb.agenda), announcements: scoped(demoDb.announcements), feedback: scoped(demoDb.feedback),
      });
    }
    if (!action && method === 'PATCH') { Object.assign(event, body); return ok({ event }); }
    if (!action && method === 'DELETE') {
      demoDb.events = demoDb.events.filter((e) => e.id !== event.id);
      return ok({ ok: true });
    }
    if (action === 'favorite') { event.isFavorite = !event.isFavorite; return ok({ isFavorite: event.isFavorite }); }
    if (action === 'register') {
      if (event.status !== 'published') fail('registration is not open for this event');
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      if (name.length < 2) fail('name is required');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('a valid email is required');
      const tier = event.tiers.find((t) => t.id === body.tierId) || event.tiers[0];
      if (!tier) fail('choose a ticket tier');
      if (demoDb.tickets.some((t) => t.eventId === event.id && t.email === email && t.status !== 'cancelled'))
        fail('this email already has a registration for the event');
      const tierFull = tier.availability && tier.availability.remaining <= 0;
      const eventFull = event.capacity != null && event.counts.confirmed >= event.capacity;
      const status = (tierFull || eventFull) ? 'waitlisted' : 'confirmed';
      const ticket = {
        id: `reg_demo_${++demoDb.counter}`, eventId: event.id, tierId: tier.id,
        name, email, status,
        checkinCode: Math.random().toString(16).slice(2, 10).toUpperCase(),
        createdAt: new Date().toISOString(),
        waitlistPosition: status === 'waitlisted' ? event.counts.waitlisted + 1 : null,
        event: { id: event.id, slug: event.slug, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, status: event.status },
        tierName: tier.name,
      };
      demoDb.tickets.push(ticket);
      if (status === 'confirmed') {
        event.counts.confirmed += 1;
        if (tier.availability) tier.availability.remaining = Math.max(0, tier.availability.remaining - 1);
      } else event.counts.waitlisted += 1;
      return ok({ registration: ticket });
    }
    if (action === 'tiers' && method === 'POST') {
      const tier = { id: `tier_demo_${++demoDb.counter}`, eventId: event.id, currency: 'USD', priceCents: 0, ...body, availability: { state: 'available', remaining: body.quantity } };
      event.tiers.push(tier);
      return ok({ tier });
    }
    if (action === 'agenda' && method === 'POST') {
      const session = { id: `ses_${++demoDb.counter}`, ...body, eventId: event.id };
      demoDb.agenda.push(session);
      return ok({ session, conflicts: [] });
    }
    if (action === 'announcements' && method === 'POST') {
      const announcement = { id: `ann_${++demoDb.counter}`, createdAt: new Date().toISOString(), ...body, eventId: event.id };
      demoDb.announcements.unshift(announcement);
      demoDb.notifications.unshift({ id: `ntf_${++demoDb.counter}`, title: `Update: ${event.title}`, body: announcement.title, read: false, createdAt: new Date().toISOString() });
      return ok({ announcement });
    }
    if (action === 'feedback' && method === 'POST') {
      const entry = { id: `fbk_${++demoDb.counter}`, createdAt: new Date().toISOString(), name: state.user?.name || 'Anonymous', ...body, eventId: event.id };
      demoDb.feedback.unshift(entry);
      return ok({ feedback: entry });
    }
    if (action === 'attendees') return ok({ attendees: demoDb.tickets.filter((t) => t.eventId === event.id) });
    if (action === 'analytics') {
      const regs = demoDb.tickets.filter((t) => t.eventId === event.id);
      const active = regs.filter((t) => t.status === 'confirmed' || t.status === 'checked_in');
      const feedback = demoDb.feedback.filter((f) => !f.eventId || f.eventId === event.id);
      const byDay = new Map();
      for (const t of regs) {
        const day = String(t.createdAt).slice(0, 10);
        byDay.set(day, (byDay.get(day) || 0) + 1);
      }
      return ok({
        analytics: {
          capacity: event.capacity, seatsTaken: event.counts.confirmed,
          fillRate: event.capacity ? Math.round((event.counts.confirmed / event.capacity) * 1000) / 10 : null,
          confirmed: event.counts.confirmed, checkedIn: event.counts.checkedIn,
          waitlisted: event.counts.waitlisted,
          cancelled: regs.filter((t) => t.status === 'cancelled').length,
          checkinRate: event.counts.confirmed ? Math.round((event.counts.checkedIn / event.counts.confirmed) * 1000) / 10 : 0,
          revenueCents: active.reduce((sum, t) => sum + (event.tiers.find((tier) => tier.id === t.tierId)?.priceCents || 0), 0),
          byTier: event.tiers.map((t) => ({
            tierId: t.id, name: t.name, quantity: t.quantity,
            sold: active.filter((r) => r.tierId === t.id).length,
            waitlisted: regs.filter((r) => r.tierId === t.id && r.status === 'waitlisted').length,
          })),
          registrationsByDay: [...byDay.entries()].sort().map(([day, count]) => ({ day, count })),
          feedbackCount: feedback.length,
          averageRating: feedback.length ? Math.round((feedback.reduce((sum, f) => sum + f.rating, 0) / feedback.length) * 10) / 10 : null,
        },
      });
    }
    if (action === 'checkin') {
      const ticket = demoDb.tickets.find((t) => t.eventId === event.id && t.checkinCode === String(body.code || '').trim().toUpperCase());
      if (!ticket || ticket.status === 'cancelled') fail('no registration matches that check-in code');
      if (ticket.status === 'waitlisted') fail('this attendee is still on the waitlist');
      const already = ticket.status === 'checked_in';
      if (!already) { ticket.status = 'checked_in'; event.counts.checkedIn += 1; }
      return ok({ registration: ticket, alreadyCheckedIn: already });
    }
    if (action === 'clone-series') {
      const count = Math.min(52, Math.max(2, Number(body.count) || 2));
      const stepDays = body.frequency === 'monthly' ? null : (body.frequency === 'biweekly' ? 14 : 7);
      const duration = Date.parse(event.endsAt) - Date.parse(event.startsAt);
      const created = [];
      for (let i = 1; i < count; i++) {
        const start = new Date(event.startsAt);
        if (stepDays) start.setDate(start.getDate() + stepDays * i);
        else start.setMonth(start.getMonth() + i);
        const baseSlug = event.slug.replace(/-\d+$/, '');
        let slug = `${baseSlug}-${i + 1}`; let n = 2;
        while (demoDb.events.some((e) => e.slug === slug)) slug = `${baseSlug}-${i + 1}-${n++}`;
        const copy = {
          ...event, id: `evt_demo_clone_${++demoDb.counter}`, slug,
          startsAt: start.toISOString(), endsAt: new Date(start.getTime() + duration).toISOString(),
          tiers: event.tiers.map((t) => ({ ...t, id: `tier_demo_${++demoDb.counter}`, availability: { state: 'available', remaining: t.quantity } })),
          counts: { confirmed: 0, waitlisted: 0, checkedIn: 0 },
          createdAt: new Date().toISOString(),
        };
        copy.tiers.forEach((t) => { t.eventId = copy.id; });
        demoDb.events.push(copy);
        created.push(copy.id);
      }
      return ok({ created });
    }
  }
  if (parts[1] === 'registrations' && parts[3] === 'cancel') {
    const ticket = demoDb.tickets.find((t) => t.id === parts[2]);
    if (!ticket) fail('registration not found');
    if (ticket.status === 'cancelled') fail('registration is already cancelled');
    if (ticket.status === 'checked_in') fail('checked-in registrations cannot be cancelled');
    const event = demoDb.events.find((e) => e.id === ticket.eventId);
    const wasConfirmed = ticket.status === 'confirmed';
    ticket.status = 'cancelled';
    ticket.waitlistPosition = null;
    let promoted = 0;
    if (event) {
      if (wasConfirmed) {
        event.counts.confirmed = Math.max(0, event.counts.confirmed - 1);
        const tier = event.tiers.find((t) => t.id === ticket.tierId);
        if (tier?.availability) tier.availability.remaining += 1;
        const next = demoDb.tickets.find((t) => t.eventId === event.id && t.status === 'waitlisted');
        if (next) {
          const nextTier = event.tiers.find((t) => t.id === next.tierId);
          if (!nextTier?.availability || nextTier.availability.remaining > 0) {
            next.status = 'confirmed';
            next.waitlistPosition = null;
            event.counts.confirmed += 1;
            event.counts.waitlisted = Math.max(0, event.counts.waitlisted - 1);
            if (nextTier?.availability) nextTier.availability.remaining -= 1;
            promoted = 1;
          }
        }
      } else {
        event.counts.waitlisted = Math.max(0, event.counts.waitlisted - 1);
      }
      let position = 1;
      for (const t of demoDb.tickets) {
        if (t.eventId === event.id && t.status === 'waitlisted') t.waitlistPosition = position++;
      }
    }
    return ok({ registration: ticket, promoted });
  }
  return fail(`demo mode: ${method} ${pathname} is not available`);
}

/* ---------------- chrome ---------------- */
function renderChrome() {
  $('#demo-badge').hidden = !state.demo;
  $('#nav-admin').hidden = !(state.user && state.user.role === 'admin');
  $('#btn-notifications').hidden = !state.user;
  const authBtn = $('#btn-auth');
  authBtn.textContent = state.user ? `${state.user.name.split(' ')[0]} · Log out` : 'Log in';
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === state.view);
  });
  if (state.stats) {
    $('#footer-stats').textContent = `${state.stats.publishedEvents} published events · ${state.stats.registrations} registrations`;
  }
}

async function refreshNotifications() {
  if (!state.user) return;
  try {
    const { unread } = await api('/api/me/notifications');
    const badge = $('#notif-count');
    badge.hidden = unread === 0;
    badge.textContent = unread;
  } catch { /* non-fatal */ }
}

function openModal(html) {
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $('.modal-backdrop').addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-backdrop')) closeModal();
  });
}
function closeModal() { $('#modal-root').innerHTML = ''; }

function authModal(mode = 'login') {
  const isLogin = mode === 'login';
  openModal(`
    <div class="close-row"><h2>${isLogin ? 'Welcome back' : 'Create your account'}</h2>
    <button class="icon-btn" id="modal-close" aria-label="Close">✕</button></div>
    ${state.demo ? '<p class="small">Demo mode: any email and password work.</p>' : ''}
    <form id="auth-form">
      ${isLogin ? '' : '<div class="field"><label for="auth-name">Name</label><input id="auth-name" required autocomplete="name"></div>'}
      <div class="field"><label for="auth-email">Email</label><input id="auth-email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="auth-password">Password</label><input id="auth-password" type="password" required autocomplete="${isLogin ? 'current-password' : 'new-password'}"></div>
      <button class="btn btn-primary" style="width:100%">${isLogin ? 'Log in' : 'Create account'}</button>
    </form>
    <p class="small" style="text-align:center">
      ${isLogin ? 'New here? <a href="#" id="auth-switch">Create an account</a>' : 'Already registered? <a href="#" id="auth-switch">Log in</a>'}
    </p>
    ${!state.demo && isLogin ? '<p class="small">Seeded demo accounts: admin@assembleos.local / assemble-admin · maya@example.org / organizer-demo · demo@example.org / attendee-demo</p>' : ''}
  `);
  $('#modal-close').onclick = closeModal;
  $('#auth-switch').onclick = (e) => { e.preventDefault(); authModal(isLogin ? 'register' : 'login'); };
  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        email: $('#auth-email').value,
        password: $('#auth-password').value,
        ...(isLogin ? {} : { name: $('#auth-name').value }),
      };
      const data = await post(`/api/auth/${isLogin ? 'login' : 'register'}`, payload);
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('assembleos-token', data.token);
      closeModal();
      renderChrome();
      refreshNotifications();
      toast(`Welcome, ${state.user.name.split(' ')[0]}.`);
      render();
    } catch (err) { toast(err.message, true); }
  };
}

async function logout() {
  try { await post('/api/auth/logout'); } catch { /* ignore */ }
  state.token = null;
  state.user = null;
  localStorage.removeItem('assembleos-token');
  renderChrome();
  render();
}

/* ---------------- views ---------------- */
function eventCard(event) {
  const fill = event.capacity ? Math.min(100, Math.round((event.counts.confirmed / event.capacity) * 100)) : 0;
  const place = event.venue ? `${event.venue.name}, ${event.venue.city}` : (event.onlineUrl ? 'Online' : 'Venue TBA');
  return `
  <article class="card">
    <div class="card-cover" style="${coverStyle(event)}">
      <button class="fav" data-fav="${event.id}" title="Save event" aria-label="Save event">${event.isFavorite ? '♥' : '♡'}</button>
    </div>
    <div class="card-body">
      <div><span class="badge">${esc(event.category)}</span>
      ${event.counts.waitlisted ? `<span class="badge badge-warn">${event.counts.waitlisted} waitlisted</span>` : ''}</div>
      <h3>${esc(event.title)}</h3>
      <p class="summary">${esc(event.summary)}</p>
      <div class="meta"><span>🗓 ${fmtDate(event.startsAt)}</span><span>📍 ${esc(place)}</span></div>
      <div class="tags">${(event.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>
      ${event.capacity ? `<div class="capacity-bar"><i class="${fill >= 100 ? 'full' : ''}" style="width:${fill}%"></i></div>
      <div class="meta"><span>${event.counts.confirmed}/${event.capacity} seats taken</span></div>` : ''}
      <div><button class="btn btn-primary btn-sm" data-open="${event.slug}">View &amp; register</button></div>
    </div>
  </article>`;
}

let restoreSearchFocus = false;
async function viewDiscover() {
  const params = new URLSearchParams({ upcoming: '1', sort: state.filters.sort });
  if (state.filters.q) params.set('q', state.filters.q);
  if (state.filters.category) params.set('category', state.filters.category);
  const { events } = await api(`/api/events?${params}`);
  state.events = events;
  const stats = state.stats || {};
  app.innerHTML = `
    <section class="hero">
      <h1>Your community, your events, your server.</h1>
      <p>AssembleOS is a self-hosted event platform: ticket tiers, RSVPs, fair waitlists,
      check-in codes, agendas, announcements, and analytics — with no per-ticket fees and no data rent.</p>
      <div class="hero-stats">
        <div><strong>${stats.publishedEvents ?? events.length}</strong><span>published events</span></div>
        <div><strong>${stats.registrations ?? 0}</strong><span>registrations</span></div>
        <div><strong>${stats.users ?? 0}</strong><span>members</span></div>
        <div><strong>0</strong><span>runtime dependencies</span></div>
      </div>
    </section>
    <div class="toolbar">
      <input class="grow" id="filter-q" type="search" placeholder="Search events, tags, topics…" value="${esc(state.filters.q)}">
      <select id="filter-category" aria-label="Category">
        <option value="">All categories</option>
        ${state.categories.map((c) => `<option value="${c}" ${state.filters.category === c ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <select id="filter-sort" aria-label="Sort">
        ${[['soonest', 'Soonest first'], ['newest', 'Recently added'], ['title', 'Title A–Z']]
          .map(([v, label]) => `<option value="${v}" ${state.filters.sort === v ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
    </div>
    ${events.length ? `<div class="cards">${events.map(eventCard).join('')}</div>`
      : '<div class="panel empty"><h2>No events match</h2><p>Try a different search, or organize the first one.</p></div>'}
  `;
  if (restoreSearchFocus) {
    restoreSearchFocus = false;
    const input = $('#filter-q');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  let debounce;
  $('#filter-q').oninput = (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.filters.q = e.target.value;
      restoreSearchFocus = true;
      viewDiscover();
    }, 300);
  };
  $('#filter-category').onchange = (e) => { state.filters.category = e.target.value; viewDiscover(); };
  $('#filter-sort').onchange = (e) => { state.filters.sort = e.target.value; viewDiscover(); };
  bindCards();
}

function bindCards() {
  app.querySelectorAll('[data-open]').forEach((btn) => {
    btn.onclick = () => openEvent(btn.dataset.open);
  });
  app.querySelectorAll('[data-fav]').forEach((btn) => {
    btn.onclick = async () => {
      if (!state.user) return authModal();
      try {
        const { isFavorite } = await post(`/api/events/${btn.dataset.fav}/favorite`);
        btn.textContent = isFavorite ? '♥' : '♡';
      } catch (err) { toast(err.message, true); }
    };
  });
}

async function openEvent(slug) {
  state.view = 'event';
  app.innerHTML = '<p class="loading">Loading event…</p>';
  try {
    state.detail = await api(`/api/events/${encodeURIComponent(slug)}`);
    state.selectedTier = state.detail.event.tiers.find((t) => t.availability.state === 'available')?.id
      || state.detail.event.tiers[0]?.id || null;
    renderChrome();
    viewEvent();
  } catch (err) {
    app.innerHTML = `<div class="panel empty"><h2>Event not found</h2><p>${esc(err.message)}</p></div>`;
  }
}

function tierRow(tier) {
  const a = tier.availability;
  const stateLabel = {
    available: `${a.remaining} left`, sold_out: 'Sold out — waitlist open',
    not_on_sale: 'Not on sale yet', sale_ended: 'Sales ended',
  }[a.state];
  return `
  <div class="tier ${state.selectedTier === tier.id ? 'selected' : ''}" data-tier="${tier.id}" role="button" tabindex="0">
    <div><strong>${esc(tier.name)}</strong><div class="small">${esc(tier.description || '')}</div>
    <span class="badge ${a.state === 'available' ? 'badge-good' : 'badge-warn'}">${stateLabel}</span></div>
    <div class="price">${fmtPrice(tier.priceCents, tier.currency)}</div>
  </div>`;
}

function viewEvent() {
  const { event, agenda, announcements, feedback } = state.detail;
  const place = event.venue
    ? `${event.venue.name} · ${event.venue.address}, ${event.venue.city}`
    : (event.onlineUrl ? `Online: ${event.onlineUrl}` : 'Venue to be announced');
  const avg = feedback.length
    ? (feedback.reduce((s, f) => s + f.rating, 0) / feedback.length).toFixed(1) : null;
  app.innerHTML = `
    <button class="btn btn-sm" id="back-btn">← All events</button>
    <div class="detail-cover" style="${coverStyle(event)}; margin-top:1rem"></div>
    <div class="detail-grid">
      <div>
        <section class="panel">
          <span class="badge">${esc(event.category)}</span>
          <span class="badge ${event.status === 'published' ? 'badge-good' : 'badge-warn'}">${esc(event.status)}</span>
          <h2 style="font-size:1.7rem; margin:0.5rem 0">${esc(event.title)}</h2>
          <div class="meta" style="margin-bottom:0.8rem">
            <span>🗓 ${fmtDate(event.startsAt)} → ${fmtDate(event.endsAt)}</span>
            <span>📍 ${esc(place)}</span>
            <span>👥 ${event.counts.confirmed}${event.capacity ? `/${event.capacity}` : ''} confirmed</span>
          </div>
          <p>${esc(event.description || event.summary).replace(/\n/g, '<br>')}</p>
          <div class="tags">${(event.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>
          <p style="margin-top:1rem">
            <button class="btn btn-sm" id="ics-btn">Add to calendar (.ics)</button>
            <button class="btn btn-sm" id="fav-btn">${event.isFavorite ? '♥ Saved' : '♡ Save event'}</button>
          </p>
        </section>
        ${agenda.length ? `<section class="panel"><h2>Agenda</h2>${agenda.map((s) => `
          <div class="agenda-item"><div class="agenda-time">${fmtDate(s.startsAt)}</div>
          <div><strong>${esc(s.title)}</strong><div class="small">${esc(s.speaker || '')}${s.room ? ` · ${esc(s.room)}` : ''}${s.track ? ` · ${esc(s.track)} track` : ''}</div></div></div>`).join('')}</section>` : ''}
        ${announcements.length ? `<section class="panel"><h2>Announcements</h2>${announcements.map((a) => `
          <div class="notif-item"><strong>${esc(a.title)}</strong><div>${esc(a.body)}</div>
          <div class="small">${fmtDate(a.createdAt)}</div></div>`).join('')}</section>` : ''}
        <section class="panel">
          <h2>Feedback ${avg ? `<span class="stars">${'★'.repeat(Math.round(avg))}</span> <span class="small">${avg} average</span>` : ''}</h2>
          ${feedback.length ? feedback.map((f) => `
            <div class="notif-item"><span class="stars">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</span>
            <strong>${esc(f.name)}</strong><div>${esc(f.comment)}</div></div>`).join('')
            : '<p class="small">No feedback yet. Attended? Leave the first review.</p>'}
          <form id="feedback-form" style="margin-top:1rem">
            <div class="grid-2">
              <div class="field"><label for="fb-rating">Rating</label>
                <select id="fb-rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} star${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
              <div class="field"><label for="fb-name">Name</label>
                <input id="fb-name" value="${esc(state.user?.name || '')}" placeholder="Your name"></div>
            </div>
            <div class="field"><label for="fb-comment">Comment</label><textarea id="fb-comment" rows="2"></textarea></div>
            <button class="btn">Post feedback</button>
          </form>
        </section>
      </div>
      <div>
        <section class="panel">
          <h2>Tickets</h2>
          ${event.tiers.length ? event.tiers.map(tierRow).join('') : '<p class="small">No ticket tiers yet.</p>'}
          <form id="register-form">
            <div class="field"><label for="reg-name">Name</label>
              <input id="reg-name" required value="${esc(state.user?.name || '')}"></div>
            <div class="field"><label for="reg-email">Email</label>
              <input id="reg-email" type="email" required value="${esc(state.user?.email || '')}"></div>
            <button class="btn btn-primary" style="width:100%" ${event.tiers.length ? '' : 'disabled'}>Register</button>
            <p class="small">Sold out? Register anyway — the waitlist promotes automatically when a seat opens.</p>
          </form>
        </section>
        ${event.canManage ? '<section class="panel" id="organizer-tools"><h2>Organizer tools</h2><p class="loading">Loading…</p></section>'
          : `<section class="panel"><h2>Organizer tools</h2><p class="small">${state.demo ? 'Log in with any email and password to explore check-in, analytics, tiers, agenda and exports for this demo event.' : 'Log in as the organizer to manage this event.'}</p><button class="btn btn-sm" id="org-tools-login">Log in</button></section>`}
      </div>
    </div>
  `;
  $('#back-btn').onclick = () => { state.view = 'discover'; renderChrome(); render(); };
  $('#ics-btn').onclick = async () => {
    try { await downloadExport('ics', event); } catch (err) { toast(err.message, true); }
  };
  $('#fav-btn').onclick = async () => {
    if (!state.user) return authModal();
    try {
      const { isFavorite } = await post(`/api/events/${event.id}/favorite`);
      event.isFavorite = isFavorite;
      viewEvent();
    } catch (err) { toast(err.message, true); }
  };
  app.querySelectorAll('[data-tier]').forEach((el) => {
    el.onclick = () => { state.selectedTier = el.dataset.tier; viewEvent(); };
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.selectedTier = el.dataset.tier;
        viewEvent();
      }
    };
  });
  $('#register-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const { registration } = await post(`/api/events/${event.id}/register`, {
        tierId: state.selectedTier, name: $('#reg-name').value, email: $('#reg-email').value,
      });
      toast(registration.status === 'confirmed'
        ? `Ticket confirmed. Check-in code: ${registration.checkinCode}`
        : `You are waitlist position ${registration.waitlistPosition}. We will notify you if a seat opens.`);
      openEvent(event.slug);
      refreshNotifications();
    } catch (err) { toast(err.message, true); }
  };
  $('#feedback-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await post(`/api/events/${event.id}/feedback`, {
        rating: Number($('#fb-rating').value), name: $('#fb-name').value, comment: $('#fb-comment').value,
      });
      toast('Thanks for the feedback.');
      openEvent(event.slug);
    } catch (err) { toast(err.message, true); }
  };
  const orgLogin = $('#org-tools-login');
  if (orgLogin) orgLogin.onclick = () => authModal();
  if (event.canManage) loadOrganizerTools(event);
}

async function loadOrganizerTools(event) {
  const root = $('#organizer-tools');
  if (!root) return;
  try {
    const [{ attendees }, { analytics }] = await Promise.all([
      api(`/api/events/${event.id}/attendees`),
      api(`/api/events/${event.id}/analytics`),
    ]);
    const maxDay = Math.max(1, ...analytics.registrationsByDay.map((d) => d.count));
    root.innerHTML = `
      <h2>Organizer tools</h2>
      <div class="stat-grid">
        <div class="stat"><strong>${analytics.seatsTaken}</strong><span>seats taken${analytics.fillRate != null ? ` (${analytics.fillRate}%)` : ''}</span></div>
        <div class="stat"><strong>${analytics.checkedIn}</strong><span>checked in (${analytics.checkinRate}%)</span></div>
        <div class="stat"><strong>${analytics.waitlisted}</strong><span>waitlisted</span></div>
        <div class="stat"><strong>${fmtPrice(analytics.revenueCents)}</strong><span>ticket value</span></div>
      </div>
      ${analytics.registrationsByDay.length ? `<h3>Registrations by day</h3>${analytics.registrationsByDay.map((d) => `
        <div class="bar-row"><span>${esc(d.day)}</span>
        <div class="capacity-bar"><i style="width:${Math.round((d.count / maxDay) * 100)}%"></i></div>
        <span>${d.count}</span></div>`).join('')}` : ''}
      <form id="checkin-form" style="margin:1rem 0">
        <div class="field"><label for="checkin-code">Check in by code</label>
        <input id="checkin-code" placeholder="8-character code" style="text-transform:uppercase"></div>
        <button class="btn btn-primary btn-sm">Check in</button>
        <button class="btn btn-sm" type="button" id="export-csv">Export CSV</button>
      </form>
      <div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Ticket</th><th>Status</th><th>Code</th></tr></thead>
        <tbody>${attendees.length ? attendees.map((a) => `<tr>
          <td>${esc(a.name)}<div class="small">${esc(a.email)}</div></td>
          <td>${esc(a.tierName || '')}</td>
          <td><span class="badge ${a.status === 'confirmed' || a.status === 'checked_in' ? 'badge-good' : a.status === 'waitlisted' ? 'badge-warn' : 'badge-bad'}">${esc(a.status.replace('_', ' '))}</span></td>
          <td class="mono">${esc(a.checkinCode || '')}</td></tr>`).join('')
          : '<tr><td colspan="4">No registrations yet.</td></tr>'}</tbody>
      </table></div>
      <details style="margin-top:1rem"><summary><strong>Add ticket tier</strong></summary>
        <form id="tier-form" style="margin-top:0.8rem">
          <div class="grid-2">
            <div class="field"><label>Name</label><input id="tier-name" required></div>
            <div class="field"><label>Quantity</label><input id="tier-qty" type="number" min="1" value="50" required></div>
            <div class="field"><label>Price (USD, 0 = free)</label><input id="tier-price" type="number" min="0" step="0.01" value="0"></div>
            <div class="field"><label>Description</label><input id="tier-desc"></div>
          </div>
          <button class="btn btn-sm">Add tier</button>
        </form></details>
      <details style="margin-top:0.6rem"><summary><strong>Post announcement</strong></summary>
        <form id="announce-form" style="margin-top:0.8rem">
          <div class="field"><label>Title</label><input id="ann-title" required></div>
          <div class="field"><label>Message</label><textarea id="ann-body" rows="2" required></textarea></div>
          <button class="btn btn-sm">Notify attendees</button>
        </form></details>
      <details style="margin-top:0.6rem"><summary><strong>Add agenda session</strong></summary>
        <form id="agenda-form" style="margin-top:0.8rem">
          <div class="field"><label>Title</label><input id="ag-title" required></div>
          <div class="grid-2">
            <div class="field"><label>Speaker</label><input id="ag-speaker"></div>
            <div class="field"><label>Room</label><input id="ag-room"></div>
            <div class="field"><label>Starts</label><input id="ag-start" type="datetime-local" required></div>
            <div class="field"><label>Ends</label><input id="ag-end" type="datetime-local" required></div>
          </div>
          <button class="btn btn-sm">Add session</button>
        </form></details>
      <details style="margin-top:0.6rem"><summary><strong>Repeat this event</strong></summary>
        <form id="series-form" style="margin-top:0.8rem">
          <div class="grid-2">
            <div class="field"><label>Frequency</label>
              <select id="series-freq"><option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option><option value="monthly">Monthly</option></select></div>
            <div class="field"><label>Total occurrences</label><input id="series-count" type="number" min="2" max="52" value="4"></div>
          </div>
          <button class="btn btn-sm">Create series copies</button>
        </form></details>
      <div style="margin-top:1rem; display:flex; gap:0.5rem; flex-wrap:wrap">
        <button class="btn btn-sm" id="toggle-status">${event.status === 'published' ? 'Unpublish (draft)' : 'Publish'}</button>
        <button class="btn btn-sm btn-danger" id="delete-event">Delete event</button>
      </div>
    `;
    $('#export-csv').onclick = async () => {
      try { await downloadExport('csv', event, attendees); } catch (err) { toast(err.message, true); }
    };
    $('#checkin-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const data = await post(`/api/events/${event.id}/checkin`, { code: $('#checkin-code').value });
        toast(data.alreadyCheckedIn ? `${data.registration.name} was already checked in.` : `Checked in: ${data.registration.name}`);
        openEvent(event.slug);
      } catch (err) { toast(err.message, true); }
    };
    $('#tier-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await post(`/api/events/${event.id}/tiers`, {
          name: $('#tier-name').value, quantity: Number($('#tier-qty').value),
          priceCents: Math.round(Number($('#tier-price').value) * 100), description: $('#tier-desc').value,
        });
        toast('Ticket tier added.');
        openEvent(event.slug);
      } catch (err) { toast(err.message, true); }
    };
    $('#announce-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await post(`/api/events/${event.id}/announcements`, { title: $('#ann-title').value, body: $('#ann-body').value });
        toast('Announcement posted and attendees notified.');
        openEvent(event.slug);
      } catch (err) { toast(err.message, true); }
    };
    $('#agenda-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const data = await post(`/api/events/${event.id}/agenda`, {
          title: $('#ag-title').value, speaker: $('#ag-speaker').value, room: $('#ag-room').value,
          startsAt: new Date($('#ag-start').value).toISOString(),
          endsAt: new Date($('#ag-end').value).toISOString(),
        });
        toast(data.conflicts?.length ? 'Session added — warning: room/speaker conflict detected.' : 'Session added.', Boolean(data.conflicts?.length));
        openEvent(event.slug);
      } catch (err) { toast(err.message, true); }
    };
    $('#series-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const { created } = await post(`/api/events/${event.id}/clone-series`, {
          frequency: $('#series-freq').value, count: Number($('#series-count').value),
        });
        toast(`Created ${created.length} additional occurrence(s).`);
      } catch (err) { toast(err.message, true); }
    };
    $('#toggle-status').onclick = async () => {
      try {
        await api(`/api/events/${event.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: event.status === 'published' ? 'draft' : 'published' }),
        });
        openEvent(event.slug);
      } catch (err) { toast(err.message, true); }
    };
    $('#delete-event').onclick = async () => {
      if (!confirm(`Delete "${event.title}" permanently?`)) return;
      try {
        await api(`/api/events/${event.id}`, { method: 'DELETE' });
        toast('Event deleted.');
        state.view = 'discover';
        renderChrome();
        render();
      } catch (err) { toast(err.message, true); }
    };
  } catch (err) {
    root.innerHTML = `<h2>Organizer tools</h2><p class="small">${esc(err.message)}</p>`;
  }
}

async function viewTickets() {
  if (!state.user) {
    app.innerHTML = '<div class="panel empty"><h2>Log in to see your tickets</h2><p>Your registrations and check-in codes live here.</p><button class="btn btn-primary" id="tickets-login">Log in</button></div>';
    $('#tickets-login').onclick = () => authModal();
    return;
  }
  const { tickets } = await api('/api/me/tickets');
  app.innerHTML = `
    <h1>My tickets</h1>
    ${tickets.length ? tickets.map((t) => `
      <div class="ticket">
        <div>
          <strong>${esc(t.event?.title || 'Event')}</strong>
          <div class="small">${t.event ? fmtDate(t.event.startsAt) : ''} · ${esc(t.tierName || '')}</div>
          <span class="badge ${t.status === 'confirmed' || t.status === 'checked_in' ? 'badge-good' : t.status === 'waitlisted' ? 'badge-warn' : 'badge-bad'}">
            ${esc(t.status.replace('_', ' '))}${t.waitlistPosition ? ` · position ${t.waitlistPosition}` : ''}</span>
        </div>
        <div>
          <div class="small" style="text-align:center">Check-in code</div>
          <div class="checkin-code">${esc(t.checkinCode || '—')}</div>
        </div>
        ${t.status === 'confirmed' || t.status === 'waitlisted'
          ? `<button class="btn btn-sm btn-danger" data-cancel="${t.id}">Cancel registration</button>` : ''}
      </div>`).join('')
      : '<div class="panel empty"><h2>No tickets yet</h2><p>Find an event on the Discover page and register.</p></div>'}
  `;
  app.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Cancel this registration? Your seat goes to the waitlist.')) return;
      try {
        const { promoted } = await post(`/api/registrations/${btn.dataset.cancel}/cancel`);
        toast(promoted ? 'Cancelled. A waitlisted attendee was promoted.' : 'Registration cancelled.');
        viewTickets();
      } catch (err) { toast(err.message, true); }
    };
  });
}

async function viewOrganize() {
  if (!state.user) {
    app.innerHTML = '<div class="panel empty"><h2>Log in to organize</h2><p>Create events, ticket tiers, and agendas for your community.</p><button class="btn btn-primary" id="org-login">Log in</button></div>';
    $('#org-login').onclick = () => authModal();
    return;
  }
  const [{ events }, { venues }, { tokens }] = await Promise.all([
    api('/api/events?mine=1&sort=soonest'),
    api('/api/venues'),
    api('/api/me/api-tokens').catch(() => ({ tokens: [] })),
  ]);
  app.innerHTML = `
    <h1>Organize</h1>
    <div class="detail-grid">
      <section class="panel">
        <h2>Create an event</h2>
        <form id="event-form">
          <div class="field"><label>Title</label><input id="ev-title" required minlength="3" placeholder="Community Demo Night"></div>
          <div class="field"><label>Summary</label><input id="ev-summary" placeholder="One line that sells the evening"></div>
          <div class="field"><label>Description</label><textarea id="ev-description" rows="3"></textarea></div>
          <div class="grid-2">
            <div class="field"><label>Category</label>
              <select id="ev-category">${state.categories.map((c) => `<option value="${c}">${c}</option>`).join('')}</select></div>
            <div class="field"><label>Capacity (blank = unlimited)</label><input id="ev-capacity" type="number" min="1"></div>
            <div class="field"><label>Starts</label><input id="ev-start" type="datetime-local" required></div>
            <div class="field"><label>Ends</label><input id="ev-end" type="datetime-local" required></div>
            <div class="field"><label>Venue</label>
              <select id="ev-venue"><option value="">Online / TBA</option>
              ${venues.map((v) => `<option value="${v.id}">${esc(v.name)} (${esc(v.city)})</option>`).join('')}</select></div>
            <div class="field"><label>Online URL (if virtual)</label><input id="ev-online" type="url" placeholder="https://…"></div>
            <div class="field"><label>Tags (comma separated)</label><input id="ev-tags" placeholder="community, talks"></div>
            <div class="field"><label>Status</label>
              <select id="ev-status"><option value="published">Published</option><option value="draft">Draft</option></select></div>
          </div>
          <button class="btn btn-primary">Create event</button>
          <p class="small">Add ticket tiers, agenda, and announcements from the event page afterwards.</p>
        </form>
        <details><summary><strong>Add a venue</strong></summary>
          <form id="venue-form" style="margin-top:0.8rem">
            <div class="grid-2">
              <div class="field"><label>Name</label><input id="ven-name" required></div>
              <div class="field"><label>City</label><input id="ven-city"></div>
              <div class="field"><label>Address</label><input id="ven-address"></div>
              <div class="field"><label>Capacity</label><input id="ven-capacity" type="number" min="1"></div>
            </div>
            <button class="btn btn-sm">Add venue</button>
          </form></details>
      </section>
      <div>
        <section class="panel">
          <h2>Your events</h2>
          ${events.length ? events.map((e) => `
            <div class="notif-item">
              <strong>${esc(e.title)}</strong>
              <span class="badge ${e.status === 'published' ? 'badge-good' : 'badge-warn'}">${esc(e.status)}</span>
              <div class="small">${fmtDate(e.startsAt)} · ${e.counts.confirmed} confirmed · ${e.counts.waitlisted} waitlisted</div>
              <button class="btn btn-sm" data-open="${e.slug}">Manage</button>
            </div>`).join('') : '<p class="small">No events yet. Create your first one.</p>'}
        </section>
        <section class="panel">
          <h2>API tokens</h2>
          <p class="small">Use a token with the CLI or your own scripts: <span class="mono">x-api-key: aos_…</span></p>
          ${tokens.length ? tokens.map((t) => `<div class="notif-item"><strong>${esc(t.name)}</strong>
            <div class="small">Created ${fmtDate(t.createdAt)}${t.lastUsedAt ? ` · last used ${fmtDate(t.lastUsedAt)}` : ''}</div></div>`).join('')
            : '<p class="small">No tokens yet.</p>'}
          <form id="token-form" style="margin-top:0.8rem">
            <div class="field"><label>Token name</label><input id="token-name" placeholder="Door check-in script"></div>
            <button class="btn btn-sm">Create token</button>
          </form>
          <p class="small mono" id="token-output"></p>
        </section>
      </div>
    </div>
  `;
  bindCards();
  $('#event-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const { event } = await post('/api/events', {
        title: $('#ev-title').value, summary: $('#ev-summary').value,
        description: $('#ev-description').value, category: $('#ev-category').value,
        capacity: $('#ev-capacity').value ? Number($('#ev-capacity').value) : null,
        startsAt: new Date($('#ev-start').value).toISOString(),
        endsAt: new Date($('#ev-end').value).toISOString(),
        venueId: $('#ev-venue').value || null, onlineUrl: $('#ev-online').value || null,
        tags: $('#ev-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
        status: $('#ev-status').value,
        coverHue: Math.floor(Math.random() * 360),
      });
      toast('Event created. Now add ticket tiers.');
      openEvent(event.slug);
    } catch (err) { toast(err.message, true); }
  };
  $('#venue-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await post('/api/venues', {
        name: $('#ven-name').value, city: $('#ven-city').value, address: $('#ven-address').value,
        capacity: $('#ven-capacity').value ? Number($('#ven-capacity').value) : null,
      });
      toast('Venue added.');
      viewOrganize();
    } catch (err) { toast(err.message, true); }
  };
  $('#token-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await post('/api/me/api-tokens', { name: $('#token-name').value || 'API token' });
      $('#token-output').textContent = `Copy now, shown once: ${data.token}`;
      toast('API token created.');
    } catch (err) { toast(err.message, true); }
  };
}

async function viewAdmin() {
  if (!state.user || state.user.role !== 'admin') {
    app.innerHTML = '<div class="panel empty"><h2>Admin only</h2><p>Log in with an admin account.</p></div>';
    return;
  }
  const data = await api('/api/admin/overview');
  const s = data.stats;
  app.innerHTML = `
    <h1>Admin overview</h1>
    <div class="stat-grid">
      <div class="stat"><strong>${s.users}</strong><span>users</span></div>
      <div class="stat"><strong>${s.events}</strong><span>events (${s.publishedEvents} published)</span></div>
      <div class="stat"><strong>${s.registrations}</strong><span>active registrations</span></div>
      <div class="stat"><strong>${s.checkedIn}</strong><span>check-ins</span></div>
    </div>
    <section class="panel"><h2>Users</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Change</th></tr></thead>
        <tbody>${data.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
          <td><span class="badge">${esc(u.role)}</span></td>
          <td><select data-role="${u.id}" style="width:auto">
            ${['attendee', 'organizer', 'admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select></td></tr>`).join('')}</tbody>
      </table></div>
    </section>
    <section class="panel"><h2>Recent audit log</h2>
      ${data.audit.length ? `<div class="table-wrap"><table>
        <thead><tr><th>When</th><th>Action</th><th>Target</th></tr></thead>
        <tbody>${data.audit.slice(0, 30).map((a) => `<tr><td>${fmtDate(a.at)}</td><td>${esc(a.action)}</td><td class="mono">${esc(a.target || '')}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="small">No audit entries yet.</p>'}
    </section>
  `;
  app.querySelectorAll('[data-role]').forEach((select) => {
    select.onchange = async () => {
      try {
        await api(`/api/admin/users/${select.dataset.role}`, {
          method: 'PATCH', body: JSON.stringify({ role: select.value }),
        });
        toast('Role updated.');
      } catch (err) { toast(err.message, true); viewAdmin(); }
    };
  });
}

async function render() {
  try {
    if (state.view === 'discover') await viewDiscover();
    else if (state.view === 'tickets') await viewTickets();
    else if (state.view === 'organize') await viewOrganize();
    else if (state.view === 'admin') await viewAdmin();
    else if (state.view === 'event' && state.detail) viewEvent();
  } catch (err) {
    app.innerHTML = `<div class="panel empty"><h2>Something went wrong</h2><p>${esc(err.message)}</p></div>`;
  }
  renderChrome();
}

/* ---------------- boot ---------------- */
document.querySelectorAll('[data-nav]').forEach((el) => {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    state.view = el.dataset.nav;
    renderChrome();
    render();
  });
});
$('#btn-auth').onclick = () => (state.user ? logout() : authModal());
$('#btn-theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('assembleos-theme', next);
};
$('#btn-notifications').onclick = async () => {
  try {
    const { notifications } = await api('/api/me/notifications');
    openModal(`
      <div class="close-row"><h2>Notifications</h2>
      <button class="icon-btn" id="modal-close" aria-label="Close">✕</button></div>
      ${notifications.length ? notifications.map((n) => `
        <div class="notif-item ${n.read ? '' : 'unread'}"><strong>${esc(n.title)}</strong>
        <div>${esc(n.body)}</div><div class="small">${fmtDate(n.createdAt)}</div></div>`).join('')
        : '<p class="small">Nothing yet.</p>'}
    `);
    $('#modal-close').onclick = closeModal;
    await post('/api/me/notifications/read');
    refreshNotifications();
  } catch (err) { toast(err.message, true); }
};

if (localStorage.getItem('assembleos-theme') === 'dark') {
  document.documentElement.dataset.theme = 'dark';
}

(async function boot() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('/api/health', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('no api');
  } catch {
    state.demo = true;
  }
  try {
    const meta = await api('/api/meta');
    state.categories = meta.categories;
    state.stats = meta.stats;
  } catch { /* stats are decorative */ }
  if (state.token && !state.demo) {
    try {
      const { user } = await api('/api/me');
      state.user = user;
    } catch {
      state.token = null;
      localStorage.removeItem('assembleos-token');
    }
  }
  renderChrome();
  refreshNotifications();
  render();
  if (!state.demo && 'EventSource' in window) {
    const stream = new EventSource('/api/stream');
    stream.addEventListener('registrations', () => {
      if (state.view === 'discover') viewDiscover();
      if (state.view === 'event' && state.detail) openEvent(state.detail.event.slug);
    });
    stream.addEventListener('events', () => {
      if (state.view === 'discover') viewDiscover();
    });
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
