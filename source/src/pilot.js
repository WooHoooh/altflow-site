// The pilot, ported from src/pilot.hpp of the mod: it looks ahead for walls and picks the clicks
// that fly around them. The mod reads the walls from src/terrain.hpp; here the walls come from the
// level objects (blocks and spikes). It plans with the same movement rules the level uses in
// src/physics.js, so the plan matches where the player really goes. Heights and speeds are level
// units (30 to a block), y up, and the clock runs 240 ticks a second.
import { MOVE } from './physics.js'

const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
const lround = (v) => Math.sign(v) * Math.floor(Math.abs(v) + 0.5)
const round3 = (v) => Math.round(v * 1000) / 1000
const GRAV = 0.958199 * MOVE

export const kHorizon = 200       // ticks a plan looks ahead, about .83 seconds
export const kReplan = 40         // ticks until the next look
// The mod uses 220 and 1400 here. This page plans with the same search on fewer copies, so it
// stays smooth in the browser; the demo level needs far fewer than a full game level.
const kBeam = 48                  // copies kept per tick
const kWideBeam = 320             // ...when the quick search ends in a wall
const kOpenBeam = 16              // fewer are enough when there is nothing in the way
const kFastest = 60               // clicks per second when nothing slower survives
export const kMargin = 0.35       // walls count as this much thicker, for rounding
const kClear = 9                  // closer to a wall than this costs something

// ---- how each mode moves in one tick ----
// Writes the new position, speed and swing gravity into `out`, so no object is made per step.
function makeStepper(c, out) {
  const up = c.up < 0 ? -1 : 1, rise = c.rise, mini = c.mini
  if (c.craft === 'wave') return (y, v, pull, held) => {
    const nv = (held ? rise : -rise) * up
    out.y = y + nv; out.v = nv; out.pull = pull
  }
  if (c.craft === 'ship') return (y, v, pull, held) => {
    const w0 = (v * up) / MOVE, falling = w0 < 0
    const p = (held ? -1 : falling ? 0.8 : 1.2) * (held && falling ? 0.5 : 0.4)
    const nv = clamp(round3(w0 - GRAV * p), -6.4, 8) * MOVE * up
    out.y = y + nv; out.v = nv; out.pull = pull
  }
  if (c.craft === 'swing') return (y, v, pull, held, pressed) => {
    if (pressed) { pull = -pull; v *= 0.8 }
    const factor = v * pull > 0 ? 0.8 : 1.2
    const nv = clamp(round3(v / MOVE + GRAV * 0.7 * factor * pull), -8, 8) * MOVE
    out.y = y + nv; out.v = nv; out.pull = pull
  }
  // ufo
  const big = mini ? 1 / 0.85 : 1, band = 1.92 * MOVE, top = 8 * big * MOVE, bottom = 6.4 * big * MOVE, jump = 7 * MOVE
  const slow = (mini ? 0.101 : 0.086) * MOVE * MOVE, fast = (mini ? 0.152 : 0.129) * MOVE * MOVE
  return (y, v, pull, held, pressed) => {
    let w = v * up
    if (pressed) w = jump
    w -= w > band ? fast : slow
    const nv = clamp(w, -bottom, top) * up
    out.y = y + nv; out.v = nv; out.pull = pull
  }
}

export class Physics {
  constructor(c) {
    this.craft = c.craft; this.up = c.up < 0 ? -1 : 1; this.rise = c.rise
    this.y = 0; this.v = 0; this.pull = 0
    this.stepFn = makeStepper(c, this)
  }
  // ufo and swing act on the press itself; the wave and the ship on the button being down
  taps() { return this.craft === 'ufo' || this.craft === 'swing' }
  step(y, v, pull, held, pressed) { this.stepFn(y, v, pull, held, pressed) }
}

