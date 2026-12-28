import './style.css'
import { initSignalField } from './signal-field.js'

const header = document.querySelector('[data-header]')
const menu = document.querySelector('[data-menu]')
const menuToggle = document.querySelector('[data-menu-toggle]')
const menuLabel = document.querySelector('[data-menu-label]')
/* Everything behind the mobile menu, so focus cannot reach it. */
const pageContent = [...document.querySelectorAll('.skip-link, main, .site-footer, .motion-toggle')]
const desktopQuery = window.matchMedia('(min-width: 60.0625rem)')

/* Add a hairline under the header once the page moves. */
function setHeaderState() {
  header?.classList.toggle('is-scrolled', window.scrollY > 8)
}

setHeaderState()
window.addEventListener('scroll', setHeaderState, { passive: true })

/* Mobile menu: open, close, focus return, and background scroll lock. */
function isMenuOpen() {
  return menuToggle?.getAttribute('aria-expanded') === 'true'
}

function setMenu(open, { restoreFocus = false } = {}) {
  if (!menu || !menuToggle) return

  menu.hidden = !open
  menuToggle.setAttribute('aria-expanded', String(open))
  menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
  if (menuLabel) menuLabel.textContent = open ? 'Close' : 'Menu'

  /* Keep the header still when the scrollbar disappears. */
  const scrollbarComp = open ? Math.max(0, window.innerWidth - document.documentElement.clientWidth) : 0
  document.documentElement.style.setProperty('--scrollbar-comp', `${scrollbarComp}px`)
  document.documentElement.classList.toggle('menu-open', open)
  pageContent.forEach((el) => el.toggleAttribute('inert', open))
  document.dispatchEvent(new CustomEvent('altflow:menu', { detail: { open } }))

  if (!open && restoreFocus) menuToggle.focus()
}

menuToggle?.addEventListener('click', () => {
  setMenu(!isMenuOpen())
})

/* Close the menu after a menu link, so the anchor still works. */
menu?.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenu(false)
})

/* Close the menu when the brand or Download action is used. */
header?.addEventListener('click', (event) => {
  if (!isMenuOpen()) return
  const link = event.target.closest('a[href^="#"]')
  if (link && !link.closest('[data-menu]')) setMenu(false)
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && isMenuOpen()) {
    setMenu(false, { restoreFocus: true })
  }
})

desktopQuery.addEventListener('change', (event) => {
  if (event.matches) setMenu(false)
})

/* Mark the section link that matches the middle of the viewport. */
const navLinks = [...document.querySelectorAll('[data-nav-link]')]
const navSections = [...document.querySelectorAll('[data-nav-section]')]

if (navSections.length && navLinks.length && 'IntersectionObserver' in window) {
  const visibility = new Map()

  const setActiveLink = (activeId) => {
    navLinks.forEach((link) => {
      if (activeId && link.dataset.navLink === activeId) {
        link.setAttribute('aria-current', 'location')
      } else {
        link.removeAttribute('aria-current')
      }
    })
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        visibility.set(entry.target.id, entry.isIntersecting)
      })

      const activeSection = navSections.find((section) => visibility.get(section.id))
      setActiveLink(activeSection?.id)
    },
    { rootMargin: '-42% 0px -52% 0px', threshold: 0 },
  )

  navSections.forEach((section) => observer.observe(section))
}

/* Showcase: swap the capture and caption when a theme or page is picked. */
function initShowcase() {
  const gallery = document.querySelector('[data-showcase]')
  if (!gallery) return

  const img = gallery.querySelector('[data-showcase-img]')
  const name = gallery.querySelector('[data-showcase-name]')
  const note = gallery.querySelector('[data-showcase-note]')
  const count = gallery.querySelector('[data-showcase-count]')
  const panel = gallery.querySelector('[data-showcase-panel]')
  const tabs = [...gallery.querySelectorAll('[role="tab"]')]
  const lists = [...gallery.querySelectorAll('[role="tablist"]')]
  if (!img || !name || !note || !count || !tabs.length) return

  const two = (n) => String(n).padStart(2, '0')
  let request = 0

  function select(tab) {
    const index = tabs.indexOf(tab)
    if (index === -1) return

    tabs.forEach((item) => {
      const active = item === tab
      item.setAttribute('aria-selected', String(active))
      item.tabIndex = active ? 0 : -1
    })

    /* Each tab group keeps one tab stop. */
    lists.forEach((list) => {
      const groupTabs = [...list.querySelectorAll('[role="tab"]')]
      if (!groupTabs.some((item) => item.tabIndex === 0)) groupTabs[0].tabIndex = 0
    })

    name.textContent = tab.dataset.name
    note.textContent = tab.dataset.note
    count.textContent = `${two(index + 1)} / ${two(tabs.length)}`
    panel?.setAttribute('aria-labelledby', tab.id)

    if (img.getAttribute('src') === tab.dataset.shot) return

    const id = ++request
    img.classList.add('is-swapping')
    img.src = tab.dataset.shot
    img.alt = tab.dataset.alt

    const settle = () => {
      if (id !== request) return
      img.classList.remove('is-swapping')
      img.onload = null
      img.onerror = null
    }
    img.onload = settle
    img.onerror = settle
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => select(tab))
  })

  lists.forEach((list) => {
    const groupTabs = [...list.querySelectorAll('[role="tab"]')]
    list.addEventListener('keydown', (event) => {
      const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End']
      if (!keys.includes(event.key)) return

      const current = groupTabs.indexOf(document.activeElement)
      if (current === -1) return
      event.preventDefault()

      let next = current
      if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = groupTabs.length - 1
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % groupTabs.length
      else next = (current - 1 + groupTabs.length) % groupTabs.length

      select(groupTabs[next])
      groupTabs[next].focus()
    })
  })

  /* Warm the other captures when the page is idle, so swaps are instant. */
  const warm = () => {
    tabs.forEach((tab) => {
      const preload = new Image()
      preload.src = tab.dataset.shot
    })
  }
  if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 3000 })
  else window.addEventListener('load', warm, { once: true })
}

/* Theme: dark is the default. Light is kept in local storage. */
function initTheme() {
  const root = document.documentElement
  const toggles = [...document.querySelectorAll('[data-theme-toggle]')]
  const themeColor = document.querySelector('meta[name="theme-color"]')

  function applyTheme(theme, persist = false) {
    const next = theme === 'light' ? 'light' : 'dark'
    root.dataset.theme = next
    themeColor?.setAttribute('content', next === 'light' ? '#f2eee5' : '#4a1a7a')

    const label = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
    toggles.forEach((button) => {
      button.setAttribute('aria-label', label)
      const text = button.querySelector('[data-theme-label]')
      if (text) text.textContent = next === 'dark' ? 'Light mode' : 'Dark mode'
    })

    if (persist) {
      try {
        localStorage.setItem('altflow-theme', next)
      } catch {}
    }

    document.dispatchEvent(new CustomEvent('altflow:theme', { detail: { theme: next } }))
  }

  toggles.forEach((button) => {
    button.addEventListener('click', () => {
      applyTheme(root.dataset.theme === 'light' ? 'dark' : 'light', true)
    })
  })

  applyTheme(root.dataset.theme === 'light' ? 'light' : 'dark')
}

initTheme()
initSignalField()
initShowcase()
