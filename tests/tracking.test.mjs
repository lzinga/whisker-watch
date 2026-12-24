import { test } from 'node:test'
import assert from 'node:assert/strict'
import cats from '../src/cats.json' with { type: 'json' }
import { createRound } from '../src/game.ts'
import { TvLabels, locatePulse, LOCATE_TIME, LOCATE_COOLDOWN, markers, ringColor } from '../src/tracking.ts'

function keepers() {
  const players = Array.from({ length: 8 }, (_, id) => ({
    id,
    cat: [10, 11, 9, 0, 1, 2, 6, 8][id],
    online: true,
    volunteer: id === 7,
  }))
  return createRound(players, () => 0.3, 'waves').keepers
}
const measure = (s, size) => s.length * size * 0.56
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

test('controller colors match the knit on every cat', () => {
  cats.forEach((cat, i) => assert.equal(ringColor(i), '#' + cat.sweater))
})

test('TV oil countdown works without Find Me, yields to rescues and clears after refilling', () => {
  const [keeper] = keepers()
  const labels = new TvLabels()
  const tag = () => labels.place([{ keeper, x: 420, y: 240 }], 1280, 720, 22, false, 10, measure)[0]?.text
  keeper.battery = 10
  assert.match(tag(), /Oil 10s/)
  keeper.focus = true
  assert.match(tag(), /Oil 5s/)
  keeper.battery = 0
  assert.match(tag(), /Dim · Get oil/)
  keeper.caught = true
  assert.match(tag(), /HELP!/)
  keeper.caught = false
  keeper.refill = 0.2
  assert.match(tag(), /Filling/)
  keeper.refill = 0
  keeper.battery = 30
  assert.equal(tag(), undefined)
})

test('well supplied cats only need Find Me and rescue labels', () => {
  const anchors = keepers().map((keeper, i) => ({ keeper, x: 150 + i * 200, y: 450 }))
  const layout = new TvLabels()
  const place = (now, locators) => layout.place(anchors, 1600, 900, 28, true, now, measure, false, locators)
  assert.deepEqual(place(0), [])
  const target = anchors[2].keeper
  const locating = new Map([[target.id, 10]])
  const tags = place(11, locating)
  assert.equal(tags.length, 1)
  assert.ok(tags[0].text.startsWith(cats[target.cat].name))
  assert.deepEqual(place(10 + LOCATE_TIME, locating), [])
  target.caught = true
  assert.match(place(4000)[0].text, /HELP!/)
  target.caught = false
  target.down = true
  assert.equal(place(4100).length, 1)
})

test('every seat has a distinct optional symbol matching its ring', () => {
  assert.equal(new Set(markers.map((m) => m.path)).size, 8)
  const tags = new TvLabels().place(
    keepers().map((keeper, i) => ({ keeper, x: 200 + i * 200, y: 450 })),
    1600,
    900,
    28,
    true,
    0,
    measure,
    true,
  )
  assert.equal(tags.length, 7)
  for (const tag of tags) {
    const k = tag.anchor.keeper
    assert.ok(markers[k.id].name)
    assert.equal(tag.tint, ringColor(k.cat))
    assert.match(tag.tint, /^#[0-9a-f]{6}$/)
    assert.ok(tag.size > 28 * 0.57)
  }
})

test('a seven-cat pileup keeps tags separate, including sleeping and captured cats', () => {
  const crew = keepers()
  crew[0].caught = true
  crew[1].down = true
  crew[1].wake = 8
  crew[2].battery = 0
  for (const w of [1040, 1280, 1850]) {
    const layout = new TvLabels()
    const tags = layout.place(
      crew.map((keeper) => ({ keeper, x: w / 2, y: w * 0.28 })),
      w,
      (w * 9) / 16,
      w / 57,
      true,
      0,
      measure,
      true,
    )
    assert.equal(tags.length, 7)
    assert.match(tags[0].text, /HELP!/)
    assert.match(tags[1].text, /Wake in 8s/)
    assert.match(tags[2].text, /Dim · Get oil/)
    for (const [i, tag] of tags.entries()) {
      assert.ok(tags.slice(0, i).every((other) => !overlaps(tag, other)))
      assert.ok(tag.x >= 0 && tag.x + tag.w <= w && tag.y >= 0 && tag.y + tag.h <= (w * 9) / 16)
    }
  }
})
test('avoid oil signs and do not jump back the instant a crossing clears', () => {
  const [keeper] = keepers(),
    layout = new TvLabels()
  const place = (now) =>
    layout.place([{ keeper, x: 530, y: 330 }], 1040, 585, 18, true, now, measure, true)[0]
  const original = place(0)
  assert.equal(original.slot, 0)
  layout.signs.push(original)
  const moved = place(100)
  assert.notEqual(moved.slot, 0)
  assert.ok(!overlaps(moved, original))
  assert.equal(place(200).slot, moved.slot)
  assert.equal(place(500).slot, moved.slot)
  assert.equal(place(601).slot, 0)
})

test('Find me follows a two-second pulse and respects reduced motion', () => {
  assert.equal(locatePulse(undefined, 10, false), 0)
  assert.equal(locatePulse(10, 510, false), 1)
  assert.equal(locatePulse(10, 1010, false), 0)
  assert.equal(locatePulse(10, 1510, false), 1)
  assert.equal(locatePulse(10, 1010, true), 1)
  assert.equal(locatePulse(10, 10 + LOCATE_TIME, true), 0)
  assert.ok(LOCATE_COOLDOWN >= LOCATE_TIME)
})
