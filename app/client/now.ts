// What the bar above the menu shows. Without the DOM, so it can be tested.
import type { Alert, State } from '../shared/model.ts'

const MIN = 60_000
type Seen = Pick<State, 'checkin' | 'alerts' | 'nearby' | 'people'>
export type Bar = { is: 'here' | 'last' | 'soon' | 'out' | 'in' } | { is: 'call' | 'answers' | 'meet'; a: Alert }

/** Whoever is there, or on the way there, when it starts has already answered. */
export const isThere = (a: Alert, c: State['checkin'], now: number) => !!c && c.area === a.area && c.expiresAt > now && c.expiresAt > a.startsAt

export function barState(s: Seen, now: number): Bar {
  const c = s.checkin && s.checkin.expiresAt > now ? s.checkin : null
  if (c?.kind === 'here') return { is: c.expiresAt - now <= 2 * MIN ? 'last' : 'here' }
  const call = s.alerts.find(a => !a.mine && !a.planned && !a.myAnswer && !isThere(a, c, now))
  if (call) return { is: 'call', a: call }
  if (c) return { is: 'soon' }
  const mine = s.alerts.find(a => a.mine && !a.planned && now - a.startsAt < 15 * MIN && a.answers.some(x => x.answer === 'coming'))
  if (mine) return { is: 'answers', a: mine }
  const next = [...s.alerts, ...s.nearby].filter(a => a.planned && (a.mine || a.myAnswer === 'coming') && a.startsAt > now && a.startsAt - now <= 30 * MIN).sort((a, b) => a.startsAt - b.startsAt)[0]
  if (next) return { is: 'meet', a: next }
  return { is: s.people.some(p => p.kind === 'here' && p.expiresAt > now) ? 'out' : 'in' }
}

export type Mood = 'smoke' | 'call' | 'happy' | 'wait' | 'peek' | 'sleepy' | 'idle'
/** How the eyes on an empty Home look. `unseen`: somebody is out there, but not shown. */
export const eyesMood = (is: Bar['is'], unseen: boolean, hour: number): Mood =>
  is === 'here' || is === 'last' ? 'smoke' : is === 'call' ? 'call' : is === 'answers' ? 'happy' : is === 'soon' || is === 'meet' ? 'wait'
    : unseen ? 'peek' : hour >= 1 && hour < 6 ? 'sleepy' : 'idle'

/** How much of the cigarette is left, from 0 to 1. Without a start on this phone, a normal check-in counts. */
export const burnt = (since: number | null, until: number, now: number) => Math.min(1, Math.max(0, (until - now) / Math.max(until - (since ?? until - 10 * MIN), MIN)))
