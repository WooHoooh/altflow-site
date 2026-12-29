// AltFlow itself, ported from the mod: src/assist.hpp (Detector, Rhythm, Leveler, Tilt),
// src/wave_assist.hpp (steered wave), src/ship_assist.hpp (Ship Assist 2.0),
// src/input_logic.hpp (input reliability and calibration) and the part of src/main.cpp that
// decides when it takes over and hands back. The names are the same, so a change there is easy
// to find here. Times are seconds, heights are game units (30 to a block), ticks are 1/240 of
// a second.
const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
// C++ rounds halves away from zero, Math.round rounds them up
const lround = (v) => Math.sign(v) * Math.floor(Math.abs(v) + 0.5)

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
  // wave: hold while heading below the target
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

// Ship Assist 2.0 (src/ship_assist.hpp): predicts through the measured acceleration and braking
// distance of the ship instead of only reacting to the height it already lost. Positions and
// velocities are screen units (30 to a block) per tick, acceleration per tick squared.
const kHoldAccelNormal = 0.108 * 0.225
const kReleaseAccelNormal = 0.103 * 0.225
const kHoldAccelMini = 0.127 * 0.225
const kReleaseAccelMini = 0.122 * 0.225
const clampTps = (tps) => Number.isFinite(tps) ? clamp(tps, 30, 4000) : 240
const minDwellFor = (periodTicks) => Math.max(1, lround(clamp(Number.isFinite(periodTicks) ? periodTicks : 12, 2, 100000) * 0.5))

