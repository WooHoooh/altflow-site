/*
 * Steady Signal — AltFlow's background field.
 *
 * One canvas, one fixed dot grid, three slow waves, a soft pointer lens and
 * click ripples. The grid stays calm behind the page copy and brighter on the
 * right, where it has room to move.
 */

const DEFAULT_INK = [23, 20, 31]
const DEFAULT_VIOLET = [108, 76, 245]
const DEFAULT_INK_ALPHA = 0.19
const BUCKETS = 6
const TAU = Math.PI * 2
const FRAME_MS = 1000 / 60
const RIPPLE_LIFE = 1.9
const MAX_RIPPLES = 4
const STATIC_TIME = 8.4
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const FINE_POINTER = '(hover: hover) and (pointer: fine)'
const IGNORE_TARGET =
  'a, button, input, textarea, select, label, summary, [role="button"], .site-header, .motion-toggle'

function smooth(t) {
  return t * t * (3 - 2 * t)
}

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

function parseRgb(value, fallback) {
  const parts = value.trim().split(/[\s,]+/).map(Number)
  return parts.length === 3 && parts.every(Number.isFinite) ? parts : fallback
}

/* Dots inside this soft ellipse stay small and quiet, so text stays clear. */
function calmAt(u, v, width) {
  let cx
  let cy
  let rx
  let ry

  if (width < 640) {
    cx = 0.5
    cy = 0.46
    rx = 0.62
    ry = 0.35
  } else if (width < 1024) {
    cx = 0.36
    cy = 0.48
    rx = 0.5
    ry = 0.4
  } else {
    cx = 0.34
    cy = 0.5
    rx = 0.4
    ry = 0.4
  }

  const distance = Math.hypot((u - cx) / rx, (v - cy) / ry)
  return smooth(clamp01((1.08 - distance) / 0.58))
}

