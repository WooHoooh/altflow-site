// One player in the level: your clicks go in, AltFlow decides, the game's button comes out.
import { Assist } from './assist.js'
import { start, step } from './physics.js'

export class Flight {
  constructor(cfg, body, { note, onGame } = {}) {
    this.body = body
    this.held = this.tap = false
    this.count = 0
    this.assist = new Assist(cfg, body, {
      note,
      send: (down) => { this.held = down; this.tap ||= down; onGame?.(down, this.assist.active) },
    })
  }
  press(t) { this.assist.press(t, this.count) }
  release(t) { this.assist.release(t) }
  tick(t, things, top) {
    this.count++
    this.assist.tick(t, this.count, things, top)
    step(this.body, this.held, this.tap, things, top)
    this.tap = false
  }
  // puts the player somewhere else for a new attempt
  reset(x, y, mode) {
    Object.assign(this.body, start(x, y, mode))
    this.held = this.tap = false
    this.assist.clear()
  }
}

// the same number for the same seed, so a drawing never changes on its own
export function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let v = Math.imul(s ^ (s >>> 15), 1 | s)
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}

// Somebody spamming. `uneven` goes from 0, a machine, to 1, a mess. A real hand also leans to one side
// for a while, so every few clicks it holds a bit too long or lets go a bit too soon. `climb` is how
// many seconds longer it holds the first click, to get off the road.
export class Hand {
  constructor(rand, cps = 11, uneven = 0.5) { Object.assign(this, { rand, cps, uneven, climb: 0 }); this.stop() }
  stop() { this.next = this.lift = null; this.lean = 0; this.isFirst = true }
  get isDown() { return this.lift != null }
  // calls press and release for everything that happened up to t
  run(t, isOn, press, release) {
    if (isOn && this.next == null && this.lift == null) this.next = t
    if (this.lift != null && t >= this.lift) { this.lift = null; release() }
    if (!isOn) { this.next = null; this.isFirst = true }
    else if (this.lift == null && t >= this.next) {
      const swing = () => this.rand() * 2 - 1
      const gap = (1 / this.cps) * (1 + this.uneven * 0.45 * swing())
      this.lean = this.lean * 0.7 + swing() * 0.22 * this.uneven
      this.lift = t + gap * Math.min(0.85, Math.max(0.15, 0.5 + this.lean + swing() * 0.16 * this.uneven))
      this.next = t + gap
      if (this.isFirst) { this.lift += this.climb; this.next += this.climb; this.isFirst = false }
      press()
    }
  }
}
