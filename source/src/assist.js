// AltFlow itself, ported from the mod: src/assist.hpp (Detector, Rhythm, Leveler, Tilt, Control) and the
// part of src/main.cpp that decides when it takes over and hands back. The names are the same, so a
// change there is easy to find here. Times are seconds, heights are game units (30 to a block), ticks
// are 1/240 of a second.
const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
// C++ rounds halves away from zero, Math.round rounds them up
const lround = (v) => Math.sign(v) * Math.floor(Math.abs(v) + 0.5)

// Watches your presses and releases and decides when you are spamming.
export class Detector {
  constructor() { this.eager = 1.3; this.times = [0, 0, 0, 0]; this.reset() }
  reset() { this.count = 0; this.lastRelease = -1e9; this.holds = [0, 0, 0, 0]; this.holdN = 0 }
  press(t) { this.times = [...this.times.slice(1), t]; this.count = Math.min(this.count + 1, 4) }
  release(t) {
    const last = this.times[3]
    if (this.count > 0 && t >= last && t - last < 0.3) this.holds[this.holdN++ & 3] = t - last
    this.lastRelease = t
  }
  // presses per second over your last n presses
  rate(n = 4) {
    const k = Math.min(n, this.count)
    if (k < 2) return 0
    const span = this.times[3] - this.times[4 - k]
    return span > 0 ? (k - 1) / span : 0
  }
  spamming(trigger, presses) { return this.count >= presses && this.rate(presses) >= trigger }
  // still spamming? judged from your own rhythm, so a steady spammer gets control back quickly and a
  // shaky one is not cut off in the middle
  alive(now, trigger) {
    if (this.count === 0) return false
    const r = this.rate(), limit = 1.5 / trigger, last = this.times[3]
    if (this.eager <= 0) {
      // the original rule
    } else if (this.lastRelease > last) {
      const interval = this.longestInterval()
      if (interval > 0) {
        const due = Math.max(last + this.eager * interval + 0.008, this.lastRelease + 0.04)
        return now <= due && now - this.lastRelease <= limit
      }
    } else {
      const usual = Math.max(...this.holds)
      if (r > 0 && usual > 0) return now - last <= Math.min(limit, Math.max(0.04, (this.eager + 0.2) * usual + 0.008), 1.4 / r + 0.01)
    }
    const gap = r > 0 ? clamp(1.5 / r, 0.05, limit) : limit
    return now - Math.max(last, this.lastRelease) <= gap
  }
  longestInterval() {
    let m = 0
    for (let i = 4 - this.count + 1; i < 4; i++) m = Math.max(m, this.times[i] - this.times[i - 1])
    return m
  }
}

// Steady press and release rhythm on the tick grid. step gives +1 press, -1 release, 0 nothing.
export class Rhythm {
  constructor() { this.nextPress = 0; this.releaseAt = 0; this.held = false; this.carry = 0 }
  start(tick) { this.nextPress = tick; this.held = false; this.carry = 0 }
  step(tick, period, holdFraction, dither = false) {
    if (this.held && tick >= this.releaseAt) { this.held = false; return -1 }
    if (!this.held && tick >= this.nextPress) {
      const whole = Math.max(2, Math.trunc(period)), want = period * holdFraction + (dither ? this.carry : 0)
      const hold = clamp(lround(want), 1, whole - 1)
      if (dither) this.carry = clamp(want - hold, -1, 1)
      this.held = true
      this.releaseAt = tick + hold
      this.nextPress += period
      if (this.nextPress <= tick) this.nextPress = tick + period
      return 1
    }
    return 0
  }
}