export function initSignalField() {
  const canvas = document.querySelector('[data-signal-canvas]')
  const motionToggle = document.querySelector('[data-motion-toggle]')
  const motionLabel = document.querySelector('[data-motion-label]')

  if (!(canvas instanceof HTMLCanvasElement)) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const reducedMotion = window.matchMedia(REDUCED_MOTION)
  const finePointer = window.matchMedia(FINE_POINTER)

  let width = 0
  let height = 0
  let pitch = 34
  let baseRadius = 1.1
  let maxLitRadius = 3.2
  let push = 6
  let lensRadius = 176
  let rippleReach = 900

  let dotsX
  let dotsY
  let dotsU
  let dotsV
  let dotsCalm
  let drawX
  let drawY
  let levels
  let litRadii = []
  let litFills = []
  let baseFill = ''
  let ink = DEFAULT_INK
  let violet = DEFAULT_VIOLET
  let inkAlpha = DEFAULT_INK_ALPHA

  let running = !reducedMotion.matches
  let menuOpen = false
  let rafId = 0
  let lastFrame = 0
  let lastDraw = 0
  let resizeQueued = 0
  let elapsed = STATIC_TIME

  const ripples = []
  const pointer = {
    inside: false,
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    strength: 0,
  }

  /* Read the palette from CSS so the field follows the active theme. */
  function readPalette() {
    const styles = getComputedStyle(document.documentElement)
    ink = parseRgb(styles.getPropertyValue('--signal-ink'), DEFAULT_INK)
    violet = parseRgb(styles.getPropertyValue('--signal-violet'), DEFAULT_VIOLET)
    const alpha = Number.parseFloat(styles.getPropertyValue('--signal-ink-alpha'))
    inkAlpha = Number.isFinite(alpha) ? alpha : DEFAULT_INK_ALPHA
  }

  function applyPalette() {
    baseFill = `rgba(${ink[0]}, ${ink[1]}, ${ink[2]}, ${inkAlpha})`
    litFills = []

    for (let level = 1; level <= BUCKETS; level += 1) {
      const ratio = level / BUCKETS
      litFills[level] = `rgba(${violet[0]}, ${violet[1]}, ${violet[2]}, ${(0.2 + 0.64 * ratio).toFixed(3)})`
    }
  }

  function buildField() {
    const rect = canvas.getBoundingClientRect()
    width = Math.max(1, Math.round(rect.width))
    height = Math.max(1, Math.round(rect.height))

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    pitch = width < 640 ? 28 : width < 1024 ? 31 : 34
    baseRadius = Math.max(0.95, pitch * 0.034)
    maxLitRadius = Math.max(2.6, pitch * 0.098)
    push = pitch * 0.19
    lensRadius = width < 640 ? 116 : width < 1024 ? 152 : 176
    rippleReach = Math.hypot(width, height) * 0.72

    litRadii = []

    for (let level = 1; level <= BUCKETS; level += 1) {
      const ratio = level / BUCKETS
      litRadii[level] = baseRadius + (maxLitRadius - baseRadius) * Math.pow(ratio, 1.15)
    }

    readPalette()
    applyPalette()

    const cols = Math.ceil(width / pitch) + 2
    const rows = Math.ceil(height / pitch) + 2
    const offsetX = (width - (cols - 1) * pitch) / 2
    const offsetY = (height - (rows - 1) * pitch) / 2
    const count = cols * rows

    dotsX = new Float32Array(count)
    dotsY = new Float32Array(count)
    dotsU = new Float32Array(count)
    dotsV = new Float32Array(count)
    dotsCalm = new Float32Array(count)
    drawX = new Float32Array(count)
    drawY = new Float32Array(count)
    levels = new Uint8Array(count)

    let index = 0
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const x = offsetX + col * pitch
        const y = offsetY + row * pitch
        const u = x / width
        const v = y / height

        dotsX[index] = x
        dotsY[index] = y
        dotsU[index] = u
        dotsV[index] = v
        dotsCalm[index] = calmAt(u, v, width)
        index += 1
      }
    }

    if (!running) drawFrame(elapsed, reducedMotion.matches)
  }

  function drawFrame(time, still) {
    if (!dotsX) return

    const count = dotsX.length
    const lens = finePointer.matches ? pointer.strength : 0
    const lensX = pointer.x
    const lensY = pointer.y
    const lensR2 = lensRadius * lensRadius

    let ringX = 0
    let ringY = 0
    let ringRadius = 0
    let ringBand = 1

    if (still) {
      const portrait = width < 640
      ringX = width * (portrait ? 0.64 : 0.69)
      ringY = height * (portrait ? 0.4 : 0.43)
      ringRadius = Math.min(width, height) * (portrait ? 0.34 : 0.4)
      ringBand = Math.max(24, Math.min(width, height) * 0.055)
    }

    /* Set up live ripples once, not once for every dot. */
    const activeRipples = []

    for (const ripple of ripples) {
      const progress = (time - ripple.start) / RIPPLE_LIFE
      if (progress <= 0 || progress >= 1) continue

      activeRipples.push({
        x: ripple.x,
        y: ripple.y,
        radius: rippleReach * (1 - Math.pow(1 - progress, 2.2)),
        band: 24 + 34 * (1 - progress),
        strength: Math.pow(1 - progress, 1.15) * 0.97,
      })
    }

    for (let i = 0; i < count; i += 1) {
      const x = dotsX[i]
      const y = dotsY[i]
      let px = x
      let py = y
      let highlight = 0

      /* Pointer lens: dots swell and step aside under the cursor. */
      if (lens > 0) {
        const dx = x - lensX
        const dy = y - lensY
        const d2 = dx * dx + dy * dy

        if (d2 < lensR2) {
          const distance = Math.sqrt(d2) || 0.0001
          const strength = smooth(1 - distance / lensRadius) * lens
          const shift = strength * push

          px += (dx / distance) * shift
          py += (dy / distance) * shift
          highlight = strength * 0.94
        }
      }

      /* Three slow waves decide where the violet crests sit. */
      const u = dotsU[i]
      const v = dotsV[i]
      const raw =
        (Math.sin(u * 5.6 + v * 3.1 - time * 0.36 + 0.5) +
          Math.sin(u * 3.4 - v * 5.8 + time * 0.29 + 2.0) +
          Math.sin((u * 1.8 + v) * 5.3 - time * 0.23 + 1.1)) /
        3

      const wave = smooth(clamp01((raw - 0.3) / 0.62))
      if (wave > highlight) highlight = wave

      /* A click or tap sends one soft ring of light through the grid. */
      for (let r = 0; r < activeRipples.length; r += 1) {
        const ripple = activeRipples[r]
        const delta = Math.abs(Math.hypot(x - ripple.x, y - ripple.y) - ripple.radius)

        if (delta < ripple.band) {
          const value = smooth(1 - delta / ripple.band) * ripple.strength
          if (value > highlight) highlight = value
        }
      }

      /* Reduced motion gets one well-composed still: a frozen ring. */
      if (still) {
        const delta = Math.abs(Math.hypot(x - ringX, y - ringY) - ringRadius)
        if (delta < ringBand) {
          const value = smooth(1 - delta / ringBand) * 0.88
          if (value > highlight) highlight = value
        }
      }

      highlight *= 1 - 0.72 * dotsCalm[i]
      drawX[i] = px
      drawY[i] = py
      levels[i] = Math.round(clamp01(highlight) * BUCKETS)
    }

    ctx.clearRect(0, 0, width, height)

    /* One path for every resting dot. */
    ctx.beginPath()
    for (let i = 0; i < count; i += 1) {
      const x = drawX[i]
      const y = drawY[i]
      ctx.moveTo(x + baseRadius, y)
      ctx.arc(x, y, baseRadius, 0, TAU)
    }
    ctx.fillStyle = baseFill
    ctx.fill()

    /* One violet path for each brightness step. */
    for (let level = 1; level <= BUCKETS; level += 1) {
      let started = false
      const radius = litRadii[level]

      for (let i = 0; i < count; i += 1) {
        if (levels[i] !== level) continue

        const x = drawX[i]
        const y = drawY[i]
        if (!started) {
          ctx.beginPath()
          started = true
        }
        ctx.moveTo(x + radius, y)
        ctx.arc(x, y, radius, 0, TAU)
      }

      if (started) {
        ctx.fillStyle = litFills[level]
        ctx.fill()
      }
    }
  }

  function stepPointer(dt) {
    if (pointer.inside && finePointer.matches) {
      const follow = 1 - Math.exp(-dt * 11)
      pointer.x += (pointer.targetX - pointer.x) * follow
      pointer.y += (pointer.targetY - pointer.y) * follow
      pointer.strength += (1 - pointer.strength) * (1 - Math.exp(-dt * 8))
    } else {
      pointer.strength += (0 - pointer.strength) * (1 - Math.exp(-dt * 7))
      if (pointer.strength < 0.01) pointer.strength = 0
    }
  }

  function pruneRipples() {
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      if (elapsed - ripples[i].start >= RIPPLE_LIFE) ripples.splice(i, 1)
    }
  }

  function frame(now) {
    if (!running || document.hidden || menuOpen) {
      rafId = 0
      return
    }

    rafId = requestAnimationFrame(frame)

    /* Cap at about 60 frames each second, even on a 120 Hz screen. */
    if (now - lastDraw < FRAME_MS - 1.5) return

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000))
    lastFrame = now
    lastDraw = now
    elapsed += dt

    stepPointer(dt)
    drawFrame(elapsed, false)
    pruneRipples()
  }

  function startLoop() {
    if (rafId || !running || document.hidden || menuOpen) return
    lastFrame = performance.now()
    lastDraw = 0
    rafId = requestAnimationFrame(frame)
  }

  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }

  function syncLoop() {
    if (running && !document.hidden && !menuOpen) startLoop()
    else stopLoop()
  }

  function updateMotionUi() {
    if (!motionToggle) return

    motionToggle.hidden = false
    motionToggle.dataset.state = running ? 'running' : 'paused'

    const label = running ? 'Pause motion' : 'Play motion'
    if (motionLabel) motionLabel.textContent = label
    motionToggle.setAttribute('aria-label', label)
  }

  function setRunning(next) {
    running = next
    ripples.length = 0
    pointer.strength = 0
    pointer.inside = false

    updateMotionUi()

    if (running) {
      syncLoop()
    } else {
      stopLoop()
      drawFrame(elapsed, reducedMotion.matches)
    }
  }

  function onPointerMove(event) {
    if (!running || event.pointerType === 'touch') return

    if (!pointer.inside) {
      pointer.x = event.clientX
      pointer.y = event.clientY
    }

    pointer.targetX = event.clientX
    pointer.targetY = event.clientY
    pointer.inside = true
  }

  function onPointerLeave() {
    pointer.inside = false
  }

  function onPointerDown(event) {
    if (!running || event.button !== 0) return

    const target = event.target
    if (target instanceof Element && target.closest(IGNORE_TARGET)) return

    ripples.push({ x: event.clientX, y: event.clientY, start: elapsed })
    if (ripples.length > MAX_RIPPLES) ripples.shift()
  }

  function queueResize() {
    if (resizeQueued) return
    resizeQueued = requestAnimationFrame(() => {
      resizeQueued = 0
      buildField()
    })
  }

  document.documentElement.classList.add('has-signal')
  buildField()
  updateMotionUi()
  syncLoop()

  if (finePointer.matches) {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('blur', onPointerLeave)
  }
  window.addEventListener('pointerdown', onPointerDown, { passive: true })

  if ('ResizeObserver' in window) {
    new ResizeObserver(queueResize).observe(canvas)
  } else {
    window.addEventListener('resize', queueResize, { passive: true })
  }

  motionToggle?.addEventListener('click', () => {
    setRunning(!running)
  })

  reducedMotion.addEventListener('change', (event) => {
    setRunning(!event.matches)
  })

  /* Stop drawing while the tab or the mobile menu hides the field. */
  document.addEventListener('visibilitychange', syncLoop)

  document.addEventListener('altflow:menu', (event) => {
    menuOpen = Boolean(event.detail?.open)
    syncLoop()
  })

  document.addEventListener('altflow:theme', () => {
    readPalette()
    applyPalette()
    if (!running) drawFrame(elapsed, reducedMotion.matches)
  })
}
