import { distance, ray, type Actor, type Round } from './game.ts'
import { terrain } from './layout.ts'

function available(cat: Actor) {
  return cat.online && !cat.down && !cat.caught && !cat.focus && !cat.revive && cat.fear < 2
}

// Decide once on the TV so a pair exchanges one greeting, even if a phone
// predicts a slightly different path through a doorway.
export class Greetings {
  private nearby = new Set<string>()
  private next = 0
  private quietUntil = 0

  update(r: Round): [number, number] | undefined {
    const now = r.duration - r.time
    if (now < this.next) return
    this.next = now + 0.09
    const calm = !r.result && !r.dark && !r.flash && !r.lit && r.victim < 0 && r.time > 12
    let pair: [number, number] | undefined
    for (let i = 0; i < r.keepers.length; i++) {
      const a = r.keepers[i]
      for (let j = i + 1; j < r.keepers.length; j++) {
        const b = r.keepers[j]
        const key = a.id + '/' + b.id
        const d = distance(a, b)
        if (d > 2.5 || !a.online || !b.online) this.nearby.delete(key)
        if (d > 1.75 || this.nearby.has(key) || !(a.walking || b.walking)) continue
        if (ray(a, Math.atan2(b.y - a.y, b.x - a.x), d, terrain(r)) < d) continue
        this.nearby.add(key)
        if (!calm || now < this.quietUntil || !available(a) || !available(b)) continue
        pair = a.walking ? [a.id, b.id] : [b.id, a.id]
        this.quietUntil = now + 7
      }
    }
    return pair
  }
}
