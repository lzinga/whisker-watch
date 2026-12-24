import cats from './cats.json' with { type: 'json' }
import type { Actor, Point } from './game.ts'
import { keeperLabel, lowOil } from './lantern.ts'

export const LOCATE_TIME = 2000
export const LOCATE_COOLDOWN = 3000

// Seat IDs survive a reconnect and a cat change. Use the same solid silhouettes
// in SVG on the controller and on the TV canvas, independent of emoji fonts.
export const markers = [
  { name: 'Star', path: 'M12 1 15.3 8 23 9 17.4 14.5 18.8 22 12 18.4 5.2 22 6.6 14.5 1 9 8.7 8Z' },
  { name: 'Heart', path: 'M12 22C9 19 1 14 1 8A6 6 0 0 1 12 5A6 6 0 0 1 23 8C23 14 15 19 12 22Z' },
  { name: 'Bolt', path: 'M13 1H22L14 10H21L5 24L9 14H2Z' },
  { name: 'Moon', path: 'M18 2A11 11 0 1 0 22 17A10 10 0 0 1 18 2Z' },
  { name: 'Diamond', path: 'M12 0 23 12 12 24 1 12Z' },
  {
    name: 'Flower',
    path: 'M7 7C5-1 19-1 17 7C25 5 25 19 17 17C19 25 5 25 7 17C-1 19-1 5 7 7ZM15 12A3 3 0 1 0 9 12A3 3 0 1 0 15 12Z',
  },
  { name: 'Triangle', path: 'M12 1 24 22H0Z' },
  { name: 'Crown', path: 'M1 5 7 11 12 2 17 11 23 5 21 20H3Z' },
]
const icons: Path2D[] = []
export const ringColor = (cat: number) => cats[cat].ring

// The pulse follows the moving keeper. A steady halo replaces the motion when requested.
export function locatePulse(start: number | undefined, now: number, still: boolean) {
  if (start === undefined || now - start >= LOCATE_TIME) return 0
  const phase = Math.max(0, now - start) / LOCATE_TIME
  return still ? 1 : 0.5 - 0.5 * Math.cos(phase * Math.PI * 4)
}

export type Box = Point & { w: number; h: number }
type Anchor = Point & { keeper: Actor }
type Tag = Box & { anchor: Anchor; text: string; size: number; tint: string; slot: number }
type Choice = { slot: number; clearSince?: number }
const ink = '#080e24'
const overlap = (a: Box, b: Box) => {
  const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  if (dx <= 0) return 0
  return dx * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
}
function caption(k: Actor) {
  const name = cats[k.cat].name
  if (k.caught) return name + ' · HELP!'
  if (!k.down) return keeperLabel(k, name)
  const sleep =
    k.meow > 2.7
      ? 'MEOW!'
      : k.revive
        ? 'Reviving…'
        : k.wake
          ? 'Wake in ' + Math.ceil(k.wake) + 's'
          : 'Z z z'
  return name + ' · ' + sleep
}