// ---- the walls ahead, one column per tick ----
export class Columns {
  constructor() {
    this.first = new Int32Array(0); this.gapLo = []; this.gapHi = []
    this.live = []; this.cuts = []; this.cutLo = []; this.cutHi = []; this.walls = 0
  }
  // `lo` and `hi` are the ground and the ceiling the center can reach
  build(walls, x, dx, half, lo, hi, count) {
    if (this.first.length < count + 2) this.first = new Int32Array(count + 2)
    this.gapLo.length = 0; this.gapHi.length = 0
    this.walls = 0
    const order = []
    for (const w of walls) if (w.r + half >= x && w.l - half <= x + dx * count) order.push(w)
    order.sort((a, b) => a.l - b.l)
    const live = this.live; live.length = 0
    let next = 0
    const cutLo = this.cutLo, cutHi = this.cutHi
    for (let i = 0; i <= count; i++) {
      const cx = x + dx * i
      while (next < order.length && order[next].l < cx + half) live.push(order[next++])
      for (let k = live.length - 1; k >= 0; k--) if (live[k].r <= cx - half) live.splice(k, 1)
      cutLo.length = 0; cutHi.length = 0
      for (const w of live) {
        const cut = blocked(w, cx, half)
        if (cut.hi > cut.lo) { cutLo.push(cut.lo); cutHi.push(cut.hi) }
      }
      const cuts = cutLo.length
      this.walls += cuts
      // sort the few cuts by where they start (insertion sort)
      for (let a = 1; a < cuts; a++) {
        const l = cutLo[a], h = cutHi[a]
        let b = a - 1
        while (b >= 0 && cutLo[b] > l) { cutLo[b + 1] = cutLo[b]; cutHi[b + 1] = cutHi[b]; b-- }
        cutLo[b + 1] = l; cutHi[b + 1] = h
      }
      this.first[i] = this.gapLo.length
      let from = lo
      for (let a = 0; a < cuts; a++) {
        if (cutLo[a] > from) { this.gapLo.push(from); this.gapHi.push(Math.min(cutLo[a], hi)) }
        from = Math.max(from, cutHi[a])
        if (from >= hi) break
      }
      if (from < hi) { this.gapLo.push(from); this.gapHi.push(hi) }
    }
    this.first[count + 1] = this.gapLo.length
  }
  // the index of the free space around this height, or -1 when it is inside a wall
  find(column, y) {
    const from = this.first[column], to = this.first[column + 1], gapLo = this.gapLo, gapHi = this.gapHi
    for (let i = from; i < to; i++) if (y > gapLo[i] && y < gapHi[i]) return i
    return -1
  }
  anyWalls() { return this.walls > 0 }
}
// heights of the center at which the hitbox touches this wall
function blocked(w, cx, half) {
  const reach = half + kMargin
  let lo = w.b - reach, hi = w.t + reach
  if (cx + reach <= w.l || cx - reach >= w.r) return { lo: 0, hi: 0 }
  if (w.shape === 'slope') {
    const corner = cx + (w.rising !== w.ceiling ? reach : -reach)
    const t = clamp((corner - w.l) / Math.max(0.01, w.r - w.l), 0, 1)
    const edge = w.b + (w.t - w.b) * (w.rising ? t : 1 - t)
    if (w.ceiling) lo = edge - reach
    else hi = edge + reach
  } else if (w.shape === 'circle') {
    const r = (w.r - w.l) * 0.5, off = Math.max(0, Math.abs(cx - (w.l + w.r) * 0.5) - half)
    if (off >= r) return { lo: 0, hi: 0 }
    const tall = Math.sqrt(r * r - off * off) + reach, cy = (w.b + w.t) * 0.5
    lo = cy - tall; hi = cy + tall
  }
  return { lo, hi }
}

// ---- the plan ----
const emptyPlan = () => ({ y: [], held: [], ticks: 0, safe: false, walls: false, cps: 0 })

