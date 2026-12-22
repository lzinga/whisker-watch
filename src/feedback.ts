import { distance, type Round } from './game.ts'
const clamp = (n: number) => Math.min(1, Math.max(0, n))
export function tension(r: Round) {
  const nearest = Math.min(...r.keepers.filter((k) => k.online && !k.down).map((k) => distance(k, r.ghost)))
  const x = clamp((5.6 - nearest) / 4.8)
  const proximity = x * x * (3 - 2 * x)
  const attack = r.victim >= 0 || r.lit ? 1 : nearest < 5 && (r.dash > 4.5 || r.blackout > 18) ? 0.84 : 0
  const stakes = Math.max(
    (0.48 * r.bells) / r.goal,
    0.48 * (1 - r.hearts / r.maxHearts),
    r.lastStand ? 0.82 : 0,
    0.84 * clamp((30 - r.time) / 30),
  )
  return { target: Math.max(proximity, attack, stakes), nearest }
}
export function easePressure(current: number, target: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-dt / (target > current ? 0.4 : 1.87)))
}
export const intervals = [0, 1100, 810, 565, 375, 235]
const durations = [0, 18, 27, 38, 53, 72]
export const signals = {
  storm: [68, 54, 36],
  scare: [105, 48, 130],
  dash: [36],
  pounce: [60, 45, 38],
  save: [32, 56, 32],
  revive: [24, 48, 24, 48, 52],
  heart: [104, 44, 90],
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
      navigator.vibrate?.(value)
    } catch {}
  }
  cancel() {
    if (this.last || this.until) this.pulse(0)
    this.last = this.until = this.next = this.edge = 0
  }
  play(kind: string, now: number) {
    if (!this.enabled || document.hidden || !Object.hasOwn(signals, kind)) return
    if (now < this.until && this.signal === 'storm' && kind !== 'keepersWin' && kind !== 'ghostWins') return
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
      this.pulse(durations[fear])
      this.next = now + intervals[fear]
    }
    this.last = fear
  }
}
