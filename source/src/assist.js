// AltFlow itself, ported from the mod: src/assist.hpp (Detector, Rhythm), src/pilot.hpp with
// src/terrain.hpp (the look-ahead click engine), src/wave_assist.hpp (steered wave),
// src/input_logic.hpp (input reliability and calibration) and the part of src/main.cpp that
// decides when it takes over and hands back. The names are the same, so a change there is easy
// to find here. Times are seconds, heights are game units (30 to a block), ticks are 1/240 of
// a second.
import { Guard, Pilot } from './pilot.js'
import { BLOCK, SPIKE } from './physics.js'

const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
// C++ rounds halves away from zero, Math.round rounds them up
const lround = (v) => Math.sign(v) * Math.floor(Math.abs(v) + 0.5)
const clone = (o) => Object.assign(Object.create(Object.getPrototypeOf(o)), o)

// Watches your presses and releases and decides when you are spamming. It keeps more presses
// than the trigger uses, so one late or early click does not stretch the hand-back wait.
export class Detector {
  constructor() { this.eager = 1.3; this.times = new Array(8).fill(0); this.reset() }
  reset() { this.count = 0; this.lastRelease = -1e9; this.holds = [0, 0, 0, 0]; this.holdN = 0; this.holdOpen = false }
  press(t) {
    if (!Number.isFinite(t)) return
    const last = this.times[7]
    if (this.count > 0) {
      if (t <= last) return // duplicate or out-of-order press: do not double-count it
      if (t - last > 0.6) { this.count = 0; this.holdN = 0; this.holds = [0, 0, 0, 0] } // a pause starts a fresh rhythm
    }
    this.times.shift(); this.times.push(t)
    this.count = Math.min(this.count + 1, 8)
    this.holdOpen = true
  }
  release(t) {
    if (!Number.isFinite(t)) return
    const last = this.times[7]
    // Only a release that follows an accepted press is a real hold. A stray release must not
    // overwrite the hold history.
    if (this.holdOpen && this.count > 0 && t >= last && t - last < 0.3) { this.holds[this.holdN++ & 3] = t - last; this.holdOpen = false }
    if (this.holdOpen && this.count > 0 && t >= last) this.holdOpen = false
    if (t > this.lastRelease) this.lastRelease = t
  }
  // presses per second over your last n presses
  rate(n = 4) {
    const k = Math.min(n, this.count)
    if (k < 2) return 0
    const span = this.times[7] - this.times[8 - k]
    return span > 0 ? (k - 1) / span : 0
  }
  spamming(trigger, presses) { return this.count >= presses && this.rate(presses) >= trigger }
  // still spamming? judged from your own rhythm, so a steady spammer gets control back quickly and a
  // shaky one is not cut off in the middle
  alive(now, trigger) {
    if (this.count === 0 || !Number.isFinite(now)) return false
    const r = this.rate(), limit = 1.5 / trigger, last = this.times[7]
    if (this.eager <= 0) {
      // the original rule
    } else if (this.lastRelease > last) {
      const interval = this.typicalInterval()
      if (interval > 0) {
        const due = Math.max(last + this.eager * interval + 0.008, this.lastRelease + 0.04)
        return now <= due && now - this.lastRelease <= limit
      }
    } else {
      const usual = this.maxHold()
      if (r > 0 && usual > 0) return now - last <= Math.min(limit, Math.max(0.04, (this.eager + 0.2) * usual + 0.008), 1.4 / r + 0.01)
    }
    const gap = r > 0 ? clamp(1.5 / r, 0.05, limit) : limit
    return now - Math.max(last, this.lastRelease) <= gap
  }
  // median of the last few click intervals: one late click is ignored
  typicalInterval() {
    const gaps = []
    const keep = Math.min(this.count, 5) // last four intervals at most
    for (let i = 8 - keep + 1; i < 8; i++) { const gap = this.times[i] - this.times[i - 1]; if (gap > 0) gaps.push(gap) }
    if (gaps.length === 0) return 0
    gaps.sort((a, b) => a - b)
    const n = gaps.length
    return (n & 1) ? gaps[(n / 2) | 0] : (gaps[n / 2 - 1] + gaps[n / 2]) * 0.5
  }
  maxHold() { let longest = 0; for (const hold of this.holds) longest = Math.max(longest, hold); return longest }
}

