// The drawings below the level. Each one runs the same physics and the same AltFlow, start to end.
import { defaults } from './assist.js'
import { Art } from './art.js'
import { TICK, start } from './physics.js'
import { Flight, Hand, random } from './flight.js'
import { modePicture, trailPicture } from './panel.js'
import { $, cfg, changed, clamp, el, look } from './app.js'

export const BAD = '#ff8095', GOOD = '#5aff8c'
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']

// flies one player to the end of the drawing. clicks are kept by the place they happened at
function fly({ cfg: own, body, things = [], top = Infinity, length, hand, from = 0, floor = -Infinity }) {
  const you = [], game = [], path = [], f = new Flight(own, body, { onGame: (down, isSync) => mark(game, down, isSync) })
  let took = null, clicks = 0
  function mark(list, down, isSync) {
    if (list.at(-1)?.to === null) list.at(-1).to = body.x
    if (down) list.push({ from: body.x, to: null, isSync })
  }
  for (let t = 0; body.x < length && !body.dead && t < 30; t += TICK) {
    hand.run(t, body.x >= from, () => { clicks++; mark(you, true); f.press(t) }, () => { mark(you, false); f.release(t) })
    f.tick(t, things, top)
    if (f.assist.active) took ??= { x: body.x, click: clicks }
    path.push([body.x, body.y, f.assist.active])
    if (body.y < floor) break
  }
  for (const list of [you, game]) if (list.at(-1)?.to === null) list.at(-1).to = body.x
  return { you, game, path, took, body, clicks: f.assist.clicks }
}

export function sized(canvas) {
  const c = canvas.getContext('2d'), ratio = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio) }
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  return { c, w, h }
}
// a path that is white while the clicks are yours and green while they are AltFlow's
export function drawPath(c, path, X, Y, width) {
  c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round'; c.setLineDash([])
  for (let i = 0; i < path.length - 1;) {
    const isSync = path[i][2]
    c.beginPath(); c.moveTo(X(path[i][0]), Y(path[i][1] + 0.5))
    do { i++; c.lineTo(X(path[i][0]), Y(path[i][1] + 0.5)) } while (i < path.length - 1 && path[i][2] === isSync)
    c.strokeStyle = isSync ? GOOD : '#fff'; c.stroke()
  }
}
export function drawAlone(c, path, X, Y, width) {
  c.strokeStyle = BAD; c.lineWidth = width; c.setLineDash([9, 7]); c.lineCap = 'butt'; c.lineJoin = 'round'; c.beginPath()
  path.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Y(y + 0.5)))
  c.stroke(); c.setLineDash([])
}
export function cross(c, x, y, size, color = BAD) {
  c.strokeStyle = color; c.lineWidth = size * 0.42; c.lineCap = 'round'; c.setLineDash([])
  c.beginPath(); c.moveTo(x - size, y - size); c.lineTo(x + size, y + size); c.moveTo(x + size, y - size); c.lineTo(x - size, y + size); c.stroke()
}
// one lane of clicks: a line with a block for as long as the button is down
export function drawLane(c, clicks, X, left, right, y, tall) {
  c.fillStyle = 'rgb(255 255 255 / .3)'; c.fillRect(left, y + tall - 1, right - left, 1)
  for (const { from, to, isSync } of clicks) {
    const a = Math.max(left, X(from)), b = Math.min(right, X(to))
    if (b < left || a > right) continue
    c.fillStyle = isSync ? GOOD : '#fff'
    c.beginPath(); c.roundRect(a, y, Math.max(2, b - a), tall, Math.min(3, (b - a) / 2)); c.fill()
  }
}

