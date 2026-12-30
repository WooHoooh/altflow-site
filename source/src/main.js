// The level at the top of the page, and everything that ties the page together.
import { Art } from './art.js'
import { TICK, step } from './physics.js'
import { Flight, Hand, random } from './flight.js'
import { isSpamming, makeLevel, near, partAt, rightMoment, ROAD, SPAM } from './level.js'
import { $, calm, cfg, changed, clamp, el, flakes, look, note, onChange, store, themeNow, themeVars, ui } from './app.js'
import { createPanel } from './panel.js'
import { BAD, createLabs, cross, drawAlone, drawLane, drawPath, sized } from './labs.js'

const root = document.documentElement, hero = $('.hero')
let isReady = false, sky = '', dirt = '', under = ''

// ---- the level
const canvas = $('#level'), ctx = canvas.getContext('2d', { alpha: false })
const hasTouch = matchMedia('(hover: none) and (pointer: coarse)').matches
root.classList.toggle('has-touch', hasTouch)
const flat = matchMedia('(max-height: 34rem) and (orientation: landscape)'), short = matchMedia('(max-height: 46rem)')
// a phone held sideways, a phone held upright, anything bigger
const isShort = () => hasTouch && flat.matches, isSmall = () => W < 768 && !isShort()
const floorY = () => H - (isShort() ? 84 : isSmall() ? (short.matches ? 118 : 138) : 150)
const isOpenSky = () => cfg.control || cfg.path !== 'level'
let map = makeLevel(isOpenSky())
const laps = [-map.length, 0, map.length], PORTALS = { cube: '#00ff2a', ship: '#ff5fe0', wave: '#35c9ff', swing: '#ffe63b' }

let W = 0, H = 0, unit = 56, running = false, isPaused = calm, isStopped = false, last = 0, rest = 0, clock = 0
let part = map.parts[0], attempt = 1, crash = 0, flash = 0, startedAt = part.x + 2, wind = 0, aside = 0
let best = clamp(+store.get('best', 0) || 0, 0, 100), trail = [], ghosts = [], ghost = null
const you = [], game = []
const flight = new Flight(cfg, { x: part.x + 2, y: ROAD, vy: 0, mode: part.mode, up: 1, ground: true, dead: false, turn: 0 }, {
  onGame: (down, isSync) => mark(game, down, isSync),
  note(text) {
    note(text)
    if (text.startsWith('took')) { startGhost(); say(took()) }
    else if (text.startsWith('handed')) { ghost = null; say(text.includes('off') ? 'AltFlow let go of the button.' : 'The spam stopped, so the button is yours again.') }
  },
})
const me = flight.body
// the player one tick ago. frames fall between two ticks, and what they show is mixed from both
const was = { x: me.x, y: me.y, turn: 0 }

// a swing that only has to stay level needs fewer taps than its speed allows
function took() {
  const { cps } = flight.assist, n = Math.round(cps)
  if (me.mode === 'swing' && cfg.straight) return `AltFlow took over. It taps when the swing needs it, at most ${n} times a second.`
  return cfg.lookAhead ? `AltFlow took over. Up to ${n} clicks a second, faster only to dodge walls.` : `AltFlow took over. Up to ${n} clicks a second.`
}

// clicks by the time they happened at, for the two lanes under the level
function mark(list, down, isSync) {
  if (list.at(-1)?.to === null) list.at(-1).to = clock
  if (down) list.push({ from: clock, to: null, isSync })
  if (list.length > 200) list.splice(0, 100)
}
// what the same clicks do without AltFlow: a second player that gets them raw
function startGhost() {
  ghost = { body: { ...me }, held: true, tap: true, path: [[me.x, me.y]], to: part.to + 1 }
  ghosts.push(ghost)
  if (ghosts.length > 3) ghosts.shift()
}