// Steady press and release rhythm on the tick grid. step gives +1 press, -1 release, 0 nothing.
export class Rhythm {
  constructor() { this.nextPress = 0; this.releaseAt = 0; this.held = false; this.carry = 0; this.lastTick = 0; this.haveTick = false }
  start(tick) { this.nextPress = tick; this.held = false; this.carry = 0; this.lastTick = tick; this.haveTick = true }
  step(tick, period, holdFraction, dither = true) {
    if (!this.haveTick) { this.lastTick = tick; this.haveTick = true }
    if (tick < this.lastTick) { // tick clock restarted or rolled back: release a stale hold and re-anchor
      this.lastTick = tick; this.nextPress = tick + 1; this.carry = 0
      if (this.held) { this.held = false; return -1 }
      return 0
    }
    this.lastTick = tick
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

// Controllable wave (src/wave_assist.hpp): the share of each click you hold steers a steady
// pulse train. It measures your real button over one click, up to 60 taps a second.
export class WaveControl {
  constructor() { this.reset() }
  reset() {
    this.edges = []; this.edgeCount = 0; this.inputDown = false; this.lastEdge = -1e9; this.pressAt = -1
    this.intervals = [0, 0, 0]; this.intervalCount = 0; this.intervalNext = 0; this.period = 0
    this.running = false; this.held = false
    this.lastTick = this.cycleStart = this.cycleEnd = 0; this.nextAt = this.carry = this.cycleDemand = this.downTicks = 0
    this.lastDuty = 0.5
  }
  pause() { this.running = false; this.held = false }
  clearInputTimeline() {
    this.edges = []; this.edgeCount = 0; this.inputDown = false; this.lastEdge = -1e9; this.pressAt = -1
    this.intervalCount = this.intervalNext = 0; this.period = 0
  }
  // your real button: every press and release keeps the timeline current
  press(t) {
    if (!Number.isFinite(t)) return
    if (t < this.lastEdge) this.clearInputTimeline() // clock rolled back: start a fresh timeline
    if (this.inputDown) return // duplicate press from a second input source
    if (this.pressAt >= 0 && t - this.pressAt > 0.6) { this.edgeCount = 0; this.intervalCount = this.intervalNext = 0; this.period = 0 }
    else if (this.pressAt >= 0) { const p = t - this.pressAt; if (p >= 0.010 && p <= 0.6) this.pushInterval(p) }
    this.pressAt = t; this.inputDown = true
    this.addEdge(t, true)
  }
  release(t) {
    if (!Number.isFinite(t)) return
    if (t < this.lastEdge) this.clearInputTimeline()
    if (!this.inputDown) return // stray release: ignore
    this.inputDown = false
    this.addEdge(t, false)
  }
  window() { return clamp(this.period > 0 ? this.period : 0.1, 0.010, 0.6) }
  // share of the last window your finger was down: 0.5 is level, more climbs, less falls
  duty(t) {
    const w = this.window(), from = t - w, { edges, edgeCount } = this
    let state = edgeCount > 0 && edges[0].t > from ? !edges[0].down : false
    for (let i = edgeCount - 1; i >= 0; i--) if (edges[i].t <= from) { state = edges[i].down; break }
    let down = 0, seg = from
    for (let i = 0; i < edgeCount; i++) {
      const e = edges[i]
      if (e.t <= from) continue
      if (e.t >= t) break
      if (state) down += e.t - seg
      seg = e.t; state = e.down
    }
    if (state) down += t - seg
    return clamp(down / w, 0, 1)
  }
  idle(t, cycle) { return this.lastEdge < -1e8 || t - this.lastEdge >= Math.max(0.24, this.window() + Math.max(0, cycle)) }
  step(tick, t, periodTicks, down) {
    const d = this.duty(t); this.lastDuty = d
    const span = Number.isFinite(periodTicks) ? Math.max(1, periodTicks) : 1
    const begin = (at) => {
      this.running = true; this.held = down; this.cycleStart = at; this.nextAt = at + span
      this.cycleEnd = Math.max(at + 1, lround(this.nextAt)); this.carry = 0; this.downTicks = this.held ? 1 : 0
      this.cycleDemand = d; this.lastTick = at
    }
    if (!this.running) { begin(tick); return 0 }
    if (tick < this.lastTick) { begin(tick); return 0 } // tick rolled back: re-anchor without a burst
    if (tick === this.lastTick) return 0
    if (this.held !== down) { begin(tick); return 0 }
    this.lastTick = tick
    if (tick >= this.cycleEnd) { // new pulse starts on the grid: settle the integral of the last one
      this.carry = clamp(this.cycleDemand + this.carry - this.downTicks, -1, 1)
      this.cycleStart = tick; this.nextAt += span
      if (this.nextAt <= tick) this.nextAt = tick + span
      this.cycleEnd = Math.max(tick + 1, lround(this.nextAt))
      this.downTicks = 0; this.cycleDemand = 0
    }
    const len = this.cycleEnd - this.cycleStart, hold = clamp(lround(len * d + this.carry), 0, len), elapsed = tick - this.cycleStart
    let want = this.held
    if (elapsed === 0) want = hold > 0
    else if (this.held && elapsed >= hold) want = false
    this.cycleDemand += d
    if (want) this.downTicks++
    if (want !== this.held) { this.held = want; return want ? 1 : -1 }
    return 0
  }
  // requested screen slope from the latest hold share: +1 full climb, -1 full fall, 0 level
  requestedScreenSlope(up = 1) { return clamp(2 * this.lastDuty - 1, -1, 1) * (up < 0 ? -1 : 1) }
  pushInterval(p) {
    this.intervals[this.intervalNext] = p
    this.intervalNext = (this.intervalNext + 1) % 3
    if (this.intervalCount < 3) this.intervalCount++
    if (this.intervalCount === 1) this.period = this.intervals[0]
    else if (this.intervalCount === 2) this.period = (this.intervals[0] + this.intervals[1]) * 0.5
    else { const [a, b, c] = [...this.intervals].sort((x, y) => x - y); this.period = b } // median rejects one odd frame
  }
  addEdge(t, down) {
    if (this.edgeCount === 96) { this.edges.splice(0, 48); this.edgeCount = 48 }
    this.edges.push({ t, down }); this.edgeCount++; this.lastEdge = t
  }
}

// ---- input reliability and calibration (src/input_logic.hpp)
const kTapWindow = 16, kHoldWindow = 16, kHandBackWindow = 8, kAssistClickWindow = 128
const kMinIntervals = 4, kMinHolds = 5, kMinHandBacks = 2
const kMaxRhythmGap = 1.0, kMaxValidHold = 1.0, kMaxValidHandBack = 3.0
const kSyncWarmup = 0.5, kSyncWindow = 1.0

// One physical button state, clean: duplicate presses/releases and backwards timestamps are
// ignored without adding any delay, so fast taps still pass straight through.
export class InputMonitor {
  constructor() { this.reset() }
  reset() { this.resetInput(); this.resetAssist(); this.clearHandBacks() }
  resetInput() {
    this.held = false; this.hasTime = false; this.lastTime = 0
    this.taps = new Array(kTapWindow).fill(0); this.tapCount = this.tapNext = 0
    this.holds = new Array(kHoldWindow).fill(0); this.holdCount = this.holdNext = 0
    this.hasPrevPress = false; this.prevPressTime = 0; this.pressTime = 0; this.holdOpen = false
  }
  resetAssist() {
    this.assistRunning = false; this.hasStart = false; this.startAt = 0
    this.clickCount = this.clickNext = 0; this.lastClickTime = 0; this.hasClickTime = false; this.targetCps = 0
  }
  clearHandBacks() { this.handBacks = new Array(kHandBackWindow).fill(0); this.handBackCount = this.handBackNext = 0 }
  validTime(t) { return Number.isFinite(t) && (!this.hasTime || t >= this.lastTime) }
  press(t) {
    if (!this.validTime(t) || this.held) return false // duplicate or out-of-order press
    this.hasTime = true; this.lastTime = t; this.held = true
    if (this.hasPrevPress && t - this.prevPressTime >= kMaxRhythmGap) { this.tapCount = this.tapNext = 0 } // a pause starts a fresh rhythm
    this.taps[this.tapNext] = t; this.tapNext = (this.tapNext + 1) % kTapWindow; this.tapCount = Math.min(this.tapCount + 1, kTapWindow)
    this.prevPressTime = t; this.hasPrevPress = true; this.pressTime = t; this.holdOpen = true
    return true
  }
  release(t) {
    if (!this.validTime(t) || !this.held) return false // stray or duplicate release
    this.hasTime = true; this.lastTime = t; this.held = false
    if (this.holdOpen) {
      const hold = t - this.pressTime
      if (hold > 0 && hold <= kMaxValidHold) {
        this.holds[this.holdNext] = hold; this.holdNext = (this.holdNext + 1) % kHoldWindow; this.holdCount = Math.min(this.holdCount + 1, kHoldWindow)
      }
      this.holdOpen = false
    }
    return true
  }
  setTargetCps(cps) { this.targetCps = Number.isFinite(cps) && cps > 0 ? cps : 0 }
  assistStart(t) {
    if (!Number.isFinite(t)) { this.resetAssist(); return }
    this.assistRunning = true; this.hasStart = true; this.startAt = t
    this.clickCount = this.clickNext = 0; this.lastClickTime = 0; this.hasClickTime = false
  }
  assistClick(t) {
    if (!Number.isFinite(t)) return
    if (!this.hasStart) this.assistStart(t)
    if (!this.assistRunning) { this.assistRunning = true; this.hasStart = true; this.startAt = t }
    if (t < this.startAt) return
    if (this.hasClickTime && t <= this.lastClickTime) return
    this.lastClickTime = t; this.hasClickTime = true
    this.clicks[this.clickNext] = t; this.clickNext = (this.clickNext + 1) % kAssistClickWindow
    this.clickCount = Math.min(this.clickCount + 1, kAssistClickWindow)
  }
  assistStop() { this.assistRunning = false }
  noteHandBack(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > kMaxValidHandBack) return
    this.handBacks[this.handBackNext] = seconds; this.handBackNext = (this.handBackNext + 1) % kHandBackWindow
    this.handBackCount = Math.min(this.handBackCount + 1, kHandBackWindow)
  }
  get clicks() { return this._clicks ||= new Array(kAssistClickWindow).fill(0) }
  // the numbers of the Stats page at time now
  snapshot(now) {
    const stats = {
      timingReady: false, taps: this.tapCount, meanIntervalMs: 0, jitterMs: 0, stability: 0,
      holdReady: false, meanHoldMs: 0, handBackReady: false, handBackMs: 0,
      targetCps: this.targetCps, sentCps: 0, syncReady: false,
    }
    if (this.tapCount >= 2) {
      const intervals = [], start = (this.tapNext - this.tapCount + kTapWindow) % kTapWindow
      for (let i = 1; i < this.tapCount; i++) {
        const dt = this.taps[(start + i) % kTapWindow] - this.taps[(start + i - 1) % kTapWindow]
        if (Number.isFinite(dt) && dt > 0 && dt < kMaxRhythmGap) intervals.push(dt)
      }
      if (intervals.length >= kMinIntervals) {
        const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length
        const stddev = Math.sqrt(intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length)
        stats.timingReady = mean > 0
        stats.meanIntervalMs = mean * 1000
        stats.jitterMs = stddev * 1000
        stats.stability = mean > 0 ? clamp(1 - stddev / mean, 0, 1) : 0
      }
    }
    if (this.holdCount >= kMinHolds) {
      let sum = 0
      for (let i = 0; i < this.holdCount; i++) sum += this.holds[i]
      stats.holdReady = true; stats.meanHoldMs = (sum / this.holdCount) * 1000
    }
    if (this.handBackCount >= kMinHandBacks) {
      let sum = 0
      for (let i = 0; i < this.handBackCount; i++) sum += this.handBacks[i]
      stats.handBackReady = true; stats.handBackMs = (sum / this.handBackCount) * 1000
    }
    if (this.assistRunning && this.hasStart && this.hasClickTime && Number.isFinite(now) && now >= this.startAt && this.targetCps > 0) {
      const age = now - this.startAt, staleGap = Math.max(0.75, 2.5 / this.targetCps)
      if (age >= kSyncWarmup && now - this.lastClickTime <= staleGap) {
        // half-open window: during warm-up skip the click exactly at the takeover timestamp
        const from = age < kSyncWindow ? this.startAt : now - kSyncWindow
        let recent = 0
        for (let i = 0; i < this.clickCount; i++) { const t = this.clicks[i]; if (Number.isFinite(t) && t > from && t <= now) recent++ }
        stats.syncReady = true; stats.sentCps = recent / Math.min(1, age)
      }
    }
    return stats
  }
}

// ---- the half that talks to the game (main.cpp)
export const MODES = ['cube', 'ship', 'ball', 'ufo', 'wave', 'robot', 'spider', 'swing']
const FLYING = ['ship', 'wave', 'ufo', 'swing']
// the defaults in mod.json
export const defaults = () => ({
  enabled: true, trigger: 8, quick: false, handBack: 'quick', straight: true, lookAhead: true, match: false, hold: 50,
  ship: 20, wave: 15, ufo: 12, swing: 12, other: 10,
  control: false, path: 'level', angle: 20,
  on: { cube: false, ship: true, ball: false, ufo: true, wave: true, robot: false, spider: false, swing: true },
})
// the gameplay settings the Recommended preset puts back (kPresetKeys in panel.cpp)
export const PRESET_KEYS = ['trigger', 'quick', 'straight', 'lookAhead', 'match', 'hold', 'ship', 'wave', 'ufo', 'swing', 'other']
export const speedKey = (mode) => (FLYING.includes(mode) ? mode : 'other')
const tiltOf = (cfg, mode) => (mode !== 'wave' ? 0 : cfg.path === 'up' ? 1 : cfg.path === 'down' ? -1 : 0)
const slopeOf = (cfg, tilt) => tilt * Math.tan((cfg.angle * Math.PI) / 180)

// One player with AltFlow on it. `body` is the player, `send` gets every press and release the game
// receives, `note` gets the lines of the Live page.
export class Assist {
  constructor(cfg, body, { send = () => {}, note = () => {} } = {}) {
    Object.assign(this, { cfg, body, onSend: send, note })
    this.detector = new Detector(); this.wave = new WaveControl(); this.input = new InputMonitor()
    this.pilot = new Pilot(); this.guard = new Guard()
    this.clear()
  }
  // a new attempt forgets everything
  clear() {
    this.detector.reset(); this.wave.reset(); this.input.reset(); this.pilot.reset(); this.guard.reset()
    this.rhythm = new Rhythm()
    this.active = this.down = this.userHeld = false
    this.cps = this.clicks = this.since = 0
    this.stoppedAt = -1e9; this.lastMode = null
    this.sinceSwitch = 1 << 20
    this.motion = { x: 0, y: 0, dx: 0, dy: 0, known: false, jumped: false }
  }
  get height() { return (this.body.y + 0.5) * 30 }
  get along() { return this.body.x * 30 }
  send(down, countAsAssist = true, t = 0) {
    if (down !== this.down) this.sinceSwitch = 0
    this.down = down
    if (countAsAssist) {
      this.clicks += down ? 1 : 0
      if (down) this.input.assistClick(t)
    }
    this.onSend(down)
  }
  speed(mode) { return this.cfg.match ? clamp(this.detector.rate(), 2, 60) : this.cfg[speedKey(mode)] }