export class Planner {
  constructor() {
    this.columns = new Columns()
    this.best = emptyPlan(); this.try = emptyPlan()
    this.capacity = 0; this.ensure(8192)
    this.layer = []; this.next = []
    // open-addressing table for copies that end up in the same state
    this.slotKey = new Float64Array(1 << 15); this.slotNode = new Int32Array(1 << 15); this.slotStamp = new Int32Array(1 << 15); this.stamp = 0
  }
  ensure(need) {
    if (need <= this.capacity) return
    let cap = this.capacity || 8192
    while (cap < need) cap *= 2
    const grow = (Type, old, bytes) => { const next = new Type(cap); if (old) next.set(old.subarray(0, Math.min(old.length, cap))); return next }
    this.ny = grow(Float64Array, this.ny, 8); this.nv = grow(Float64Array, this.nv, 8); this.ncost = grow(Float64Array, this.ncost, 8)
    this.nparent = grow(Int32Array, this.nparent, 4); this.nsince = grow(Int32Array, this.nsince, 4)
    this.npull = grow(Int8Array, this.npull, 1); this.nheld = grow(Uint8Array, this.nheld, 1)
    this.capacity = cap
  }
  // The best plan for this course. Slower clicks are always preferred to faster ones.
  plan(s, c, course, walls, lo, hi, horizon = kHorizon) {
    this.columns.build(walls, s.x, c.dx, c.half, lo, hi, horizon)
    const fastest = Math.max(4, c.tps / kFastest)
    const wanted = Math.max(course.period, 4)
    this.best.ticks = -1
    const survives = (period, beam) => {
      this.search(s, c, course, period, horizon, beam)
      if (this.try.ticks > this.best.ticks) { const swap = this.best; this.best = this.try; this.try = swap }
      this.best.walls = this.columns.anyWalls()
      return this.best.safe
    }
    // quick first, then thorough, and only then with faster clicks
    if (survives(wanted, kBeam) || survives(wanted, kWideBeam)) return this.best
    for (let period = wanted; period > fastest;) {
      period = Math.max(fastest, period * 0.66)
      if (survives(period, kWideBeam)) break
    }
    return this.best
  }
  search(s, c, course, period, horizon, beam) {
    const physics = new Physics(c), step = physics.stepFn, taps = physics.taps()
    const dwell = Math.max(1, lround(period * 0.5))   // shortest press or release
    const gap = Math.max(2, lround(period))           // shortest time between two taps
    const tapHold = Math.max(1, dwell)
    const limit = taps ? gap : dwell
    const yBin = c.craft === 'wave' ? Math.max(c.rise * 0.5, 0.05) : 1.5
    const vBin = 0.045 * 240 / Math.max(c.tps, 30)
    const columns = this.columns, slotKey = this.slotKey, slotNode = this.slotNode, slotStamp = this.slotStamp, mask = slotKey.length - 1
    let cap = this.capacity
    let ny = this.ny, nv = this.nv, ncost = this.ncost, nparent = this.nparent, nsince = this.nsince, npull = this.npull, nheld = this.nheld
    let n = 1
    ny[0] = s.y; nv[0] = s.v; ncost[0] = 0; nparent[0] = -1; nsince[0] = Math.min(s.since, 4096)
    let pull = c.up < 0 ? -1 : 1
    // the swing falls the way gravity points; `up` says where a press sends it
    if (c.craft === 'swing') pull = c.up < 0 ? 1 : -1
    npull[0] = pull; nheld[0] = s.held ? 1 : 0
    let layer = [0]
    // resting on something at the start is no crash: only what is hit after being free counts
    let freed = columns.find(0, s.y) >= 0
    let reached = 0
    const useBeam = columns.anyWalls() ? beam : Math.min(beam, kOpenBeam)
    for (let i = 1; i <= horizon; i++) {
      const next = this.next
      next.length = 0
      if (++this.stamp === 0x7fffffff) { slotStamp.fill(0); this.stamp = 1 }
      const stamp = this.stamp
      const line = course.y + course.slope * c.dx * i
      let anyFree = false
      for (let li = 0; li < layer.length; li++) {
        const index = layer[li], fromY = ny[index], fromV = nv[index], fromCost = ncost[index], fromSince = nsince[index], fromPull = npull[index], fromHeld = nheld[index]
        for (let turn = 0; turn < 2; turn++) {
          let held = fromHeld !== 0, pressed = false, since = fromSince + 1
          if (taps) {
            // a tap ends by itself; the choice is only whether a new one starts
            if (held && since > tapHold) held = false
            if (turn) {
              if (since <= gap || held) continue
              held = pressed = true; since = 1
            }
          } else if (turn) {
            if (fromSince < dwell) continue
            held = !held; since = 1
          }
          step(fromY, fromV, fromPull, held, pressed)
          const y = physics.y, v = physics.v, newPull = physics.pull
          const room = columns.find(i, y)
          if (room < 0 && freed) continue
          anyFree = anyFree || room >= 0
          let cost = fromCost
          if (room >= 0) {
            // in the open: the line. between walls: as close to it as leaves space
            const loRoom = columns.gapLo[room], hiRoom = columns.gapHi[room], width = hiRoom - loRoom, pad = Math.min(kClear * 1.6, width * 0.5)
            const off = y - clamp(line, loRoom + pad, hiRoom - pad)
            const close = kClear - Math.min(y - loRoom, hiRoom - y)
            cost += off * off * 0.01
            if (close > 0) cost += close * close * 0.06
          } else cost += 4
          if (!taps && since > dwell * 2) cost += 0.05 * (since - dwell * 2) // even clicks, like spam
          if (c.craft !== 'wave') cost += v * v * 0.6 // calm flight
          const yKey = lround(y / yBin) + (1 << 20)
          const vKey = (c.craft === 'wave' ? 2048 : lround(v / vBin) + 2048) & 4095
          const key = yKey * 4194304 + vKey * 1024 + Math.min(since, limit + 1) * 4 + (held ? 2 : 0) + (newPull > 0 ? 1 : 0)
          const hiKey = Math.floor(key / 4294967296)
          let at = Math.imul((key - hiKey * 4294967296) ^ hiKey, 0x9e3779b1) >>> 17, found = -1
          for (let tries = 0; tries < 24; tries++, at = (at + 1) & mask) {
            if (slotStamp[at] !== stamp) {
              slotStamp[at] = stamp; slotKey[at] = key
              if (n >= cap) {
                this.ensure(cap + 1); cap = this.capacity
                ny = this.ny; nv = this.nv; ncost = this.ncost; nparent = this.nparent; nsince = this.nsince; npull = this.npull; nheld = this.nheld
              }
              found = n; slotNode[at] = found; n++
              ny[found] = y; nv[found] = v; ncost[found] = cost; nparent[found] = index; nsince[found] = Math.min(since, 4096); npull[found] = newPull; nheld[found] = held ? 1 : 0
              next.push(found)
              found = -2 // added: do not update again
              break
            }
            if (slotKey[at] === key) { found = slotNode[at]; break }
          }
          if (found >= 0 && cost < ncost[found]) {
            ny[found] = y; nv[found] = v; ncost[found] = cost; nparent[found] = index; nsince[found] = Math.min(since, 4096); npull[found] = newPull; nheld[found] = held ? 1 : 0
          }
        }
      }
      if (next.length === 0) break
      freed = freed || anyFree
      if (next.length > useBeam) this.thin(useBeam)
      const swap = layer; layer = next; this.next = swap
      reached = i
    }
    let best = layer[0]
    for (let k = 1; k < layer.length; k++) if (ncost[layer[k]] < ncost[best]) best = layer[k]
    const out = this.try
    out.ticks = reached; out.safe = reached === horizon; out.cps = c.tps / period
    out.y = new Array(reached + 1); out.held = new Uint8Array(reached + 1)
    for (let i = reached; i >= 0; i--) {
      out.y[i] = ny[best]; out.held[i] = nheld[best]
      best = nparent[best]
    }
  }
  // Too many copies: keep the best. The thorough search also keeps some at every height, because the
  // cheapest ones all fly the same line and would all hit the same block.
  thin(beam) {
    const next = this.next, cost = this.ncost, y = this.ny
    const cheaper = (a, b) => cost[a] - cost[b]
    if (beam < kWideBeam) {
      // keep the `beam` cheapest, without sorting all the rest
      let lo = 0, hi = next.length - 1
      const want = beam - 1
      while (lo < hi) {
        const pivot = cost[next[(lo + hi) >> 1]]
        let i = lo, j = hi
        while (i <= j) {
          while (cost[next[i]] < pivot) i++
          while (cost[next[j]] > pivot) j--
          if (i <= j) { const tmp = next[i]; next[i] = next[j]; next[j] = tmp; i++; j-- }
        }
        if (want <= j) hi = j
        else if (want >= i) lo = i
        else break
      }
      next.length = beam
      return
    }
    const shelves = 64, perShelf = Math.floor(kWideBeam / 40), shelf = 12
    const taken = new Int32Array(shelves)
    next.sort(cheaper)
    const base = y[0] - shelf * shelves * 0.5
    let kept = 0
    for (let k = 0; k < next.length; k++) {
      const index = next[k], at = clamp(Math.floor((y[index] - base) / shelf), 0, shelves - 1)
      if (taken[at]++ < perShelf) next[kept++] = index
    }
    next.length = Math.min(kept, beam)
  }
}

