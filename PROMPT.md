# Build prompt: Kippr, the smoking app of the Robert Rauch-Institut

You are building **Kippr**, a mobile-first web app that helps people at 40C3 (Hamburg Messe, 27 to 30 December 2026) find someone to smoke with. It has the instant "who is here" grid of Grindr, the venue check-in of the luca app, and a group alert that says "I'm going out now". It must be usable during the event, so ship phase 1 before touching phase 2.

The parody institute website already exists in `site/`. Kippr is served from the same domain at `https://robert-rauch-institut.de/app/`. "Kippr" is a working name: keep it in one constant.

## Principles

1. **Check in, never track.** Location is only the area a person picked. Never call the browser Geolocation API, never store coordinates of people, never infer movement.
2. **Data expires.** A check-in lasts 10 minutes by default and is hard-deleted when it ends. There is no history, not for users and not for admins.
3. **Consent on both sides.** You are visible only while checked in, and only if you chose to be. Blocking is instant and mutual.
4. **Works in a bad network.** Thousands of people share the wifi. Small bundle, clear offline state, no lost taps.
5. **Funny copy, serious security.** The audience will test this app. Assume hostile input everywhere.

## Phase 1: must work at 40C3

### Accounts

Two ways to sign in. No email, no phone number, no real name, no third-party login.

- **Passkey** (WebAuthn): username plus passkey, user verification required, discoverable credentials so sign-in needs no typing. A passkey counts as both factors.
- **Username and password**: password of at least 12 characters. TOTP is optional and can be turned on and off in the settings; once on, every password sign-in needs a code.
- Issue 10 single-use recovery codes at sign-up, shown once and stored hashed. One code replaces the lost passkey or TOTP device. With TOTP on, the password is still required. State plainly that there is no other recovery.
- A signed-in user can add passkeys, remove one (never the last sign-in method), change the password, list and revoke sessions, and delete the account.
- Require a fresh passkey, TOTP or (without TOTP) password check before changing sign-in methods, regenerating recovery codes or deleting the account.
- Sign-up asks for confirmation of being 18 or older. Store only the confirmation, not a birth date.

### Profile

Handle, optional pronouns, optional 140-character bio, optional DECT number, tags, and an avatar generated from the handle. No photo upload in phase 1: it needs moderation nobody has time for.

### Tags

Fixed list, stored as keys and translated in the UI. At most 8 per profile.

- **Commitment**: one drag, one cigarette, "nur kurz" (34 minutes), whole pack, long-term smoking relationship, it's complicated with quitting
- **Smoking**: filter cigarettes, roll-your-own, vape, pipe or cigar, shisha, non-smoker who comes along
- **Supplies**: have a lighter, need a lighter, can share, need one, have a pocket ashtray
- **Mood**: small talk, deep tech talk, silence, rant about a talk, fresh air really
- **Social**: first congress, alone here, speaks German, speaks English, open to flirting

"Open to flirting" is opt-in, off by default, and shown only to people who also set it. Do not mark it as hidden to anyone: simply omit it. No tags for selling, and none for illegal substances.

### Smoking areas and check-in

- List and map of designated smoking areas from `areas.json`, each with live headcount.
- Check in by tapping an area or scanning a QR code at the area (`/app/a/<area-slug>`). The QR opens the check-in screen; it never checks in without a tap.
- One active check-in per person. Checking in elsewhere moves you.
- Choose 5, 10 (preselected) or 20 minutes, extend with one tap, check out with one tap.
- Visibility per check-in: everyone, my groups only, or count me only. Remember the last choice. The first default is "everyone"; the choice is always shown before checking in.
- Headcounts include "count me only" people, but show "1 to 2" for any count below 3 so that a lone person is not exposed. Do not reveal hidden people through any API response, event or timing difference.

### Right now

The home screen: a grid of people who are checked in and visible to you, with handle, avatar, area, tags and minutes left.

- Filter by area and tags. Sort by same area first, then most shared tags.
- A second status, **"Going out in 5"**, announces an intended area before arriving. It expires after 10 minutes unless converted to a check-in.
- A check-in far from the last one, sooner than anyone can walk (over 2 metres a second in a straight line), asks "Are you really here?" first. The phone works this out from its own last check-in; the server keeps no history for it.
- Everyone has a profile page (`/app/p/<id>`) with the tabs Profile, Meetups and Stats. The server only returns it to people who can see that person anyway; stats only for people in the ranking.
- Tapping a card opens the profile with one action: **"Coming!"**. It notifies the other person with your handle. It can be sent once per person per check-in. There is no free-text chat in phase 1.
- Two people who are both checked in at the same spot see **"Got a light?"** instead: the clink screen opens on both phones, and the lighters meet only when both tap within 1.5 seconds. That puts each lighter in the other one's collection. One push message per check-in.
- Everything that moves (flames, smoke, eyes) stops for people who turned off animations. Smoke on the map is as coarse as the counts.

