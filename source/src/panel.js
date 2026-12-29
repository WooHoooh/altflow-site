// The panel of the mod, rebuilt from src/panel.cpp: the same pages, words, limits and steps.
import { MODES } from './assist.js'
import { Art } from './art.js'
import { calm, cfg, changed, clearLog, clamp, el, flakes, isDefault, log, logged, look, resetAll, store, THEMES, ui } from './app.js'

const NAMES = { cube: 'Cube', ship: 'Ship', ball: 'Ball', ufo: 'UFO', wave: 'Wave', robot: 'Robot', spider: 'Spider', swing: 'Swing' }
const LEVEL = 'AltFlow Demo'

// ---- the sidebar icons, the shapes of src/side_icons.hpp
const FLAKE = [0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M-7 0H7M4.2 0 5.7-1.9M4.2 0 5.7 1.9M-4.2 0-5.7-1.9M-4.2 0-5.7 1.9"/></g>`).join('')
const ICONS = {
  live: '<path d="M-6.6-5.2-2 0-6.6 5.2M.8 5.2H6.6"/>',
  speed: '<circle cy=".9" r="5.1"/><path d="M-2.2-6.2H2.2M0-4.2V-6.2M0 .9 2.5-1.4"/>',
  modes: '<path d="M-7-4.5H-4.4M.8-4.5H7M-7 0H-.4M4.8 0H7M-7 4.5H-3.2M2 4.5H7"/><path stroke-width="2.5" d="M-1.8-5.9V-3.1M2.2-1.4V1.4M-.6 3.1V5.9"/>',
  wave: '<path d="M-6.2 5.6-2 .8 1 3.9 6.2-5.6M2.8-5.6H6.2V-2.2"/>',
  saved: '<path d="M-5.2 6.6V-4.5Q-5.2-6.4-3.3-6.4H3.3Q5.2-6.4 5.2-4.5V6.6L0 1.4Z"/>',
  stats: '<path d="M-6.4 5.2H6.4"/><g fill="currentColor" stroke="none"><rect x="-5.7" y="-.7" width="3.2" height="6" rx="1.2"/><rect x="-1.6" y="-3.9" width="3.2" height="9.2" rx="1.2"/><rect x="2.5" y="-6.2" width="3.2" height="11.5" rx="1.2"/></g>',
  winter: FLAKE,
}
function svg(box, inside, props = {}) {
  const holder = document.createElement('template')
  holder.innerHTML = `<svg viewBox="${box}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`
  const node = holder.content.firstElementChild
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value)
  return node
}
const icon = (name) => svg('-8.8 -8.8 17.6 17.6', ICONS[name], { class: 'ico' })

// a tiny picture of the wave's trail, tilted as far as the angle says
export function trailPicture(dir, angle) {
  const hold = clamp(0.5 + 0.5 * dir * Math.tan((angle * Math.PI) / 180), 0.15, 0.85), step = 24, points = [[0, 0]]
  let x = 0, y = 0
  for (let i = 0; i < 3; i++) {
    x += step * hold; y -= step * hold; points.push([x, y])
    x += step * (1 - hold); y += step * (1 - hold); points.push([x, y])
  }
  const ys = points.map((p) => p[1]), low = Math.min(...ys), high = Math.max(...ys), fit = Math.min(1, 28 / Math.max(1, high - low))
  const at = ([px, py]) => `${((px - x / 2) * fit).toFixed(1)} ${((py - (low + high) / 2) * fit).toFixed(1)}`
  const end = at(points.at(-1)).split(' ')
  return svg('-40 -18 80 36', `<path stroke-width="1.8" d="M${points.map(at).join('L')}"/><circle cx="${end[0]}" cy="${end[1]}" r="2.3" fill="currentColor" stroke="none"/>`, { class: 'trail' })
}

// the picture of a game mode in your colours
export function modePicture(mode, isReady) {
  if (!isReady) return el('i', { class: 'mode' })
  const from = Art.player(mode, '#ffffff', look().p), canvas = el('canvas', { class: 'mode', 'aria-hidden': 'true', width: from.width, height: from.height })
  canvas.getContext('2d').drawImage(from, 0, 0)
  return canvas
}

