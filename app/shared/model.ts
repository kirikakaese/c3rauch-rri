export const APP_NAME = 'Kippr'

export const TAGS = {
  commitment: ['one_drag', 'one_cig', 'nur_kurz', 'whole_pack', 'long_term', 'quitting'],
  smoking: ['filter', 'rolling', 'vape', 'pipe', 'shisha', 'non_smoker'],
  supplies: ['has_lighter', 'needs_lighter', 'can_share', 'needs_one', 'pocket_ashtray'],
  mood: ['small_talk', 'deep_tech', 'silence', 'rant', 'fresh_air'],
  social: ['first_congress', 'alone', 'german', 'english', 'flirt'],
} as const
export const ALL_TAGS: readonly string[] = Object.values(TAGS).flat()
export const MAX_TAGS = 8

export const VISIBILITIES = ['all', 'groups', 'count'] as const
export type Visibility = (typeof VISIBILITIES)[number]
export const DURATIONS = [5, 10, 20] as const
export const ANSWERS = ['coming', 'later', 'no'] as const
export type Answer = (typeof ANSWERS)[number]

export type Area = {
  slug: string; name_de: string; name_en: string; where_de: string; where_en: string
  level: number; c3nav_id: number; c3nav_url: string; x: number; y: number; source: string
}
/** The whole venue on the map, in c3nav coordinates. SVG y points down, c3nav y up: svg = top - y. */
export const MAP = { x: 90, y: 114, w: 696, h: 332, top: 560 }
/** An area as people see it: from areas.json, possibly changed by the moderators, or a spot they approved. */
export type Place = Pick<Area, 'slug' | 'name_de' | 'name_en' | 'where_de' | 'where_en' | 'x' | 'y' | 'c3nav_url'> & {
  /** Short label on the map, like "2" or "S1". Empty while a suggestion is undecided. */ code: string
  /** Named by people, not by c3nav. */ own?: boolean
  /** Taken off the map. Still listed, so that old meetups and totals keep a name. */ hidden?: boolean
}
export type AdminPlace = Place & { status: 'live' | 'hidden' | 'pending'; note: string; handle: string | null; createdAt: number; changed: boolean }
/** Shown to everyone next to the name. Admins are named in the server's settings, moderators are appointed by them. */
export type Role = 'admin' | 'mod' | ''
export type Profile = {
  id: string; handle: string; pronouns: string; bio: string; dect: string; tags: string[]
  /** Own lighter design, or empty for the one generated from the nickname. */
  lighter: string; role: Role
  /** Was at the 40C3. */ was40c3: boolean
}
export type Me = Profile & {
  lang: string; quietUntil: number; lastVisibility: Visibility; hasPassword: boolean; hasTotp: boolean
}
/** `all` is what everybody counted together, null while fewer than 5 people did, and rounded to 5. */
/** Meetups count once they start and somebody else is coming. `most` is the largest round. */
export type Meets = { hosted: number; joined: number; most: number; alerts: number; coming: number }
export type Smokes = {
  days: { day: string; n: number }[]; total: number; all: { today: number | null; total: number | null }
  wrapped: { on: boolean; opensAt: number }; meets: Meets
}
/** The event the app is running for. A new id gives everyone the badge of the last event to keep, see keepBadges. */
export const EVENT_ID = '40c3'
/** A badge from an earlier event, with the numbers from back then. */
export type Badge = { event: string; lighter: string; smoked: number; meets: number; met: number }
/** Whoever had an account before this was there. */
export const EVENT_END = Date.parse('2026-12-31T00:00:00+01:00')
export const EVENT_DAYS = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']
/** Everyone at the event together. null or left out while a sum comes from fewer than 5 people, and rounded to 5. */
export type Everyone = {
  people: number; groups: number; days: { day: string; n: number | null }[]; smoked: number | null; spots: { area: string; n: number }[]
  checkins: number | null; alerts: number | null; coming: number | null; meets: number | null; clinks: number | null
}
export type Wrapped = { everyone: Everyone; days: { day: string; n: number }[]; spot: { area: string; n: number } | null; checkins: number; alerts: number; coming: number; meets: number; met: number; /** Designs of some people I clinked with. */ lighters: string[] }
/** Lighters of the people someone clinked with, out of everyone. */
export type Collection = { total: number; met: (Profile & { /** Every design they had when we clinked, the latest first. */ skins: string[] })[] }
/** A lighter someone misses. `who` is the owner, or for the owner whoever found it. */
export type Lost = { id: string; area: string; mine: boolean; who: Profile | null }
export type Checkin = { id: string; area: string; kind: 'here' | 'soon'; visibility: Visibility; expiresAt: number }
export type Person = Profile & { area: string; kind: 'here' | 'soon'; expiresAt: number; pinged: boolean }
/** A profile with what the viewer has in common with them. `board` only for people who take part in the ranking. */
export type PersonPage = Profile & { groups: { id: string; name: string; mine: boolean }[]; board: { meets: number; smokes: number } | null }
export type Alert = {
  id: string; groupId: string; groupName: string; area: string; startsAt: number; mine: boolean
  /** A meetup for later. Everyone in the group sees who is coming; for alerts only the sender does. */
  planned: boolean
  /** Everyone may join. Outside the group people see how many are coming, not who, and not the group's name. */
  open: boolean; coming: number
  sender: Profile; myAnswer: Answer | null; answers: { handle: string; lighter: string; answer: Answer }[]
}
export type Ranked = Profile & { n: number; rank: number; me: boolean }
export type Board = { on: boolean; meets: Ranked[]; smokes: Ranked[] }
/** `team` marks a post from the moderators to everyone. */
export type Notice = { id: string; team: boolean; title: string; body: string; url: string; createdAt: number; unread: boolean; version: string }
/** Shown large once when the app opens: an update the person has not seen, or the welcome if they never saw either. */
export type Splash = Pick<Notice, 'id' | 'version' | 'title' | 'body'> | 'welcome' | null
export type State = {
  unread: number; nearby: Alert[]; areas: Place[]; splash: Splash
  /** The event is over: nobody can check in any more. */ closed: boolean
  /** When the Wrapped opens, and the 40C3 design with it. */ wrappedAt: number
  me: Me; checkin: Checkin | null
  /** 0, "1-2" for small counts so nobody is exposed, or the exact number. */
  counts: Record<string, number | '1-2'>
  people: Person[]; pings: Profile[]; /** Who has the clink screen open for me. */ clinks: (Profile & { at: number })[]; lost: Lost[]; alerts: Alert[]
  groups: { id: string; name: string; muted: boolean; owner: boolean }[]
}
/** Public: whether the app works. No names, only how many are connected. */
export type Status = { since: number; online: number; version: string; backupAt: number | null }
/** A total. Everyone but the moderators sees one and two as "1-2", so a small number points at nobody. */
export type Total = number | '1-2'
/** For everyone. Only totals; "active" means signed in or connected, because nobody's last visit is stored. `suspended`, `pending` and `reports` are for moderators. */
export type AdminStats = {
  days: { day: string; n: number }[]
  people: { all: Total; today: Total; signedIn: Total; online: Total; peak: Total; passkey: Total; password: Total; en: Total; suspended?: Total }
  now: { here: Total; soon: Total; alerts: Total; plans: Total; open: Total }
  totals: { groups: Total; inGroups: Total; devices: Total; counting: Total; smoked: Total | null; wrapped: Total; board: Total; spots: Total; pending?: Total; reports?: Total }
}
