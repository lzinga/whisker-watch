import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layouts } from '../src/layout.ts'
import { applyChanges, pack } from '../src/link.ts'
import { clear, createRound, tick, view, idle, tryPounce } from '../src/game.ts'
import { pad, beaconStrength, cycle, cooldown, sweep, stepBeacon, bearing, shining } from '../src/beacon.ts'
import { Practice } from '../src/practice.ts'

const hall = layouts.bay
const players = Array.from({ length: 8 }, (_, id) => ({ id, cat: id, online: true, volunteer: !id }))
const start = (n = 5) => createRound(players.slice(0, n), () => 0.4, 'bay')
const noop = () => {}
test('Haunts follow the four landmarks, including the round tower wall', () => {
  const r = start(2)
  for (const [i, landmark] of hall.exhibits.entries()) {
    assert.ok(!clear(landmark.x, landmark.y, 0.2, hall))
    const [x, y, w, d] = hall.walls[i]
    Object.assign(r.keepers[0], { x, y: y + d / 2 + 0.39 })
    r.effectTime = r.trick = 0
    tick(r, new Map([[0, { ...idle, trick: i }]]), 1 / 60, noop)
    assert.equal(r.effect, i)
    assert.ok(r.keepers[0].fear >= 3, 'missing warning at landmark ' + i)
  }
})
test('The dock, rope bridge, cottage, tower and all spawn and oil sites stay connected with either gate shut', () => {
  for (const plan of [hall, ...hall.closed]) {
    const visited = new Set()
    const queue = [[Math.round(pad.x * 4), Math.round(pad.y * 4)]]
    while (queue.length) {
      const [x, y] = queue.pop()
      const id = x + 256 * y
      if (visited.has(id) || !clear(x / 4, y / 4, 0.2, plan)) continue
      visited.add(id)
      queue.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1])
    }
    for (const [x, y] of [
      hall.ghost,
      ...hall.spawns,
      ...hall.stations,
      [38, 23.8],
      [26.15, 22],
      [18.9, 18.5],
      [30, 11.5],
      [5.25, 11.5],
      [14.6, 15.6],
    ]) {
      assert.ok(clear(x, y, 0.2, plan), 'blocked ' + [x, y])
      assert.ok(visited.has(Math.round(x * 4) + Math.round(y * 4) * 256), 'unreachable ' + [x, y])
    }
    for (const [x, y] of [
      [14.6, 10.9],
      [16, 18.9],
      [31, 20.5],
      [28, 13.3],
      [28.5, 25],
    ])
      assert.equal(clear(x, y, 0.2, plan), false, 'should be blocked ' + [x, y])
  }
})
test('The switch needs a free cat, runs once per cooldown and respects Blackout', () => {
  const r = start(8),
    k = r.keepers[0],
    events = []
  Object.assign(k, pad)
  const step = (dt) => stepBeacon(r, dt, (e) => events.push(e.kind))
  for (const [key, value] of [
    ['online', false],
    ['down', true],
    ['caught', true],
  ]) {
    k[key] = value
    step(1)
    assert.equal(r.beacon, 0)
    k[key] = !value
  }
  r.dark = 1
  step(1)
  assert.equal(r.beacon, 0)
  r.dark = 0
  step(0.1)
  assert.equal(r.beacon, cycle)
  const a = bearing(r)
  step(sweep / 2)
  assert.ok(Math.abs(bearing(r) - a - Math.PI) < 1e-6)
  step(sweep / 2)
  assert.equal(shining(r), false)
  assert.equal(r.beacon, cooldown)
  step(cooldown - 0.5)
  assert.deepEqual(events, ['beacon'])
  step(0.5)
  assert.deepEqual(events, ['beacon', 'beacon'])
})
test('Sweep reveals, blocks a pounce and breaks a grab without damage, then restores privacy', () => {
  const r = start(2),
    k = r.keepers[0]
  Object.assign(r.ghost, { x: 10.6, y: 13.75 })
  Object.assign(k, { x: 11.4, y: 13.75, a: 0 })
  assert.equal(view(r, -1).ghost.x, -100)
  assert.equal(tryPounce(r, noop), true)
  r.beacon = cycle
  const sounds = []
  const frame = () => tick(r, new Map([[0, { ...idle, pounce: true }]]), 1 / 60, (e) => sounds.push(e.kind))
  frame()
  assert.equal(r.lit, true)
  assert.equal(r.victim, -1)
  assert.equal(k.caught, false)
  assert.ok(sounds.includes('save'))
  assert.ok(view(r, -1).opacity > 0.8)
  r.pounce = 0
  frame()
  assert.equal(r.victim, -1)
  assert.equal(r.hp, 100)
  r.dark = 1
  frame()
  assert.equal(view(r, -1).ghost.x, -100)
  assert.equal(r.victim, k.id)
})
test('Cottage shelters the ghost, and the same beam reaches outdoor paths on both sides', () => {
  const r = start()
  r.beacon = cycle - sweep * (1 - bearing(r) / (2 * Math.PI))
  assert.equal(beaconStrength(r, { x: 30, y: 11 }), 0)
  assert.ok(beaconStrength(r, { x: 22, y: 11 }) > 0.8)
  assert.ok(beaconStrength(r, { x: 36.5, y: 11 }) > 0.8)
  assert.equal(beaconStrength(r, { x: 22, y: 15 }), 0)
})
test('Phone patches carry the timer and reject invalid beacon data', () => {
  const r = start(),
    base = pack(r)
  r.beacon = 27.53
  const field = pack(r).findIndex((v, i) => v !== base[i])
  const copy = start()
  assert.equal(applyChanges(copy, [field, 34000]), false)
  assert.equal(applyChanges(copy, [field, 27530]), true)
  assert.equal(copy.beacon, r.beacon)
})
test('Walk right from the practice spawn to turn on the tower', () => {
  const p = new Practice(0, 'bay')
  const events = []
  p.keys.add('d')
  for (let i = 1; i <= 55; i++) p.step((i * 1000) / 60, { ...idle }, (e) => events.push(e.kind))
  assert.ok(shining(p.state.round))
  assert.equal(events.filter((e) => e === 'beacon').length, 1)
})