  // The assist takes the button. `clicked`: your press started it and counts as its first click.
  // Otherwise a portal brought you into a mode it helps in while you were spamming.
  takeOver(mode, t, tick, needed, clicked) {
    const { cfg, body } = this, { up } = body, steer = mode === 'wave' && cfg.control, tilt = tiltOf(cfg, mode)
    this.active = true
    this.cps = this.speed(mode)
    this.rhythm.start(tick)
    if (steer) this.wave.pause() // the first steered tick takes the button from the click
    else if (clicked) this.rhythm.step(tick, 240 / this.cps, cfg.hold / 100)
    this.pilot.reset(); this.guard.reset()
    this.input.assistStart(t)
    if (clicked) this.input.assistClick(t)
    this.input.setTargetCps(this.cps)
    this.down = clicked || this.userHeld
    this.sinceSwitch = 1 << 20 // the pilot may let go of your click at once
    this.since = t; this.clicks = clicked ? 1 : 0; this.lastMode = mode
    const level = !steer && tilt === 0 && cfg.straight && FLYING.includes(mode)
    const how = steer ? ', steering' : tilt > 0 ? ', climbing' : tilt < 0 ? ', falling' : level ? ', flying straight' : ''
    this.note(`took over at ${this.detector.rate(needed).toFixed(0)} cps - ${mode}${how}`)
  }