// ---- who clicks: you, and after a while without you somebody who is not very even
const hand = new Hand(random(12), 11, 0.55), queue = []
let lastPlayed = -1e9, plan = -1, slow = 0
const down = new Set()
const isDemo = () => down.size === 0 && clock - lastPlayed > 4
function press() { mark(you, true); if (ghost) { ghost.held = ghost.tap = true } flight.press(clock) }
function release() { mark(you, false); if (ghost) ghost.held = false; flight.release(clock) }
// the time on the level's clock that belongs to a moment on the page's
const at = (stamp) => clock + rest + Math.max(0, stamp - last) / 1000
function youPress(id, stamp) {
  if (down.has(id)) return
  if (isDemo() && hand.isDown) { hand.stop(); queue.push({ t: 0, isDown: false }) }
  hand.stop(); plan = -1
  down.add(id); lastPlayed = clock
  queue.push({ t: at(stamp), isDown: true })
}
function youRelease(id, stamp) { if (down.delete(id)) { lastPlayed = clock; queue.push({ t: at(stamp), isDown: false }) } }

function playDemo(things) {
  if (part.mode !== 'cube') {
    hand.climb = SPAM[part.mode].climb; hand.cps = SPAM[part.mode].cps
    hand.run(clock, isSpamming(part, me.x), press, release)
    return
  }
  // the cube only gets single jumps, each at the right moment
  if (hand.isDown) { hand.stop(); release() }
  if (me.ground && plan < 0 && flight.count % 8 === 0) { const right = rightMoment(me, things, 130); if (right >= 0) plan = Math.max(0, right - 2) }
  if (plan >= 0) { if (plan === 0) press(); if (--plan < 0) plan = -30 }
  else if (plan < -1 && ++plan === -10) release()
}

function tick() {
  clock += TICK
  if (crash) { queue.length = 0; if (--crash === 0) respawn(); return }
  const things = near(map, me.x)
  if (hasTouch) hero.classList.toggle('is-playing', !isDemo() && lastPlayed > 0)
  while (queue.length && queue[0].t <= clock) queue.shift().isDown ? press() : release()
  if (isDemo()) playDemo(things)
  else { best = Math.max(best, Math.min(100, (me.x / map.length) * 100)); advise() }
  Object.assign(was, { x: me.x, y: me.y, turn: me.turn })
  flight.tick(clock, things, part.top)
  wind += me.x - was.x
  trail.push([me.x, me.y, flight.assist.active])
  if (trail.length > 460) trail.shift()
  if (ghost) {
    step(ghost.body, ghost.held, ghost.tap, things, part.top)
    ghost.tap = false
    ghost.path.push([ghost.body.x, ghost.body.y])
    if (ghost.body.dead || ghost.body.x > ghost.to) ghost = null
  }
  if (me.dead) { die(); return }
  const now = partAt(map, me.x)
  if (me.x >= map.length) nextLap()
  else if (now !== part) enter(now)
}
function enter(next) {
  part = next; plan = -1; ghost = null
  me.mode = part.mode; me.up = 1
  me.y = Math.max(me.y, 0); if (me.mode === 'cube') me.turn = 0
}
function nextLap() {
  const lap = -map.length
  me.x += lap; was.x += lap; startedAt = -1e4
  for (const p of trail) p[0] += lap
  for (const g of ghosts) { g.body.x += lap; for (const p of g.path) p[0] += lap }
  enter(map.parts[0])
}
function die() {
  crash = 120; flash = 1; plan = -1; ghost = null
  const { active, clicks, stoppedAt } = flight.assist
  if (active) note(`handed back - restart - ${clicks} clicks`)
  if (!isDemo() || !cfg.enabled) say(!cfg.enabled ? 'AltFlow is off, so those were only your own clicks.' : me.mode === 'cube' ? 'The cube only needs single jumps, so do not spam here. Back to the wave.' : !cfg.on[me.mode] ? `AltFlow is off for the ${me.mode}. Turn it on in Modes.` : active ? (cfg.lookAhead && (cfg.straight || me.mode === 'wave') ? 'AltFlow took over, but it began too close to the spikes to get around them.' : 'AltFlow held the height it started at, and that was too close to the spikes.') : clock - stoppedAt < 1.5 ? 'You stopped between the spikes. Keep going until the road is back.' : 'Start to spam on the road, before the spikes begin.')
  for (const list of [you, game]) if (list.at(-1)?.to === null) list.at(-1).to = clock
}
// a new attempt starts at the last portal, like practice mode. after the cube, the last part, it starts over
function respawn(from = part.mode === 'cube' && !isDemo() ? map.parts[0] : part) {
  part = from; attempt++; crash = 0; trail = []; ghosts = []; ghost = null; startedAt = part.x + 2
  hand.stop(); plan = -1; queue.length = 0
  flight.reset(part.x + 2, ROAD, part.mode)
  Object.assign(was, { x: me.x, y: me.y, turn: 0 })
}
function say(text) { if ($('#lastText').textContent !== text) $('#lastText').textContent = text }
// somebody who clicks, but not fast enough yet
function advise() {
  const { active, detector } = flight.assist, rate = detector.count > 3 && detector.alive(clock, 2) ? detector.rate() : 0
  slow = !active && cfg.enabled && cfg.on[me.mode] && rate > 2.5 && rate < cfg.trigger ? slow + 1 : 0
  if (slow === 200) say(`That is ${rate.toFixed(0)} clicks a second, and AltFlow starts at ${cfg.trigger}. ${hasTouch ? 'Use two thumbs in turns.' : 'Use two keys in turns, like W and ↑.'}`)
}

