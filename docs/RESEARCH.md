# AssembleOS — Research

> Self-hosted community event platform: events, free/paid-agnostic ticket tiers,
> RSVP, waitlist, check-in codes, agenda/speakers, venues, announcements, and analytics.
>
> Researched 2026-12-17. Star counts were verified on that date with the GitHub CLI
> (`gh repo view <owner/repo> --json stargazerCount,description`). Prices and feature
> claims below are attributed to the named secondary sources and their stated check
> dates; they were not re-verified on each vendor's own pricing page in this pass.
> Anything not verified is marked as such.

## Executive summary

Organizers are being squeezed from two directions at once:

1. **Hosted platforms charge rent on the community itself.** Meetup's organizer
   subscription reportedly starts at US$29.99/month after a tightly capped free
   Starter plan, Eventbrite reportedly adds 3.7% + $1.79 per paid ticket plus 2.9%
   processing, and Luma's free plan reportedly takes 5% of paid ticket sales
   (sources and check dates in [Trend signals](#trend-signals)).
2. **The mature open-source alternatives are ticket shops first, communities second.**
   pretix and Hi.Events are strong, actively developed, and genuinely self-hostable —
   but both carry AGPL-plus-additional-terms licences with attribution/branding
   conditions, gate some features (reserved seating, box office/point of sale, SSO,
   CRM) behind commercial licences when self-hosted, and assume a card-payment
   provider (Hi.Events leans on Stripe in particular). Mobilizon solves the
   community/federation half but not ticketing, check-in operations, or analytics.
   Attendize, once the default answer, is effectively unmaintained.

AssembleOS targets the uncovered middle: **one small, permissively licensed,
payment-agnostic, community-first event platform** that a student club, meetup,
nonprofit, school, or local community can self-host in minutes — with RSVP,
waitlist, check-in codes, agenda/speakers, venues, announcements, and analytics
built in, and with ticket tiers that work the same whether the ticket is free,
paid online later, or paid at the door.

## Trend signals

### 1. Per-ticket and per-organizer fees are the stated reason to leave

- A November/December 2026 comparison of open-source event systems frames the whole
  decision around fees and licence files rather than feature lists, and reports
  Eventbrite at **3.7% + $1.79 per paid ticket plus 2.9% payment processing**
  (checked 16 December 2026 by that source):
  https://www.opencals.com/blog/open-source-event-booking-system
- A self-hosted ticketing comparison works a concrete example: on Eventbrite the
  service fee works out to about $2.72 a ticket (~$815 across its example event),
  and self-hosting saves roughly $725 before server costs in that example:
  https://omnifeed.com/business/self-hosted-event-ticketing/
- The same fee baseline is repeated by a December 2026 alternatives roundup:
  https://cgt.octabyte.io/alternatives/eventbrite/
- A self-hosting guide updated February 2026 positions pretix, Cal.com, and
  Hi.Events explicitly as ways to replace Eventbrite's percentage fees with
  self-hosted platforms and zero platform commissions:
  https://selfhosting.sh/replace/eventbrite/

**Signal:** "zero platform fee, keep 100% of ticket revenue, own the attendee
database" is now the standard pitch of every open-source alternative roundup, e.g.
https://opensourceprojects.cc/alternatives/eventbrite and
https://awesome-repositories.com/q/open-source-alternatives-to-eventbrite

### 2. Meetup's pricing pushed recurring groups to look elsewhere

- Multiple 2026 roundups report the same Meetup structure: a free Starter plan only
  for first-time organizers (1 group, 2 in-person events/month, 10 attendees/event),
  Standard from **US$29.99/month** (US$174.99/year, up to 3 groups), and Pro from
  US$55/group/month. Figures are attributed to Meetup's own pages as read in
  September–November 2026 by those sources:
  https://kannect.co/blog/compare/meetup-alternatives/ ,
  https://startupstash.com/alternatives/meetup/ ,
  https://zerosocial.app/list-your-event-for-free ,
  http://anyeventtool.com/en/learn/event-tool-for-clubs-and-community-groups
- One roundup notes Bending Spoons completed its purchase of Meetup on
  24 January 2024, and that "organizers are the ones who leave":
  https://startupstash.com/alternatives/meetup/
- A founder-meetup guide (prices checked 20 November 2026 by that source) contrasts
  Meetup's discovery strength with how little the organizer owns, and Luma as the
  cheapest way to look professional and keep the attendee list:
  https://remotebuilders.io/guides/start-a-founder-meetup/

### 3. Luma set the UX bar — and its fee is the opening

- Luma is repeatedly described as the event-page benchmark: polished pages,
  registration in seconds, calendar integration, automated reminders. Its reported
  pricing: free plan with unlimited events/guests and a **5% platform fee on paid
  tickets** (plus Stripe processing), Plus at **US$59/month billed annually** for 0%
  platform fee (checked November–December 2026 by the sources):
  https://toptooladvisor.com/review/luma ,
  https://dbotmaker.io/best/best-meetup-alternatives ,
  https://the-playground.fr/en/blog/alternative-meetup-gratuite
- On Hacker News, a Show HN thread for a small self-hosted RSVP tool drew the
  comment that "there is room for an open source version of Luma", alongside
  complaints that Facebook groups have awful discoverability and event calendars,
  and pointers to Mobilizon as the federated option:
  https://news.ycombinator.com/item?id=45045116
- An older Hacker News thread on organizing tech meetups shows the same durable
  complaint: Meetup "hold[s] your group hostage" with no way to move members, and
  registration tools alone do not bring the community:
  https://news.ycombinator.com/item?id=40557969

**Signal:** demand is specifically for a Luma-grade event page + RSVP experience
that the organizer owns. AssembleOS should match that polish bar, not the
ticket-shop admin bar.

### 4. Product Hunt: a steady stream of niche "all-in-one" event launches

Recent Product Hunt launches in this space (as returned by search on 2026-12-17)
share one pitch — stop stitching together Eventbrite + forms + spreadsheets +
broadcast lists, and stop losing money on fees at every step:

- Ummah Unite (community ticketing, QR check-in, waitlists, announcements;
  $1 + 2.5% on paid tickets): https://www.producthunt.com/products/ummah-unite
- Event Schedule (open-source event calendar, ticketing, QR door scanner;
  zero platform fees, self-hosted install fully unlocked):
  https://www.producthunt.com/products/event-schedule?launch=event-schedule
- Ticket Committee (tickets, waivers, QR check-in for schools/community groups;
  flat $99/year, no platform fee): https://www.producthunt.com/products/ticket-committee
- Clubedge (members, events, announcements, analytics in one dashboard):
  https://www.producthunt.com/products/clubedge
- Eeveey (community-first events; registration, approvals, waitlist, QR check-in):
  https://www.producthunt.com/p/eeveey/eeveey-2
- PODUP (event tools + social + management for communities):
  https://www.producthunt.com/products/podup-public-facing-communities
- Eventually Ticketing and Live Event Seating (both explicitly "no per-ticket fee"):
  https://www.producthunt.com/products/eventually-ticketing ,
  https://www.producthunt.com/products/live-event-seating?launch=live-event-seating

**Signal:** the market keeps producing hosted, niche, fee-avoidance tools. Almost
none of them is a general-purpose, self-hostable, permissively licensed platform a
community can own outright. Event Schedule is the closest in spirit; its repository
was also returned by GitHub search (see below).

### 5. GitHub: active incumbents, a long tail of small attempts

Verified with the GitHub CLI on 2026-12-17 (details in the competitor table):

- The two active ticketing incumbents are Hi.Events (**4,231 stars**) and pretix
  (**2,599 stars**); both were updated within a day of the check.
- Attendize still shows **4,279 stars** — more than either incumbent — despite
  being unmaintained (see below). Star count alone is a lagging indicator here.
- Adjacent scheduling/RSVP demand is proven by Rallly (**5,409 stars**, AGPL-3.0),
  a scheduling/poll tool rather than a full event platform.
- `gh search repos "self-hosted events"` surfaced freeCodeCamp's Chapter
  (**1,918 stars**, BSD-3-Clause, "a self-hosted event management tool for
  nonprofits") as the top result — evidence that nonprofit/community event
  management is a recognized self-hosting niche.
- `gh search repos "meetup alternative"` returned mostly small lists and early
  projects (top result 277 stars), plus newer small attempts such as Cactoide
  (**397 stars**, the Show HN project above) and MeetAgain (**11 stars**):
  https://github.com/xuedi/meetagain
- Event Schedule's repository describes itself as "an open-source platform to
  share events, sell tickets and bring communities together", with every hosted
  paid feature unlocked when self-hosted:
  https://github.com/eventschedule/eventschedule

**Signal:** nobody owns the "community events, self-hosted, simple" category on
GitHub. The incumbents are ticket shops; the community-shaped projects are small,
federation-first, or stalled.

### 6. Self-hosting / data-ownership tailwind (secondary evidence)

- A 2026 community-platform comparison claims r/selfhosted threads about leaving
  SaaS community platforms have been prominent through late 2025–2026 and that
  SaaS community pricing rose 40–60% between 2022 and 2025. **This is a secondary
  claim by that article, not independently verified here:**
  https://buddyxtheme.com/open-source-community-platforms-vs-saas-self-hosted-communities-win/
- A 2026 self-hosted forum trend piece makes the same argument from data
  ownership, cost predictability, and customization:
  https://uslik.com/industry-insights/8945.html
- Local-first/ownership architecture is described as reaching an inflection in
  2026 (FOSDEM devroom, production sync engines):
  https://ebungo.orem.in/field-digest-local-first-2026-09-23.html

**Honesty note on Reddit:** direct `site:reddit.com` searches for r/selfhosted,
r/SideProject, and r/opensource event-platform discussions returned no usable
Reddit results in this research pass. Reddit sentiment above is therefore cited
only as reported by secondary sources and is marked unverified; no Reddit thread
is quoted directly.

## Competitor analysis

Star counts verified 2026-12-17 via `gh repo view`. "—" means not applicable or
not verified; no star count is estimated.

| Name | GitHub stars (verified 2026-12-17) | License / model | Strengths | Gaps AssembleOS can exploit |
| --- | ---: | --- | --- | --- |
| **pretix** (`pretix/pretix`) | 2,599 | AGPL-3.0 with additional terms; free Community self-host, hosted 2.5%/ticket capped at €15 (reported) | Most mature ticket shop; developed since 2014; many payment providers; VAT invoices; offline-capable scanning apps; seating/POS exist | Ticket-shop-first, busy admin, steeper setup (PostgreSQL + Redis + reverse proxy); seating plans and POS need paid Enterprise licence when self-hosted; extra licence terms for selling other organizers' events; community/agenda/announcement layer is not the product |
| **Hi.Events** (`HiEventsDev/Hi.Events`) | 4,231 | AGPL-3.0 with additional terms (attribution); free self-host, Cloud 1.25% + $0.60/paid ticket (reported), commercial licences from €249/year (reported) | Closest to a self-hosted Eventbrite; modern Laravel/React stack; recurring events, waitlists, check-in, messaging, reports; all-in-one Docker | "Powered by Hi.Events" branding must stay unless licensed; reserved seating, box office, SSO, and event CRM need a commercial licence when self-hosted; leans on Stripe for paid tickets; agenda exists but attendees cannot book individual sessions, and there is no call for papers, badge printing, or memberships (per its own comparison page) |
| **Attendize** (`Attendize/Attendize`) | 4,279 | Attribution Assurance License (reported); white-label licence to remove notice | Long history, large installed base, QR door validation | Effectively unmaintained: no release since January 2023 (reported), still requires PHP ^7.3 / Laravel ^6.5, both long out of security support; attribution notice required. A cautionary tale, not a competitor to chase |
| **Mobilizon** | — (code is on Framagit, not GitHub; star count unverified) | AGPL-3.0-or-later; self-host or public instances; professional hosting via Kaihuri (reported) | Federated events + groups over ActivityPub; group pages, discussions, resources; 20+ languages; ethical/non-profit governance (Framasoft → Kaihuri since 2024) | No real ticketing/check-in operations or analytics; discovery only reaches as far as your instance federates; you must pick/run an instance first; Elixir/PostGIS stack is heavier to self-host for a small club; small maintainer organization |
| **Eventbrite** | — (closed, hosted) | Hosted marketplace; 3.7% + $1.79/paid ticket + 2.9% processing (reported, checked Dec 2026 by sources) | Marketplace discovery, brand trust, scale | Per-ticket fees scale with success; attendee data and audience live on Eventbrite; no self-hosting; ticket-selling tool, not a community home |
| **Meetup** | — (closed, hosted) | Hosted; organizer subscription from US$29.99/month after capped free Starter (reported) | Local discovery network, recurring groups | Organizers pay rent and cannot take the member list with them; free tier is first-timer-only and capped at 10 attendees/event; platform direction set by its owner |
| **Luma** | — (closed, hosted) | Hosted; free plan with 5% paid-ticket fee, Plus US$59/month billed annually for 0% (reported) | Best-in-class event pages, calendars, reminders, approval registration, check-in | Closed and hosted-only; 5% fee or $59/month to remove it; no membership/dues/directory; recurring events handled by cloning rather than a true series (reported); your calendar and guest list live on Luma |

Adjacent projects worth knowing (verified stars, 2026-12-17): **Rallly**
(`lukevella/rallly`, 5,409 stars, AGPL-3.0) proves demand for self-hosted
scheduling/RSVP but stops at polls; **Indico** (`indico/indico`, 2,142 stars, MIT)
is a mature CERN-built conference system, powerful but heavyweight and
academia-shaped; **alf.io** (`alfio-event/alf.io`, 1,638 stars, GPL-3.0) is a
conference ticket-reservation system with no paid tier but a Java stack and
milestone-stage 2.0 releases; **freeCodeCamp Chapter** (`freeCodeCamp/chapter`,
1,918 stars, BSD-3-Clause) targets nonprofit event management; **FOSSASIA Open
Event** (`fossasia/open-event`, 1,715 stars, GPL-3.0) covers ticketing/talks but
deployment and support are reported to be rough edges. Sources:
https://opensourceprojects.cc/alternatives/eventbrite ,
https://omnifeed.com/business/self-hosted-event-ticketing/ ,
https://hi.events/open-source-event-management-software ,
https://hi.events/compare/hi-events-vs-pretix ,
https://enlisted.directory/alternatives/cvent

Mobilizon positioning sources:
https://europeanpurpose.com/tool/mobilizon ,
https://talira.ai/catalog/mobilizon-dadhqp70 ,
https://unsubbed.co/tools/mobilizon/ ,
https://myaltbox.com/en/mBTdmPzNpXB-mobilizon ,
https://willubethere.app/blog/european-alternative-to-facebook-events/

Meetup/Luma/Eventbrite positioning sources:
https://reigntheme.com/meetup-alternative-wordpress/ ,
https://dbotmaker.io/best/best-meetup-alternatives ,
https://the-playground.fr/en/blog/alternative-meetup-gratuite

## The gap AssembleOS fills

No current option combines all of the following:

1. **Community-first, not ticket-shop-first.** Events sit inside a community home
   with venues, agenda/speakers, announcements, and analytics — the things a
   recurring club actually reuses every month — instead of a checkout with an
   event page attached.
2. **Payment-agnostic ticket tiers.** Free, paid, donation, and door-paid tiers
   behave identically for RSVP, capacity, waitlist, and check-in. AssembleOS does
   not assume Stripe (or any single processor) is available to the organizer;
   collecting money can happen offline, by bank/mobile transfer, or through a
   future integration, without the platform taking a cut or blocking the event.
3. **No licence fine print.** A permissive licence (MIT) with no attribution
   footer, no branding-removal fee, and no feature held back for a commercial
   tier. The 2026 comparisons above show the licence file, not the feature list,
   is where self-hosters now get stuck — AssembleOS removes that decision entirely.
4. **Luma-grade attendee experience, organizer-owned data.** Clean public event
   pages, one-link RSVP, waitlist promotion, check-in codes at the door, and
   announcements — with the attendee list in the organizer's own database and
   exportable at any time.
5. **Small enough to actually run.** One deployable web app a student club or
   local community can self-host on a cheap VPS or free tier, instead of a
   multi-service ticket shop or a federated instance that needs an operator.

## Why now

- **Fees and rent are rising into visibility.** Meetup's organizer subscription,
  Eventbrite's per-ticket fee, and Luma's 5%-or-$59/month choice are now the
  explicit subject of 2026 comparison content (sources above) — organizers are
  actively shopping for exits.
- **The default open-source answer died.** Attendize's stagnation (no release
  since January 2023, end-of-life PHP/Laravel) leaves its 4,279-star audience
  looking for a successor, while the living incumbents moved upmarket into
  commercial-licence feature gating.
- **The UX expectation changed.** Luma and Partiful taught attendees that RSVP
  takes seconds; a self-hosted tool that looks like a 2015 ticket shop no longer
  clears the bar, which is exactly the opening a modern, polished build can take.
- **Ownership is a mainstream argument, not a niche one.** Self-hosting and
  local-first/data-ownership framing appears across 2026 community-platform
  coverage (secondary sources above), so "your community, your server, your list"
  lands with non-developer organizers too.
- **Niche launches prove willingness to switch.** The Product Hunt stream above
  shows community after community (schools, faith groups, clubs, venues) adopting
  new event tools to escape fees and spreadsheet stitching — a general-purpose
  self-hostable core can serve all of them.

## Target users

- **Student clubs and campus communities** running recurring free/cheap events,
  workshops, and competitions who need RSVP, capacity, waitlist, and door
  check-in without a per-ticket fee eating a small budget.
- **Local meetups and hobby groups** leaving Meetup who already have their own
  audience (chat group, mailing list, social page) and need a home they own.
- **Nonprofits, schools, and community organizations** that need announcements,
  venues, agenda/speakers, and attendance analytics, and cannot hand attendee
  data to a marketplace.
- **Small conferences, workshops, and festivals** that need ticket tiers and
  check-in codes but not seating plans, POS hardware, or VAT-invoice machinery.
- **Self-hosters** who want one Docker-deployable app with a permissive licence
  and no branding or feature-gating surprises.

## Non-goals

- **Not a marketplace.** AssembleOS does not promise discovery of strangers;
  organizers bring their own audience. (This is Eventbrite/Meetup's moat and is
  deliberately not contested.)
- **Not a payment processor.** No built-in card processing, payouts, refunds, or
  tax/VAT invoicing in v1; ticket tiers are payment-agnostic by design.
- **Not reserved seating / box office / POS.** No seat maps, door sales hardware,
  or exhibitor lead scanning — that is pretix/Hi.Events enterprise territory.
- **Not federation (yet).** No ActivityPub in v1; Mobilizon already serves the
  federated-events niche. ICS/RSS export is the interoperability baseline.
- **Not a chat/community-social platform.** Announcements are organizer-to-attendee
  broadcasts, not a feed, forum, or messaging app.
- **Not a call-for-papers system.** Agenda/speakers are published by organizers;
  talk submission/review workflows are out of scope for v1.
- **No clones.** AssembleOS is an original product; competitor names above are
  used only for factual comparison, with no copied branding, assets, or text.

## Method and limitations

- Web research via `browser.search` on 2026-12-17 across self-hosted
  event/ticketing, Meetup/Luma alternatives, Mobilizon, Product Hunt launches,
  and Hacker News threads. Only URLs actually returned by the search tool are
  cited, verbatim.
- GitHub star counts, forks, languages, and update timestamps were verified the
  same day with `gh repo view` / `gh search repos`. Mobilizon has no canonical
  GitHub repository (its code is on Framagit per the sources above), so no star
  count is claimed for it.
- Direct Reddit thread retrieval failed in this pass (`site:reddit.com` queries
  returned no results); Reddit sentiment is cited only through secondary sources
  and flagged as unverified.
- Vendor pricing is reported as stated by the cited comparison sources with
  their check dates; it should be re-checked on vendor pages before being quoted
  in marketing material.