  press(t, tick) {
    const { cfg, body, detector } = this
    const accepted = this.input.press(t)
    if (accepted) {
      this.userHeld = this.input.held
      detector.eager = cfg.handBack === 'original' ? 0 : 1.3
      detector.press(t); this.wave.press(t)
      // right after a hand-back two quick clicks pick it straight back up
      const needed = cfg.quick || t - this.stoppedAt < 0.4 ? 2 : 3
      if (!this.active && cfg.enabled && cfg.on[body.mode] && detector.spamming(cfg.trigger, needed)) {
        this.takeOver(body.mode, t, tick, needed, true)
        this.onSend(true)
      } else if (!this.active) this.onSend(true)
    } else if (!this.active) this.onSend(true)
  }
  release(t) {
    const accepted = this.input.release(t)
    if (accepted) {
      this.userHeld = this.input.held
      this.detector.release(t); this.wave.release(t)
    }
    if (!this.active) this.onSend(false)
  }
  stop(why, t) {
    if (!this.active) return
    this.active = false
    this.wave.pause(); this.pilot.reset(); this.guard.reset(); this.input.assistStop()
    this.stoppedAt = t
    if (!why && !this.input.held && this.input.hasTime) this.input.noteHandBack(t - this.input.lastTime)
    this.note(`handed back${why} - ${(t - this.since).toFixed(1)}s - ${this.clicks} clicks`)
    if (this.down !== this.userHeld) this.send(this.userHeld, false)
  }

