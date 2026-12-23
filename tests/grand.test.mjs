import test from 'node:test'
import assert from 'node:assert/strict'
import { createRound, joinHunt, tick, clear, idle, view, sees, ray, REFILL, CAPACITY } from '../src/game.ts'
import { layouts, terrain } from '../src/layout.ts'

const seats = Array.from({ length: 8 }, (_, id) => ({ id, cat: id, online: true, volunteer: id === 0 }))
const game = (n = 7) => createRound(seats.slice(0, n), () => 0)
const step = (r, cmd = {}) => tick(r, new Map([[r.ghostId, { ...idle, ...cmd }]]), 1 / 60, () => {})

test('the number of online players at the draw selects and locks the floor', () => {
  const group = seats.map((s) => ({ ...s, online: s.id < 4 }))
  const r = createRound(group)
  assert.equal(r.variant, 'gallery')
  for (const s of seats.slice(4)) assert.ok(joinHunt(r, s))
  assert.equal(r.variant, 'gallery')
  assert.equal(new Set(r.keepers.map((k) => [k.x, k.y].join())).size, 7)
  for (const count of [5, 6, 7, 8]) {
    const big = game(count)
    for (const id of [-1, 0, 1]) assert.equal(view(big, id).variant, 'grand')
    assert.equal(big.keepers.length, count - 1)
    assert.equal(view(big, -1).ghost.x, -100)
  }
})

test('all entries, chargers and outer escape routes stay connected when either gate drops', () => {
  const plan = layouts.grand
  for (const board of [plan, ...plan.closed]) {
    const queue = [[4, 4]],
      visited = new Set()
    while (queue.length) {
      const [x, y] = queue.pop(),
        key = x + 256 * y
      if (visited.has(key) || !clear(x / 4, y / 4, 0.2, board)) continue
      visited.add(key)
      queue.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1])
    }
    for (const [x, y] of [plan.ghost, ...plan.spawns, ...plan.stations, [47, 1], [47, 29], [1, 29]]) {
      assert.ok(visited.has(Math.round(x * 4) + Math.round(y * 4) * 256), 'unreachable ' + [x, y])
    }
  }
})

test('the east screens block beams and ordinary movement but allow a Dash escape', () => {
  const r = game(),
    k = r.keepers[0]
  Object.assign(r.ghost, { x: 42.8, y: 21.9, a: Math.PI })
  Object.assign(k, { x: 40.8, y: 21.9, a: 0 })
  const board = terrain(r)
  assert.ok(ray(k, 0, 3.4, board) < 0.5)
  assert.equal(sees(k, r.ghost, board), false)
  for (let i = 0; i < 12; i++) step(r, { x: -1 })
  assert.ok(r.ghost.x > 42.5)
  assert.equal(r.exposure, 0)
  assert.equal(view(r, -1).ghost.x, -100)
  step(r, { dash: true })
  assert.ok(r.dashLeft > 0)
  for (let i = 0; i < 20; i++) step(r)
  assert.equal(r.dashLeft, 0)
  assert.ok(r.ghost.x < 40.8)
  assert.ok(clear(r.ghost.x, r.ghost.y, 0.2, board))
  // Turn the keeper towards the landing spot. The same code should reveal it here.
  k.a = Math.PI
  step(r)
  assert.ok(r.lit)
  assert.equal(view(r, -1).ghost.x, r.ghost.x)
})

test('a single pulse charges teammates already on the pad and moves it only once', () => {
  const r = game(8)
  const [a, b, sleeping, away] = r.keepers
  const [old, other] = r.active
  const pad = layouts.grand.cells[old]
  Object.assign(a, pad, { battery: 4 })
  Object.assign(sleeping, pad, { battery: 2, down: true, wake: 10 })
  Object.assign(away, pad, { battery: 1, online: false })
  for (let i = 0; i < 20; i++) step(r)
  Object.assign(b, pad, { battery: 7, dim: true })
  const events = []
  for (let i = 0; i < 19; i++) tick(r, new Map(), 1 / 60, (e) => events.push(e))
  assert.deepEqual(
    events.filter((e) => e.kind === 'charge'),
    [{ kind: 'charge', only: [a.id, b.id] }],
  )
  for (const k of [a, b]) {
    assert.equal(k.battery, CAPACITY)
    assert.equal(k.refill, 0)
    assert.ok(!k.dim)
  }
  assert.equal(sleeping.battery, 2)
  assert.equal(away.battery, 1)
  assert.notEqual(r.active[0], old)
  assert.equal(r.active[1], other)
})
test('the ten sockets rotate independently with one lit charger per wing', () => {
  const r = game(),
    plan = layouts.grand
  for (const slot of [0, 1, 1, 0, 1, 0]) {
    const k = r.keepers[0],
      old = r.active[slot],
      other = r.active[1 - slot]
    Object.assign(k, plan.cells[old], { battery: 3 })
    for (let i = 0; i <= 60 * REFILL + 1; i++) step(r)
    assert.ok(k.battery > CAPACITY - 1)
    assert.notEqual(r.active[slot], old)
    assert.equal(r.active[1 - slot], other)
    assert.ok(plan.cells[r.active[0]].x < 24 && plan.cells[r.active[1]].x > 24)
  }
})
