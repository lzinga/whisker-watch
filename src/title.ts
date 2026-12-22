// Keep the canvas registered to the same cover rectangle as the painted title.
// Drawing at half resolution is sufficient for the glows, even on retina phones.
const still = matchMedia('(prefers-reduced-motion: reduce)')
let last = -100
export function lightTitle(now: number) {
  const c = document.querySelector<HTMLCanvasElement>('#menuLight')
  if (!c) return
  const w = innerWidth,
    h = innerHeight,
    portrait = w <= h
  const resize = c.width !== Math.ceil(w * 0.72) || c.height !== Math.ceil(h * 0.72)
  if (!resize && ((last !== Infinity && now - last < 42) || (still.matches && last === Infinity))) return
  last = still.matches ? Infinity : now
  if (resize) {
    c.width = Math.ceil(w * 0.72)
    c.height = Math.ceil(h * 0.72)
  }
  const ctx = c.getContext('2d')!,
    t = still.matches ? 0 : now * 0.001
  const k = portrait ? (h * 0.62) / 768 : Math.max(w / 1366, h / 768)
  const x = (w - 1366 * k) * (portrait ? 0.76 : w / h <= 1.35 ? 0.57 : 0.5)
  const y = portrait ? 0 : (h - 768 * k) * 0.5
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.setTransform(0.72 * k, 0, 0, 0.72 * k, 0.72 * x, 0.72 * y)
  const halo = (x: number, y: number, r: number, color: string, alpha: number) => {
    ctx.globalAlpha = alpha
    const light = ctx.createRadialGradient(x, y, 0, x, y, r)
    light.addColorStop(0, color)
    light.addColorStop(1, 'transparent')
    ctx.fillStyle = light
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const fire = 0.72 + 0.095 * Math.cos(t * 3.8) + 0.08 * Math.sin(t * 6.4) + 0.045 * Math.sin(14 * t)
  halo(667, 461, 146, '#ff9423', 0.44 * fire)
  halo(667, 461, 61, '#fff09b', 0.8 * fire)
  halo(674, 146, 83, '#ffb637', 0.25 * fire)
  halo(753, 92, 131, '#9cfaff', 0.21 + 0.06 * Math.sin(t * 0.77))
  halo(1003, 203, 140, '#64ffdb', 0.2 + 0.077 * Math.sin(t * 1.17))
  ctx.save()
  ctx.translate(663, 641)
  ctx.scale(0.42, 1)
  halo(0, 0, 120, '#ff9b26', 0.41 * fire)
  ctx.restore()
  // Luminous dust in the window light and a trail of tiny sparks by the spirit.
  for (let i = 0; i < 93; i++) {
    const tail = i < 34
    const p = (i * 0.6180339 + t * (tail ? 0.064 : 0.024)) % 1
    const a = tail
      ? 1025 + p * 114 + 24 * Math.cos(i * 23 + t)
      : 395 + ((i * 313.77) % 911) + 11 * Math.sin(t * 0.4 + i)
    const b = tail ? 207 + p * 102 + 27 * Math.sin(i * 1.9 + t) : 690 - p * 685
    const f = Math.sin(p * Math.PI) ** 2 * (0.61 + 0.37 * Math.cos(t * 1.54 + 2 * i))
    if ((a > 726 && a < 972 && b > 240 && b < 402) || (a > 1040 && a < 1220 && b > 340 && b < 485)) continue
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
