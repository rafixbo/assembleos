// Pure domain logic for AssembleOS. No I/O here: every function is
// deterministic and unit-tested, so the HTTP layer stays thin.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const CATEGORIES = [
  'meetup', 'conference', 'workshop', 'hackathon', 'community',
  'class', 'performance', 'sports', 'fundraiser', 'other',
];

export const EVENT_STATUSES = ['draft', 'published', 'cancelled'];
export const REGISTRATION_STATUSES = ['confirmed', 'waitlisted', 'cancelled', 'checked_in'];

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'event';
}

export function uniqueSlug(base, taken) {
  const root = slugify(base);
  if (!taken.has(root)) return root;
  for (let i = 2; i < 10000; i += 1) {
    const candidate = `${root}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error('could not allocate a unique slug');
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validatePassword(password) {
  const errors = [];
  if (typeof password !== 'string' || password.length < 8) errors.push('password must be at least 8 characters');
  if (typeof password === 'string' && password.length > 200) errors.push('password is too long');
  return errors;
}

export function validateEventInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return ['event payload is required'];
  if (!input.title || String(input.title).trim().length < 3) errors.push('title must be at least 3 characters');
  if (input.title && String(input.title).length > 140) errors.push('title must be at most 140 characters');
  if (input.category && !CATEGORIES.includes(input.category)) errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
  const start = Date.parse(input.startsAt);
  const end = Date.parse(input.endsAt);
  if (Number.isNaN(start)) errors.push('startsAt must be a valid date-time');
  if (Number.isNaN(end)) errors.push('endsAt must be a valid date-time');
  if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) errors.push('endsAt must be after startsAt');
  if (input.capacity !== undefined && input.capacity !== null) {
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 100000) {
      errors.push('capacity must be an integer between 1 and 100000');
    }
  }
  if (input.tags !== undefined && !Array.isArray(input.tags)) errors.push('tags must be an array');
  if (Array.isArray(input.tags) && input.tags.length > 12) errors.push('at most 12 tags');
  return errors;
}

export function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  for (const tag of tags) {
    const clean = String(tag).trim().toLowerCase().replace(/\s+/g, '-').slice(0, 32);
    if (clean && !seen.has(clean)) { seen.add(clean); out.push(clean); }
  }
  return out.slice(0, 12);
}

export function validateTierInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return ['ticket tier payload is required'];
  if (!input.name || String(input.name).trim().length < 2) errors.push('tier name must be at least 2 characters');
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 100000) {
    errors.push('quantity must be an integer between 1 and 100000');
  }
  const price = input.priceCents ?? 0;
  if (!Number.isInteger(price) || price < 0 || price > 100000000) errors.push('priceCents must be a non-negative integer');
  if (input.currency && !/^[A-Z]{3}$/.test(input.currency)) errors.push('currency must be a 3-letter ISO code');
  if (input.salesStart && Number.isNaN(Date.parse(input.salesStart))) errors.push('salesStart must be a valid date-time');
  if (input.salesEnd && Number.isNaN(Date.parse(input.salesEnd))) errors.push('salesEnd must be a valid date-time');
  if (input.salesStart && input.salesEnd && Date.parse(input.salesEnd) <= Date.parse(input.salesStart)) {
    errors.push('salesEnd must be after salesStart');
  }
  return errors;
}

/** Registrations that occupy a seat right now. */
export function activeRegistrations(registrations, eventId) {
  return registrations.filter(
    (r) => r.eventId === eventId && (r.status === 'confirmed' || r.status === 'checked_in'),
  );
}

export function tierSold(registrations, tierId) {
  return registrations.filter(
    (r) => r.tierId === tierId && (r.status === 'confirmed' || r.status === 'checked_in'),
  ).length;
}

export function tierAvailability(tier, registrations, now = Date.now()) {
  if (tier.salesStart && now < Date.parse(tier.salesStart)) return { state: 'not_on_sale', remaining: tier.quantity };
  if (tier.salesEnd && now > Date.parse(tier.salesEnd)) return { state: 'sale_ended', remaining: 0 };
  const remaining = Math.max(0, tier.quantity - tierSold(registrations, tier.id));
  return { state: remaining > 0 ? 'available' : 'sold_out', remaining };
}

/**
 * Decide whether a new registration is confirmed or waitlisted.
 * Both the tier quantity and the whole-event capacity must have room.
 */
export function decideRegistration({ event, tier, registrations }) {
  const eventTaken = activeRegistrations(registrations, event.id).length;
  const tierTaken = tierSold(registrations, tier.id);
  const eventFull = event.capacity != null && eventTaken >= event.capacity;
  const tierFull = tierTaken >= tier.quantity;
  return eventFull || tierFull ? 'waitlisted' : 'confirmed';
}

/** Waitlisted registrations for an event, oldest first (fair queue). */
export function waitlistQueue(registrations, eventId) {
  return registrations
    .filter((r) => r.eventId === eventId && r.status === 'waitlisted')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
}

export function waitlistPosition(registrations, registration) {
  if (registration.status !== 'waitlisted') return null;
  const queue = waitlistQueue(registrations, registration.eventId);
  const index = queue.findIndex((r) => r.id === registration.id);
  return index === -1 ? null : index + 1;
}

/**
 * After seats free up, pick waitlisted registrations to promote.
 * A registration is promotable only if its tier still has room and the
 * event capacity has room; earlier queue entries win. Pure: returns the
 * ids to promote, in order, without mutating anything.
 */
export function planPromotions({ event, tiers, registrations }) {
  const tierById = new Map(tiers.map((t) => [t.id, t]));
  let eventTaken = activeRegistrations(registrations, event.id).length;
  const tierTaken = new Map(tiers.map((t) => [t.id, tierSold(registrations, t.id)]));
  const promote = [];
  for (const reg of waitlistQueue(registrations, event.id)) {
    const tier = tierById.get(reg.tierId);
    if (!tier) continue;
    if (event.capacity != null && eventTaken >= event.capacity) break;
    if (tierTaken.get(tier.id) >= tier.quantity) continue;
    promote.push(reg.id);
    eventTaken += 1;
    tierTaken.set(tier.id, tierTaken.get(tier.id) + 1);
  }
  return promote;
}

export function hasActiveRegistration(registrations, eventId, email) {
  const needle = String(email || '').trim().toLowerCase();
  return registrations.some(
    (r) => r.eventId === eventId
      && r.email.toLowerCase() === needle
      && r.status !== 'cancelled',
  );
}

/** Short human-typable check-in code, HMAC-bound to the registration. */
export function makeCheckinCode(secret, registrationId) {
  const digest = createHmac('sha256', String(secret)).update(String(registrationId)).digest('hex');
  return digest.slice(0, 8).toUpperCase();
}

export function verifyCheckinCode(secret, registrationId, code) {
  const expected = makeCheckinCode(secret, registrationId);
  const given = String(code || '').trim().toUpperCase();
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export function formatPrice(priceCents, currency = 'USD') {
  if (!priceCents) return 'Free';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(priceCents / 100);
  } catch {
    return `${(priceCents / 100).toFixed(2)} ${currency}`;
  }
}

export function searchEvents(events, { query = '', category = '', tag = '', status = 'published', from = null, sort = 'soonest' } = {}) {
  const q = String(query).trim().toLowerCase();
  let out = events.filter((e) => {
    if (status && e.status !== status) return false;
    if (category && e.category !== category) return false;
    if (tag && !(e.tags || []).includes(String(tag).toLowerCase())) return false;
    if (from && Date.parse(e.endsAt) < from) return false;
    if (q) {
      const haystack = [e.title, e.summary, e.description, e.category, ...(e.tags || [])]
        .join(' ').toLowerCase();
      if (!q.split(/\s+/).every((word) => haystack.includes(word))) return false;
    }
    return true;
  });
  const byStart = (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt);
  if (sort === 'soonest') out.sort(byStart);
  else if (sort === 'latest') out.sort((a, b) => byStart(b, a));
  else if (sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'newest') out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return out;
}

/** Expand a weekly/biweekly recurrence into concrete start times. */
export function expandRecurrence(startsAt, { frequency = 'weekly', count = 4 } = {}) {
  const start = Date.parse(startsAt);
  if (Number.isNaN(start)) throw new Error('startsAt must be a valid date-time');
  if (!['weekly', 'biweekly', 'monthly'].includes(frequency)) throw new Error('frequency must be weekly, biweekly, or monthly');
  const n = Math.min(Math.max(1, Math.trunc(count) || 1), 52);
  const dates = [];
  for (let i = 0; i < n; i += 1) {
    const d = new Date(start);
    if (frequency === 'weekly') d.setUTCDate(d.getUTCDate() + 7 * i);
    else if (frequency === 'biweekly') d.setUTCDate(d.getUTCDate() + 14 * i);
    else d.setUTCMonth(d.getUTCMonth() + i);
    dates.push(d.toISOString());
  }
  return dates;
}

export function agendaConflicts(sessions) {
  const conflicts = [];
  const sorted = [...sessions].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const a = sorted[i];
      const b = sorted[j];
      if (Date.parse(b.startsAt) >= Date.parse(a.endsAt)) break;
      const sameRoom = a.room && b.room && a.room.toLowerCase() === b.room.toLowerCase();
      const sameSpeaker = a.speaker && b.speaker && a.speaker.toLowerCase() === b.speaker.toLowerCase();
      if (sameRoom || sameSpeaker) {
        conflicts.push({ a: a.id, b: b.id, reason: sameRoom ? 'room' : 'speaker' });
      }
    }
  }
  return conflicts;
}

function icsEscape(text) {
  return String(text || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function icsDate(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function toICalendar(event, { venueName = '', url = '' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AssembleOS//Events//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@assembleos`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(event.endsAt)}`,
    `SUMMARY:${icsEscape(event.title)}`,
    `DESCRIPTION:${icsEscape(event.summary || event.description || '')}`,
  ];
  const location = venueName || event.onlineUrl || '';
  if (location) lines.push(`LOCATION:${icsEscape(location)}`);
  if (url) lines.push(`URL:${url}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function registrationsToCsv(registrations, tiers = []) {
  const tierName = new Map(tiers.map((t) => [t.id, t.name]));
  const header = ['name', 'email', 'ticket', 'status', 'checkin_code', 'registered_at', 'checked_in_at'];
  const rows = registrations.map((r) => [
    r.name, r.email, tierName.get(r.tierId) || r.tierId, r.status,
    r.checkinCode || '', r.createdAt, r.checkedInAt || '',
  ].map(csvCell).join(','));
  return `${[header.join(','), ...rows].join('\n')}\n`;
}

export function eventAnalytics(event, tiers, registrations, feedback = []) {
  const mine = registrations.filter((r) => r.eventId === event.id);
  const confirmed = mine.filter((r) => r.status === 'confirmed').length;
  const checkedIn = mine.filter((r) => r.status === 'checked_in').length;
  const waitlisted = mine.filter((r) => r.status === 'waitlisted').length;
  const cancelled = mine.filter((r) => r.status === 'cancelled').length;
  const seatsTaken = confirmed + checkedIn;
  const tierById = new Map(tiers.map((t) => [t.id, t]));
  const revenueCents = mine
    .filter((r) => r.status === 'confirmed' || r.status === 'checked_in')
    .reduce((sum, r) => sum + (tierById.get(r.tierId)?.priceCents || 0), 0);
  const byTier = tiers.map((tier) => ({
    tierId: tier.id,
    name: tier.name,
    quantity: tier.quantity,
    sold: tierSold(registrations, tier.id),
    waitlisted: mine.filter((r) => r.tierId === tier.id && r.status === 'waitlisted').length,
  }));
  const byDay = {};
  for (const r of mine) {
    if (r.status === 'cancelled') continue;
    const day = String(r.createdAt).slice(0, 10);
    byDay[day] = (byDay[day] || 0) + 1;
  }
  const ratings = feedback.filter((f) => f.eventId === event.id).map((f) => f.rating);
  return {
    eventId: event.id,
    capacity: event.capacity ?? null,
    seatsTaken,
    fillRate: event.capacity ? Math.round((seatsTaken / event.capacity) * 1000) / 10 : null,
    confirmed,
    checkedIn,
    waitlisted,
    cancelled,
    checkinRate: seatsTaken ? Math.round((checkedIn / seatsTaken) * 1000) / 10 : 0,
    revenueCents,
    byTier,
    registrationsByDay: Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count })),
    feedbackCount: ratings.length,
    averageRating: ratings.length
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100
      : null,
  };
}

export function platformAnalytics(events, registrations, users) {
  const published = events.filter((e) => e.status === 'published');
  const byCategory = {};
  for (const e of published) byCategory[e.category] = (byCategory[e.category] || 0) + 1;
  return {
    users: users.length,
    events: events.length,
    publishedEvents: published.length,
    registrations: registrations.filter((r) => r.status !== 'cancelled').length,
    checkedIn: registrations.filter((r) => r.status === 'checked_in').length,
    byCategory,
  };
}

export function canManageEvent(user, event) {
  if (!user || !event) return false;
  return user.role === 'admin' || event.ownerId === user.id;
}

export function publicUser(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt };
}

export function validateFeedback(input) {
  const errors = [];
  if (!Number.isInteger(input?.rating) || input.rating < 1 || input.rating > 5) {
    errors.push('rating must be an integer between 1 and 5');
  }
  if (input?.comment && String(input.comment).length > 1000) errors.push('comment must be at most 1000 characters');
  return errors;
}
