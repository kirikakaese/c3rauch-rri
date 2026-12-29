import assert from 'node:assert/strict'
import { test } from 'node:test'
import { barState, burnt, eyesMood } from '../client/now.ts'

const now = 1e12, MIN = 60_000
const alert = (x: object) => ({ id: 'a', area: 'x', startsAt: now, mine: false, planned: false, myAnswer: null, answers: [], ...x })
const is = (x: object) => barState({ checkin: null, alerts: [], nearby: [], people: [], ...x } as never, now).is
const checkin = (kind: string, left: number) => ({ area: 'y', kind, expiresAt: now + left * MIN })

test('the bar shows the most pressing thing', () => {
  const call = alert({}), answered = alert({ mine: true, answers: [{ answer: 'coming' }] }), soon = alert({ planned: true, myAnswer: 'coming', startsAt: now + 20 * MIN })
  assert.equal(is({}), 'in')
  assert.equal(is({ people: [{ kind: 'soon', expiresAt: now + MIN }] }), 'in')
  assert.equal(is({ people: [{ kind: 'here', expiresAt: now + MIN }] }), 'out')
  assert.equal(is({ nearby: [soon] }), 'meet')
  assert.equal(is({ nearby: [{ ...soon, startsAt: now + 40 * MIN }] }), 'in')
  assert.equal(is({ nearby: [{ ...soon, myAnswer: null }] }), 'in')
  assert.equal(is({ nearby: [soon], alerts: [answered] }), 'answers')
  assert.equal(is({ alerts: [answered], checkin: checkin('soon', 8) }), 'soon')
  assert.equal(is({ alerts: [answered, call], checkin: checkin('soon', 8) }), 'call')
  assert.equal(is({ alerts: [{ ...call, area: 'y' }], checkin: checkin('soon', 8) }), 'soon', 'already on the way there')
  assert.equal(is({ alerts: [{ ...call, myAnswer: 'later' }] }), 'in')
  assert.equal(is({ alerts: [call], checkin: checkin('here', 8) }), 'here')
  assert.equal(is({ checkin: checkin('here', 2) }), 'last')
  assert.equal(is({ checkin: checkin('here', 0) }), 'in', 'over')
})

test('the cigarette burns from the start on this phone, or as a normal check-in', () => {
  assert.equal(burnt(now - 5 * MIN, now + 15 * MIN, now), .75)
  assert.equal(burnt(null, now + 4 * MIN, now), .4)
  assert.equal(burnt(null, now + 30 * MIN, now), 1)
  assert.equal(burnt(now + 9 * MIN, now, now), 0)
})

test('the eyes: what the bar shows comes first, then who is out there unseen, then the hour', () => {
  assert.deepEqual((['here', 'last', 'call', 'answers', 'soon', 'meet'] as const).map(b => eyesMood(b, true, 3)), ['smoke', 'smoke', 'call', 'happy', 'wait', 'wait'])
  assert.deepEqual([eyesMood('in', true, 3), eyesMood('in', false, 1), eyesMood('in', false, 6), eyesMood('in', false, 0)], ['peek', 'sleepy', 'idle', 'idle'])
})