// lights on a string, with a star in the middle, over the top edge of the card
function garland() {
  const bulbs = Array.from({ length: 13 }, (_, i) => {
    const x = 40 + i * 60, sag = 13 + 5 * Math.sin(i * 1.05), color = i === 6 ? '#d9b66c' : ['#ffd98a', '#f7f4ea', '#ffd98a', '#e2574c'][i % 4]
    return `<circle class="bulb" style="--i:${i}" cx="${x}" cy="${sag + 5}" r="4" fill="${color}" stroke="none"/>`
  }).join('')
  return svg('0 0 800 40', `<path stroke="#2f7d55" stroke-width="2.4" d="M8 6${Array.from({ length: 13 }, (_, i) => `Q${10 + i * 60} 22 ${40 + i * 60} ${13 + 5 * Math.sin(i * 1.05)}`).join('')}Q790 22 792 6"/>${bulbs}<path fill="#ffe9b8" stroke="none" d="m400 2 3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>`, { class: 'garland', preserveAspectRatio: 'none' })
}
const holly = () => svg('0 0 40 30', '<path fill="#2f7d55" stroke="#1d5539" stroke-width="1" d="M19 17C14 8 7 6 2 8c3 3 2 5 1 8 6 0 10 1 16 1ZM21 17c5-9 12-11 17-9-3 3-2 5-1 8-6 0-10 1-16 1Z"/><g fill="#b63c33" stroke="none"><circle cx="17" cy="20" r="3.6"/><circle cx="23" cy="20" r="3.6"/><circle cx="20" cy="15.500" r="3.6"/></g>', { class: 'holly' })

// ---- the parts every page is made of
const pill = (text, onclick, props = {}) => el('button', { class: 'cell pill', type: 'button', onclick, ...props }, text)
const head = (text, ...more) => el('div', { class: 'af-top' }, el('strong', {}, text), ...more)
const toggleRow = (name, isOn, flip) => el('button', { class: 'cell row', type: 'button', role: 'switch', 'aria-checked': String(isOn), onclick: () => { flip(); changed() } }, el('span', {}, name), el('span', { class: 'switch', 'aria-hidden': 'true' }))
const choose = (list, now, pick, label) => el('div', { class: 'cell seg', role: 'group', 'aria-label': label }, ...list.map(([key, name]) => el('button', { type: 'button', 'aria-pressed': String(key === now), onclick: () => { pick(key); changed() } }, name)))

