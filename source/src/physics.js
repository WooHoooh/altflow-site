// The level runs at 240 ticks per second, like the game. The cube, the constants and the hitboxes are
// the ones afterflow.org uses for its own level (its sim.js); ship, wave and swing are added on top
// on the same tick grid. The wave is exact: it moves up or down as fast as it moves forward. The other
// two are close to the game, not a copy of it.
export const TICK = 1 / 240, BLOCK = 30, MOVE = 0.225
const SPEED = 5.770002
export const STEP = (SPEED * MOVE) / BLOCK
const JUMP = 11.18, GRAVITY = 0.958199 * MOVE, FASTEST = 15
// half a turn takes 0.4333 seconds in the air, on the ground the cube eases to the nearest side
const TURN = (Math.PI / 0.433333) * TICK, SETTLE = 0.118, SIDE = Math.PI / 2
// a player still lands when it is up to 10 units too low, and only its small middle dies in a block
const LEDGE = 10 / BLOCK, CORE = 0.15
// a spike only hurts in a box of 6 by 12 units in its middle
export const SPIKE = { left: 0.4, right: 0.6, low: 0.3, high: 0.7 }
const FLOOR = 0
// the game keeps three decimals of the speed
const round = (v) => Math.round(v * 1000) / 1000
const clamp = (v, low, high) => Math.min(high, Math.max(low, v))

// half the size of the hitbox: the wave's is 10 units wide, everything else fills a block
const half = (mode) => (mode === 'wave' ? 1 / 6 : 0.5)

// x is the middle of the player and y the underside of the block it sits in, for every mode
export const start = (x = 0, y = 0, mode = 'cube') => ({ x, y, vy: 0, mode, up: 1, ground: true, dead: false, turn: 0 })

// the new vertical speed of a flying mode. `tap` is true on the tick the button goes down
function push(s, held, tap) {
  const falling = s.vy * s.up < 0
  if (s.mode === 'wave') return (held ? 1 : -1) * s.up * SPEED
  if (s.mode === 'ship') {
    const pull = (held ? -1 : falling ? 0.8 : 1.2) * (held && falling ? 0.5 : 0.4)
    return clamp(round(s.vy - GRAVITY * pull * s.up), -6.4, 8)
  }
  // swing: every tap turns gravity around, and it brakes harder than it speeds up
  if (tap) { s.up = -s.up; s.vy *= 0.8 }
  return clamp(round(s.vy - GRAVITY * (s.vy * s.up < 0 ? 0.8 : 1.2) * 0.7 * s.up), -8, 8)
}

// Moves the player one tick. Things are spikes { x, y, hang } and blocks { x, y, w, h }; `top` is as
// high as a flying player gets.
export function step(s, held, tap, things, top = Infinity) {
  const isCube = s.mode === 'cube', jumped = isCube && s.ground && (held || tap), before = s.y, r = half(s.mode), pad = 0.5 - r
  s.vy = isCube ? (jumped ? JUMP : Math.max(round(s.vy - GRAVITY), -FASTEST)) : push(s, held, tap)
  s.x += STEP
  s.y += (s.vy * MOVE) / BLOCK
  s.ground = false
  const rest = (y) => { s.y = y; s.vy = 0; s.ground = true }
  if (s.y + pad <= FLOOR) rest(FLOOR - pad)
  if (!isCube && s.y + 0.5 + r >= top) rest(top - 0.5 - r)
  const left = s.x - r, right = s.x + r
  for (const o of things) {
    if (o.x > right || o.x + (o.w || 1) < left) continue
    const base = o.y || 0
    if (o.w) {
      const low = s.y + pad, high = s.y + 0.5 + r, roof = base + o.h
      if (low > roof || high < base) continue
      if (s.vy <= 0 && Math.max(low, before + pad) + LEDGE >= roof) rest(roof - pad)
      else if (!isCube && s.vy >= 0 && Math.min(high, before + 0.5 + r) - LEDGE <= base) rest(base - 0.5 - r)
      else if (s.x + CORE >= o.x && s.x - CORE <= o.x + o.w && s.y + 0.5 - CORE <= roof && s.y + 0.5 + CORE >= base) s.dead = true
    } else if (right >= o.x + SPIKE.left && left <= o.x + SPIKE.right && s.y + pad <= base + SPIKE.high && s.y + 0.5 + r >= base + SPIKE.low) s.dead = true
  }
  if (isCube) {
    if (s.ground) s.turn += (Math.round(s.turn / SIDE) * SIDE - s.turn) * SETTLE
    else s.turn += TURN
  } else {
    // the nose follows the path. the swing only leans a little
    const lean = s.ground ? 0 : -Math.atan2((s.vy * MOVE) / BLOCK, STEP) * (s.mode === 'swing' ? 0.45 : 1)
    s.turn += (lean - s.turn) * (s.mode === 'wave' ? 0.6 : 0.14)
  }
  return jumped
}

// ---- looking ahead for the cube, so the player in the demo can jump on its own (also from afterflow.org)
function lives(from, delay, things) {
  const s = { ...from }
  let hasJumped = false, down = 0
  for (let t = 0; t < 420; t++) {
    if (step(s, t >= delay && !hasJumped, false, things)) hasJumped = true
    if (s.dead) return false
    if (hasJumped && s.ground && ++down >= 24) return true
  }
  return hasJumped
}
// the first tick of the last moment that still clears the next spikes, -1 without any ahead
export function rightMoment(from, things, limit) {
  const s = { ...from }
  let end = 0
  while (end < limit && !s.dead) { step(s, false, false, things); end++ }
  if (!s.dead) return -1
  let delay = end - 1
  while (delay >= 0 && !lives(from, delay, things)) delay--
  while (delay > 0 && lives(from, delay - 1, things)) delay--
  return delay
}
