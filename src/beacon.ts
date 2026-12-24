import type { Round, Point, SoundEvent } from './game.ts'
import plan from './bay.json' with { type: 'json' }

export const tower = { x: plan.walls[0][0], y: plan.walls[0][1] }
export const pad = { x: plan.switchPad[0], y: plan.switchPad[1] }
export const cottage = plan.cottage
export const sweep = 14,
  cooldown = 18,
  cycle = sweep + cooldown
export const arc = 0.185,
  reach = 28
const startAngle = 2.52
export const rotating = (r: Round) => r.beacon > cooldown
export const shining = (r: Round) => rotating(r) && !r.dark
export const bearing = (r: Round) =>
  startAngle + (rotating(r) ? ((cycle - r.beacon) / sweep) * 2 * Math.PI : 0)

// One host clock drives the model, both views, the replay and the hit test.
export function stepBeacon(r: Round, dt: number, emit: (e: SoundEvent) => void) {
  if (r.variant !== 'bay') return
  r.beacon = Math.max(0, r.beacon - dt)
  if (
    !r.beacon &&
    !r.dark &&
    r.keepers.some((k) => k.online && !k.down && !k.caught && Math.hypot(k.x - pad.x, k.y - pad.y) <= 1)
  ) {
    r.beacon = cycle
    emit({ kind: 'beacon' })
  }
}
export function beaconStrength(r: Round, p: Point = r.ghost) {
  if (r.variant !== 'bay' || !shining(r)) return 0
  const [l, t, right, b] = cottage
  if (p.x >= l && p.x <= right && p.y >= t && p.y <= b) return 0
  const x = p.x - tower.x,
    y = p.y - tower.y,
    d = Math.hypot(x, y),
    a = bearing(r)
  if (!d || d >= reach) return 0
  const alignment = (x * Math.cos(a) + y * Math.sin(a)) / d
  if (alignment <= Math.cos(arc)) return 0
  return 0.9 * Math.min(1, (reach - d) / 3, (alignment - Math.cos(arc)) / 0.01)
}
