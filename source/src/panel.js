// The panel of the mod, rebuilt from src/panel.cpp and Afterflow UI: six pages (Live, Speed,
// Modes, Saved, Stats, Settings), the same words, limits, steps and questions.
import { MODES, PRESET_KEYS, defaults } from './assist.js'
import { Art } from './art.js'
import {
  calm, cfg, changed, clearLog, clamp, el, flakes, isDefault, log, logged, look, resetAll, resetEverything,
  store, THEMES, themeNow, titleCase, ui,
} from './app.js'

const NAMES = { cube: 'Cube', ship: 'Ship', ball: 'Ball', ufo: 'UFO', wave: 'Wave', robot: 'Robot', spider: 'Spider', swing: 'Swing' }
const LEVEL = 'AltFlow Demo'

// ---- the sidebar icons, the shapes of Afterflow UI ----
const ICONS = {
  live: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  speed: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  modes: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  saved: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  stats: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
}
function svg(box, inside, props = {}) {
  const holder = document.createElement('template')
  holder.innerHTML = `<svg viewBox="${box}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`
  const node = holder.content.firstElementChild
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value)
  return node
}
const icon = (name) => svg('0 0 24 24', ICONS[name], { class: 'ico' })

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
const holly = () => svg('0 0 40 30', '<path fill="#2f7d55" stroke="#1d5539" stroke-width="1" d="M19 17C14 8 7 6 2 8c3 3 2 5 1 8 6 0 10 1 16 1ZM21 17c5-9 12-11 17-9-3 3-2 5-1 8-6 0-10 1-16 1Z"/><g fill="#b63c33" stroke="none"><circle cx="17" cy="20" r="3.6"/><circle cx="23" cy="20" r="3.6"/><circle cx="20" cy="15.5" r="3.6"/></g>', { class: 'holly' })

// ---- the parts every page is made of
const pill = (text, onclick, props = {}) => el('button', { class: 'cell pill', type: 'button', onclick, ...props }, text)
const head = (text, ...more) => el('div', { class: 'af-top' }, el('strong', {}, text), ...more)
const toggleRow = (name, isOn, flip) => el('button', { class: 'cell row', type: 'button', role: 'switch', 'aria-checked': String(isOn), onclick: () => { flip(); changed() } }, el('span', {}, name), el('span', { class: 'switch', 'aria-hidden': 'true' }))
const choose = (list, now, pick, label) => el('div', { class: 'cell seg', role: 'group', 'aria-label': label }, ...list.map(([key, name]) => el('button', { type: 'button', 'aria-pressed': String(key === now), onclick: () => { pick(key); changed() } }, name)))

const TOUR = [
  [0, 'Quick tour', "Spam fast enough and the assist takes over at a steady speed. Here's how it works."],
  [0, 'Live', "Your CPS while you play. It turns green and shows the assist's speed when it's on."],
  [1, 'Trigger CPS', 'Spam this fast or faster and it takes over. Stop and you get control back.'],
  [1, 'CPS by mode', 'How fast it clicks in each mode. Higher wave CPS makes a tighter zigzag.'],
  [2, 'Modes', 'Tap a gamemode to let the assist help there. Ship, wave, UFO and swing start on.'],
  [2, 'Wave path', 'Level keeps the wave flat. Up and Down tilt it, like climbing or falling wave spam.'],
  [0, "You're set", 'Open the panel in the game with F5 or the Alt Flow button in the pause menu, then spam a ship section.'],
]

