// The level at the top of the page: a raised road that ends in a tunnel of spikes for every flying
// mode, then a short piece for the cube. Things are spikes { x, y, hang } and blocks { x, y, w, h },
// where `open` names the sides that go on in the next block.
import { start, step, rightMoment } from './physics.js'

export const ROAD = 1, SLAB = 0.4
const LEAD = 14, EXIT = 9
const PARTS = [
  { mode: 'wave', length: 30, gap: 3 },
  { mode: 'ship', length: 30, gap: 3 },
  { mode: 'swing', length: 26, gap: 3 },
  { mode: 'cube', length: 0, gap: 4 },
]

// `isOpen` gives the wave an open road without a tunnel, for when it climbs or falls
export function makeLevel(isOpen = false) {
  const things = [], parts = []
  let x = 0
  for (const { mode, length, gap } of PARTS) {
    const part = { mode, x, top: gap + 1 + SLAB, from: x + LEAD, to: x + LEAD + length }
    if (mode === 'cube') {
      part.end = x + 40
      things.push({ x, y: 0, w: 40, h: ROAD, open: 'both' })
      for (const at of [15, 16, 27, 28, 29]) things.push({ x: x + at, y: ROAD })
    } else {
      part.end = part.to + EXIT
      if (mode === 'wave' && isOpen) things.push({ x, y: 0, w: part.end - x, h: ROAD, open: 'both' })
      else {
        things.push({ x, y: 0, w: LEAD, h: ROAD, open: 'left' }, { x: part.to, y: 0, w: EXIT, h: ROAD, open: 'right' })
        for (let i = 0; i < length; i++) things.push({ x: part.from + i, y: 0 }, { x: part.from + i, y: gap, hang: true })
        things.push({ x: part.from, y: gap + 1, w: length, h: SLAB, hang: true })
      }
    }
    parts.push(part)
    x = part.end
  }
  return { things, parts, length: x }
}

// how the player in the demo spams in a flying part: how many blocks before the tunnel it starts, how many
// clicks a second it makes, and how many seconds longer it holds the first one to get off the road
export const SPAM = {
  wave: { early: 5, cps: 11, climb: 0.06 }, ship: { early: 6, cps: 11, climb: 0.02 },
  swing: { early: 5, cps: 11, climb: 0 },
}
export const isSpamming = (part, x) => x > part.from - SPAM[part.mode].early && x < part.to + 0.8

export const partAt = (level, x) => level.parts.find((part) => x < part.end) || level.parts.at(-1)

// what is close enough to touch, with the start of the next lap behind the end of this one
export function near(level, x, reach = 26) {
  const list = []
  for (const o of level.things) for (const lap of [0, level.length]) {
    const at = o.x + lap
    if (at + (o.w || 1) > x - 8 && at < x + reach) list.push(lap ? { ...o, x: at } : o)
  }
  return list
}
export { start, step, rightMoment }