// ---- flying it ----
// Keeps a plan going from tick to tick: follows it, checks it and asks for a new one in time.
export class Pilot {
  constructor() { this.planner = new Planner(); this.craft = null; this.plan = emptyPlan(); this.reset() }
  reset() { this.running = false; this.plan = emptyPlan(); this.have = false; this.craft = null }
  // Take over at this height.
  start(y) {
    this.reset()
    this.line = y; this.running = true; this.at = 0; this.have = false
  }
  needsLook(s, c, course) {
    if (!this.have || this.at >= kReplan || this.at >= this.plan.ticks) return true
    const was = this.craft
    if (c.craft !== was.craft || c.mini !== was.mini || c.up !== was.up || Math.abs(c.dx - was.dx) > 0.02) return true
    if (course.period !== this.period || course.slope !== this.slope) return true
    return Math.abs(this.plan.y[this.at] - s.y) > 0.8
  }
  // The button for this tick. `walls` is only read when needsLook() said so.
  step(s, c, course, walls, lo, hi) {
    if (this.needsLook(s, c, course)) {
      course.y = this.line
      this.plan = this.planner.plan(s, c, course, walls, lo, hi)
      this.have = true; this.at = 0
      this.craft = { craft: c.craft, mini: c.mini, up: c.up, dx: c.dx }
      this.period = course.period; this.slope = course.slope
    }
    // the line moves on with the player, and gives way where a wall is on it
    this.line += course.slope * c.dx
    this.at++
    if (this.plan.walls) {
      const slack = 30, want = this.plan.y[Math.min(this.at, this.plan.ticks)]
      this.line = clamp(this.line, want - slack, want + slack)
    }
    if (this.plan.ticks < 1) return s.held
    return this.plan.held[Math.min(this.at, this.plan.ticks)] !== 0
  }
}