export function createPanel(host, { view, onClose, isReady, onPower }) {
  let page = -1, theme = '', shownLog = -1, toastTimer = 0, says = {}, dialogBox = null, dialogReturn = null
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
  function toast(text) {
    clearTimeout(toastTimer)
    says.toast.textContent = text; says.toast.classList.add('on')
    toastTimer = setTimeout(() => says.toast.classList.remove('on'), 1800)
  }
  // a clear question before anything is deleted or reset (afui::Dialog in the mod)
  function closeDialog() {
    if (!dialogBox) return
    const back = dialogReturn
    dialogBox.remove(); dialogBox = null; dialogReturn = back
    if (back?.isConnected) back.focus({ preventScroll: true })
  }
  function openDialog(title, text, closeLabel, onCloseDialog, actionLabel, onAction, danger = false) {
    closeDialog()
    dialogReturn = document.activeElement
    const cancel = pill(closeLabel, () => { closeDialog(); onCloseDialog?.() })
    const act = actionLabel ? pill(actionLabel, () => { closeDialog(); onAction?.() }, { class: `cell pill${danger ? ' danger' : ' primary'}` }) : null
    const box = el('div', { class: 'ask-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
      el('b', {}, title), el('p', {}, text), el('div', { class: 'ask-buttons' }, cancel, act))
    dialogBox = el('div', { class: 'ask', onclick: (event) => { if (event.target === dialogBox) { closeDialog(); onCloseDialog?.() } },
      onkeydown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeDialog(); onCloseDialog?.() } } }, box)
    root.append(dialogBox)
    ;(act || cancel).focus({ preventScroll: true })
  }
  function ask(title, text, actionLabel, run) {
    openDialog(title, text, 'Cancel', null, actionLabel, () => { run(); changed() }, true)
  }
  function showTour(index) {
    const [at, title, text] = TOUR[index], last = index + 1 === TOUR.length
    if (ui.page !== at) { ui.page = at; changed() }
    openDialog(title, text, last ? 'Done' : 'Skip', null, last ? null : 'Next', last ? null : () => showTour(index + 1))
  }
  function applyRecommended() {
    const base = defaults()
    for (const key of PRESET_KEYS) cfg[key] = base[key]
    cfg.on = { ...base.on }
  }

  const PAGES = {
    live: ['Live', () => {
      says.state = el('span', { class: 'state' }); says.big = el('b'); says.caption = el('small'); says.one = el('span'); says.two = el('small')
      says.card = el('div', { class: 'cell status' }, says.state, says.big, says.caption, el('hr'), says.one, says.two)
      says.feed = el('div', { class: 'cell feed' })
      shownLog = -1
      return [toggleRow('Alt Flow', cfg.enabled, onPower),
        el('div', { class: 'two live' },
          el('div', { class: 'stack' }, says.card),
          el('div', { class: 'stack' }, el('div', { class: 'af-top' }, el('strong', {}, 'Activity'), pill('Clear', () => { clearLog(); live() })), says.feed))]
    }],
    speed: ['Speed', () => [head('Speed'),
      el('div', { class: 'two' },
        el('div', { class: 'stack' }, el('small', {}, 'Behavior'),
          stepper('Trigger CPS', cfg, 'trigger', 3, 30),
          stepper('Hold', cfg, 'hold', 10, 90, 5, { suffix: '%' }),
          toggleRow('Dodge walls', cfg.lookAhead, () => { cfg.lookAhead = !cfg.lookAhead }),
          toggleRow('Go straight', cfg.straight, () => { cfg.straight = !cfg.straight }),
          toggleRow('Quick start', cfg.quick, () => { cfg.quick = !cfg.quick }),
          toggleRow('Match my speed', cfg.match, () => { cfg.match = !cfg.match }),
          el('div', { class: 'cell row' }, el('span', {}, 'Hand-back'), choose([['quick', 'Quick'], ['original', 'Original']], cfg.handBack, (key) => { cfg.handBack = key }, 'Hand-back'))),
        el('div', { class: 'stack' }, el('small', {}, 'CPS by mode'),
          ...[['Ship', 'ship'], ['Wave', 'wave'], ['UFO', 'ufo'], ['Swing', 'swing'], ['Other modes', 'other']].map(([name, key]) => stepper(name, cfg, key, 2, 60)),
          el('div', { class: 'row-actions' }, pill('Recommended', () => { applyRecommended(); toast('Recommended settings applied') }))))]],
    modes: ['Modes', () => {
      const list = [head('Modes'), el('p', { class: 'hint-line' }, 'It only takes over in the modes you pick.'),
        el('div', { class: 'tiles' }, ...MODES.map((mode) => el('button', { class: 'cell tile', type: 'button', 'aria-pressed': String(cfg.on[mode]), onclick: () => { cfg.on[mode] = !cfg.on[mode]; changed() } }, modePicture(mode, isReady()), NAMES[mode]))),
        head('Wave'), toggleRow('Controllable wave', cfg.control, () => { cfg.control = !cfg.control })]
      if (cfg.control) list.push(el('p', { class: 'hint-line' }, 'You steer directly: hold longer to climb, shorter to fall.'))
      else {
        list.push(el('div', { class: 'cell row' }, el('span', {}, 'Wave path'), choose([['level', 'Level'], ['up', 'Up'], ['down', 'Down']], cfg.path, (key) => { cfg.path = key; cfg.control = false }, 'Wave path')))
        if (cfg.path !== 'level') list.push(stepper('Angle (degrees)', cfg, 'angle', 5, 35, 5))
      }
      return list
    }],
    saved: ['Saved', () => {
      const has = !isDefault()
      return [head('This level',
          pill('Save', () => toast('Level saved')),
          pill('Reset level', () => ask('Reset level', 'This level goes back to your default settings.', 'Reset level', () => { resetAll(); toast('Level reset to default') }), { class: 'cell pill danger' })),
        head(`Saved levels (${has ? 1 : 0})`,
          pill('Clear all', () => ask('Clear all', 'Every saved level is deleted. This cannot be undone.', 'Clear all', () => { resetAll(); toast('All saved levels cleared') }), { disabled: !has })),
        has ? el('div', { class: 'cell row' }, el('span', {}, LEVEL), el('small', {}, `${cfg.trigger} CPS`),
          pill('Delete', () => ask('Delete', LEVEL, 'Delete', () => { resetAll(); toast('Saved level deleted') }), { class: 'cell pill danger', 'aria-label': `Delete ${LEVEL}` }))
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
    settings: ['Settings', () => {
      const now = themeNow()
      return [head('Theme'),
        el('div', { class: 'themes', role: 'group', 'aria-label': 'Theme' }, ...THEMES.map((t) => el('button', {
          type: 'button', class: 'theme-dot', 'aria-pressed': String(t.name === ui.theme), 'aria-label': titleCase(t.name), title: titleCase(t.name),
          style: { '--a': t.primary, '--b': t.gradient ? t.secondary : t.primary },
          onclick: () => { ui.theme = t.name; store.set('look', t.name); changed() },
        }))),
        el('p', { class: 'theme-name' }, titleCase(now.name), now.snow ? ' · snow' : ''),
        head('Panel'),
        el('div', { class: 'two tight' },
          toggleRow('Animations', ui.animations, () => { ui.animations = !ui.animations; store.set('animations', ui.animations) }),
          toggleRow('CPS on screen', ui.showCps, () => { ui.showCps = !ui.showCps; store.set('showCps', ui.showCps) })),
        toggleRow('Check for updates', ui.updates, () => { ui.updates = !ui.updates; store.set('updates', ui.updates) }),
        head('Alt Flow', pill('Quick tour', () => showTour(0)), pill('All settings', () => toast('In the game this opens the Geode settings'))),
        el('div', { class: 'row-actions' }, pill('Reset all settings', () => ask('Reset all settings', 'Every setting goes back to how it was at the start.', 'Reset', () => { resetEverything(); toast('All settings reset') }), { class: 'cell pill danger' }))]
    }],
  }
  const KEYS = Object.keys(PAGES)

  // ---- the frame stays, only what is inside changes
  const glide = el('span', { class: 'glide', 'aria-hidden': 'true' })
  const tabs = KEYS.map((key, i) => el('button', { class: 'tab', type: 'button', role: 'tab', onclick: () => { ui.page = i; changed() } }, icon(key), PAGES[key][0]))
  const rail = el('div', { class: 'rail', role: 'tablist', 'aria-label': 'Panel pages', onkeydown: (event) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key], count = KEYS.length
    if (by) { event.preventDefault(); ui.page = (ui.page + by + count) % count; changed(); tabs[ui.page].focus() }
  } }, glide, ...tabs)
  const body = el('div', { class: 'af-body', role: 'tabpanel' }), snow = el('canvas', { class: 'flakes', 'aria-hidden': 'true' })
  const power = el('button', { class: 'cell power', type: 'button', onclick: onPower })
  const ver = el('span', { class: 'af-ver' })
  says.toast = el('p', { class: 'toast', role: 'status' })
  const root = el('div', { class: 'af', role: 'group', tabindex: -1, 'aria-label': 'AltFlow panel' },
    el('span', { class: 'skin', 'aria-hidden': 'true' }), snow, garland(), holly(),
    el('span', { class: 'af-logo' }, el('img', { src: '/altflow-mark-96.webp', alt: '', width: 44, height: 44 })),
    el('div', { class: 'af-head' }, el('span', { class: 'af-title' }, 'Alt Flow'), ver, power, el('button', { class: 'af-x', type: 'button', 'aria-label': 'Close the panel', onclick: onClose }, svg('0 0 24 24', '<path d="M18 6 6 18M6 6l12 12"/>'))),
    rail, body, says.toast)
  host.append(root)

  function draw() {
    const all = () => [...root.querySelectorAll('.af-head button, .rail button, .af-body button, .af-body input')], at = all().indexOf(document.activeElement)
    const isNew = page !== ui.page
    page = ui.page; theme = ui.theme
    const now = themeNow()
    root.dataset.theme = theme
    root.classList.toggle('has-snow', !!now.snow)
    root.classList.toggle('has-lights', now.snow && ui.animations)
    root.classList.toggle('has-decor', now.snow && ui.animations)
    root.classList.toggle('calm', calm || !ui.animations)
    ver.textContent = ui.version
    power.textContent = cfg.enabled ? 'On' : 'Off'
    power.setAttribute('aria-pressed', String(cfg.enabled)); power.setAttribute('aria-label', `AltFlow is ${cfg.enabled ? 'on' : 'off'}`)
    rail.style.setProperty('--count', KEYS.length)
    tabs.forEach((tab, i) => { tab.setAttribute('aria-selected', String(i === page)); tab.tabIndex = i === page ? 0 : -1 })
    const key = KEYS[page]
    body.replaceChildren(el('div', { class: 'page' }, ...PAGES[key][1]()))
    body.className = `af-body is-${key}`
    if (isNew) body.scrollTop = 0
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
    says.feed.replaceChildren(...(log.length ? log.slice(-6).reverse().map((line) => {
      const [first, ...more] = line.split(' - ')
      return el('p', {}, first[0].toUpperCase() + first.slice(1), more.length ? el('small', {}, more.join(' - ')) : null)
    }) : [el('div', { class: 'empty' }, el('span', {}, 'Nothing yet'), el('small', {}, 'Spam a ship section to see it work.'))]))
  }
  let snowed = 0, last = 0
  function drawSnow(now) {
    const c = snow.getContext('2d'), dt = Math.min(0.05, (now - last) / 1000); last = now
    if (!themeNow().snow) { if (snow.width > 1) snow.width = snow.height = 1; return }
    const ratio = Math.min(devicePixelRatio || 1, 2), w = snow.clientWidth, h = snow.clientHeight, f = flakes()
    if (snow.width !== Math.round(w * ratio) || snow.height !== Math.round(h * ratio)) { snow.width = Math.round(w * ratio); snow.height = Math.round(h * ratio) }
    if (ui.animations && !calm) snowed += dt * f.fall
    c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, w, h)
    const count = Math.max(24, Math.round(f.count * Math.min(1, Math.max(.4, (w * h) / (620 * 650)))))
    Art.snow(c, w, h, count, snowed, 0, f.look)
  }
  return Object.assign(self, { root, draw, live, place, drawSnow, toast })
}