  // where the player was and how it moved since the last tick
  seeMotion() {
    const x = this.body.x * 30, y = (this.body.y + 0.5) * 30, m = this.motion
    if (!m.known) { m.x = x; m.y = y; m.dx = 0; m.dy = 0; m.jumped = false; m.known = true; return }
    const stepX = x - m.x, stepY = y - m.y
    m.jumped = Math.abs(stepX) > 30 || Math.abs(stepY) > 40
    m.dy = !m.jumped ? stepY : 0
    if (!m.jumped && Math.abs(stepX) > 0.1) m.dx = stepX
    m.x = x; m.y = y
  }
  // what the pilot and the guard see of the game in one tick
  sightOf(mode, slope) {
    const m = this.motion, dx = Math.max(0.1, Math.abs(m.dx)), up = this.body.up < 0 ? -1 : 1
    return {
      state: { x: m.x, y: m.y, v: m.dy, held: this.down, since: this.sinceSwitch },
      craft: { craft: mode, mini: false, up, dx, rise: dx, half: mode === 'wave' ? 5 : 15, tps: 240 },
      course: { y: 0, slope, period: 240 / this.cps },
    }
  }
  // the walls ahead, from the blocks and spikes of the level (src/terrain.hpp in the mod)
  wallsFor(things, top, half) {
    const walls = []
    for (const o of things) {
      const base = o.y || 0, x = o.x * BLOCK
      if (o.w) walls.push({ l: x, r: x + o.w * BLOCK, b: base * BLOCK, t: (base + o.h) * BLOCK })
      else walls.push({ l: (o.x + SPIKE.left) * BLOCK, r: (o.x + SPIKE.right) * BLOCK, b: (base + SPIKE.low) * BLOCK, t: (base + SPIKE.high) * BLOCK })
    }
    return { walls, lo: half, hi: top === Infinity ? 1e6 : top * BLOCK - half }
  }
  // The pilot has the button: a line to fly on, and the clicks that stay on it without touching anything.
  flyTick(mode, tick, t, things, top, slope) {
    if (!this.pilot.running || this.motion.jumped) this.pilot.start(this.motion.y)
    const s = this.sightOf(mode, slope)
    let walls = [], lo = -1e6, hi = 1e6
    if (this.cfg.lookAhead && this.pilot.needsLook(s.state, s.craft, s.course)) ({ walls, lo, hi } = this.wallsFor(things, top, s.craft.half))
    const want = this.pilot.step(s.state, s.craft, s.course, walls, lo, hi)
    return want === this.down ? 0 : want ? 1 : -1
  }
  // Clicks that are not the pilot's (`action`): they pass while they leave a way through the walls
  // ahead. `later(i, down)` plays them on: what they do i steps from now.
  guardTick(mode, tick, t, things, top, action, slope, later, steered) {
    if (!this.cfg.lookAhead) {
      this.guard.reset(); this.pilot.reset()
      return action
    }
    if (this.guard.tick()) {
      const s = this.sightOf(mode, slope)
      const { walls, lo, hi } = this.wallsFor(things, top, s.craft.half)
      const clicks = (i, down) => { const act = i === 0 ? action : later(i, down); return act ? act > 0 : down }
      this.guard.look(s.state, s.craft, s.course, clicks, walls, lo, hi, steered)
      if (!this.guard.taken()) this.pilot.reset() // the next time it starts from the height it finds
    }
    return this.guard.taken() ? this.flyTick(mode, tick, t, things, top, this.guard.slope) : action
  }
  // One tick of the assist: +1 press, -1 release, 0 nothing. Your own steering, the pilot, or a steady rhythm.
  stepAssist(tick, t, things, top) {
    const { cfg, body } = this, { mode } = body, period = 240 / this.cps
    // Controllable wave: your own clicks set the target hold share and the pulse train follows it.
    if (mode === 'wave' && cfg.control) {
      const up = body.up < 0 ? -1 : 1
      const action = this.wave.step(tick, t, period, this.down)
      const share = this.wave.lastDuty
      const wave = clone(this.wave)
      return this.guardTick(mode, tick, t, things, top, action, (2 * share - 1) * up, (i, down) => wave.step(tick + i, t + i / 240, period, down), true)
    }
    this.wave.pause() // any other mode uses the automatic paths below
    const tilt = tiltOf(cfg, mode)
    if (FLYING.includes(mode) && (cfg.straight || tilt)) return this.flyTick(mode, tick, t, things, top, slopeOf(cfg, tilt))
    if (this.rhythm.held !== this.down) { this.rhythm.held = this.down; this.rhythm.releaseAt = tick }
    const action = this.rhythm.step(tick, period, cfg.hold / 100)
    if (FLYING.includes(mode)) {
      const rhythm = clone(this.rhythm)
      return this.guardTick(mode, tick, t, things, top, action, 0, (i) => rhythm.step(tick + i, period, cfg.hold / 100), false)
    }
    this.pilot.reset()
    return action
  }
  // once per tick, before the player moves
  tick(t, tick, things = [], top = Infinity) {
    this.seeMotion()
    if (this.sinceSwitch < 1 << 20) this.sinceSwitch++
    const { cfg, body } = this, { mode } = body
    // you are spamming already and a portal puts you into a mode it helps in: no need to wait for more clicks
    if (!this.active && cfg.enabled && cfg.on[mode] && this.detector.spamming(cfg.trigger, 3) && this.detector.alive(t, cfg.trigger)) this.takeOver(mode, t, tick, 3, false)
    if (!this.active) return
    if (!cfg.enabled) { this.stop(' - switched off', t); return }
    if (!cfg.on[mode]) { this.stop(` - ${mode} is off`, t); return }
    this.cps = this.speed(mode)
    this.input.setTargetCps(this.cps)
    if (mode !== this.lastMode) { this.note(`${this.lastMode} -> ${mode} - ${this.cps.toFixed(0)} cps`); this.lastMode = mode }
    const steer = mode === 'wave' && cfg.control
    // A steered wave hands back when your finger rests in one state. Every other mode hands back
    // when you stop spamming.
    const isOver = steer ? this.wave.idle(t, 1 / Math.max(1, this.cps)) : !this.detector.alive(t, cfg.trigger)
    if (isOver) { this.stop('', t); return }
    const action = this.stepAssist(tick, t, things, top)
    if (action) this.send(action > 0, true, t)
  }
  // which way the wave is bending: +1 climbing, -1 falling
  bend(t) {
    const { cfg, body } = this
    if (body.mode === 'wave' && cfg.control) { const d = this.wave.duty(t); return (d > 0.56 ? 1 : d < 0.44 ? -1 : 0) * (body.up < 0 ? -1 : 1) }
    return tiltOf(cfg, body.mode)
  }
  // what the Live and Stats pages and the CPS label show right now
  view(t) {
    const { cfg, body, active } = this, { mode } = body, dir = active ? this.bend(t) : 0
    const isLevel = dir === 0 && ((mode === 'wave' && cfg.control) || (cfg.straight && FLYING.includes(mode)))
    const s = this.input.snapshot(t)
    const calib = {
      timingReady: s.timingReady, taps: s.taps, meanIntervalMs: s.meanIntervalMs, jitterMs: s.jitterMs, stability: s.stability,
      holdReady: s.holdReady, meanHoldMs: s.meanHoldMs, handBackReady: s.handBackReady, handBackMs: s.handBackMs,
      targetCps: s.targetCps > 0 ? s.targetCps : (active ? this.cps : 0), sentCps: s.sentCps, syncReady: active && s.syncReady,
      driftReady: false, shipDrift: 0, waveReady: false, waveHold: 0.5, waveSlope: 0,
    }
    if (active) {
      if (mode === 'wave' && cfg.control) { calib.waveReady = true; calib.waveHold = this.wave.duty(t); calib.waveSlope = this.wave.requestedScreenSlope(body.up) }
      if (mode === 'ship' && cfg.straight && this.pilot.running) { calib.driftReady = true; calib.shipDrift = this.height - this.pilot.line }
    }
    return { active, dir, isLevel, mode, isModeOn: cfg.on[mode], cps: this.cps, yours: this.detector.alive(t, 1) ? this.detector.rate() : 0, calib }
  }
}