// For clicks that do not come from the pilot: a fixed rhythm, or a wave you steer yourself. The guard
// lets them fly as long as that leaves a way out. When it does not, the pilot has to take over until
// it does again.
export class Guard {
  static kAhead = 20   // steps the clicks are followed before a way out has to exist
  static kFree = 5     // steps between two looks while a known rhythm is left alone
  static kSteered = 2  // ...while a person steers, whose next click nobody knows
  static kTaken = 20   // ...and while the pilot has them
  constructor() { this.planner = new Planner(); this.columns = new Columns(); this.reset() }
  reset() { this.wait = 0; this.hasTaken = false; this.slope = 0 }
  // Counts a step. True when look() is due.
  tick() { return --this.wait <= 0 }
  // `clicks(i, down)` plays the clicks ahead: the button in step i (from 0, which is now) when it was
  // `down` before. Course: its period is that of the clicks, its slope is where they lead.
  look(s, c, course, clicks, walls, lo, hi, steered = false) {
    this.hasTaken = !this.open(s, c, course, clicks, walls, lo, hi)
    this.wait = this.hasTaken ? Guard.kTaken : steered ? Guard.kSteered : Guard.kFree
    this.slope = course.slope
  }
  taken() { return this.hasTaken }
  open(state, craftwork, course, clicks, walls, lo, hi) {
    const s = { ...state }, c = { ...craftwork }
    this.columns.build(walls, s.x, c.dx, c.half, lo, hi, Guard.kAhead)
    const physics = new Physics(c)
    let pull = c.craft === 'swing' && c.up > 0 ? -1 : 1
    let freed = this.columns.find(0, s.y) >= 0
    for (let i = 1; i <= Guard.kAhead; i++) {
      const before = s.held
      s.held = clicks(i - 1, before)
      if (s.held !== before) s.since = 0
      s.since++
      physics.step(s.y, s.v, pull, s.held, s.held && !before)
      s.y = physics.y; s.v = physics.v; pull = physics.pull
      s.x += c.dx
      const room = this.columns.find(i, s.y) >= 0
      if (!room && freed) return false
      freed = freed || room
    }
    if (c.craft === 'swing') c.up = pull > 0 ? -1 : 1
    course.y = s.y
    return this.planner.plan(s, c, course, walls, lo, hi).safe
  }
}