export class ShipControl {
  constructor() { this.reset() }
  reset() {
    this.valid = false; this.targetY = 0; this.lastY = 0; this.haveLastY = false
    this.vy = 0; this.prevObs = 0; this.havePrevObs = false
    this.up = 1; this.lastUp = 1; this.periodTicks = 12; this.tps = 240; this.mini = false
    this.minDwell = 6; this.latency = 2; this.held = false; this.nextApplied = false; this.sinceSwitch = 0
    this.pending = new Array(8).fill(false); this.aHold = kHoldAccelNormal; this.aRelease = kReleaseAccelNormal
  }
  // begin holding `y` steady. alreadyDown matches the click that triggered the takeover.
  start(y, up, periodTicks, tps, mini = false, alreadyDown = true, latencyTicks = 2) {
    this.valid = Number.isFinite(y)
    if (!this.valid) return
    this.targetY = y; this.lastY = y; this.up = up < 0 ? -1 : 1; this.lastUp = this.up
    this.periodTicks = Math.max(2, Number.isFinite(periodTicks) ? periodTicks : 12)
    this.tps = clampTps(tps); this.mini = mini; this.minDwell = minDwellFor(this.periodTicks)
    this.latency = clamp(lround(Number.isFinite(latencyTicks) ? latencyTicks : 2), 0, 8)
    this.held = alreadyDown; this.sinceSwitch = 1 << 20
    this.vy = 0; this.prevObs = 0; this.havePrevObs = false; this.haveLastY = true; this.nextApplied = alreadyDown
    this.pending = new Array(8).fill(alreadyDown)
    this.resetAccelDefaults()
  }
  resetAccelDefaults() {
    const scale = (240 / this.tps) ** 2
    this.aHold = (this.mini ? kHoldAccelMini : kHoldAccelNormal) * scale
    this.aRelease = (this.mini ? kReleaseAccelMini : kReleaseAccelNormal) * scale
  }
  updateMode(up, periodTicks, tps, mini) {
    this.up = up < 0 ? -1 : 1
    this.periodTicks = clamp(Number.isFinite(periodTicks) ? periodTicks : 12, 2, 100000)
    this.minDwell = minDwellFor(this.periodTicks)
    const newTps = clampTps(tps)
    if (Math.abs(newTps - this.tps) > 0.5) {
      const scale = this.tps / newTps
      this.aHold *= scale * scale; this.aRelease *= scale * scale; this.vy *= scale
      this.prevObs = 0; this.havePrevObs = false; this.tps = newTps
    }
    if (mini !== this.mini) {
      this.aHold *= (mini ? kHoldAccelMini : kHoldAccelNormal) / (this.mini ? kHoldAccelMini : kHoldAccelNormal)
      this.aRelease *= (mini ? kReleaseAccelMini : kReleaseAccelNormal) / (this.mini ? kReleaseAccelMini : kReleaseAccelNormal)
      this.mini = mini
    }
  }
  // one tick of control: +1 press, -1 release, 0 keep. Velocity is measured from consecutive y.
  step(y, up, periodTicks, tps, mini) {
    if (!this.valid || !Number.isFinite(y)) return 0
    this.updateMode(up, periodTicks, tps, mini)
    if (!this.haveLastY) { this.lastY = y; this.haveLastY = true; return 0 }
    const dy = y - this.lastY, teleport = 40 * (240 / this.tps)
    if (!Number.isFinite(dy) || Math.abs(dy) > teleport) { // portal, respawn or teleport: hold the new height
      this.targetY = y; this.lastY = y; this.vy = 0; this.prevObs = 0; this.havePrevObs = false; this.lastUp = this.up
      return 0
    }
    const upChanged = this.lastUp !== this.up
    this.lastUp = this.up
    const observed = dy
    this.vy = this.havePrevObs ? this.vy * 0.30 + observed * 0.70 : observed
    if (this.havePrevObs && !upChanged) { // learn the real hold and release acceleration
      const tpsScale = (240 / this.tps) ** 2
      const baseHold = (this.mini ? kHoldAccelMini : kHoldAccelNormal) * tpsScale
      const baseRelease = (this.mini ? kReleaseAccelMini : kReleaseAccelNormal) * tpsScale
      const cap = (this.mini ? 9.412 * 0.225 : 8.0 * 0.225) * (240 / this.tps)
      if (Math.abs(observed) < cap * 0.985) {
        const dv = observed - this.prevObs, accel = (this.nextApplied ? dv : -dv) * this.up
        const base = this.nextApplied ? baseHold : baseRelease
        if (Number.isFinite(accel) && accel > 0 && accel >= base * 0.20 && accel <= base * 5.0) {
          if (this.nextApplied) this.aHold += (accel - this.aHold) * 0.25
          else this.aRelease += (accel - this.aRelease) * 0.25
        }
      }
    }
    this.prevObs = observed; this.havePrevObs = true; this.lastY = y
    // project through the commands already sent, then decide the next one
    let e = (y - this.targetY) * this.up, v = this.vy * this.up
    for (let i = 0; i < this.latency; i++) { v += this.pending[i] ? this.aHold : -this.aRelease; e += v }
    const wantPress = this.shouldPress(e, v)
    this.sinceSwitch++
    if (this.sinceSwitch > (1 << 20)) this.sinceSwitch = 1 << 20
    let action = 0
    if (wantPress !== this.held && this.sinceSwitch >= this.minDwell) { this.held = wantPress; this.sinceSwitch = 0; action = this.held ? 1 : -1 }
    this.nextApplied = this.latency > 0 ? this.pending[0] : this.held
    if (this.latency > 0) {
      for (let i = 0; i + 1 < this.latency; i++) this.pending[i] = this.pending[i + 1]
      this.pending[this.latency - 1] = this.held
    }
    return action
  }
  shouldPress(e, v) {
    if (v >= 0) return e + (v * v) / (2 * this.aRelease) <= 0
    return e - (v * v) / (2 * this.aHold) <= 0
  }
  drift(y) { return y - this.targetY } // positive = above the target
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
    this.detector = new Detector(); this.wave = new WaveControl()
    this.ship = new ShipControl(); this.input = new InputMonitor()
    this.clear()
  }
  // a new attempt forgets everything
  clear() {
    this.detector.reset(); this.wave.reset(); this.ship.reset(); this.input.reset()
    this.rhythm = new Rhythm(); this.level = new Leveler(); this.tilt = new Tilt()
    this.active = this.down = this.userHeld = false
    this.cps = this.clicks = this.since = this.prevTilt = 0
    this.stoppedAt = -1e9; this.lastMode = null
  }
  get height() { return (this.body.y + 0.5) * 30 }
  get along() { return this.body.x * 30 }
  send(down, countAsAssist = true, t = 0) {
    this.down = down
    if (countAsAssist) {
      this.clicks += down ? 1 : 0
      if (down) this.input.assistClick(t)
    }
    this.onSend(down)
  }
  speed(mode) { return this.cfg.match ? clamp(this.detector.rate(), 2, 60) : this.cfg[speedKey(mode)] }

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
        const { mode, up } = body, steer = mode === 'wave' && cfg.control, tilt = tiltOf(cfg, mode)
        this.active = true
        this.cps = this.speed(mode)
        this.prevTilt = tilt
        this.rhythm.start(tick)
        // the click that started it is its first click, so there is no gap
        if (steer) this.wave.pause()
        else this.rhythm.step(tick, 240 / this.cps, tilt ? this.tilt.holdFraction(slopeOf(cfg, tilt), up) : cfg.hold / 100, tilt !== 0)
        this.level.start(this.height); this.level.change(true)
        this.tilt.start(this.along, this.height)
        this.ship.reset()
        if (mode === 'ship' && cfg.straight && tilt === 0) this.ship.start(this.height, up, 240 / this.cps, 240, false, true, 0)
        this.input.assistStart(t); this.input.assistClick(t); this.input.setTargetCps(this.cps)
        this.since = t; this.clicks = 1; this.lastMode = mode; this.down = true
        const how = steer ? ', steering' : tilt > 0 ? ', climbing' : tilt < 0 ? ', falling' : cfg.straight && FLYING.includes(mode) ? ', flying straight' : ''
        this.note(`took over at ${detector.rate(needed).toFixed(0)} cps - ${mode}${how}`)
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
    this.wave.pause(); this.ship.reset(); this.input.assistStop()
    this.stoppedAt = t
    if (!why && !this.input.held && this.input.hasTime) this.input.noteHandBack(t - this.input.lastTime)
    this.note(`handed back${why} - ${(t - this.since).toFixed(1)}s - ${this.clicks} clicks`)
    if (this.down !== this.userHeld) this.send(this.userHeld, false)
  }
  // once per tick, before the player moves
  tick(t, tick) {
    if (!this.active) return
    const { cfg, body } = this, { mode } = body
    if (!cfg.enabled) { this.stop(' - switched off', t); return }
    if (!cfg.on[mode]) { this.stop(` - ${mode} is off`, t); return }
    this.cps = this.speed(mode)
    this.input.setTargetCps(this.cps)
    if (mode !== this.lastMode) { this.note(`${this.lastMode} -> ${mode} - ${this.cps.toFixed(0)} cps`); this.lastMode = mode }
    const steer = mode === 'wave' && cfg.control
    const isOver = steer ? this.wave.idle(t, 1 / Math.max(1, this.cps)) : !this.detector.alive(t, cfg.trigger)
    if (isOver) { this.stop('', t); return }
    const action = this.act(tick, t)
    if (action) this.send(action > 0, true, t)
  }
  act(tick, t) {
    const { cfg, body } = this, { mode, up } = body, period = 240 / this.cps
    if (mode !== 'ship' || !cfg.straight) this.ship.reset()
    if (mode === 'wave' && cfg.control) return this.wave.step(tick, t, period, this.down)
    this.wave.pause() // any other mode uses the automatic paths below
    const tilt = tiltOf(cfg, mode), y = this.height
    if (tilt !== this.prevTilt) {
      if (tilt === 0) this.level.start(y)
      else this.tilt.start(this.along, y)
      this.prevTilt = tilt
    }
    if (tilt) return tiltStep(this.tilt, this.rhythm, this.down, tick, this.along, y, up, period, slopeOf(cfg, tilt))
    if (cfg.straight && FLYING.includes(mode)) {
      if (mode === 'ship') { // Ship Assist 2.0
        if (!this.ship.valid) this.ship.start(y, up, period, 240, false, this.down, 0)
        return this.ship.step(y, up, period, 240, false)
      }
      this.level.held = this.down
      const halfway = Math.max(1, lround(period / 2)), gap = Math.max(2, lround(period))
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
      if (mode === 'ship' && cfg.straight && this.ship.valid) { calib.driftReady = true; calib.shipDrift = this.ship.drift(this.height) }
    }
    return { active, dir, isLevel, mode, isModeOn: cfg.on[mode], cps: this.cps, yours: this.detector.alive(t, 1) ? this.detector.rate() : 0, calib }
  }
}