// ---- drawing
function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight
  // phones report a new size whenever their address bar moves. the level only changes when it has to
  if (w === W && h === H && canvas.width === Math.floor(w * ratio)) return
  W = w; H = h
  canvas.width = W * ratio; canvas.height = H * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  unit = isShort() ? 32 : isSmall() ? (short.matches ? 25 : clamp(W * 0.085, 28, 42)) : clamp(H * 0.074, 46, 72)
  if (!running) draw()
}
let panels = []
function draw() {
  if (!isReady) return
  // the panel sits in the middle, so the player moves to the free space on its left
  const small = isSmall(), low = isShort(), free = ui.isMenu ? panels[1].root.getBoundingClientRect().left : 0
  const normal = small ? W * 0.24 : low ? W * 0.3 : W * 0.34, wanted = ui.isMenu && free > unit * 1.5 ? Math.max(unit * 0.8, free * 0.52) - normal : 0
  aside += calm ? wanted - aside : (wanted - aside) * 0.12
  const share = running && !crash ? rest / TICK : 1, mix = (key) => was[key] + (me[key] - was[key]) * share
  const spot = { x: mix('x'), y: mix('y'), turn: mix('turn') }, theme = look(), [one, two] = theme.player
  const floor = floorY(), camera = spot.x, left = normal + aside, X = (x) => left + (x - camera) * unit, Y = (y) => floor - y * unit
  Art.sky(ctx, W, floor, unit, camera, sky)
  const size = unit * (small ? 0.85 : 0.95)
  if (X(startedAt) > -W) Art.write(ctx, `Attempt ${attempt}`, X(startedAt + (small ? 0.6 : 1.4)), Y(small || low ? 5 : 5.4), size)
  const k = unit / 120, gates = laps.flatMap((lap) => map.parts.map((p) => ({ x: p.x + lap, color: PORTALS[p.mode] }))).filter((g) => X(g.x) > -3 * unit && X(g.x) < W + 3 * unit)
  const gate = (name, g, shift) => { const image = Art.portal(name, g.color); ctx.drawImage(image, X(g.x) - shift(image), Y(ROAD + 1.42) - (image.height * k) / 2, image.width * k, image.height * k) }
  for (const g of gates) gate('portalB', g, (image) => image.width * k * 0.75)
  Art.things(ctx, laps.flatMap((lap) => map.things.map((o) => ({ ...o, x: o.x + lap }))).filter((o) => X(o.x + (o.w || 1)) > -9 && X(o.x) < W + 9), unit, X, Y)
  Art.ground(ctx, W, H, floor, unit, camera, dirt, under)
  for (const g of ghosts) {
    drawAlone(ctx, g.path, X, Y, 3)
    if (!g.body.dead) continue
    const x = X(g.body.x), y = Y(g.body.y + 0.5)
    cross(ctx, x, y, unit * 0.15)
    ctx.font = `600 ${small || low ? 13 : 16}px Manrope, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = under; ctx.fillStyle = BAD
    const words = ['without AltFlow', x + unit * 0.36, y + 5]; ctx.strokeText(...words); ctx.fillText(...words)
  }
  if (trail.length > 1) drawPath(ctx, running && !crash ? [...trail.slice(0, -1), [spot.x, spot.y, trail.at(-1)[2]]] : trail, X, Y, me.mode === 'wave' ? Math.max(4, unit * 0.1) : 3)
  if (!crash) {
    if (me.ground && me.mode !== 'wave' && running) dust(X, Y, spot, theme)
    Art.icon(ctx, me.mode, X(spot.x), Y(spot.y + 0.5), unit * (me.mode === 'wave' ? 0.9 : 1), spot.turn, one, two, 1, me.up)
  } else burst(X, Y, theme)
  for (const g of gates) gate('portalF', g, () => unit * 1.12)
  if (!isStopped) progress(clamp(spot.x / map.length, 0, 1), small, low, theme)
  if (theme.snow) { const f = flakes(); if (f.count) Art.snow(ctx, W, floor, Math.min(150, Math.round(f.count * (small || low ? 0.5 : 0.9))), calm || !ui.animations ? 0 : (performance.now() / 1000) * f.fall, wind * unit, f.look) }
  if (flash > 0) { ctx.fillStyle = `rgb(255 255 255 / ${flash * 0.18})`; ctx.fillRect(0, 0, W, H); flash = Math.max(0, flash - 0.06) }
  tape()
}
// little squares off the road, like the game's
function dust(X, Y, spot, theme) {
  const now = performance.now() / 420, foot = spot.y + (me.vy > 0 ? 1 : 0)
  for (let i = 0; i < 9; i++) {
    const t = (now + i * 0.37) % 1, side = Math.abs(Math.sin(i * 12.9 + Math.floor(now + i * 0.37) * 78.2)), dot = unit * (0.07 + 0.05 * side) * (1 - t * 0.7)
    ctx.globalAlpha = 0.9 * (1 - t); ctx.fillStyle = theme.s
    ctx.fillRect(X(spot.x - 0.45 - t * 1.3), Y(foot) - dot - unit * t * (0.12 + 0.3 * side), dot, dot)
  }
  ctx.globalAlpha = 1
}
function burst(X, Y, theme) {
  const t = 1 - crash / 120, ring = Math.min(1, t * 2.4), x = X(me.x), y = Y(me.y + 0.5)
  ctx.globalAlpha = 1 - ring; ctx.fillStyle = theme.p; ctx.beginPath(); ctx.arc(x, y, unit * (0.3 + 1.9 * ring), 0, 7); ctx.fill(); ctx.globalAlpha = 1
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, far = unit * (0.3 + t * (1.2 + (i % 3) * 0.6)), dot = unit * 0.22 * (1 - t)
    ctx.fillStyle = i % 2 ? '#fff' : theme.s; ctx.fillRect(x + Math.cos(a) * far - dot / 2, y + Math.sin(a) * far - dot / 2, dot, dot)
  }
}
// the game's progress bar and percentage, beside the logo or below it when there is no room
function progress(done, small, low, theme) {
  const isWide = W >= 1240, size = isWide ? 44 : small ? 26 : low ? 24 : 36, tall = Math.round(size * 0.6)
  const wide = isWide ? 340 : small ? W - 150 : low ? W * 0.24 : Math.min(340, W * 0.5), left = small ? 20 : W / 2 - (wide + size * 3.1) / 2 - (isWide ? 60 : 0), top = isWide ? 30 : small ? 78 : low ? 24 : 80
  const pill = (x, y, w, h) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2) }
  ctx.fillStyle = 'rgb(0 0 0 / .55)'; pill(left, top, wide, tall); ctx.fill()
  ctx.fillStyle = theme.p; pill(left + 4, top + 4, Math.max(tall - 8, (wide - 8) * done), tall - 8); ctx.fill()
  ctx.fillStyle = 'rgb(255 255 255 / .28)'; pill(left + 7, top + 6, Math.max(2, (wide - 8) * done - 6), (tall - 8) * 0.3); ctx.fill()
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; pill(left, top, wide, tall); ctx.stroke()
  Art.write(ctx, `${(done * 100).toFixed(2)}%`, left + wide + 12, top + tall / 2 - size * 0.54, size)
}
// your clicks, and right below them what the game got at the same time
const tapeCanvas = $('#tape')
function tape() {
  if (!tapeCanvas.clientWidth) return
  const { c, w, h } = sized(tapeCanvas), t = running ? clock + rest : clock, speed = w < 500 ? 130 : 190, X = (time) => w + ((time ?? t) - t) * speed, tall = (h - 10) / 2
  c.clearRect(0, 0, w, h)
  drawLane(c, you, X, 0, w, 0, tall); drawLane(c, game, X, 0, w, tall + 10, tall)
}
function words() {
  const v = flight.assist.view(clock), yours = `${v.yours.toFixed(0)} cps`
  const its = v.active ? `${v.dir > 0 ? 'climbing' : v.dir < 0 ? 'falling' : v.isLevel ? 'straight' : 'assist'} ${v.cps.toFixed(0)} cps` : `${yours}${!cfg.enabled ? ' (assist off)' : !v.isModeOn ? ' (not this mode)' : ''}`
  const [a, b] = [$('#yourCps'), $('#gameCps')], set = (node, text) => { if (node.textContent !== text) node.textContent = text }
  set(a, ui.showCps ? yours : ''); set(b, ui.showCps ? its : '')
  b.classList.toggle('is-sync', v.active)
}

// ---- the clock of the page
let isInView = true, isDeskInView = false, spoken = 0
function frame(now) {
  if (!running) return
  rest += Math.min((now - last) / 1000, 0.05); last = now
  while (rest >= TICK) { tick(); rest -= TICK }
  if (isInView) draw()
  if (now - spoken > 100) { spoken = now; words(); panels.forEach((panel) => panel.live()) }
  requestAnimationFrame(frame)
}
function sync() {
  const wanted = isReady && !isPaused && !isStopped && (isInView || isDeskInView) && !document.hidden
  if (wanted && !running) { running = true; last = performance.now(); requestAnimationFrame(frame) }
  if (!wanted) running = false
}
function play(id, stamp) {
  if (isPaused) { isPaused = false; sync(); return }
  if (!isStopped) youPress(id, stamp)
}
canvas.addEventListener('pointerdown', (event) => { if (event.button === 0) play(`p${event.pointerId}`, event.timeStamp) })
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => youRelease(`p${event.pointerId}`, event.timeStamp))
// a second finger on a phone must not zoom the page while both are tapping
canvas.addEventListener('touchstart', (event) => { if (event.touches.length > 1 && event.cancelable) event.preventDefault() }, { passive: false })
// space belongs to a focused button, the other keys only to things you type in or pick from
const isTaken = (target, isSpace) => target.closest?.(isSpace ? 'input, button, a' : 'input, [role=tab], [role=radio]')
const JUMP = ['Space', 'ArrowUp', 'KeyW']
addEventListener('keydown', (event) => {
  const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey, isAtTop = scrollY < innerHeight * 0.5
  if (event.code === 'KeyP' && isPlain && !event.repeat) { setStopped(false); setMenu(!ui.isMenu); return }
  if (event.key === 'F7' && (isAtTop || isDeskInView)) { event.preventDefault(); if (!event.repeat) setPower(); return }
  if (event.key === 'Escape' && !event.repeat) {
    if (ui.isMenu) setMenu(false)
    else if (isStopped || isAtTop) { event.preventDefault(); setStopped(!isStopped) }
    return
  }
  if (isStopped && event.key === ' ' && !isTaken(event.target, true)) { event.preventDefault(); setStopped(false); return }
  if (isStopped || !isPlain || !isAtTop || !JUMP.includes(event.code) || isTaken(event.target, event.code === 'Space')) return
  event.preventDefault()
  if (!event.repeat) play(event.code, event.timeStamp)
})
addEventListener('keyup', (event) => youRelease(event.code, event.timeStamp))
addEventListener('blur', () => { for (const id of [...down]) youRelease(id, performance.now()) })
new IntersectionObserver(([entry]) => { isInView = entry.isIntersecting; sync() }).observe(canvas)
new IntersectionObserver(([entry]) => { isDeskInView = entry.isIntersecting; sync(); snowfall() }).observe($('#desk'))
document.addEventListener('visibilitychange', sync)

// ---- the pause menu
function letterButtons() { document.querySelectorAll('.go > span, .warn h3, .paused:not([hidden]) h2, .paused:not([hidden]) p').forEach((node) => Art.letter(node)) }
function setStopped(value) {
  if (value === isStopped) return
  isStopped = value
  $('#paused').hidden = !value
  hero.classList.toggle('is-stopped', value)
  for (const query of ['.bar', '.pitch', '.hud']) $(query).inert = value
  for (const id of [...down]) youRelease(id, performance.now())
  sync()
  if (value) {
    store.set('best', best)
    const now = clamp((me.x / map.length) * 100, 0, 100), bar = $('.best-bar')
    bar.style.setProperty('--most', best / 100); bar.style.setProperty('--now', now / 100)
    bar.title = `Your best run: ${Math.floor(best)}%`
    draw()
    if (isReady) { Art.letter($('#now'), `${Math.floor(now)}%`); letterButtons() }
  }
  ;(value ? $('.paused-box') : canvas).focus({ preventScroll: true })
}
$('#resume').addEventListener('click', () => setStopped(false))
$('#toMenu').addEventListener('click', () => { setStopped(false); setMenu(true) })
$('#again').addEventListener('click', () => { respawn(map.parts[0]); lastPlayed = clock; setStopped(false) })
// tab stays inside while it is open
$('#paused').addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return
  const all = [...event.currentTarget.querySelectorAll('button')], index = all.indexOf(document.activeElement)
  event.preventDefault(); all[(index + (event.shiftKey ? -1 : 1) + all.length) % all.length].focus()
})

// ---- the panel, once in the page and once over the level
ui.isMenu = false
function setPower() { cfg.enabled = !cfg.enabled; note(cfg.enabled ? 'assist on' : 'assist off'); say(cfg.enabled ? 'AltFlow is on.' : 'AltFlow is off. Watch the same clicks now.'); changed() }
function setMenu(value) {
  if (value === ui.isMenu) return
  ui.isMenu = value
  hero.classList.toggle('has-menu', value)
  $('#open').setAttribute('aria-expanded', String(value))
  if (value && scrollY > innerHeight * 0.3) scrollTo({ top: 0, behavior: calm ? 'instant' : 'smooth' })
  fitMenu(); panels[1].draw(); snowfall()
  ;(value ? panels[1].root : canvas).focus({ preventScroll: true })
  if (!running) draw()
}
// as big as the space above the ground allows
function fitMenu() {
  const box = $('#menu').style, floor = floorY()
  if (isShort() || isSmall()) {
    // on a phone the panel scrolls inside
    const top = isShort() ? 8 : 68, zoom = isShort() ? 0.72 : 1
    box.setProperty('--zoom', zoom); box.setProperty('--room', `${(H - top - 20) / zoom}px`)
    box.top = `${top}px`
    return
  }
  const bar = W < 1240 ? 124 : 90, zoom = clamp(Math.min(2 * (floor - H / 2), H - 2 * bar) / 650, 0.62, 1)
  box.setProperty('--zoom', zoom)
  box.top = `${Math.max(bar, (H - 650 * zoom) / 2)}px`
}
function closeDesk() {
  const again = el('button', { class: 'go', type: 'button', onclick: () => { shut.remove(); panels[0].root.hidden = false; panels[0].draw(); panels[0].root.focus({ preventScroll: true }) } }, el('span', {}, 'Open it again'))
  const shut = el('div', { class: 'shut' }, el('p', {}, 'The panel is closed and the game goes on.'), again)
  panels[0].root.hidden = true; $('#desk').append(shut); if (isReady) letterButtons(); again.focus({ preventScroll: true })
}
const shared = { view: () => flight.assist.view(clock), isReady: () => isReady, onPower: setPower }
panels = [
  createPanel($('#desk'), { ...shared, onClose: closeDesk }),
  createPanel($('#menu'), { ...shared, onClose: () => setMenu(false) }),
]
$('#open').addEventListener('click', () => setMenu(!ui.isMenu))
// after a mouse click the keys go back to the level
$('#menu').addEventListener('click', (event) => { if (event.detail && ui.isMenu) panels[1].root.focus({ preventScroll: true }) })
let isSnowing = false
function snowfall(now) {
  if (now === undefined) { if (!isSnowing) { isSnowing = true; requestAnimationFrame(snowfall) } return }
  if (isDeskInView) panels[0].drawSnow(now)
  if (ui.isMenu) panels[1].drawSnow(now)
  isSnowing = themeNow().snow && (isDeskInView || ui.isMenu)
  if (isSnowing) requestAnimationFrame(snowfall)
}

// ---- colours. the chosen Afterflow theme dresses the panel and the page
let painted = '', paintedTheme = ''
function paint() {
  const theme = themeNow(), vars = themeVars(theme)
  root.classList.toggle('no-anim', !ui.animations)
  const key = `${theme.name}:${ui.animations ? 'on' : 'off'}`
  if (paintedTheme !== key) {
    paintedTheme = key
    const style = root.style
    for (const [name, value] of Object.entries(vars)) style.setProperty(`--${name}`, value)
  }
  if (!isReady || painted === look().p) return
  painted = look().p
  const level = Art.levelColor(look().level), style = root.style
  sky = Art.css(level.map((v) => v * 1.12)); dirt = Art.css(level.map((v) => v * 0.95)); under = getComputedStyle(document.body).backgroundColor
  style.setProperty('--level', Art.css(level)); style.setProperty('--dirt', dirt)
  style.setProperty('--button', `url(${Art.button(look().p)})`)
  style.setProperty('--alert', `url(${Art.sign(look().level)})`); style.setProperty('--sign', Art.css(Art.signColor(look().level)))
}
const labs = createLabs({ colors: () => ({ sky, dirt, under }), isReady: () => isReady })
let wasOpen = isOpenSky()
onChange((from) => {
  if (isOpenSky() !== wasOpen) { wasOpen = isOpenSky(); map = makeLevel(wasOpen); part = partAt(map, me.x) }
  paint()
  for (const panel of panels) if (panel !== from) panel.draw()
  labs.draw(); words(); snowfall()
  if (!running) draw()
})
addEventListener('resize', () => { resize(); labs.draw(); fitMenu(); panels.forEach((panel) => panel.place()); if (isReady) letterButtons() })

resize(); fitMenu(); changed()
Art.ready.then(() => { isReady = true; letterButtons(); changed(); sync(); draw() })
document.fonts?.ready.then(() => { labs.draw(); panels.forEach((panel) => panel.place()) })

// ---- links to a part of this page scroll there and leave the address as it is
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href^="#"]')
  if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const target = document.getElementById(link.hash.slice(1))
  if (!target) return
  event.preventDefault()
  if (target.id === 'top') scrollTo({ top: 0 }); else target.scrollIntoView()
  // the keyboard and screen readers go on from there too
  target.tabIndex = -1; target.style.outline = 'none'; target.focus({ preventScroll: true })
})

// ---- newest version: the links always point at the latest release, this adds its number
if (ui.updates) fetch('https://api.github.com/repos/WooHoooh/alt-flow/releases/latest').then(async (reply) => {
  if (!reply.ok) return
  const release = await reply.json()
  for (const link of document.querySelectorAll('a[data-file]')) {
    const file = release.assets?.find((asset) => asset.name === link.dataset.file)
    if (file) link.href = file.browser_download_url
  }
  ui.version = `v${release.tag_name.replace(/^v/, '')}`
  document.querySelectorAll('[data-version]').forEach((node) => { const text = `${node.dataset.version} ${ui.version}`; if (isReady) Art.letter(node, text); else node.textContent = text })
  panels.forEach((panel) => panel.draw())
}).catch(() => {})

// ---- install steps, one system at a time. without this script all four are on the page
const systems = [...$('#systems').children]
function pickSystem(tab, isFocused) {
  for (const other of systems) {
    const isPicked = other === tab
    other.setAttribute('aria-selected', isPicked); other.tabIndex = isPicked ? 0 : -1
    $(`#on-${other.dataset.system}`).hidden = !isPicked
  }
  if (isFocused) tab.focus()
}
$('#install').classList.add('has-systems'); $('#systems').hidden = false
systems.forEach((tab, i) => {
  tab.addEventListener('click', () => pickSystem(tab))
  tab.addEventListener('keydown', (event) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: -1 }[event.key]
    if (next === undefined) return
    event.preventDefault(); pickSystem(systems.at(next % systems.length), true)
  })
})
// an iPad says it is a Mac, but no Mac has a touch screen
const agent = navigator.userAgent, isApple = /Mac/.test(agent)
const mine = /Android/.test(agent) ? 'android' : /iPhone|iPad|iPod/.test(agent) || (isApple && navigator.maxTouchPoints > 1) ? 'ios' : isApple ? 'mac' : 'windows'
pickSystem(systems.find((tab) => tab.dataset.system === mine))
