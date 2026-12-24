import { distance, type Actor, type Round } from './game.ts'

const windowSeconds = 5.5
const sampleStep = 1 / 15
const freeze = 0.55

export type ReplayFrame = {
  round: Round
  progress: number
  history: readonly Round[]
}

function between(a: Actor, b: Actor | undefined, f: number) {
  // Do not glide through a wall during a dash, reconnect or seat change.
  if (!b || !a.online || !b.online || a.cat !== b.cat || distance(a, b) > 0.95) return a
  const angle = b.a - a.a
  return {
    ...a,
    x: a.x + f * (b.x - a.x),
    y: a.y + f * (b.y - a.y),
    a: a.a + f * Math.atan2(Math.sin(angle), Math.cos(angle)),
    spiritX: a.spiritX + f * (b.spiritX - a.spiritX),
    spiritY: a.spiritY + f * (b.spiritY - a.spiritY),
  }
}

// Owned by the TV, outside the state sent to phones. The round clock stops
// during a pause and is independent of video frame rate and network quality.
export class RoundReplay {
  private frames: Round[] = []

  clear() {
    this.frames.length = 0
  }
  record(r: Round) {
    const last = this.frames.at(-1)
    if (last && (last.result || (!r.result && last.time - r.time < sampleStep - 1e-6))) return
    this.frames.push({
      ...r,
      ghost: { ...r.ghost },
      keepers: r.keepers.map((k) => ({ ...k })),
      active: [...r.active],
    })
    while (this.frames[0].time - r.time > windowSeconds) this.frames.shift()
  }
  get ready() {
    const last = this.frames.at(-1)
    return !!last?.result && this.frames[0].time > last.time
  }
  at(seconds: number): ReplayFrame | undefined {
    if (!this.ready) return
    const first = this.frames[0],
      last = this.frames[this.frames.length - 1]
    const length = first.time - last.time
    // Let the final pounce or last beam land at half speed, then hold the outcome.
    const slow = Math.min(0.85, length / 2)
    if (seconds >= length + slow + freeze) return
    const elapsed = Math.max(0, Math.min(length, seconds - Math.max(0, seconds - (length - slow)) * 0.5))
    const time = elapsed === length ? last.time : first.time - elapsed
    let index = 0
    while (index + 1 < this.frames.length && this.frames[index + 1].time >= time) index++
    const a = this.frames[index],
      b = this.frames[index + 1] ?? a
    const f = a === b ? 0 : (a.time - time) / (a.time - b.time)
    const round: Round = {
      ...a,
      time,
      opacity: 1,
      beacon: b.beacon <= a.beacon ? a.beacon + (b.beacon - a.beacon) * f : a.beacon,
      result: '',
      ghost: between(a.ghost, b.ghost, f),
      keepers: a.keepers.map((k) =>
        between(
          k,
          b.keepers.find((other) => other.id === k.id),
          f,
        ),
      ),
      grab: a.victim === b.victim ? a.grab + (b.grab - a.grab) * f : a.grab,
    }
    return {
      round,
      progress: Math.min(1, seconds / (length + slow)),
      history: this.frames.slice(0, index + 1),
    }
  }
}