### Groups and alerts

- Create a group, share an invite link or QR. Invite links expire after 24 hours and can be revoked. Up to 50 members.
- Owners can rename, remove members, transfer ownership and delete. When an owner's account is deleted, ownership moves to the longest-standing member; an empty group is deleted.
- One large button: **"Ich geh eine rauchen"**. Pick group, area and "now" or "in 5 minutes", then send. The last choice is preselected, so the common case takes two taps.
- Members get a push notification and an in-app alert with **Coming**, **Later** and **Not now**. The sender sees the answers live.
- News feed behind a bell on the home screen, with an unread count: posts from admins to everyone (optionally also as a push), and the person's own alerts, meetups, "Coming!" replies (2 hours) and moderation messages (7 days).
- Planned meetups: a member picks a time up to 4 days ahead and an area. The group is told now, sees who is coming, and everyone coming is reminded 10 minutes before. The planner can cancel. A meetup may be open to everyone: others then see it on Home, soonest first, with the number coming but no names and no group name. Deleted 2 hours after the start.
- Home is where people answer (alerts, invitations, open meetups), the Alert page, behind the bell in the folded-out bar, is where they ask (send an alert, plan, their own meetups, and what they declined). Nothing from others is on both. Home also shows their own meetup, without the button to cancel it, and open meetups stay there while checked in. Whoever is checked in at the area when it starts is not asked.
- **The bar** above the menu works like the one in a music player. Always on Home, on other pages only while something is going on. It shows the most pressing thing (`client/now.ts`): smoking with a cigarette that burns down, almost over, someone calls you, on the way, your call was answered, a meetup within 30 minutes, people outside, nobody outside. What the bar shows is not on Home a second time. Tapping it folds it out over the whole screen: lighter, area, time, controls, the round bell, and who is here or up next. The bell is only there, not in the menu. Checking out always takes a slide. The start of a check-in is known only to the phone.
- A tour with five steps (one thing lit, the rest dark, a bubble pointing at it) runs once per phone on Home, after the welcome or an update, and can be started again from Me.
- Per-group mute, plus a global quiet mode with an end time. At most one alert per person per group every 5 minutes, enforced on the server.
- Push payloads carry no bio, tags or membership lists.

### Safety

