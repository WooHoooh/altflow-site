// What the level, the panel and the drawings share: the settings of the mod, the look and the log.
import { defaults } from './assist.js'

export const $ = (query) => document.querySelector(query)
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'style') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v)
    else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.filter((child) => child != null))
  return node
}
export const store = {
  get(key, or) { try { return JSON.parse(localStorage.getItem(`altflow-${key}`)) ?? or } catch { return or } },
  set(key, value) { try { localStorage.setItem(`altflow-${key}`, JSON.stringify(value)) } catch { /* private window */ } },
}

export const cfg = defaults()
export const THEMES = ['classic', 'frosted', 'liquid', 'christmas']
const saved = store.get('look', 'classic')
export const ui = {
  page: 0, theme: THEMES.includes(saved) ? saved : 'classic', showCps: true, version: 'v2.14.7',
  snow: { on: true, motion: true, preset: 'classic', glass: 'liquid', density: 70, opacity: 100, speed: 100, size: 100, wind: 60, quality: 'high', lights: true, decor: true },
}
export const isDefault = () => JSON.stringify(cfg) === JSON.stringify(defaults())
export function resetAll() { Object.assign(cfg, defaults()) }

// colours of the page: the violet of the mod, or its Christmas palette
const LOOKS = {
  violet: { p: '#8b5cf6', s: '#b9a4ff', level: '#8b5cf6', player: ['#8b5cf6', '#f4f2fb'] },
  christmas: { p: '#d9b66c', s: '#eed6a3', level: '#1e9e5a', player: ['#d9b66c', '#f7f4ea'], snow: true },
}
export const look = () => (ui.theme === 'christmas' ? LOOKS.christmas : LOOKS.violet)

// the snow settings of the Winter page as the drawing wants them
const PRESETS = { gentle: [0.4, 0.72, 0.55], classic: [0.75, 1, 1], heavy: [1, 1.18, 1.35], blizzard: [1.25, 1.5, 2.1] }
export function flakes() {
  const s = ui.snow, [count, fall, wind] = PRESETS[s.preset], base = { low: 80, medium: 150, high: 260 }[s.quality]
  return {
    count: s.on ? Math.round(base * count * (s.density / 100)) : 0,
    fall: fall * (s.speed / 100),
    look: { size: s.size / 100, opacity: s.opacity / 100, wind: (wind * s.wind) / 60, crystals: { low: 0, medium: 1, high: 2 }[s.quality] },
  }
}

export const log = []
export let logged = 0
export function note(text) { log.push(text); if (log.length > 40) log.shift(); logged++ }
export function clearLog() { log.length = 0; logged++ }

// everybody who draws something listens here. `from` is the one that already shows the change
const listeners = []
export const onChange = (fn) => listeners.push(fn)
export const changed = (from) => listeners.forEach((fn) => fn(from))
