// JSON-file store with atomic writes. One file, zero dependencies:
// a community can run AssembleOS on any small VPS and back up one file.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hashPassword, newId } from './auth.mjs';
import { makeCheckinCode, slugify } from './domain.mjs';

export const COLLECTIONS = [
  'users', 'sessions', 'events', 'venues', 'ticketTiers', 'registrations',
  'agenda', 'announcements', 'favorites', 'feedback', 'notifications',
  'audit', 'apiTokens',
];

export function emptyDb() {
  return Object.fromEntries(COLLECTIONS.map((name) => [name, []]));
}

export class Store {
  constructor(filePath, { secret = 'assembleos-dev-secret' } = {}) {
    this.filePath = filePath;
    this.secret = secret;
    this.db = emptyDb();
    if (filePath && existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      for (const name of COLLECTIONS) {
        if (Array.isArray(parsed[name])) this.db[name] = parsed[name];
      }
    }
    if (this.db.users.length === 0) {
      this.seed();
      this.save();
    }
  }

  save() {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.db, null, 2)}\n`);
    renameSync(tmp, this.filePath);
  }

  seed() {
    const now = new Date();
    const iso = (daysFromNow, hour = 10) => {
      const d = new Date(now);
      d.setDate(d.getDate() + daysFromNow);
      d.setHours(hour, 0, 0, 0);
      return d.toISOString();
    };
    const admin = {
      id: newId('usr_'), name: 'Site Admin', email: 'admin@assembleos.local',
      passHash: hashPassword(process.env.ASSEMBLEOS_ADMIN_PASSWORD || 'assemble-admin'),
      role: 'admin', createdAt: now.toISOString(),
    };
    const organizer = {
      id: newId('usr_'), name: 'Maya Rahman', email: 'maya@example.org',
      passHash: hashPassword('organizer-demo'), role: 'organizer', createdAt: now.toISOString(),
    };
    const attendee = {
      id: newId('usr_'), name: 'Demo Attendee', email: 'demo@example.org',
      passHash: hashPassword('attendee-demo'), role: 'attendee', createdAt: now.toISOString(),
    };
    this.db.users.push(admin, organizer, attendee);

    const hall = {
      id: newId('ven_'), ownerId: organizer.id, name: 'Riverside Community Hall',
      address: '12 River Road', city: 'Kishoreganj', capacity: 220,
      notes: 'Step-free entrance, projector and PA included.',
    };
    const lab = {
      id: newId('ven_'), ownerId: organizer.id, name: 'North Campus Innovation Lab',
      address: 'Building C, Level 3', city: 'Dhaka', capacity: 80,
      notes: 'Bring a laptop; power strips at every table.',
    };
    this.db.venues.push(hall, lab);

    const seeds = [
      {
        title: 'Open Source Maintainers Meetup', category: 'meetup', venueId: hall.id,
        startsAt: iso(6, 17), endsAt: iso(6, 20), capacity: 120, hue: 262,
        summary: 'Lightning talks, release stories, and a help desk for first-time contributors.',
        tags: ['open-source', 'community', 'talks'],
        tiers: [['General admission', 0, 100], ['Supporter', 500, 20]],
      },
      {
        title: 'Hands-on Web Accessibility Workshop', category: 'workshop', venueId: lab.id,
        startsAt: iso(9, 10), endsAt: iso(9, 16), capacity: 60, hue: 174,
        summary: 'Audit a real site with keyboard and screen reader, then fix what you find.',
        tags: ['accessibility', 'web', 'hands-on'],
        tiers: [['Workshop seat', 1200, 50], ['Student', 0, 10]],
      },
      {
        title: 'Community Hack Night: Civic Data', category: 'hackathon', venueId: lab.id,
        startsAt: iso(13, 18), endsAt: iso(13, 23), capacity: 80, hue: 24,
        summary: 'Build small tools with open civic datasets. Teams formed on the night.',
        tags: ['hackathon', 'civic-tech', 'data'],
        tiers: [['Hacker', 0, 70], ['Mentor', 0, 10]],
      },
      {
        title: 'Self-Hosting Circle: Own Your Stack', category: 'community', venueId: null,
        onlineUrl: 'https://meet.example.org/self-hosting', startsAt: iso(4, 19), endsAt: iso(4, 21),
        capacity: 200, hue: 210,
        summary: 'Show-and-tell of home servers, backups, and small tools that replace subscriptions.',
        tags: ['self-hosted', 'homelab', 'online'],
        tiers: [['Online seat', 0, 200]],
      },
      {
        title: 'Study Skills Bootcamp for Exam Season', category: 'class', venueId: hall.id,
        startsAt: iso(16, 9), endsAt: iso(16, 13), capacity: 150, hue: 336,
        summary: 'Spaced repetition, past-paper drills, and a personal revision timetable.',
        tags: ['study', 'students', 'exam-prep'],
        tiers: [['Student', 0, 140], ['Teacher observer', 0, 10]],
      },
      {
        title: 'Neighborhood Repair Cafe', category: 'community', venueId: hall.id,
        startsAt: iso(20, 11), endsAt: iso(20, 15), capacity: 90, hue: 96,
        summary: 'Bring a broken lamp, bike, or jacket. Volunteer fixers help you repair it.',
        tags: ['repair', 'sustainability', 'volunteers'],
        tiers: [['Repair slot', 0, 60], ['Volunteer fixer', 0, 30]],
      },
    ];

    for (const seed of seeds) {
      const event = {
        id: newId('evt_'), slug: slugify(seed.title), ownerId: organizer.id,
        title: seed.title, summary: seed.summary,
        description: `${seed.summary}\n\nEveryone is welcome. Doors open 30 minutes early; `
          + 'please bring your check-in code (shown on your ticket) so entry stays fast. '
          + 'If you cannot make it, cancel your registration so the waitlist can move.',
        category: seed.category, tags: seed.tags, status: 'published',
        startsAt: seed.startsAt, endsAt: seed.endsAt, timezone: 'Asia/Dhaka',
        venueId: seed.venueId, onlineUrl: seed.onlineUrl || null,
        capacity: seed.capacity, coverHue: seed.hue, createdAt: now.toISOString(),
      };
      this.db.events.push(event);
      for (const [name, priceCents, quantity] of seed.tiers) {
        this.db.ticketTiers.push({
          id: newId('tier_'), eventId: event.id, name,
          description: priceCents === 0 ? 'Free ticket, one per person.' : 'Helps cover venue and materials.',
          priceCents, currency: 'USD', quantity, salesStart: null, salesEnd: seed.startsAt,
        });
      }
    }

    const first = this.db.events[0];
    const firstTier = this.db.ticketTiers.find((t) => t.eventId === first.id);
    const demoReg = {
      id: newId('reg_'), eventId: first.id, tierId: firstTier.id, userId: attendee.id,
      name: attendee.name, email: attendee.email, status: 'confirmed',
      createdAt: now.toISOString(), checkedInAt: null,
    };
    demoReg.checkinCode = makeCheckinCode(this.secret, demoReg.id);
    this.db.registrations.push(demoReg);

    this.db.agenda.push(
      {
        id: newId('ses_'), eventId: first.id, title: 'Welcome and community updates',
        speaker: 'Maya Rahman', startsAt: iso(6, 17), endsAt: iso(6, 17), room: 'Main hall', track: 'Main',
      },
      {
        id: newId('ses_'), eventId: first.id, title: 'Shipping a release people trust',
        speaker: 'Arif Chowdhury', startsAt: iso(6, 18), endsAt: iso(6, 19), room: 'Main hall', track: 'Main',
      },
    );
    // Fix the zero-length welcome session to 30 minutes.
    const welcome = this.db.agenda[0];
    welcome.endsAt = new Date(Date.parse(welcome.startsAt) + 30 * 60 * 1000).toISOString();

    this.db.announcements.push({
      id: newId('ann_'), eventId: first.id, authorId: organizer.id,
      title: 'Lightning talk slots open',
      body: 'Five-minute slots are open for maintainers. Reply to the organizer to claim one.',
      createdAt: now.toISOString(),
    });
    this.db.notifications.push({
      id: newId('ntf_'), userId: attendee.id, title: 'You are registered',
      body: `Your ticket for ${first.title} is confirmed.`, read: false, createdAt: now.toISOString(),
    });
  }
}
