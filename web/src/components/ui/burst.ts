/**
 * Letters and punctuation thrown into the air. Kept for the few moments that are
 * worth stopping for: a goal met, a scene finished, a story with nothing left to fix.
 */

type Size = 'small' | 'medium' | 'large'

interface Bit {
  x: number
  y: number
  /** Pixels per second. */
  vx: number
  vy: number
  turn: number
  spin: number
  size: number
  mark: string
  colour: string
  age: number
  life: number
}

const MARKS = [...'“”‘’&?!;,…*¶aegkyRQS']
/** The author's ink, the co-writer's pencil, and the green that means done. */
const COLOURS = ['--ink', '--pencil', '--pencil', '--good', '--pencil-line']
const SIZES: Record<Size, { count: number; force: number }> = {
  small: { count: 14, force: 330 },
  medium: { count: 38, force: 560 },
  large: { count: 90, force: 820 },
}
const GRAVITY = 980

let canvas: HTMLCanvasElement | null = null
let bits: Bit[] = []
let frame = 0

const between = (from: number, to: number) => from + Math.random() * (to - from)
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** The middle of an element, or the foot of the window when it can't be seen. */
function centre(from?: Element | null) {
  const box = from?.getBoundingClientRect()
  const seen =
    box &&
    box.width > 0 &&
    box.right > 0 &&
    box.left < window.innerWidth &&
    box.bottom > 0 &&
    box.top < window.innerHeight &&
    getComputedStyle(from!).visibility !== 'hidden'
  return seen
    ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    : { x: window.innerWidth / 2, y: window.innerHeight - 40 }
}

function sheet() {
  canvas ??= document.createElement('canvas')
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = window.innerWidth * scale
  canvas.height = window.innerHeight * scale
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:0;background:none;pointer-events:none;z-index:90'
  if (!canvas.isConnected) document.body.append(canvas)
  // An open dialog covers the whole page. A popover opened after it goes on top.
  if (typeof canvas.showPopover === 'function') {
    canvas.popover = 'manual'
    if (canvas.matches(':popover-open')) canvas.hidePopover()
    canvas.showPopover()
  }
  const pen = canvas.getContext('2d')
  pen?.scale(scale, scale)
  return pen
}

function clear() {
  cancelAnimationFrame(frame)
  frame = 0
  bits = []
  canvas?.remove()
}

export function burst(from?: Element | null, size: Size = 'medium') {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { x, y } = centre(from)
  const pen = sheet()
  if (!pen) return clear()

  const root = getComputedStyle(document.documentElement)
  const family = root.getPropertyValue('--font-story') || 'Georgia, serif'
  const { count, force } = SIZES[size]
  for (let i = 0; i < count; i++) {
    // Mostly upwards, in a wide fan.
    const angle = -Math.PI / 2 + between(-1.05, 1.05)
    const speed = force * between(0.35, 1)
    bits.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      turn: between(-0.6, 0.6),
      spin: between(-5, 5),
      size: between(13, size === 'small' ? 20 : 30),
      mark: pick(MARKS),
      colour: `rgb(${root.getPropertyValue(pick(COLOURS)).trim().split(/\s+/).join(',')})`,
      age: 0,
      life: between(0.9, size === 'large' ? 2.3 : 1.6),
    })
  }

  let last = performance.now()
  const draw = (now: number) => {
    // A tab left in the background would otherwise jump to the end.
    const step = Math.min(Math.max(now - last, 0), 32) / 1000
    last = now
    pen.clearRect(0, 0, window.innerWidth, window.innerHeight)
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    bits = bits.filter(b => (b.age += step) < b.life)
    if (!bits.length) return clear()
    const drag = Math.exp(-1.5 * step)
    bits.forEach(b => {
      b.vx *= drag
      b.vy = b.vy * drag + GRAVITY * step
      b.x += b.vx * step
      b.y += b.vy * step
      b.turn += b.spin * step
      pen.save()
      pen.globalAlpha = Math.min(1, (1 - b.age / b.life) * 2.5)
      pen.translate(b.x, b.y)
      pen.rotate(b.turn)
      pen.font = `600 ${b.size}px ${family}`
      pen.fillStyle = b.colour
      pen.fillText(b.mark, 0, 0)
      pen.restore()
    })
    frame = requestAnimationFrame(draw)
  }
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(draw)
}