export function createLabs({ colors, isReady }) {
  // ---- the same clicks twice
  const lab = $('#lab'), cps = $('#labCps'), uneven = $('#labUneven')
  function drawLab() {
    if (!isReady() || !lab.clientWidth) return
    const { c, w, h } = sized(lab), { sky, dirt, under } = colors(), isNarrow = w < 768, low = isNarrow ? 104 : 124, ground = h - low
    const u = Math.min(ground / 6.6, w / (isNarrow ? 13 : 24)), lead = isNarrow ? 4 : 6, wide = w / u, left = isNarrow ? 0 : Math.max(0, (w - 1152) / 2 / u - 1)
    const X = (x) => x * u, Y = (y) => ground - y * u, road = Math.ceil(left + lead), count = Math.ceil(wide) - road + 1
    const things = [{ x: 0, y: 0, w: road, h: 1 }]
    for (let i = 0; i < count; i++) things.push({ x: road + i, y: 0 }, { x: road + i, y: 3, hang: true })
    things.push({ x: road, y: 4, w: count, h: 1, hang: true })
    const run = (isOn) => fly({ cfg: { ...defaults(), enabled: isOn }, body: Object.assign(start(left + 0.6, 1.7, 'wave'), { ground: false }), things, top: 5, length: wide - 0.8, from: 0,
      hand: new Hand(random(isNarrow ? 18 : 96), +cps.value, uneven.value / 100) })
    const alone = run(false), both = run(true), isHelping = !!both.took
    Art.sky(c, w, ground, u, 9, sky); Art.things(c, things, u, X, Y); Art.ground(c, w, h, ground, u, 1, dirt, under)
    drawAlone(c, alone.path, X, Y, 3)
    if (alone.body.dead) cross(c, X(alone.body.x), Y(alone.body.y + 0.5), u * 0.17)
    if (isHelping) drawPath(c, both.path, X, Y, 4)
    const last = (isHelping ? both : alone).body
    if (!last.dead) Art.icon(c, 'wave', X(last.x), Y(last.y + 0.5), u, last.turn, ...look().player)
    // both lanes sit in the ground, right below the place each click happened at
    const side = isNarrow ? 62 : Math.max(78, X(left) + 24), tall = isNarrow ? 26 : 32, gap = isNarrow ? 12 : 16, first = ground + (low - tall * 2 - gap) / 2
    c.fillStyle = '#fff'; c.font = '600 15px Manrope, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'
    const text = isNarrow ? 14 : side - 62
    c.fillText('You', text, first + tall / 2); c.fillText('Game', text, first + tall * 1.5 + gap)
    drawLane(c, both.you, X, side, w, first, tall); drawLane(c, both.game, X, side, w, first + tall + gap, tall)

    const n = +cps.value, mess = +uneven.value
    $('#labCpsOut').textContent = n
    $('#labUnevenOut').textContent = mess === 0 ? 'perfectly even' : mess < 30 ? 'nearly even' : mess < 70 ? 'a bit uneven' : 'all over the place'
    cps.style.setProperty('--v', `${((n - 4) / 12) * 100}%`); uneven.style.setProperty('--v', `${mess}%`)
    const far = Math.max(0, Math.round(alone.body.x - road)), fate = alone.body.dead ? (far ? `On your own you crash ${far} ${far === 1 ? 'block' : 'blocks'} into the spikes.` : 'On your own you crash right away.') : 'On your own you make it this time.'
    $('#verdict').textContent = !isHelping ? `${fate} ${n < 8 ? `${n} clicks a second is below the trigger of 8, so AltFlow leaves them alone.` : 'AltFlow never saw three fast clicks in a row here.'}`
      : `${fate} With AltFlow your ${ORDER[both.took.click - 1] || 'last'} click starts it, and ${defaults().wave} even clicks a second ${both.body.dead ? 'still hit a spike, because it began too close to one.' : 'fly straight through.'}`
  }
  for (const input of [cps, uneven]) input.addEventListener('input', drawLab)

  // ---- one row for every speed, with the trail it makes
  const ROWS = [['wave', 'Wave', 'wave'], ['ship', 'Ship', 'ship'], ['swing', 'Swing', 'swing'], ['other', 'Other modes', 'cube']]
  const rows = ROWS.map(([key, name, mode]) => {
    const canvas = el('canvas', { 'aria-hidden': 'true' }), out = el('output'), art = el('span', { class: 'sp-art', 'aria-hidden': 'true' })
    const input = el('input', { type: 'range', min: 2, max: 60, 'aria-label': `${name}, clicks per second`, oninput: () => { cfg[key] = +input.value; changed() } })
    $('#speedList').append(el('div', { class: 'sp' }, art, el('b', {}, name, key === 'other' ? el('small', {}, 'Off by default') : null), canvas, input, out))
    return { key, mode, canvas, out, art, input }
  })
  function drawRow({ key, mode, canvas, out, input }) {
    const n = cfg[key]
    input.value = n; input.style.setProperty('--v', `${((n - 2) / 58) * 100}%`); out.textContent = `${n} cps`
    if (!isReady() || !canvas.clientWidth) return
    const { c, w, h } = sized(canvas), isCube = mode === 'cube', own = { ...defaults(), [key]: n }, tall = isCube ? 3.3 : 2.9
    own.on.cube = true
    const u = Math.min(h / tall, w / 9), run = w / u + 14, base = isCube ? 0 : 40, body = start(0, base, mode)
    body.ground = isCube
    const { path } = fly({ cfg: own, body, length: run, hand: new Hand(random(9), 11, 0) })
    // what counts is how it flies once it has settled, so the start is left out
    const seen = path.filter(([x]) => x > run - w / u + 0.8), ys = seen.map((p) => p[1]), middle = isCube ? 1.15 : (Math.min(...ys) + Math.max(...ys)) / 2 + 0.5
    const X = (x) => (x - run) * u + w - u * 0.7, Y = (y) => h / 2 - (y - middle) * u, end = path.at(-1)
    c.clearRect(0, 0, w, h); c.save()
    drawPath(c, seen, X, Y, mode === 'wave' ? 3 : 2.5)
    c.globalCompositeOperation = 'destination-in'
    const fade = c.createLinearGradient(0, 0, w * 0.18, 0); fade.addColorStop(0, 'rgb(0 0 0 / 0)'); fade.addColorStop(1, '#000')
    c.fillStyle = fade; c.fillRect(0, 0, w, h); c.restore()
    Art.icon(c, mode, X(end[0]), Y(end[1] + 0.5), u * 0.9, body.turn, '#ffffff', look().p, 1, mode === 'swing' ? body.up : 1)
  }
  function drawRows() { for (const row of rows) { if (isReady()) row.art.replaceChildren(modePicture(row.mode, true)); drawRow(row) } }

  // ---- where the wave goes
  const skyLab = $('#waveSky'), tilt = $('#tilt'), PATHS = [['level', 'Level', 0], ['up', 'Up', 1], ['down', 'Down', -1], ['steer', 'I steer', null]]
  let hold = 62
  const picked = () => (cfg.control ? 'steer' : cfg.path)
  function drawPicks() {
    const had = $('#paths').contains(document.activeElement)
    $('#paths').replaceChildren(...PATHS.map(([key, name, dir]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(key === picked()), tabindex: key === picked() ? 0 : -1, onclick: () => pick(key) },
      trailPicture(dir ?? clamp((hold - 50) / 18, -1, 1), dir === null ? 20 : cfg.angle), name)))
    if (had) $('#paths [aria-checked=true]').focus()
  }
  function pick(key) { cfg.control = key === 'steer'; if (!cfg.control) cfg.path = key; changed() }
  $('#paths').addEventListener('keydown', (event) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (by) { event.preventDefault(); pick(PATHS[(PATHS.findIndex(([key]) => key === picked()) + by + 4) % 4][0]) }
  })
  tilt.addEventListener('input', () => { if (cfg.control) { hold = +tilt.value; drawWave(); drawPicks() } else { cfg.angle = +tilt.value; changed() } })
  function drawWave() {
    const key = picked(), isSteer = key === 'steer', isLevel = key === 'level'
    $('#tiltKnob').hidden = isLevel
    Object.assign(tilt, isSteer ? { min: 10, max: 90, step: 1, value: hold } : { min: 5, max: 35, step: 5, value: cfg.angle })
    tilt.style.setProperty('--v', `${((tilt.value - tilt.min) / (tilt.max - tilt.min)) * 100}%`)
    $('#tiltName').replaceChildren(...(isSteer ? ['You hold each click for ', el('b', {}, `${hold}%`), ' of its time'] : ['Angle ', el('b', {}, `${cfg.angle}°`)]))
    if (!isReady() || !skyLab.clientWidth) return
    const { c, w, h } = sized(skyLab), { sky, dirt, under } = colors(), u = w < 768 ? 30 : 50, low = u * 1.3, ground = h - low, tall = ground / u, wide = w / u
    const X = (x) => x * u, Y = (y) => ground - y * u, lean = isSteer ? hold - 50 : key === 'up' ? 1 : key === 'down' ? -1 : 0
    const from = lean > 0 ? 0.4 : lean < 0 ? tall - 1.6 : tall / 2 - 0.5
    const own = { ...defaults(), wave: cfg.wave, trigger: 3, control: isSteer, path: isSteer ? 'level' : key, angle: cfg.angle }
    // a hand that holds every click for the same share of its time
    const steady = { t: 0, down: false, run(t, _, press, release) { const part = ((t * 11) % 1) * 100 < (isSteer ? hold : 50); if (part !== this.down) { this.down = part; part ? press() : release() } } }
    // it is already flying when it comes into the picture, far above any ground
    const body = start(-6, 200, 'wave'); body.ground = false
    const { path } = fly({ cfg: own, body, length: wide - 0.8, hand: steady })
    const enter = path.find(([x]) => x >= 0), shift = enter ? from - enter[1] : 0, seen = []
    // a rising path stops near the top of the sky; a falling path may start high and stops at the ground
    for (const [x, y, isSync] of path) if (x >= 0) {
      const at = y + shift
      if ((at > tall - 2.4 && lean >= 0) || at < 0) break
      seen.push([x, at, isSync])
    }
    const end = seen.at(-1), before = seen.at(-4) || end
    Art.sky(c, w, ground, u, 4, sky); Art.ground(c, w, h, ground, u, 3, dirt, under)
    drawPath(c, seen, X, Y, 5)
    if (end) Art.icon(c, 'wave', X(end[0]), Y(end[1] + 0.5), u, -Math.sign(end[1] - before[1] || 0) * Math.PI / 4, ...look().player)
    const share = Math.round((0.5 + 0.5 * Math.tan((cfg.angle * Math.PI) / 180)) * 100)
    $('#waveSays').textContent = isLevel ? `Every click is held for half of its time, ${cfg.wave} times a second. The wave stays where you started.`
      : isSteer ? `${hold === 50 ? 'Half and half flies level.' : `${hold > 50 ? 'Longer holds climb' : 'Shorter holds fall'}, ${Math.abs(hold - 50) > 25 ? 'and this is steep' : 'a little at a time'}.`} The clicks stay at ${cfg.wave} a second. Try it in the level with your own clicks.`
        : `AltFlow holds each click for ${key === 'up' ? share : 100 - share}% of its time, and the wave ${key === 'up' ? 'climbs' : 'falls'} at ${cfg.angle}°.`
  }

  return { draw() { drawLab(); drawRows(); drawPicks(); drawWave() } }
}