// Keeps a flying player at the height AltFlow took over at, never clicking faster than its speed allows.
export class Leveler {
  constructor() { this.start(0) }
  start(y) { this.target = this.lastY = y; this.held = false; this.sinceSwitch = 1 << 20 }
  observe(y) {
    let vy = y - this.lastY
    this.lastY = y
    if (Math.abs(vy) > 40) { this.target = y; vy = 0 }
    this.sinceSwitch++
    return vy
  }
  change(want) { this.held = want; this.sinceSwitch = 0; return want ? 1 : -1 }
  // ship and wave: hold while heading below the target
  stepHold(y, up, lookahead, minTicks) {
    const vy = this.observe(y), want = (this.target - (y + vy * lookahead)) * up > 0
    return want !== this.held && this.sinceSwitch >= minTicks ? this.change(want) : 0
  }
  // UFO: a short tap whenever it is heading below the target
  stepTap(y, up, lookahead, minGap) {
    const vy = this.observe(y)
    if (this.held) return this.sinceSwitch >= 1 ? this.change(false) : 0
    const want = (this.target - (y + vy * lookahead)) * up > 0
    return want && this.sinceSwitch >= minGap ? this.change(true) : 0
  }
  // swing: a tap turns gravity around, so tap whenever it is moving away from the target
  stepFlip(y, deadzone, minGap) {
    const vy = this.observe(y)
    if (this.held) return this.sinceSwitch >= 1 ? this.change(false) : 0
    const away = (y < this.target - deadzone && vy < 0) || (y > this.target + deadzone && vy > 0)
    return away && this.sinceSwitch >= minGap ? this.change(true) : 0
  }
}

// Climbing and falling wave spam: each click is held longer or shorter than it is released.
export class Tilt {
  constructor() { this.k = 1; this.sumRise = this.sumHold = 3800; this.start(0, 0) }
  start(x, y) { this.x0 = x; this.y0 = y; this.ticks = this.heldTicks = 0 }
  observe(x, y, held, up) {
    this.ticks++
    this.heldTicks += held ? 1 : 0
    if (this.ticks < 96) return
    const bias = (2 * this.heldTicks) / this.ticks - 1, run = x - this.x0, rise = (y - this.y0) * up, lopsided = bias * run
    if (run > 1 && Math.abs(bias) > 0.02) {
      const sample = rise / lopsided
      if (Math.abs(bias) < 0.15 || (sample > 0.8 && sample < 2.6)) {
        this.sumRise = this.sumRise * 0.92 + rise * lopsided
        this.sumHold = this.sumHold * 0.92 + lopsided * lopsided
        this.k = clamp(this.sumRise / this.sumHold, 0.8, 2.6)
      }
    }
    this.start(x, y)
  }
  holdFraction(slope, up) { return clamp(0.5 + (0.5 * slope * up) / this.k, 0.12, 0.88) }
}

export function tiltStep(tilt, rhythm, down, tick, x, y, up, period, slope) {
  if (rhythm.held !== down) { rhythm.held = down; rhythm.releaseAt = tick }
  const action = rhythm.step(tick, period, tilt.holdFraction(slope, up), true)
  tilt.observe(x, y, action > 0 ? true : action < 0 ? false : down, up)
  return action
}

// Controllable wave: the share of each click you hold steers a steady pulse train.
export class Control {
  constructor() { this.reset() }
  reset() {
    this.edges = []; this.lastEdge = -1e9; this.pressAt = -1; this.period = 0
    this.running = this.held = false
    this.lastTick = this.cycleStart = this.cycleEnd = this.nextAt = this.carry = this.downTicks = 0
  }
  press(t) {
    if (this.pressAt >= 0 && t - this.pressAt > 0.6) { this.edges = []; this.period = 0 }
    else if (this.pressAt >= 0) {
      const p = t - this.pressAt
      if (p > 0.02 && p < 0.6) this.period = this.period <= 0 ? p : this.period + (p - this.period) * 0.65
    }
    this.pressAt = t
    this.add(t, true)
  }
  release(t) { this.add(t, false) }
  pause() { this.running = this.held = false }
  window() { return clamp(this.period > 0 ? this.period : 0.1, 0.02, 0.6) }
  // the share of your last click your finger was down: 0.5 is level, more climbs, less falls
  duty(t) {
    const w = this.window(), from = t - w, { edges } = this
    let state = edges.length > 0 && edges[0].t > from ? !edges[0].down : false
    for (let i = edges.length; i-- > 0;) if (edges[i].t <= from) { state = edges[i].down; break }
    let down = 0, seg = from
    for (const e of edges) {
      if (e.t <= from) continue
      if (e.t >= t) break
      if (state) down += e.t - seg
      seg = e.t; state = e.down
    }
    if (state) down += t - seg
    return clamp(down / w, 0, 1)
  }
  idle(t, cycle) { return t - this.lastEdge >= Math.max(0.24, this.window() + cycle) }
  anchor(tick, span) {
    this.cycleStart = tick; this.nextAt = tick + span
    this.cycleEnd = Math.max(tick + 1, lround(this.nextAt))
    this.carry = 0; this.downTicks = this.held ? 1 : 0; this.lastTick = tick
    return 0
  }
  step(tick, t, periodTicks, down) {
    const d = this.duty(t), span = Number.isFinite(periodTicks) ? Math.max(1, periodTicks) : 1
    if (!this.running || this.held !== down) { this.running = true; this.held = down; return this.anchor(tick, span) }
    if (tick < this.lastTick) return this.anchor(tick, span)
    this.lastTick = tick
    if (tick >= this.cycleEnd) {
      this.carry = clamp((this.cycleEnd - this.cycleStart) * d + this.carry - this.downTicks, -1, 1)
      this.cycleStart = tick
      this.nextAt += span
      if (this.nextAt <= tick) this.nextAt = tick + span
      this.cycleEnd = Math.max(tick + 1, lround(this.nextAt))
      this.downTicks = 0
    }
    const len = this.cycleEnd - this.cycleStart, hold = clamp(lround(len * d + this.carry), 0, len), elapsed = tick - this.cycleStart
    let want = this.held
    if (elapsed === 0) want = hold > 0
    else if (this.held && elapsed >= hold) want = false
    if (want) this.downTicks++
    if (want === this.held) return 0
    this.held = want
    return want ? 1 : -1
  }
  add(t, down) {
    if (this.edges.length === 64) this.edges.splice(0, 32)
    this.edges.push({ t, down })
    this.lastEdge = t
  }
}

