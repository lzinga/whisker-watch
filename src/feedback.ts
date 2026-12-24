import { distance, type Round } from './game.ts'
const clamp = (n: number) => Math.min(1, Math.max(0, n))
export function tension(r: Round) {
  const nearest = Math.min(...r.keepers.filter((k) => k.online && !k.down).map((k) => distance(k, r.ghost)))
  const x = clamp((5.6 - nearest) / 4.8)
  const proximity = x * x * (3 - 2 * x)
  const dash = r.dash > 4.5,
    blackout = r.blackout > 18
  // A distant trick stirs the score without sounding like a close pursuit.
  const stir = Math.max(dash ? 0.36 : 0, r.trick > 5 ? 0.44 : 0, blackout ? 0.56 : 0)
  const attack = r.victim >= 0 || r.lit ? 1 : nearest < 5 && (dash || blackout) ? 0.84 : stir
  const stakes = Math.max(
    (0.48 * r.bells) / r.goal,
    0.48 * (1 - r.hp / 100),
    r.lastStand ? 0.82 : 0,
    0.84 * clamp((30 - r.time) / 30),
  )
  return { target: Math.max(proximity, attack, stakes), nearest }
}
export function easePressure(current: number, target: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-dt / (target > current ? 0.4 : 1.87)))
}
// Each group gets a quiet gap before the next one. Level four starts at
// 1.8 units, just before the ghost can pounce at 1.52.
export const intervals = [0, 1100, 860, 730, 660, 570]
export const warnings = [
  [],
  [90],
  [105, 94, 70],
  [135, 70, 110],
  [145, 82, 95, 78, 95],
  [165, 66, 110, 64, 105],
]
export const signals = {
  storm: [68, 54, 36],
  scare: [260, 65, 110, 60, 260],
  dash: [36],
  pounce: [115, 50, 75],
  save: [32, 56, 32],
  revive: [24, 48, 24, 48, 52],
  milestone: [104, 44, 90],
  gold: [40, 40, 70, 45, 108],
  bell: [96, 65, 40],
  blackout: [122, 51, 56],
  charge: [30, 30, 30],
  meow: [30],
  low: [30, 110, 30],
  lastStand: [95, 100, 95],
  finale: [60, 70, 60, 70, 60],
  keepersWin: [50, 50, 70, 50, 146],
  ghostWins: [130, 70, 130],
}
export type Signal = keyof typeof signals
export class Feedback {
  enabled = true
  until = 0
  next = 0
  last = 0
  edge = 0
  signal: Signal | 'proximity' = 'proximity'
  private pulse(value: number | number[]) {
    try {
      return navigator.vibrate?.(value)
    } catch {
      return false
    }
  }
  preview() {
    // A single burst from Settings, independent of the live warning clock.
    return this.enabled && !document.hidden && this.pulse(warnings[4])
  }
  cancel() {
    if (this.last || this.until) this.pulse(0)
    this.last = this.until = this.next = this.edge = 0
  }
  play(kind: string, now: number) {
    if (!this.enabled || document.hidden || !Object.hasOwn(signals, kind)) return
    if (now < this.until && kind !== 'keepersWin' && kind !== 'ghostWins') {
      if (this.signal === 'storm' && kind !== 'scare') return
      if (this.signal === 'scare' && kind !== 'save') return
    }
    this.signal = kind as Signal
    const pattern = signals[this.signal]
    this.until = now + pattern.reduce((a, b) => a + b, 0) + 75
    this.edge = now
    this.next = this.until
    this.pulse(pattern)
  }
  update(fear: number, now: number, live: boolean) {
    if (!this.enabled || document.hidden || !live) {
      this.cancel()
      return
    }
    if (now < this.until) return
    this.until = 0
    if (!fear) {
      this.cancel()
      return
    }
    if (now >= this.next || fear > this.last) {
      this.signal = 'proximity'
      this.edge = now
      this.pulse(warnings[fear])
      this.next = now + intervals[fear]
    }
    this.last = fear
  }
}
