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

// The 22 themes of Afterflow UI (external/afterflow-ui/include/afterflow-ui/theme.hpp of the mod).
// Violet is first, like the theme the panel starts with.
export const THEMES = [
  { name: 'violet', primary: '#7c4dff', secondary: '#b79cff', surface: '#16161a', text: '#e8e9ee', gradient: false, snow: false },
  { name: 'cherry', primary: '#ff5c8a', secondary: '#ffb0c4', surface: '#1f0b14', text: '#ffeff4', gradient: true, snow: false },
  { name: 'ocean', primary: '#3ba3ff', secondary: '#8fd0ff', surface: '#121820', text: '#e6edf5', gradient: false, snow: false },
  { name: 'mint', primary: '#34d399', secondary: '#8ee8c4', surface: '#101a17', text: '#e4f2ec', gradient: false, snow: false },
  { name: 'amber', primary: '#ffb454', secondary: '#ffd79b', surface: '#1b1712', text: '#f4ede3', gradient: false, snow: false },
  { name: 'rose', primary: '#ff6b8a', secondary: '#ffb3c3', surface: '#1b1418', text: '#f5e8ec', gradient: false, snow: false },
  { name: 'crimson', primary: '#f43f5e', secondary: '#ff9eb0', surface: '#1b1115', text: '#f5e4e8', gradient: false, snow: false },
  { name: 'dark', primary: '#f4f5f8', secondary: '#9da6b5', surface: '#08090c', text: '#f4f5f8', gradient: false, snow: false },
  { name: 'white', primary: '#17181d', secondary: '#6e7685', surface: '#f7f6f2', text: '#17181d', gradient: false, snow: false },
  { name: 'aurora', primary: '#2af5a8', secondary: '#7c5cff', surface: '#08131a', text: '#ecfff8', gradient: true, snow: false },
  { name: 'nebula', primary: '#ff4fd8', secondary: '#8b5cf6', surface: '#120a1f', text: '#f8e9ff', gradient: true, snow: false },
  { name: 'neon', primary: '#ff5c8a', secondary: '#38bdf8', surface: '#130c1a', text: '#fff0f6', gradient: true, snow: false },
  { name: 'solar', primary: '#ffb21e', secondary: '#ff4d3d', surface: '#1a1008', text: '#fff4de', gradient: true, snow: false },
  { name: 'lagoon', primary: '#22d3ee', secondary: '#3b82f6', surface: '#07131f', text: '#e6f7ff', gradient: true, snow: false },
  { name: 'candy', primary: '#f472b6', secondary: '#fbbf24', surface: '#1a0f17', text: '#fff0f7', gradient: true, snow: false },
  { name: 'gold', primary: '#fbbf24', secondary: '#fde68a', surface: '#191104', text: '#fff7e0', gradient: true, snow: false },
  { name: 'dusk', primary: '#818cf8', secondary: '#fb923c', surface: '#141126', text: '#f2f0ff', gradient: true, snow: false },
  { name: 'christmas', primary: '#ef4444', secondary: '#22c55e', surface: '#170c0d', text: '#fff1ee', gradient: true, snow: true },
  { name: 'evergreen', primary: '#2fbf71', secondary: '#facc15', surface: '#0a1710', text: '#eefbf1', gradient: true, snow: true },
  { name: 'candy cane', primary: '#ff4d5e', secondary: '#fff1f2', surface: '#1c0d11', text: '#fff3f4', gradient: true, snow: true },
  { name: 'snowfall', primary: '#93c5fd', secondary: '#f0f9ff', surface: '#0c1626', text: '#f3f9ff', gradient: true, snow: true },
  { name: 'blizzard', primary: '#60a5fa', secondary: '#a5f3fc', surface: '#0a1020', text: '#eaf4ff', gradient: true, snow: true },
]
export const themeOf = (name) => THEMES.find((theme) => theme.name === name) || THEMES[0]
export const titleCase = (name) => name.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const toHex = (channels) => `#${channels.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`
export function mix(a, b, t) {
  const one = rgb(a), two = rgb(b)
  return toHex(one.map((v, i) => v + (two[i] - v) * t))
}
export function brightness(hex) {
  const [r, g, b] = rgb(hex)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

// the saved theme of the old panel: Classic, Frosted and Liquid are violet now, Christmas stays
const saved = store.get('look', 'violet')
export const ui = {
  page: 0, theme: THEMES.some((theme) => theme.name === saved) ? saved : 'violet',
  animations: store.get('animations', true) !== false, showCps: store.get('showCps', true) !== false,
  updates: store.get('updates', true) !== false, version: 'v2.16.0',
}
export const themeNow = () => themeOf(ui.theme)
// colours of the page, made from the chosen theme the same way Afterflow UI makes them
export function themeVars(theme = themeNow()) {
  return {
    p: theme.primary, s: theme.secondary, surface: theme.surface, ink: theme.text,
    card: mix(theme.surface, theme.text, 0.075), inset: mix(theme.surface, theme.text, 0.14),
    sub: mix(theme.surface, theme.text, 0.78), mute: mix(theme.surface, theme.text, 0.56),
    bg: mix(theme.surface, theme.primary, 0.08), on: brightness(theme.primary) > 0.59 ? '#14151a' : '#f6f7fc', good: '#34d399',
  }
}
// colours of the level and the player icon: the accent of the theme
export const look = () => {
  const theme = themeNow()
  return { p: theme.primary, s: theme.secondary, level: theme.name === 'christmas' ? theme.secondary : theme.primary, player: [theme.primary, theme.text], snow: theme.snow }
}
export const isDefault = () => JSON.stringify(cfg) === JSON.stringify(defaults())
export function resetAll() { Object.assign(cfg, defaults()) }
export function resetEverything() {
  resetAll()
  ui.theme = 'violet'; ui.page = 0; ui.animations = true; ui.showCps = true; ui.updates = true
  store.set('look', 'violet'); store.set('animations', true); store.set('showCps', true); store.set('updates', true)
}

// snow inside the panel and the level for the five themes that have it
export function flakes() {
  return { count: 150, fall: 1, look: { size: 1, opacity: 1, wind: 1, crystals: 2 } }
}

export const log = []
export let logged = 0
export function note(text) { log.push(text); if (log.length > 40) log.shift(); logged++ }
export function clearLog() { log.length = 0; logged++ }

// everybody who draws something listens here. `from` is the one that already shows the change
const listeners = []
export const onChange = (fn) => listeners.push(fn)
export const changed = (from) => listeners.forEach((fn) => fn(from))