export function createPanel(host, { view, onClose, isReady, onPower }) {
  let page = -1, theme = '', shownLog = -1, armed = null, armTimer = 0, toastTimer = 0, says = {}
  const self = {}

  function stepper(name, of, key, min, max, step = 1, { suffix = '', isOff = false } = {}) {
    const out = el('output', {}, `${of[key]}${suffix}`)
    const range = el('input', { type: 'range', min, max, step, value: of[key], disabled: isOff, 'aria-label': name, style: { '--v': `${((of[key] - min) / (max - min)) * 100}%` },
      // dragging updates this row on its own, the page is drawn again when the finger lets go
      oninput: () => { of[key] = +range.value; out.textContent = `${of[key]}${suffix}`; range.style.setProperty('--v', `${((of[key] - min) / (max - min)) * 100}%`); changed(self) },
      onchange: () => changed() })
    const by = (dir) => el('button', { type: 'button', 'aria-label': `${name} ${dir < 0 ? 'down' : 'up'}`, disabled: isOff || (dir < 0 ? of[key] <= min : of[key] >= max), onclick: () => { of[key] = clamp(of[key] + dir * step, min, max); changed() } }, dir < 0 ? '−' : '+')
    return el('div', { class: `cell row step${isOff ? ' off' : ''}` }, el('span', {}, name), el('div', { class: 'cap' }, by(-1), out, by(1), range))
  }
  // Delete and Reset want a second tap, like in the mod
  function twice(key, text, hint, act, props = {}) {
    const isArmed = armed === key
    return pill(isArmed ? 'Sure?' : text, () => {
      clearTimeout(armTimer)
      if (isArmed) { armed = null; act(); changed(); return }
      armed = key; armTimer = setTimeout(() => { armed = null; draw() }, 2500)
      toast(hint); draw()
    }, { ...props, class: `cell pill${isArmed ? ' hot' : ''}` })
  }
  function toast(text) {
    clearTimeout(toastTimer)
    says.toast.textContent = text; says.toast.classList.add('on')
    toastTimer = setTimeout(() => says.toast.classList.remove('on'), 1800)
  }

  const PAGES = {
    live: ['Live', () => {
      says.count = el('strong'); says.state = el('span', { class: 'state' }); says.big = el('b'); says.caption = el('small'); says.one = el('span'); says.two = el('small')
      says.card = el('div', { class: 'cell status' }, says.state, says.big, says.caption, el('hr'), says.one, says.two)
      says.feed = el('div', { class: 'cell feed' })
      shownLog = -1
      return [el('div', { class: 'af-top' }, says.count, pill('Clear', () => { clearLog(); live() })),
        el('div', { class: 'two live' }, el('div', { class: 'stack' }, says.card, toggleRow('CPS on screen', ui.showCps, () => { ui.showCps = !ui.showCps })), says.feed)]
    }],
    speed: ['Speed', () => [head('Speed'),
      el('div', { class: 'two' },
        el('div', { class: 'stack' }, el('small', {}, 'Behavior'), stepper('Trigger CPS', cfg, 'trigger', 3, 30), stepper('Hold', cfg, 'hold', 10, 90, 5, { suffix: '%' }),
          toggleRow('Go straight', cfg.straight, () => { cfg.straight = !cfg.straight }), toggleRow('Quick start', cfg.quick, () => { cfg.quick = !cfg.quick }), toggleRow('Match my speed', cfg.match, () => { cfg.match = !cfg.match })),
        el('div', { class: 'stack' }, el('small', {}, 'CPS by mode'), ...[['Ship', 'ship'], ['Wave', 'wave'], ['UFO', 'ufo'], ['Swing', 'swing'], ['Other modes', 'other']].map(([name, key]) => stepper(name, cfg, key, 2, 60))))]],
    modes: ['Modes', () => [head('Modes'),
      el('div', { class: 'tiles' }, ...MODES.map((mode) => el('button', { class: 'cell tile', type: 'button', 'aria-pressed': String(cfg.on[mode]), onclick: () => { cfg.on[mode] = !cfg.on[mode]; changed() } }, modePicture(mode, isReady()), NAMES[mode])))]],
    wave: ['Wave', () => {
      const isTilted = !cfg.control && cfg.path !== 'level'
      return [head('Wave'), toggleRow('Controllable wave', cfg.control, () => { cfg.control = !cfg.control }),
        el('div', { class: 'tiles paths' }, ...[['level', 'Level', 0], ['up', 'Up', 1], ['down', 'Down', -1]].map(([key, name, dir]) => el('button', { class: 'cell tile', type: 'button', 'aria-pressed': String(!cfg.control && cfg.path === key), onclick: () => { cfg.path = key; cfg.control = false; changed() } }, trailPicture(dir, cfg.angle), name))),
        stepper('Angle (degrees)', cfg, 'angle', 5, 35, 5, { isOff: !isTilted })]
    }],
    saved: ['Saved', () => {
      const has = !isDefault()
      return [head(`Saved levels (${has ? 1 : 0})`, twice('clear', 'Clear all', 'Tap Clear all again to delete every saved level', () => { resetAll(); toast('All saved levels cleared') }, { disabled: !has })),
        has ? el('div', { class: 'cell row' }, el('span', {}, LEVEL), el('small', {}, `${cfg.trigger} CPS`), twice('delete', 'Delete', 'Tap Delete again to remove this saved level', () => { resetAll(); toast('Saved level deleted') }))
          : el('div', { class: 'empty' }, el('b', {}, 'No saved levels yet'), el('small', {}, 'Change a setting in a level and it saves here.'))]
    }],
    stats: ['Stats', () => {
      // live calibration readings, like the Stats page of the mod
      const make = (name, value, caption, ready, fill, { fromCenter = false, soft = false, mark = false } = {}) => {
        const out = el('b'), small = el('small'), bar = el('i'), gauge = el('span', { class: `gauge${soft ? ' soft' : ''}${mark ? ' mark' : ''}` }, bar)
        const card = el('div', { class: 'cell stat' }, el('span', { class: 'stat-name' }, name), out, small, gauge)
        return {
          card,
          show(c) {
            out.textContent = value(c); out.classList.toggle('is-off', !ready(c)); small.textContent = caption(c)
            const f = fill(c)
            if (fromCenter) { const v = clamp(f, -1, 1); gauge.style.setProperty('--l', `${Math.min(50, 50 + v * 50)}%`); gauge.style.setProperty('--w', `${Math.abs(v) * 50}%`) }
            else gauge.style.setProperty('--w', `${clamp(f, 0, 1) * 100}%`)
          },
        }
      }
      const signed = (v, digits) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`
      const items = [
        make('Tap interval', (c) => (c.timingReady ? `${c.meanIntervalMs.toFixed(1)} ms` : '--'), (c) => (c.timingReady ? `${c.taps} taps` : 'tap a few times'), (c) => c.timingReady, (c) => c.stability),
        make('Consistency', (c) => (c.timingReady ? `${(c.stability * 100).toFixed(0)}%` : '--'), (c) => (c.timingReady ? `jitter ${c.jitterMs.toFixed(1)} ms` : 'tap a few times'), (c) => c.timingReady, (c) => c.stability, { soft: true }),
        make('Hold time', (c) => (c.holdReady ? `${c.meanHoldMs.toFixed(0)} ms` : '--'), (c) => (c.holdReady ? 'average hold' : 'tap a few times'), (c) => c.holdReady, (c) => c.meanHoldMs / 250),
        make('Ship drift', (c) => (c.driftReady ? `${signed(c.shipDrift, 1)} px` : '--'), (c) => (c.driftReady ? '0 = target height' : 'not active now'), (c) => c.driftReady, (c) => c.shipDrift / 40, { fromCenter: true, soft: true }),
        make('Output CPS', (c) => (c.syncReady ? c.sentCps.toFixed(1) : '--'), (c) => (c.syncReady ? `target ${c.targetCps.toFixed(1)} CPS` : 'not active now'), (c) => c.syncReady, (c) => (c.targetCps > 0 ? c.sentCps / c.targetCps : 0)),
        make('Wave steer', (c) => (c.waveReady ? `${(c.waveHold * 100).toFixed(0)}%  ${signed(c.waveSlope, 2)}` : '--'), (c) => (c.waveReady ? 'hold share / slope' : 'not active now'), (c) => c.waveReady, (c) => (c.waveReady ? c.waveHold : 0), { soft: true, mark: true }),
        make('Hand-back', (c) => (c.handBackReady ? `${c.handBackMs.toFixed(0)} ms` : '--'), (c) => (c.handBackReady ? 'time to return control' : 'not active now'), (c) => c.handBackReady, (c) => c.handBackMs / 250),
      ]
      const c = view().calib
      items.forEach((item) => item.show(c))
      says.stats = items
      const tips = el('div', { class: 'cell stat tips' }, el('b', {}, 'About readings'), el('span', {}, 'Numbers update while you play.'), el('small', {}, 'A reading appears when there is enough data.'))
      return [head('Stats'), el('div', { class: 'stats' }, ...items.map((item) => item.card), tips)]
    }],
    winter: ['Winter', () => {
      const s = ui.snow, flip = (name, key) => toggleRow(name, s[key], () => { s[key] = !s[key] })
      return [head('Winter'),
        el('div', { class: 'two tight' }, flip('Snowfall', 'on'), flip('Snow motion', 'motion')),
        choose([['gentle', 'Gentle'], ['classic', 'Classic'], ['heavy', 'Heavy'], ['blizzard', 'Blizzard']], s.preset, (key) => { s.preset = key }, 'Snow'),
        el('div', { class: 'cell row' }, el('span', {}, 'Glass'), choose([['liquid', 'Liquid'], ['frosted', 'Frosted']], s.glass, (key) => { s.glass = key }, 'Glass')),
        el('div', { class: 'two tight' }, stepper('Density', s, 'density', 5, 100, 5), stepper('Opacity', s, 'opacity', 20, 100, 5), stepper('Fall speed', s, 'speed', 25, 200, 5), stepper('Flake size', s, 'size', 50, 160, 5), stepper('Wind', s, 'wind', 0, 100, 5),
          choose([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], s.quality, (key) => { s.quality = key }, 'Quality'), flip('Fairy lights', 'lights'), flip('Decorations', 'decor'))]
    }],
  }
  const KEYS = Object.keys(PAGES)
  const hints = {
    live: () => 'Saved for this level.', speed: () => 'Speeds are clicks per second.', modes: () => 'It only takes over in the modes you pick.',
    wave: () => (cfg.control ? 'You steer directly: hold longer to climb, shorter to fall.' : 'Level holds your height, Up and Down lean from it.'), saved: () => 'Saved levels stay on this device.', stats: () => 'Stats fill in as you tap. A reading appears when there is enough data.', winter: () => 'Saved with your settings, not per level.',
  }

  // ---- the frame stays, only what is inside changes
  const glide = el('span', { class: 'glide', 'aria-hidden': 'true' })
  const tabs = KEYS.map((key, i) => el('button', { class: 'tab', type: 'button', role: 'tab', onclick: () => { ui.page = i; armed = null; changed() } }, icon(key), PAGES[key][0]))
  const rail = el('div', { class: 'rail', role: 'tablist', 'aria-label': 'Panel pages', onkeydown: (event) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key], count = ui.theme === 'christmas' ? 7 : 6
    if (by) { event.preventDefault(); ui.page = (ui.page + by + count) % count; changed(); tabs[ui.page].focus() }
  } }, glide, ...tabs)
  const body = el('div', { class: 'af-body', role: 'tabpanel' }), foot = el('div', { class: 'af-foot' }), snow = el('canvas', { class: 'flakes', 'aria-hidden': 'true' })
  const looks = el('div', { class: 'looks' }), power = el('button', { class: 'cell power', type: 'button', onclick: onPower })
  const ver = el('span', { class: 'af-ver' })
  says.toast = el('p', { class: 'toast', role: 'status' })
  const root = el('div', { class: 'af', role: 'group', tabindex: -1, 'aria-label': 'AltFlow panel' },
    el('span', { class: 'skin', 'aria-hidden': 'true' }), snow, garland(), holly(),
    el('span', { class: 'af-logo' }, el('img', { src: '/altflow-mark-96.webp', alt: '', width: 44, height: 44 })),
    el('div', { class: 'af-head' }, el('span', { class: 'af-title' }, 'Alt Flow'), ver, power, el('button', { class: 'af-x', type: 'button', 'aria-label': 'Close the panel', onclick: onClose }, svg('-8 -8 16 16', '<path d="M-4-4 4 4M4-4-4 4"/>'))),
    rail, body, looks, foot, says.toast)
  host.append(root)

  function draw() {
    const all = () => [...root.querySelectorAll('button, input')], at = all().indexOf(document.activeElement)
    const isNew = page !== ui.page
    page = ui.page; theme = ui.theme
    root.dataset.theme = theme
    root.dataset.glass = theme === 'christmas' ? ui.snow.glass : theme
    root.classList.toggle('has-lights', theme === 'christmas' && ui.snow.lights)
    root.classList.toggle('has-decor', theme === 'christmas' && ui.snow.decor)
    root.classList.toggle('calm', !ui.snow.motion)
    ver.textContent = ui.version
    power.textContent = cfg.enabled ? 'On' : 'Off'
    power.setAttribute('aria-pressed', String(cfg.enabled)); power.setAttribute('aria-label', `AltFlow is ${cfg.enabled ? 'on' : 'off'}`)
    tabs[6].hidden = theme !== 'christmas'
    rail.style.setProperty('--count', theme === 'christmas' ? 7 : 6)
    tabs.forEach((tab, i) => { tab.setAttribute('aria-selected', String(i === page)); tab.tabIndex = i === page ? 0 : -1 })
    const key = KEYS[page]
    body.replaceChildren(...PAGES[key][1]())
    body.className = `af-body is-${key}`
    if (isNew) body.scrollTop = 0
    looks.replaceChildren(el('span', {}, 'Theme'), ...THEMES.map((name) => pill(name[0].toUpperCase() + name.slice(1), () => {
      ui.theme = name; store.set('look', name)
      if (name !== 'christmas' && ui.page === 6) ui.page = 0
      changed()
    }, { 'aria-pressed': String(name === theme) })))
    foot.replaceChildren(el('span', { class: 'hint' }, hints[key]()),
      ...(key === 'live' ? [pill('Save', () => toast('Level profile saved')), twice('reset', 'Reset level', 'Tap Reset level again to use the default', () => { resetAll(); toast('Level reset to default') })] : []),
      ...(key === 'speed' ? [pill('Recommended', () => { const { control, path, angle, enabled } = cfg; resetAll(); Object.assign(cfg, { control, path, angle, enabled }); changed(); toast('Recommended settings applied') })] : []),
      pill('All settings', () => toast('In the game this opens the Geode settings')))
    place(); live()
    if (at >= 0) all()[at]?.focus({ preventScroll: true })
  }
  function place() { const tab = tabs[page]; if (tab) glide.style.translate = `${tab.offsetLeft}px ${tab.offsetTop}px` }

  const say = (node, text) => { if (node.textContent !== text) node.textContent = text }
  // the numbers of the Live page and the Stats page, ten times a second
  function live() {
    if (KEYS[page] === 'stats') {
      if (says.stats) { const c = view().calib; says.stats.forEach((item) => item.show(c)) }
      return
    }
    if (KEYS[page] !== 'live') return
    const v = view(), name = NAMES[v.mode]
    says.card.dataset.state = !cfg.enabled ? 'off' : v.active ? 'on' : 'watch'
    say(says.state, !cfg.enabled ? 'Off' : v.active ? 'Spamming' : 'Watching')
    say(says.big, (v.active ? v.cps : v.yours).toFixed(0))
    say(says.caption, v.active ? 'Assist CPS' : 'Your CPS')
    const [one, two] = !cfg.enabled ? ['Assist is off', 'Tap On in the corner'] : v.active ? [name, v.dir > 0 ? 'Climbing' : v.dir < 0 ? 'Falling' : v.isLevel ? 'Flying straight' : 'Steady rhythm']
      : !v.isModeOn ? [`${name} is off`, 'Turn it on in Modes'] : [`Spam ${cfg.trigger}+ CPS`, 'to hand it over']
    say(says.one, one); say(says.two, two)
    if (shownLog === logged) return
    shownLog = logged
    say(says.count, `Live / ${log.length}`)
    says.feed.replaceChildren(...(log.length ? log.slice(-6).reverse().map((line) => {
      const [first, ...more] = line.split(' - ')
      return el('p', {}, first[0].toUpperCase() + first.slice(1), more.length ? el('small', {}, more.join(' - ')) : null)
    }) : [el('div', { class: 'empty' }, el('span', {}, 'Nothing yet'), el('small', {}, 'Spam a ship section to see it work.'))]))
  }
  let snowed = 0, last = 0
  function drawSnow(now) {
    const c = snow.getContext('2d'), dt = Math.min(0.05, (now - last) / 1000); last = now
    if (ui.theme !== 'christmas') { if (snow.width > 1) snow.width = snow.height = 1; return }
    const ratio = Math.min(devicePixelRatio || 1, 2), w = snow.clientWidth, h = snow.clientHeight, f = flakes()
    if (snow.width !== Math.round(w * ratio) || snow.height !== Math.round(h * ratio)) { snow.width = Math.round(w * ratio); snow.height = Math.round(h * ratio) }
    if (ui.snow.motion && !calm) snowed += dt * f.fall
    c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, w, h)
    Art.snow(c, w, h, f.count, snowed, 0, f.look)
  }
  return Object.assign(self, { root, draw, live, place, drawSnow, toast })
}
