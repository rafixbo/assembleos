#!/usr/bin/env node
// AssembleOS CLI: talk to a running instance over its REST API.
// Usage: ASSEMBLEOS_URL=http://localhost:4173 ASSEMBLEOS_API_KEY=aos_... assembleos events
const base = (process.env.ASSEMBLEOS_URL || 'http://localhost:4173').replace(/\/$/, '');
const apiKey = process.env.ASSEMBLEOS_API_KEY || '';

async function call(path, options = {}) {
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(apiKey ? { 'x-api-key': apiKey } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = text; }
  if (!res.ok) {
    console.error(`error ${res.status}:`, typeof payload === 'string' ? payload : payload.error || payload);
    process.exit(1);
  }
  return payload;
}

function printEvents(events) {
  if (!events.length) { console.log('No events found.'); return; }
  for (const event of events) {
    const when = new Date(event.startsAt).toLocaleString('en-GB');
    console.log(`${event.slug}\n  ${event.title}\n  ${when} · ${event.category} · ${event.counts?.confirmed ?? 0} confirmed, ${event.counts?.waitlisted ?? 0} waitlisted`);
  }
}

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case 'health': {
    console.log(await call('/api/health'));
    break;
  }
  case 'events': {
    const query = args[0] ? `?q=${encodeURIComponent(args.join(' '))}` : '';
    const { events } = await call(`/api/events${query}`);
    printEvents(events);
    break;
  }
  case 'event': {
    if (!args[0]) { console.error('usage: assembleos event <slug>'); process.exit(2); }
    const data = await call(`/api/events/${encodeURIComponent(args[0])}`);
    console.log(JSON.stringify(data, null, 2));
    break;
  }
  case 'register': {
    const [slug, tierId, name, email] = args;
    if (!slug || !tierId || !name || !email) {
      console.error('usage: assembleos register <slug> <tierId> <name> <email>');
      process.exit(2);
    }
    const data = await call(`/api/events/${encodeURIComponent(slug)}/register`, {
      method: 'POST', body: JSON.stringify({ tierId, name, email }),
    });
    const reg = data.registration;
    console.log(`Registered: ${reg.status} · check-in code ${reg.checkinCode}`);
    break;
  }
  case 'checkin': {
    const [slug, code] = args;
    if (!slug || !code) { console.error('usage: assembleos checkin <slug> <code> (needs organizer API key)'); process.exit(2); }
    const data = await call(`/api/events/${encodeURIComponent(slug)}/checkin`, {
      method: 'POST', body: JSON.stringify({ code }),
    });
    console.log(data.alreadyCheckedIn ? 'Already checked in.' : `Checked in: ${data.registration.name}`);
    break;
  }
  case 'stats': {
    const { stats } = await call('/api/meta');
    console.log(JSON.stringify(stats, null, 2));
    break;
  }
  default:
    console.log(`AssembleOS CLI

Commands:
  health                       Check the server
  events [search words]        List published events
  event <slug>                 Show one event as JSON
  register <slug> <tierId> <name> <email>
  checkin <slug> <code>        Check an attendee in (organizer API key)
  stats                        Platform statistics

Environment:
  ASSEMBLEOS_URL      Base URL (default http://localhost:4173)
  ASSEMBLEOS_API_KEY  API token from Settings in the web UI`);
    if (command && command !== 'help' && command !== '--help') process.exit(2);
}
