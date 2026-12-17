// AssembleOS HTTP server: REST API + static PWA + SSE realtime updates.
// Zero runtime dependencies; Node.js >= 20 standard library only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.mjs';
import {
  hashPassword, verifyPassword, newToken, hashToken, newId,
  SESSION_TTL_MS, isSessionValid,
} from './auth.mjs';
import {
  CATEGORIES, validateEventInput, validateTierInput, validatePassword,
  validateFeedback, isValidEmail, normalizeTags, uniqueSlug, tierAvailability,
  decideRegistration, planPromotions, hasActiveRegistration, makeCheckinCode,
  verifyCheckinCode, waitlistPosition, searchEvents, expandRecurrence,
  agendaConflicts, toICalendar, registrationsToCsv, eventAnalytics,
  platformAnalytics, canManageEvent, publicUser,
} from './domain.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

export function createApp({ dataFile, secret } = {}) {
  const store = new Store(
    dataFile !== undefined ? dataFile : (process.env.ASSEMBLEOS_DATA ?? join(ROOT, 'data', 'assembleos.json')),
    { secret: secret ?? process.env.ASSEMBLEOS_SECRET ?? 'assembleos-dev-secret' },
  );
  const db = store.db;
  const sseClients = new Set();
  const authAttempts = new Map();

  function broadcast(type, payload) {
    const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try { res.write(frame); } catch { sseClients.delete(res); }
    }
  }

  function audit(actorId, action, target) {
    db.audit.push({ id: newId('aud_'), actorId, action, target, at: new Date().toISOString() });
    if (db.audit.length > 2000) db.audit.splice(0, db.audit.length - 2000);
  }

  function notify(userId, title, body) {
    if (!userId) return;
    db.notifications.push({
      id: newId('ntf_'), userId, title, body, read: false, createdAt: new Date().toISOString(),
    });
  }

  function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    });
    res.end(body);
  }

  function fail(res, status, message, errors) {
    sendJson(res, status, { error: message, ...(errors ? { errors } : {}) });
  }

  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new Error('request body too large');
      chunks.push(chunk);
    }
    if (chunks.length === 0) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  function currentUser(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const tokenHash = hashToken(auth.slice(7));
      const session = db.sessions.find((s) => s.tokenHash === tokenHash);
      if (session && isSessionValid(session)) {
        return db.users.find((u) => u.id === session.userId) || null;
      }
      return null;
    }
    const apiKey = req.headers['x-api-key'];
    if (apiKey) {
      const tokenHash = hashToken(apiKey);
      const record = db.apiTokens.find((t) => t.tokenHash === tokenHash);
      if (record) {
        record.lastUsedAt = new Date().toISOString();
        return db.users.find((u) => u.id === record.userId) || null;
      }
    }
    return null;
  }

  function rateLimited(req) {
    const key = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = (authAttempts.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
    bucket.push(now);
    authAttempts.set(key, bucket);
    return bucket.length > 30;
  }

  function eventView(event, user) {
    const tiers = db.ticketTiers.filter((t) => t.eventId === event.id)
      .map((tier) => ({ ...tier, availability: tierAvailability(tier, db.registrations) }));
    const venue = db.venues.find((v) => v.id === event.venueId) || null;
    const regs = db.registrations.filter((r) => r.eventId === event.id);
    return {
      ...event,
      venue,
      tiers,
      counts: {
        confirmed: regs.filter((r) => r.status === 'confirmed' || r.status === 'checked_in').length,
        waitlisted: regs.filter((r) => r.status === 'waitlisted').length,
        checkedIn: regs.filter((r) => r.status === 'checked_in').length,
      },
      isFavorite: user ? db.favorites.some((f) => f.userId === user.id && f.eventId === event.id) : false,
      canManage: canManageEvent(user, event),
    };
  }

  function registrationView(reg) {
    const event = db.events.find((e) => e.id === reg.eventId);
    const tier = db.ticketTiers.find((t) => t.id === reg.tierId);
    return {
      ...reg,
      waitlistPosition: waitlistPosition(db.registrations, reg),
      event: event ? { id: event.id, slug: event.slug, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, status: event.status } : null,
      tierName: tier?.name || null,
    };
  }

  function promoteWaitlist(event) {
    const tiers = db.ticketTiers.filter((t) => t.eventId === event.id);
    const ids = planPromotions({ event, tiers, registrations: db.registrations });
    for (const id of ids) {
      const reg = db.registrations.find((r) => r.id === id);
      reg.status = 'confirmed';
      notify(reg.userId, 'Waitlist spot confirmed', `A seat opened for ${event.title}. Your ticket is now confirmed.`);
      audit(null, 'registration.promoted', reg.id);
    }
    if (ids.length) broadcast('registrations', { eventId: event.id, promoted: ids.length });
    return ids;
  }

  function findEvent(idOrSlug) {
    return db.events.find((e) => e.id === idOrSlug || e.slug === idOrSlug) || null;
  }

  const routes = [];
  function route(method, pattern, handler) {
    const keys = [];
    const regex = new RegExp(`^${pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; })}$`);
    routes.push({ method, regex, keys, handler });
  }

  // ---- public / meta ----
  route('GET', '/api/health', async (req, res) => {
    sendJson(res, 200, { ok: true, name: 'AssembleOS', version: '1.0.1', time: new Date().toISOString() });
  });
  route('GET', '/api/meta', async (req, res) => {
    sendJson(res, 200, { categories: CATEGORIES, stats: platformAnalytics(db.events, db.registrations, db.users) });
  });
  route('GET', '/api/stream', async (req, res) => {
    res.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive',
    });
    res.write('event: hello\ndata: {"ok":true}\n\n');
    sseClients.add(res);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 25000);
    req.on('close', () => { clearInterval(ping); sseClients.delete(res); });
  });

  // ---- auth ----
  route('POST', '/api/auth/register', async (req, res) => {
    if (rateLimited(req)) return fail(res, 429, 'too many attempts, try again later');
    const body = await readBody(req);
    const errors = [];
    if (!body.name || String(body.name).trim().length < 2) errors.push('name is required');
    if (!isValidEmail(body.email)) errors.push('a valid email is required');
    errors.push(...validatePassword(body.password));
    if (errors.length) return fail(res, 400, 'invalid registration', errors);
    const email = body.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email)) return fail(res, 409, 'email already registered');
    const user = {
      id: newId('usr_'), name: String(body.name).trim(), email,
      passHash: hashPassword(body.password), role: 'attendee', createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    audit(user.id, 'user.registered', user.id);
    store.save();
    return startSession(res, user, 201);
  });

  function startSession(res, user, status = 200) {
    const token = newToken();
    db.sessions.push({
      id: newId('ses_'), userId: user.id, tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });
    store.save();
    sendJson(res, status, { token, user: publicUser(user) });
  }

  route('POST', '/api/auth/login', async (req, res) => {
    if (rateLimited(req)) return fail(res, 429, 'too many attempts, try again later');
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(body.password || '', user.passHash)) {
      return fail(res, 401, 'invalid email or password');
    }
    audit(user.id, 'user.login', user.id);
    return startSession(res, user);
  });

  route('POST', '/api/auth/logout', async (req, res, params, user) => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const tokenHash = hashToken(auth.slice(7));
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
      store.save();
    }
    sendJson(res, 200, { ok: true, user: publicUser(user) });
  });

  route('GET', '/api/me', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    sendJson(res, 200, { user: publicUser(user) });
  });

  route('GET', '/api/me/tickets', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const mine = db.registrations.filter((r) => r.userId === user.id || r.email === user.email)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    sendJson(res, 200, { tickets: mine.map(registrationView) });
  });

  route('GET', '/api/me/notifications', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const list = db.notifications.filter((n) => n.userId === user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100);
    sendJson(res, 200, { notifications: list, unread: list.filter((n) => !n.read).length });
  });

  route('POST', '/api/me/notifications/read', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    for (const n of db.notifications) if (n.userId === user.id) n.read = true;
    store.save();
    sendJson(res, 200, { ok: true });
  });

  route('GET', '/api/me/api-tokens', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    sendJson(res, 200, {
      tokens: db.apiTokens.filter((t) => t.userId === user.id)
        .map(({ tokenHash, ...rest }) => rest),
    });
  });

  route('POST', '/api/me/api-tokens', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const body = await readBody(req);
    const token = newToken('aos_');
    const record = {
      id: newId('tok_'), userId: user.id, name: String(body.name || 'API token').slice(0, 60),
      tokenHash: hashToken(token), createdAt: new Date().toISOString(), lastUsedAt: null,
    };
    db.apiTokens.push(record);
    audit(user.id, 'api-token.created', record.id);
    store.save();
    sendJson(res, 201, { token, id: record.id, name: record.name });
  });

  route('DELETE', '/api/me/api-tokens/:id', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const before = db.apiTokens.length;
    db.apiTokens = db.apiTokens.filter((t) => !(t.id === params.id && t.userId === user.id));
    if (db.apiTokens.length === before) return fail(res, 404, 'token not found');
    store.save();
    sendJson(res, 200, { ok: true });
  });

  // ---- venues ----
  route('GET', '/api/venues', async (req, res) => {
    sendJson(res, 200, { venues: db.venues });
  });
  route('POST', '/api/venues', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const body = await readBody(req);
    if (!body.name || String(body.name).trim().length < 2) return fail(res, 400, 'venue name is required');
    const venue = {
      id: newId('ven_'), ownerId: user.id, name: String(body.name).trim(),
      address: String(body.address || ''), city: String(body.city || ''),
      capacity: Number.isInteger(body.capacity) ? body.capacity : null,
      notes: String(body.notes || ''),
    };
    db.venues.push(venue);
    audit(user.id, 'venue.created', venue.id);
    store.save();
    sendJson(res, 201, { venue });
  });

  // ---- events ----
  route('GET', '/api/events', async (req, res, params, user, query) => {
    const mine = query.get('mine') === '1';
    if (mine && !user) return fail(res, 401, 'login required');
    let pool = db.events;
    if (mine) pool = pool.filter((e) => canManageEvent(user, e));
    const status = mine ? (query.get('status') || '') : 'published';
    const found = searchEvents(pool, {
      query: query.get('q') || '', category: query.get('category') || '',
      tag: query.get('tag') || '', status,
      from: query.get('upcoming') === '1' ? Date.now() : null,
      sort: query.get('sort') || 'soonest',
    });
    sendJson(res, 200, { events: found.map((e) => eventView(e, user)) });
  });

  route('POST', '/api/events', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const body = await readBody(req);
    const errors = validateEventInput(body);
    if (errors.length) return fail(res, 400, 'invalid event', errors);
    const event = {
      id: newId('evt_'),
      slug: uniqueSlug(body.title, new Set(db.events.map((e) => e.slug))),
      ownerId: user.id, title: String(body.title).trim(),
      summary: String(body.summary || ''), description: String(body.description || ''),
      category: body.category || 'other', tags: normalizeTags(body.tags),
      status: body.status === 'draft' ? 'draft' : 'published',
      startsAt: new Date(body.startsAt).toISOString(), endsAt: new Date(body.endsAt).toISOString(),
      timezone: String(body.timezone || 'UTC'), venueId: body.venueId || null,
      onlineUrl: body.onlineUrl || null,
      capacity: body.capacity ?? null,
      coverHue: Number.isInteger(body.coverHue) ? ((body.coverHue % 360) + 360) % 360 : 262,
      createdAt: new Date().toISOString(),
    };
    db.events.push(event);
    if (user.role === 'attendee') user.role = 'organizer';
    audit(user.id, 'event.created', event.id);
    store.save();
    broadcast('events', { eventId: event.id, action: 'created' });
    sendJson(res, 201, { event: eventView(event, user) });
  });

  route('GET', '/api/events/:id', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (event.status === 'draft' && !canManageEvent(user, event)) return fail(res, 404, 'event not found');
    sendJson(res, 200, {
      event: eventView(event, user),
      agenda: db.agenda.filter((s) => s.eventId === event.id)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
      announcements: db.announcements.filter((a) => a.eventId === event.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      feedback: db.feedback.filter((f) => f.eventId === event.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50),
    });
  });

  route('PATCH', '/api/events/:id', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer or an admin can edit this event');
    const body = await readBody(req);
    const merged = { ...event, ...body };
    const errors = validateEventInput(merged);
    if (body.status && !['draft', 'published', 'cancelled'].includes(body.status)) errors.push('invalid status');
    if (errors.length) return fail(res, 400, 'invalid event', errors);
    for (const field of ['title', 'summary', 'description', 'category', 'status', 'timezone', 'venueId', 'onlineUrl', 'capacity', 'coverHue']) {
      if (body[field] !== undefined) event[field] = body[field];
    }
    if (body.tags !== undefined) event.tags = normalizeTags(body.tags);
    if (body.startsAt) event.startsAt = new Date(body.startsAt).toISOString();
    if (body.endsAt) event.endsAt = new Date(body.endsAt).toISOString();
    audit(user.id, 'event.updated', event.id);
    store.save();
    broadcast('events', { eventId: event.id, action: 'updated' });
    if (event.status === 'published') promoteWaitlist(event);
    store.save();
    sendJson(res, 200, { event: eventView(event, user) });
  });

  route('DELETE', '/api/events/:id', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer or an admin can delete this event');
    db.events = db.events.filter((e) => e.id !== event.id);
    db.ticketTiers = db.ticketTiers.filter((t) => t.eventId !== event.id);
    db.agenda = db.agenda.filter((s) => s.eventId !== event.id);
    db.announcements = db.announcements.filter((a) => a.eventId !== event.id);
    audit(user.id, 'event.deleted', event.id);
    store.save();
    broadcast('events', { eventId: event.id, action: 'deleted' });
    sendJson(res, 200, { ok: true });
  });

  route('POST', '/api/events/:id/clone-series', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can clone this event');
    const body = await readBody(req);
    let starts;
    try {
      starts = expandRecurrence(event.startsAt, { frequency: body.frequency, count: body.count });
    } catch (err) {
      return fail(res, 400, err.message);
    }
    const duration = Date.parse(event.endsAt) - Date.parse(event.startsAt);
    const tiers = db.ticketTiers.filter((t) => t.eventId === event.id);
    const created = [];
    for (const start of starts.slice(1)) {
      const copy = {
        ...event, id: newId('evt_'),
        slug: uniqueSlug(event.title, new Set(db.events.map((e) => e.slug))),
        startsAt: start, endsAt: new Date(Date.parse(start) + duration).toISOString(),
        createdAt: new Date().toISOString(),
      };
      db.events.push(copy);
      for (const tier of tiers) {
        db.ticketTiers.push({ ...tier, id: newId('tier_'), eventId: copy.id, salesEnd: copy.startsAt });
      }
      created.push(copy.id);
    }
    audit(user.id, 'event.series-cloned', event.id);
    store.save();
    broadcast('events', { eventId: event.id, action: 'series' });
    sendJson(res, 201, { created });
  });

  route('GET', '/api/events/:id/calendar.ics', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (event.status === 'draft' && !canManageEvent(user, event)) return fail(res, 404, 'event not found');
    const venue = db.venues.find((v) => v.id === event.venueId);
    res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8' });
    res.end(toICalendar(event, { venueName: venue ? `${venue.name}, ${venue.city}` : '' }));
  });

  // ---- ticket tiers ----
  route('POST', '/api/events/:id/tiers', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can add ticket tiers');
    const body = await readBody(req);
    const errors = validateTierInput(body);
    if (errors.length) return fail(res, 400, 'invalid ticket tier', errors);
    const tier = {
      id: newId('tier_'), eventId: event.id, name: String(body.name).trim(),
      description: String(body.description || ''), priceCents: body.priceCents ?? 0,
      currency: body.currency || 'USD', quantity: body.quantity,
      salesStart: body.salesStart || null, salesEnd: body.salesEnd || null,
    };
    db.ticketTiers.push(tier);
    audit(user.id, 'tier.created', tier.id);
    store.save();
    promoteWaitlist(event);
    store.save();
    sendJson(res, 201, { tier: { ...tier, availability: tierAvailability(tier, db.registrations) } });
  });

  route('DELETE', '/api/events/:id/tiers/:tierId', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can remove ticket tiers');
    const inUse = db.registrations.some((r) => r.tierId === params.tierId && r.status !== 'cancelled');
    if (inUse) return fail(res, 409, 'tier has active registrations and cannot be removed');
    db.ticketTiers = db.ticketTiers.filter((t) => t.id !== params.tierId);
    store.save();
    sendJson(res, 200, { ok: true });
  });

  // ---- registrations ----
  route('POST', '/api/events/:id/register', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (event.status !== 'published') return fail(res, 409, 'registration is not open for this event');
    const body = await readBody(req);
    const name = String(body.name || user?.name || '').trim();
    const email = String(body.email || user?.email || '').trim().toLowerCase();
    if (name.length < 2) return fail(res, 400, 'name is required');
    if (!isValidEmail(email)) return fail(res, 400, 'a valid email is required');
    const tier = db.ticketTiers.find((t) => t.id === body.tierId && t.eventId === event.id);
    if (!tier) return fail(res, 400, 'choose a ticket tier');
    const availability = tierAvailability(tier, db.registrations);
    if (availability.state === 'not_on_sale') return fail(res, 409, 'tickets are not on sale yet');
    if (availability.state === 'sale_ended') return fail(res, 409, 'ticket sales have ended');
    if (hasActiveRegistration(db.registrations, event.id, email)) {
      return fail(res, 409, 'this email already has a registration for the event');
    }
    const reg = {
      id: newId('reg_'), eventId: event.id, tierId: tier.id,
      userId: user?.id || null, name, email,
      status: decideRegistration({ event, tier, registrations: db.registrations }),
      createdAt: new Date().toISOString(), checkedInAt: null,
    };
    reg.checkinCode = makeCheckinCode(store.secret, reg.id);
    db.registrations.push(reg);
    notify(user?.id, reg.status === 'confirmed' ? 'You are registered' : 'You are on the waitlist',
      `${event.title}: ${reg.status === 'confirmed' ? 'ticket confirmed' : 'we will notify you if a seat opens'}.`);
    audit(user?.id || null, 'registration.created', reg.id);
    store.save();
    broadcast('registrations', { eventId: event.id });
    sendJson(res, 201, { registration: registrationView(reg) });
  });

  route('POST', '/api/registrations/:id/cancel', async (req, res, params, user) => {
    const reg = db.registrations.find((r) => r.id === params.id);
    if (!reg) return fail(res, 404, 'registration not found');
    const event = findEvent(reg.eventId);
    const owns = user && (reg.userId === user.id || reg.email === user.email);
    if (!owns && !canManageEvent(user, event)) return fail(res, 403, 'you cannot cancel this registration');
    if (reg.status === 'cancelled') return fail(res, 409, 'registration is already cancelled');
    if (reg.status === 'checked_in') return fail(res, 409, 'checked-in registrations cannot be cancelled');
    reg.status = 'cancelled';
    audit(user?.id || null, 'registration.cancelled', reg.id);
    const promoted = event ? promoteWaitlist(event) : [];
    store.save();
    broadcast('registrations', { eventId: reg.eventId });
    sendJson(res, 200, { registration: registrationView(reg), promoted: promoted.length });
  });

  route('POST', '/api/events/:id/checkin', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can check attendees in');
    const body = await readBody(req);
    const code = String(body.code || '').trim().toUpperCase();
    const reg = db.registrations.find(
      (r) => r.eventId === event.id && r.status !== 'cancelled'
        && verifyCheckinCode(store.secret, r.id, code),
    );
    if (!reg) return fail(res, 404, 'no registration matches that check-in code');
    if (reg.status === 'waitlisted') return fail(res, 409, 'this attendee is still on the waitlist');
    if (reg.status === 'checked_in') {
      return sendJson(res, 200, { registration: registrationView(reg), alreadyCheckedIn: true });
    }
    reg.status = 'checked_in';
    reg.checkedInAt = new Date().toISOString();
    audit(user.id, 'registration.checked-in', reg.id);
    store.save();
    broadcast('registrations', { eventId: event.id });
    sendJson(res, 200, { registration: registrationView(reg), alreadyCheckedIn: false });
  });

  route('GET', '/api/events/:id/attendees', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can see attendees');
    const list = db.registrations.filter((r) => r.eventId === event.id)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    sendJson(res, 200, { attendees: list.map(registrationView) });
  });

  route('GET', '/api/events/:id/attendees.csv', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can export attendees');
    const list = db.registrations.filter((r) => r.eventId === event.id);
    const tiers = db.ticketTiers.filter((t) => t.eventId === event.id);
    res.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${event.slug}-attendees.csv"`,
    });
    res.end(registrationsToCsv(list, tiers));
  });

  route('GET', '/api/events/:id/analytics', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can see analytics');
    const tiers = db.ticketTiers.filter((t) => t.eventId === event.id);
    sendJson(res, 200, { analytics: eventAnalytics(event, tiers, db.registrations, db.feedback) });
  });

  // ---- agenda / announcements / feedback / favorites ----
  route('POST', '/api/events/:id/agenda', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can edit the agenda');
    const body = await readBody(req);
    if (!body.title || Number.isNaN(Date.parse(body.startsAt)) || Number.isNaN(Date.parse(body.endsAt))) {
      return fail(res, 400, 'agenda session needs a title, startsAt, and endsAt');
    }
    if (Date.parse(body.endsAt) <= Date.parse(body.startsAt)) return fail(res, 400, 'endsAt must be after startsAt');
    const session = {
      id: newId('ses_'), eventId: event.id, title: String(body.title).trim(),
      speaker: String(body.speaker || ''), startsAt: new Date(body.startsAt).toISOString(),
      endsAt: new Date(body.endsAt).toISOString(), room: String(body.room || ''),
      track: String(body.track || ''),
    };
    db.agenda.push(session);
    const conflicts = agendaConflicts(db.agenda.filter((s) => s.eventId === event.id));
    store.save();
    sendJson(res, 201, { session, conflicts });
  });

  route('DELETE', '/api/events/:id/agenda/:sessionId', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event || !canManageEvent(user, event)) return fail(res, 403, 'only the organizer can edit the agenda');
    db.agenda = db.agenda.filter((s) => s.id !== params.sessionId);
    store.save();
    sendJson(res, 200, { ok: true });
  });

  route('POST', '/api/events/:id/announcements', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    if (!canManageEvent(user, event)) return fail(res, 403, 'only the organizer can post announcements');
    const body = await readBody(req);
    if (!body.title || !body.body) return fail(res, 400, 'announcement needs a title and body');
    const announcement = {
      id: newId('ann_'), eventId: event.id, authorId: user.id,
      title: String(body.title).slice(0, 140), body: String(body.body).slice(0, 4000),
      createdAt: new Date().toISOString(),
    };
    db.announcements.push(announcement);
    for (const reg of db.registrations.filter((r) => r.eventId === event.id && r.status !== 'cancelled')) {
      notify(reg.userId, `Update: ${event.title}`, announcement.title);
    }
    store.save();
    broadcast('announcements', { eventId: event.id });
    sendJson(res, 201, { announcement });
  });

  route('POST', '/api/events/:id/feedback', async (req, res, params, user) => {
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    const body = await readBody(req);
    const errors = validateFeedback(body);
    if (errors.length) return fail(res, 400, 'invalid feedback', errors);
    const entry = {
      id: newId('fbk_'), eventId: event.id, userId: user?.id || null,
      name: String(body.name || user?.name || 'Anonymous').slice(0, 80),
      rating: body.rating, comment: String(body.comment || '').slice(0, 1000),
      createdAt: new Date().toISOString(),
    };
    db.feedback.push(entry);
    store.save();
    sendJson(res, 201, { feedback: entry });
  });

  route('POST', '/api/events/:id/favorite', async (req, res, params, user) => {
    if (!user) return fail(res, 401, 'login required');
    const event = findEvent(params.id);
    if (!event) return fail(res, 404, 'event not found');
    const existing = db.favorites.findIndex((f) => f.userId === user.id && f.eventId === event.id);
    if (existing >= 0) db.favorites.splice(existing, 1);
    else db.favorites.push({ userId: user.id, eventId: event.id });
    store.save();
    sendJson(res, 200, { isFavorite: existing < 0 });
  });

  // ---- admin ----
  route('GET', '/api/admin/overview', async (req, res, params, user) => {
    if (!user || user.role !== 'admin') return fail(res, 403, 'admin only');
    sendJson(res, 200, {
      stats: platformAnalytics(db.events, db.registrations, db.users),
      users: db.users.map(publicUser),
      audit: db.audit.slice(-100).reverse(),
    });
  });

  route('PATCH', '/api/admin/users/:id', async (req, res, params, user) => {
    if (!user || user.role !== 'admin') return fail(res, 403, 'admin only');
    const target = db.users.find((u) => u.id === params.id);
    if (!target) return fail(res, 404, 'user not found');
    const body = await readBody(req);
    if (!['admin', 'organizer', 'attendee'].includes(body.role)) return fail(res, 400, 'invalid role');
    if (target.id === user.id && body.role !== 'admin') return fail(res, 409, 'you cannot demote yourself');
    target.role = body.role;
    audit(user.id, 'user.role-changed', target.id);
    store.save();
    sendJson(res, 200, { user: publicUser(target) });
  });

  async function serveStatic(req, res, pathname) {
    const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
    const filePath = normalize(join(PUBLIC_DIR, relative));
    if (!filePath.startsWith(PUBLIC_DIR)) return fail(res, 403, 'forbidden');
    try {
      const content = await readFile(filePath);
      res.writeHead(200, {
        'content-type': MIME[extname(filePath)] || 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'same-origin',
      });
      res.end(content);
    } catch {
      // SPA fallback for client-side routes.
      try {
        const index = await readFile(join(PUBLIC_DIR, 'index.html'));
        res.writeHead(200, { 'content-type': MIME['.html'] });
        res.end(index);
      } catch {
        fail(res, 404, 'not found');
      }
    }
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (!pathname.startsWith('/api/')) {
        if (req.method !== 'GET') return fail(res, 405, 'method not allowed');
        return await serveStatic(req, res, pathname);
      }
      for (const candidate of routes) {
        if (candidate.method !== req.method) continue;
        const match = pathname.match(candidate.regex);
        if (!match) continue;
        const params = {};
        candidate.keys.forEach((key, i) => { params[key] = match[i + 1]; });
        return await candidate.handler(req, res, params, currentUser(req), url.searchParams);
      }
      return fail(res, 404, 'unknown API route');
    } catch (err) {
      if (err instanceof SyntaxError) return fail(res, 400, 'request body must be valid JSON');
      return fail(res, 500, 'internal error');
    }
  });

  return { server, store };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 4173);
  const { server } = createApp();
  server.listen(port, () => {
    console.log(`AssembleOS listening on http://localhost:${port}`);
  });
}