// ---- the half that talks to the game (main.cpp)
export const MODES = ['cube', 'ship', 'ball', 'ufo', 'wave', 'robot', 'spider', 'swing']
const FLYING = ['ship', 'wave', 'ufo', 'swing']
// the defaults in mod.json
export const defaults = () => ({
  enabled: true, trigger: 8, quick: false, handBack: 'quick', straight: true, match: false, hold: 50,
  ship: 20, wave: 15, ufo: 12, swing: 12, other: 10,
  control: false, path: 'level', angle: 20,
  on: { cube: false, ship: true, ball: false, ufo: true, wave: true, robot: false, spider: false, swing: true },
})
export const speedKey = (mode) => (FLYING.includes(mode) ? mode : 'other')
const tiltOf = (cfg, mode) => (mode !== 'wave' ? 0 : cfg.path === 'up' ? 1 : cfg.path === 'down' ? -1 : 0)
const slopeOf = (cfg, tilt) => tilt * Math.tan((cfg.angle * Math.PI) / 180)

// One player with AltFlow on it. `body` is the player, `send` gets every press and release the game
// receives, `note` gets the lines of the Live page.
export class Assist {
  constructor(cfg, body, { send = () => {}, note = () => {} } = {}) {
    Object.assign(this, { cfg, body, onSend: send, note })
    this.detector = new Detector(); this.control = new Control()
    this.clear()
  }
  // a new attempt forgets everything
  clear() {
    this.detector.reset(); this.control.reset()
    this.rhythm = new Rhythm(); this.level = new Leveler(); this.tilt = new Tilt()
    this.active = this.down = this.userHeld = false
    this.cps = this.clicks = this.since = this.prevTilt = 0
    this.stoppedAt = -1e9; this.lastMode = null
  }
  get height() { return (this.body.y + 0.5) * 30 }
  get along() { return this.body.x * 30 }
  send(down) { this.down = down; this.clicks += down ? 1 : 0; this.onSend(down) }
  speed(mode) { return this.cfg.match ? clamp(this.detector.rate(), 2, 60) : this.cfg[speedKey(mode)] }

