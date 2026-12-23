import { animateCast } from './title-cast.ts'

const still = matchMedia('(prefers-reduced-motion: reduce)')
let last = -100
const painting = document.querySelector<HTMLImageElement>('#painting')!
const motion = document.querySelector<HTMLCanvasElement>('#menuMotion')!.getContext('2d')!
const c = document.querySelector<HTMLCanvasElement>('#menuLight')!
const ctx = c.getContext('2d')!

export function lightTitle(now: number) {
  // The browser can report image dimensions before drawImage can copy the fur.
  // Wait for the painting before caching any moving ears, tails or paws.
  if (!painting.complete || !painting.naturalWidth || document.hidden) return
  if (still.matches && last === Infinity) return
  if (last !== Infinity && now - last < 30) return
  last = still.matches ? Infinity : now
  const t = still.matches ? 0 : now * 0.001
  const { dx, dy } = animateCast(motion, painting, t, still.matches)
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.scale(c.width / 1672, c.height / 941)
  const halo = (x: number, y: number, r: number, color: string, alpha: number) => {
    ctx.globalAlpha = alpha
    const light = ctx.createRadialGradient(x, y, 0, x, y, r)
    light.addColorStop(0, color)
    light.addColorStop(1, 'transparent')
    ctx.fillStyle = light
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const fire = 0.72 + 0.095 * Math.cos(t * 3.8) + 0.08 * Math.sin(t * 6.4) + 0.045 * Math.sin(14 * t)
  halo(885, 640, 160, '#ff9423', 0.46 * fire)
  halo(885, 640, 69, '#fff09b', 0.79 * fire)
  halo(770, 161, 82, '#ffb637', 0.23 * fire)
  halo(842, 107, 140, '#9cfaff', 0.21 + 0.06 * Math.sin(t * 0.77))
  halo(1145 + dx, 146 + dy, 117, '#64ffdb', 0.19 + 0.08 * Math.sin(t * 1.17))
  ctx.save()
  ctx.translate(893, 850)
  ctx.scale(0.42, 1)
  halo(0, 0, 120, '#ff9b26', 0.41 * fire)
  ctx.restore()
  // Luminous dust in the window light and a trail of tiny sparks by the spirit.
  for (let i = 0; i < 93; i++) {
    const tail = i < 34
    const p = (i * 0.6180339 + t * (tail ? 0.064 : 0.024)) % 1
    const a = tail
      ? 1170 + dx * (1 - p) + p * 175 + 12 * Math.cos(i * 23 + t)
      : 455 + ((i * 313.77) % 1187) + 11 * Math.sin(t * 0.4 + i)
    const b = tail ? 193 + dy * (1 - p) - p * 24 + 16 * Math.sin(i * 1.9 + t) : 905 - p * 892
    const f = Math.sin(p * Math.PI) ** 2 * (0.61 + 0.37 * Math.cos(t * 1.54 + 2 * i))
    if (!tail && ((a > 845 && b > 205 && b < 360) || (a > 510 && b > 405 && b < 650))) continue
    const r = (tail ? 2.05 : 1.56) * f + 0.31
    halo(a, b, r * 6, tail ? '#5effd0' : '#ffb32e', f * 0.63)
    ctx.globalAlpha = f
    ctx.fillStyle = tail ? '#d7fff9' : '#fff5bd'
    ctx.beginPath()
    ctx.arc(a, b, r, 0, Math.PI * 2)
    ctx.fill()
    if (i % 6 === 0) {
      ctx.fillRect(a - 0.55, b - r * 3, 1.1, r * 6)
      ctx.fillRect(a - r * 2, b - 0.55, r * 4, 1.1)
    }
  }
}
