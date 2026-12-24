import { lampRate, sprinting, type Actor } from './game.ts'

// Shared by the 3D TV overlay and the lightweight overhead view.
export function warning(fear: number) {
  if (fear === 5) return { mark: '!!', color: '#ff4e54' }
  if (fear >= 3) return { mark: '!', color: '#ff943c' }
  if (fear) return { mark: '?', color: '#ffe665' }
}

export const lowOil = (k: Actor) => !k.gold && !k.out && k.battery <= 10

export function keeperLabel(k: Actor, name: string) {
  const state = k.caught
    ? 'Help!'
    : k.down
      ? 'Zzz'
      : k.out
        ? 'Out'
        : k.gold
          ? '★ ' + Math.ceil(k.gold) + 's'
          : k.refill
            ? 'Filling'
            : lowOil(k)
              ? k.battery
                ? 'Oil ' + Math.ceil(k.battery / lampRate(k)) + 's'
                : 'Dim · Get oil'
              : sprinting(k)
                ? 'Run!'
                : k.lock
                  ? 'Fixed'
                  : k.focus
                    ? 'Focus'
                    : ''
  return state ? name + ' · ' + state : name
}

export function alertBadge(c: CanvasRenderingContext2D, fear: number, x: number, y: number, size: number) {
  const alert = warning(fear)
  if (!alert) return
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  c.fillStyle = alert.color
  c.strokeStyle = '#100e29'
  c.lineWidth = 0.16
  c.beginPath()
  c.arc(0, 0, 1, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.fillStyle = '#180d24'
  c.font = '900 1.68px Nunito, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(alert.mark, 0, 0.08)
  c.restore()
}

// A hanging brass lantern with a star-shaped flame. Draw it at a fixed
// minimum screen size so the pickup stays legible on the largest floor.
export function goldPickup(c: CanvasRenderingContext2D, x: number, y: number, size: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 24, size / 24)
  c.translate(0, 2 * Math.sin(3 * t))
  const aura = c.createRadialGradient(0, 0, 3, 0, 0, 44)
  aura.addColorStop(0, '#fffba4')
  aura.addColorStop(0.45, '#ffc03992')
  aura.addColorStop(1, '#ff932400')
  c.fillStyle = aura
  c.fillRect(-44, -44, 88, 88)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.beginPath()
  c.arc(0, -17, 6, 0, Math.PI * 2)
  c.lineWidth = 4
  c.strokeStyle = '#442340'
  c.stroke()
  c.lineWidth = 2
  c.strokeStyle = '#ffea76'
  c.stroke()
  const shape = (path: string, color: string) => {
    const p = new Path2D(path)
    c.lineWidth = 2.2
    c.strokeStyle = '#492137'
    c.fillStyle = color
    c.fill(p)
    c.stroke(p)
  }
  shape('M-13 -8 L13 -8 L10 15 L-10 15 Z', '#ffad21')
  shape('M-14 -9 L-5 -17 H5 L14 -9 V-7 H-14 Z M-10 14 H10 L14 19 H-14 Z', '#ffdb4b')
  c.fillStyle = '#fffcd1'
  c.fill(new Path2D('M0 -7 Q2 2 10 3 Q2 5 0 14 Q-2 5 -10 3 Q-2 2 0 -7'))
  for (let i = 0; i < 4; i++) {
    const a = t * 0.9 + (i * Math.PI) / 2
    const dx = Math.cos(a) * 28,
      dy = Math.sin(a) * 24
    c.fillRect(dx - 1, dy - 4, 2, 8)
    c.fillRect(dx - 3, dy - 1, 6, 2)
  }
  c.restore()
}
