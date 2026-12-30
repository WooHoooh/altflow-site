// Run with: bun test. Flies the level hundreds of times and checks that it still shows what it should:
// uneven spam crashes in the tunnels, the same spam with AltFlow gets through.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaults } from '../src/assist.js'
import { Flight, Hand, random } from '../src/flight.js'
import { isSpamming, makeLevel, near, partAt, rightMoment, ROAD, SPAM } from '../src/level.js'
import { start, step, TICK } from '../src/physics.js'

const level = makeLevel(), RUNS = 100
function lives(mode, cfg, seed, cps) {
  const part = level.parts.find((p) => p.mode === mode), body = start(part.x + 2, ROAD, mode), flight = new Flight(cfg, body), hand = new Hand(random(seed), cps, 0.55)
  hand.climb = SPAM[mode].climb
  for (let t = TICK; body.x < part.end && !body.dead; t += TICK) {
    hand.run(t, isSpamming(part, body.x), () => flight.press(t), () => flight.release(t))
    flight.tick(t, near(level, body.x), part.top)
  }
  return !body.dead
}
const share = (mode, cfg, cps = SPAM[mode].cps) => { let n = 0; for (let i = 1; i <= RUNS; i++) n += lives(mode, cfg, i * 77, cps); return n / RUNS }

for (const mode of ['wave', 'ship', 'swing']) {
  test(`${mode}: AltFlow gets uneven spam through`, { timeout: 120000 }, () => {
    const shown = share(mode, defaults())
    assert.ok(shown >= 0.98, `${shown} in the demo`)
    for (const cps of [9.5, 11, 13]) { const got = share(mode, defaults(), cps); assert.ok(got >= 0.88, `${got} at ${cps} cps`) }
  })
}
for (const mode of ['wave', 'ship']) {
  test(`${mode}: the same clicks alone mostly crash`, () => { const got = share(mode, { ...defaults(), enabled: false }); assert.ok(got <= 0.2, `${got}`) })
}
test('clicks below the trigger are left alone', () => {
  const notes = [], flight = new Flight(defaults(), start(0, 5, 'ship'), { note: (text) => notes.push(text) })
  for (let i = 0; i < 20; i++) { flight.press(i / 6); flight.release(i / 6 + 0.08) }
  assert.deepEqual(notes, [])
})
test('the cube can jump over its spikes', () => {
  const part = level.parts.at(-1), body = start(part.x + 2, ROAD, 'cube')
  let wait = -1
  while (body.x < part.end - 1 && !body.dead) {
    if (body.ground && wait < 0) wait = rightMoment(body, near(level, body.x), 130)
    step(body, wait === 0, false, near(level, body.x))
    if (wait >= 0) wait--
  }
  assert.equal(body.dead, false)
})
test('every part of the road belongs to one mode', () => {
  assert.deepEqual(level.parts.map((p) => partAt(level, p.x + 1).mode), ['wave', 'ship', 'swing', 'cube'])
})