// Both TV renderers supply anchors at the centers of the visible cats in canvas pixels.
export class TvLabels {
  private choices = new Map<number, Choice>()
  private widths = new Map<string, number>()
  private size = 0
  readonly signs: Box[] = []
  reset() {
    this.choices.clear()
    this.widths.clear()
    this.signs.length = 0
  }
  place(
    anchors: Anchor[],
    w: number,
    h: number,
    unit: number,
    big: boolean,
    now: number,
    measure: (text: string, size: number) => number,
    showSymbols = false,
    locators?: ReadonlyMap<number, number>,
  ) {
    const font = Math.max((14 * w) / 1920, (big ? 0.74 : 0.54) * unit)
    if (this.size !== font) {
      this.size = font
      this.widths.clear()
      this.choices.clear()
    }
    const tags: Tag[] = []
    const avoid = this.signs
    // Leave the top score, ghost health and corner controls visible on narrow TVs too.
    const score = Math.min(w * 0.55, Math.max(w * 0.29, 400 * Math.min(1, w / 1040)))
    const hud = Math.max(h * 0.104, 76 * Math.min(1, w / 1040))
    avoid.push(
      { x: (w - score) / 2, y: 0, w: score, h: hud },
      { x: 0, y: 0, w: w * 0.15, h: hud },
      { x: w * 0.84, y: 0, w: w * 0.16, h: hud },
      { x: w * 0.31, y: h * 0.93, w: w * 0.38, h: h * 0.07 },
    )
    const r = (big ? 0.8 : 0.69) * unit
    const bodies = anchors.map((a) => ({ x: a.x - r, y: a.y - r, w: 2 * r, h: 2 * r }))
    for (const anchor of anchors) {
      const { keeper: k, x, y } = anchor
      const locating = now - (locators?.get(k.id) ?? -Infinity) < LOCATE_TIME
      const oil = lowOil(k) || k.refill > 0
      const text = k.caught || k.down || locating || oil ? caption(k) : ''
      if (!text && !showSymbols) {
        this.choices.delete(k.id)
        continue
      }
      const size = k.down ? font * 0.81 : oil && !k.caught ? Math.max(font, w / 88) : font
      let width = this.widths.get(text)
      if (width === undefined) {
        width = text ? measure(text, size) : 0
        this.widths.set(text, width)
      }
      const widthPad = (text ? (showSymbols ? 1.68 : 0.82) : 1.09) * size
      const tag: Tag = {
        x: 0,
        y: 0,
        w: width + widthPad,
        h: size * (text ? 1.34 : 1.09),
        anchor,
        text,
        size,
        tint: ringColor(k.cat),
        slot: 0,
      }
      const previous = this.choices.get(k.id)
      const gap = font * 0.18
      const line = tag.h + gap
      // Fan out to the sides before stacking. A second row can hide a pointer
      // behind the first label, especially when two cats share the same spot.
      // Stable seat order keeps nearby cats from swapping rows on each crossing.
      let best = Infinity,
        homeClear = false
      const q = { x: 0, y: 0, w: tag.w, h: tag.h }
      for (let slot = 0; slot < 14; slot++) {
        const side = slot >= 2 && slot < 8
        const offset = (slot % 2 ? 1 : -1) * (r + gap + tag.w / 2)
        q.x = side ? x + offset - tag.w / 2 : Math.min(w - gap - tag.w, Math.max(gap, x - tag.w / 2))
        if (q.x < 0 || q.x + tag.w > w) continue
        const rise = slot < 8 ? 0 : Math.floor(slot / 2) - 3
        if (side) q.y = y - tag.h / 2 + (slot < 4 ? 0 : slot < 6 ? -line : line)
        else q.y = slot % 2 ? y + r + gap + rise * line : y - r - gap - tag.h - rise * line
        if (q.y < gap || q.y + tag.h > h - gap) continue
        let penalty = 0
        for (const other of tags) penalty += overlap(q, other) * 6
        for (const other of avoid) penalty += overlap(q, other) * 2
        for (const body of bodies) penalty += overlap(q, body)
        if (slot === 0) homeClear = penalty === 0
        const held = previous?.slot === slot
        // Require a clear stretch before returning to the home position.
        const keep = held && (!homeClear || now - (previous.clearSince ?? now) < 400)
        const cost = penalty / (tag.w * tag.h) + (keep ? -0.075 : 0.003 * slot)
        if (cost < best) {
          tag.x = q.x
          tag.y = q.y
          tag.slot = slot
          best = cost
        }
        if (
          penalty === 0 &&
          (keep || (!slot && (!previous?.slot || now - (previous.clearSince ?? now) >= 400)))
        )
          break
      }
      this.choices.set(k.id, {
        slot: tag.slot,
        clearSince: homeClear ? (previous?.clearSince ?? now) : undefined,
      })
      tags.push(tag)
    }
    this.signs.length = 0
    return tags
  }
  draw(
    c: CanvasRenderingContext2D,
    anchors: Anchor[],
    unit: number,
    big: boolean,
    now: number,
    locators?: ReadonlyMap<number, number>,
    showSymbols = false,
  ) {
    c.save()
    const tags = this.place(
      anchors,
      c.canvas.width,
      c.canvas.height,
      unit,
      big,
      now,
      (s, size) => {
        c.font = '1000 ' + size + 'px Nunito'
        return c.measureText(s).width
      },
      showSymbols,
      locators,
    )
    c.lineCap = 'round'
    for (const tag of tags) {
      const { x, y, w, h, anchor, size, tint } = tag
      if (!tag.slot && Math.abs(x + w / 2 - anchor.x) < 1) continue
      const dx = anchor.x - Math.max(x + h / 2, Math.min(x + w - h / 2, anchor.x))
      const dy = anchor.y - Math.max(y, Math.min(y + h, anchor.y))
      const dist = Math.hypot(dx, dy) || 1
      const tx = anchor.x - (dx / dist) * unit * 0.36,
        ty = anchor.y - (dy / dist) * unit * 0.36
      c.beginPath()
      c.moveTo(anchor.x - dx, anchor.y - dy)
      c.lineTo(tx, ty)
      c.strokeStyle = ink
      c.lineWidth = size * 0.23
      c.stroke()
      c.strokeStyle = tint
      c.lineWidth = size * 0.11
      c.stroke()
      c.fillStyle = tint
      c.beginPath()
      c.arc(tx, ty, size * 0.13, 0, Math.PI * 2)
      c.fill()
    }
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    for (const { x, y, w, h, size, tint, text, anchor } of tags) {
      const k = anchor.keeper
      const locating = now - (locators?.get(k.id) ?? -Infinity) < LOCATE_TIME
      if (!text) {
        c.save()
        c.translate(x + 0.045 * size, y + 0.045 * size)
        c.scale(size / 24, size / 24)
        const icon = (icons[k.id] ??= new Path2D(markers[k.id].path))
        c.lineWidth = 4
        c.lineJoin = 'round'
        c.strokeStyle = ink
        c.stroke(icon)
        c.fillStyle = tint
        c.fill(icon, 'evenodd')
        c.restore()
        continue
      }
      c.beginPath()
      c.roundRect(x, y, w, h, h / 2)
      const oil = !k.caught && !k.down && !locating && lowOil(k) && !k.refill
      c.fillStyle = locating ? tint : oil ? (k.battery ? '#ffce61' : '#ff907b') : '#080e24ea'
      c.fill()
      c.lineWidth = Math.max(1, size * 0.06)
      c.strokeStyle = locating ? '#ffffff' : tint + '75'
      c.stroke()
      if (showSymbols) {
        c.save()
        c.translate(x + 0.22 * size, y + (h - 0.86 * size) / 2)
        c.scale((size * 0.86) / 24, (size * 0.86) / 24)
        c.fillStyle = locating || oil ? ink : tint
        c.fill((icons[k.id] ??= new Path2D(markers[k.id].path)), 'evenodd')
        c.restore()
      }
      c.font = '1000 ' + size + 'px Nunito'
      c.fillStyle =
        locating || oil ? ink : k.caught ? '#ff9789' : k.down ? '#ffbbe3' : k.gold ? '#ffda75' : tint
      c.fillText(text, x + size * (showSymbols ? 1.28 : 0.41), y + h / 2 + size * 0.04)
    }
    c.restore()
  }
}