- Block and report from every profile. A block hides both people from each other in the grid, alerts, answers and groups' member lists.
- Reports go to a protected admin page: suspend, reinstate, dismiss. Admins cannot see check-in visibility choices or group contents. Admin accounts are named in server configuration.
- Two roles. **Admin** (named in the server's `KIPPR_ADMINS`) can do everything and alone appoints or removes moderators in the app. **Mod** handles reports, the map, posts and QR posters, but cannot suspend other moderators or the admin. Both carry a tag next to their name that everyone sees.
- A post with a version number is an update: marked in the feed and the push, and shown to everyone once as a full-screen splash. New accounts see a welcome splash once.
- When the server has a newer version than the open app, a bar says so with a button to reload. Installed, the app also has a reload button on Now, because there is no browser button.
- The check-in sheet confirms with a slider, and checking out takes one too. Patch notes live in `app/changelog.json` (English, oldest first): on start the server posts new entries to the news feed once each, which also shows them as the splash screen. Small ones like 2.0.1 are only listed under News, Patch notes: no splash, nothing on the bell. Every announceable change adds an entry. Really small changes raise the third number (2.0.1), everything else the second (2.1), and 2.9 is followed by 2.10, not 3.0.
- Everyone can invite people: a QR button on Now and a row on Me show the sign-up address as a code, with share and copy. It never expires and does not say who shared it.
- Moderators can print or save as PDF A4 posters with QR codes, one to sign up and one per area to check in, in the 40C3 design. They say that this is not a CCC service.
- Moderators can take every area off the map at once and bring official ones back. The app works with no areas at all.

### Pages

Home (a street at night: everyone outside as a lit lighter on the ground, grouped by area, the next meetup above, filters from six people on), Map, Groups (one street per group: who is outside is lit, a bell calls the group), Stats (the last 7 days as cigarettes, own cigarettes per day, tapped by hand or in the popup that asks when a check-in ends, stored as a number per day; sums of everyone only from 5 people and rounded to 5; a Wrapped of coloured scenes, one tab for me (opt-in) and one for everyone (the same sums), opens on 30 December 18:00 and brings everyone who was there the 40C3 lighter design, with totals per area, alerts and "Coming!", never times; meetup totals; an opt-in leaderboard by meetups or cigarettes), Me (a badge on a lanyard in the look of the event: lighter, numbers, sign-up code and stamp on the front, profile details and the badges of earlier events on the back, settings below; it always fits on one screen; each event gets its own in `client/event.tsx`, and a new event id gives everyone the last badge to keep), plus a lighter collection (a folder per person with every lighter design they had when you clinked, no time), "Lost your lighter?" (one hour, only people checked in at that spot), the Wrapped as a picture drawn on the phone, a daily institute bulletin from totals of at least 5 people (News and website), a badge and lighter design for everyone who signed up before 31 December 2026, an admin switch that ends the event (goodbye page, Wrapped opens, nothing new starts), sign-up, sign-in, public invite and QR landing pages, admin, and a short "what we store" page. Bottom navigation on phones; on laptops a side menu, wider pages, and the map next to its list. German and English, chosen from the browser and changeable. A footer link to the institute's Impressum and Datenschutz.

## Venue map

40C3 uses c3nav at `https://40c3.c3nav.de`. The venue is the **Hamburg Messe**, so never reuse data from CCH-era maps.

`areas.json` is the source of official areas. On top of it, anyone signed in may suggest a spot (position on the map, name, where, and how they know smoking is allowed there). Moderators get a message in their news feed and approve or reject; the person gets the answer in theirs, and their name is then removed from the spot. Moderators have a map editor to add, move, rename, hide and restore every spot. Only moderators choose the short code on the map (up to 3 characters, unique among visible spots). When they approve a suggestion or add a spot, the next free code is filled in and can be changed. The address in printed QR codes does not depend on it. Moderators can also delete a spot for good. Approved spots are marked "S" by default so that they stay distinguishable from official ones. Hiding a spot ends its check-ins, alerts and meetups. Each entry: `slug`, `name_de`, `name_en`, `where_en`, `level`, `c3nav_id`, `c3nav_url`, and `x`/`y` in c3nav coordinates. Every area in this file must come from c3nav or from official event information, with the source noted. **Never invent an area**: directing people to smoke where it is forbidden is the worst bug this app can have.

The seven areas in `areas.json` were read from the live map on 27 December 2026 and are ready to use. Facts about the API, checked the same day:

- All smoking areas belong to c3nav location group `2340`, slug `smoking`. Fetch `GET /api/v2/map/locations/full/?geometry=false` with header `X-API-Key: anonymous` and keep entries whose `groups` contain `2340`. The response is about 750 KB, so only the server or a script fetches it, never the client.
- `point` is `[level_id, x, y]`. The map bounds are `[[-164.05, -44.02], [836.95, 555.98]]`.
- "RaucherInnenbereich" is c3nav's gender-inclusive spelling. It does not mean indoors.
- "Smokers Area 10" (id 2348) exists but is **not** in the smoking group, so it is left out. Numbers 1 and 7 are not on the map.

Write `npm run areas` to refresh `areas.json` from that group. Show the difference before writing, and never write an empty list. Run it before each deployment.

The Map tab is the map edge to edge with one card per area over its lower part. Swiping the cards moves the map, tapping a pin brings its card. A card is slim (count, check-in, next meetup with "Coming") and opens on tap to show who is there, all meetups and the way there. A tag on the pin shows when the next meetup starts. On a laptop the cards are a list on the right. Each area shows its position in words, a link to `c3nav_url` for routing, and its place on the app's own map. That map is `client/map.svg` with the labels from `halls.json`, both written by the same script: c3nav's rooms, coloured areas, tables and columns for the ground floor, over building outlines traced by hand in `scripts/outlines.json` (c3nav does not publish those). The app serves it itself, so opening it sends nothing to c3nav. It zooms with two fingers, the mouse wheel and buttons; one finger scrolls the page until the map is zoomed. Tapping the map is only a shortcut: the area list must work fully without it.

## Stack

Keep it boring. One process, one database file, one machine.

- Node 24, TypeScript, Hono, built-in `node:sqlite` in WAL mode
- Preact and Vite for the client, plain CSS
- `@simplewebauthn/server` and `@simplewebauthn/browser` for passkeys, `web-push` for notifications, a small QR library. No other runtime dependencies without a stated reason.
- TOTP with `node:crypto`, checked against the RFC 6238 test vectors
- Server-Sent Events for live updates, with polling every 30 seconds as fallback
- Caddy for TLS and static files, systemd for the process

Caddy serves `site/` at `/` and proxies `/app/*` to the process.

### Data

`users`, `passkeys`, `recovery_codes`, `sessions`, `checkins` (user_id unique), `groups`, `group_members`, `invites`, `alerts`, `alert_answers`, `push_subscriptions`, `blocks`, `reports`, `gone` (hash of a deleted nickname, reserved for 30 days), `modlog` (moderator name, action, affected nickname or title, 30 days, admins only). Foreign keys on, cascading deletes from `users`. Reports keep the reported handle after deletion for 30 days. Alerts and answers are deleted after 2 hours. A cleanup job runs every minute, and every query also filters by expiry so that a late job never shows stale people.

### Security requirements

- Passwords hashed with scrypt (N=2^17, r=8, p=1) and a per-user salt. Limit concurrent hashes so that sign-in cannot exhaust memory.
- Session cookies: random 256-bit token, stored hashed, `HttpOnly`, `Secure`, `SameSite=Lax`, path `/app`. Rotate on sign-in.
- WebAuthn: RP ID `robert-rauch-institut.de`, exact origin check, single-use challenges with a 5-minute lifetime.
- TOTP: one step of drift, each time step accepted once per account. Encrypt secrets at rest with a key from the environment.
- Rate limits on sign-in, sign-up, recovery, invites, "Coming!" and alerts, per account and more loosely per IP: the whole venue may share a few addresses.
- Same sign-in error for unknown user, wrong password and wrong code, with equal work done.
- Validate every request body on the server. Check `Origin` on state changes. Strict CSP without inline scripts.
- Authorise every read and every event stream message for the person receiving it. Visibility and blocks live in one shared query helper.
- Push endpoints are attacker-controlled URLs: accept only HTTPS on the known browser push services.
- No analytics, no third-party requests. No IP addresses in application logs; Caddy access logs off.

## Look and tone

Every person is a lighter, generated from the nickname (`app/shared/lighter.ts`). People can redesign it: body colour, cap, a sticker or a 10 by 12 pixel drawing, stored as a validated code, never as an image. Moderators see the design next to a report and can remove just the drawing. A flame means here now, the fuel level shows the time left; both are always written out as text too. The institute's site is a light lab page that catalogues lighters as specimens. Dark theme by default, since most smoking happens at night, with contrast of at least 4.5:1. Touch targets of at least 48 px, usable with one cold thumb. Labels stay literal ("Check in", "Leave"); jokes go into empty states, headings and confirmations. Do not copy the logo or design of Grindr, luca, the RKI or any authority. Do not glamorise smoking, and link the free quit line 0800 8 31 31 31 from the Me page.

The app follows the 40C3 style guide: near-black background, Jersey 10 headings, Hack text, lighters standing on a ground line in front of the skyline, tinted boxes with a thick bottom line. Each section sets its own `--key` colour in `app/client/style.css` and has its own drawing and layout: Now green, Areas teal, Alert orange, Groups lavender, Stats pink, Me white, News yellow, Moderation sage. The institute's site and the legal pages keep their own look.

Accessibility: full keyboard use, screen reader labels, live regions for alerts, reduced motion respected, colour never the only signal.

**Notifications on iPhone work only after the app is added to the Home Screen.** Detect this and show the steps before asking for permission. Ask for permission only after the user joins or creates a group.

## Phase 2: only after phase 1 is live

One-to-one chat with expiry, photos with moderation, lost-and-found for lighters, anonymous smoke statistics for the institute's Lagebericht, other events with their own `areas.json`.

## Tests

Automated:

- TOTP vectors, replayed code rejected, recovery code works exactly once
- With TOTP on, password sign-in without a code never creates a session
- Visibility matrix: everyone, groups only, count only, each against stranger, group member and blocked person, for the grid **and** the event stream
- Expired check-ins disappear without the cleanup job running
- Alert reaches unmuted members only, and the 5-minute limit holds under parallel requests
- Non-members cannot read or alert a group; expired and revoked invites fail
- `areas.json` entries all have a source and unique slugs
- A suggested spot is invisible until approved, and only moderators can change the map

One Playwright run with two phones: A and B sign up with virtual passkeys, B joins A's group by link, A sends an alert, B answers "Coming", A sees it, both check in, both disappear after expiry.

## Deliver

1. Working app in `app/`, with `npm run dev`, `npm test` and `npm run build`
2. `deploy/` with Caddyfile, systemd unit, environment variable example and a nightly SQLite backup with 7-day retention
3. Printable QR sheet, one page per area, with the URL in readable text
4. `README.md` with setup from an empty Debian server in at most 10 commands
5. In `site/index.html`, replace the text in `#kippr-status` with a link to `/app/`, and extend `site/datenschutz.html` with what Kippr stores and for how long

Commit after each working step. Build in this order: accounts, areas and check-in, right now, groups and alerts, push, safety, deployment. Before calling it done, run the tests and the two-phone run and report what failed or was skipped.