  press(t, tick) {
    const { cfg, body, detector } = this
    this.userHeld = true
    detector.eager = cfg.handBack === 'original' ? 0 : 1.3
    detector.press(t); this.control.press(t)
    // right after a hand-back two quick clicks pick it straight back up
    const needed = cfg.quick || t - this.stoppedAt < 0.4 ? 2 : 3
    if (!this.active && cfg.enabled && cfg.on[body.mode] && detector.spamming(cfg.trigger, needed)) {
      const { mode, up } = body, steer = mode === 'wave' && cfg.control, tilt = tiltOf(cfg, mode)
      this.active = true
      this.cps = this.speed(mode)
      this.prevTilt = tilt
      this.rhythm.start(tick)
      // the click that started it is its first click, so there is no gap
      if (steer) this.control.pause()
      else this.rhythm.step(tick, 240 / this.cps, tilt ? this.tilt.holdFraction(slopeOf(cfg, tilt), up) : cfg.hold / 100, tilt !== 0)
      this.level.start(this.height); this.level.change(true)
      this.tilt.start(this.along, this.height)
      this.since = t; this.clicks = 1; this.lastMode = mode; this.down = true
      const how = steer ? ', steering' : tilt > 0 ? ', climbing' : tilt < 0 ? ', falling' : cfg.straight && FLYING.includes(mode) ? ', flying straight' : ''
      this.note(`took over at ${detector.rate(needed).toFixed(0)} cps - ${mode}${how}`)
      this.onSend(true)
    } else if (!this.active) this.onSend(true)
  }
  release(t) {
    this.userHeld = false
    this.detector.release(t); this.control.release(t)
    if (!this.active) this.onSend(false)
  }
  stop(why, t) {
    if (!this.active) return
    this.active = false
    this.control.pause()
    this.stoppedAt = t
    this.note(`handed back${why} - ${(t - this.since).toFixed(1)}s - ${this.clicks} clicks`)
    if (this.down !== this.userHeld) this.send(this.userHeld)
  }
  // once per tick, before the player moves
  tick(t, tick) {
    if (!this.active) return
    const { cfg, body } = this, { mode } = body
    if (!cfg.enabled) { this.stop(' - switched off', t); return }
    if (!cfg.on[mode]) { this.stop(` - ${mode} is off`, t); return }
    this.cps = this.speed(mode)
    if (mode !== this.lastMode) { this.note(`${this.lastMode} -> ${mode} - ${this.cps.toFixed(0)} cps`); this.lastMode = mode }
    const steer = mode === 'wave' && cfg.control
    const isOver = steer ? this.control.idle(t, 1 / Math.max(1, this.cps)) : !this.detector.alive(t, cfg.trigger)
    if (isOver) { this.stop('', t); return }
    const action = this.act(tick, t)
    if (action) this.send(action > 0)
  }
  act(tick, t) {
    const { cfg, body } = this, { mode, up } = body, period = 240 / this.cps
    if (mode === 'wave' && cfg.control) return this.control.step(tick, t, period, this.down)
    this.control.pause()
    const tilt = tiltOf(cfg, mode), y = this.height
    if (tilt !== this.prevTilt) {
      if (tilt === 0) this.level.start(y)
      else this.tilt.start(this.along, y)
      this.prevTilt = tilt
    }
    if (tilt) return tiltStep(this.tilt, this.rhythm, this.down, tick, this.along, y, up, period, slopeOf(cfg, tilt))
    if (cfg.straight && FLYING.includes(mode)) {
      this.level.held = this.down
      const halfway = Math.max(1, lround(period / 2)), gap = Math.max(2, lround(period))
      if (mode === 'ship') return this.level.stepHold(y, up, 10, halfway)
      if (mode === 'wave') return this.level.stepHold(y, up, 1, halfway)
      if (mode === 'ufo') return this.level.stepTap(y, up, 12, gap)
      return this.level.stepFlip(y, 2, gap)
    }
    if (this.rhythm.held !== this.down) { this.rhythm.held = this.down; this.rhythm.releaseAt = tick }
    return this.rhythm.step(tick, period, cfg.hold / 100)
  }
  // which way the wave is bending: +1 climbing, -1 falling
  bend(t) {
    const { cfg, body } = this
    if (body.mode === 'wave' && cfg.control) { const d = this.control.duty(t); return (d > 0.56 ? 1 : d < 0.44 ? -1 : 0) * body.up }
    return tiltOf(cfg, body.mode)
  }
  // what the Live page and the CPS label show right now
  view(t) {
    const { cfg, body, active } = this, { mode } = body, dir = active ? this.bend(t) : 0
    const isLevel = dir === 0 && ((mode === 'wave' && cfg.control) || (cfg.straight && FLYING.includes(mode)))
    return { active, dir, isLevel, mode, isModeOn: cfg.on[mode], cps: this.cps, yours: this.detector.alive(t, 1) ? this.detector.rate() : 0 }
  }
}
