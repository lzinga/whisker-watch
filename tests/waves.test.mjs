import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SHUTTLE_SPEED, clear, walk, shuttle, createRound, tick, idle, view, ray } from '../src/game.ts'
import { atmosphere } from '../src/ambience.ts'
import { layouts, terrain } from '../src/layout.ts'
import track from '../src/coaster.json' with { type: 'json' }

const plan = layouts.waves
const players = Array.from({ length: 8 }, (_, id) => ({ id, cat: id, online: true, volunteer: id === 0 }))
const round = (count = 7) => createRound(players.slice(0, count), () => 0, 'waves')

test('park is selectable for every party size, with two active chargers and a private ghost', () => {
  for (let n = 2; n <= 8; n++) {
    const r = round(n)
    assert.equal(r.variant, 'waves')
    assert.equal(view(r, -1).ghost.x, -100)
    assert.equal(view(r, 0).ghost.x, plan.ghost[0])
    assert.equal(r.keepers.length, n - 1)
    assert.ok(plan.cells[r.active[0]].x < 24 && plan.cells[r.active[1]].x > 24)
    for (const actor of [r.ghost, ...r.keepers]) assert.ok(clear(actor.x, actor.y, 0.2, terrain(r)))
  }
})

test('the three midway routes and both wings connect even with a closed gate', () => {
  for (const board of [plan, ...plan.closed]) {
    const queue = [plan.spawns[0].map((v) => Math.round(4 * v))],
      seen = new Set()
    while (queue.length) {
      const [x, y] = queue.pop(),
        key = x + 256 * y
      if (seen.has(key) || !clear(x / 4, y / 4, 0.2, board)) continue
      seen.add(key)
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    for (const [x, y] of [
      plan.ghost,
      ...plan.spawns,
      ...plan.stations,
      [44, 4],
      [44, 26],
      [4, 25],
      [4, 4],
      [24, 2.5],
      [23.5, 26.75],
      ...plan.rails.flatMap(([x, y, u, v]) => [
        [x, y],
        [u, v],
      ]),
    ]) {
      assert.ok(seen.has(Math.round(x * 4) + 256 * Math.round(y * 4)), 'unreachable ' + [x, y])
    }
  }
})

test('the ghost can haunt each ride from the far side of the park, and fences block beams', () => {
  for (const i of [0, 1, 2, 3]) {
    const r = round(),
      k = r.keepers[0]
    const [x, y, w] = plan.walls[i]
    Object.assign(k, { x: x - w / 2 - 0.72, y })
    assert.ok(clear(k.x, k.y, 0.2, plan))
    assert.ok(ray(k, 0, 4, plan) < 0.8)
    const cues = []
    tick(r, new Map([[0, { ...idle, trick: i }]]), 1 / 60, (e) => cues.push(e))
    assert.ok(cues.some((e) => e.kind === 'rattle' && e.ride === i))
    assert.equal(r.effect, i)
    assert.equal(k.fear, 3)
    assert.equal(view(r, k.id).ghost.x, -100)
    assert.ok(r.trick > 0)
  }
})

test('movement slides around the round plaza, instead of catching on the former square', () => {
  const r = round(),
    g = r.ghost
  assert.ok(clear(21.5, 12.5, 0.2, plan))
  assert.ok(!clear(24, 15, 0.2, plan))
  assert.ok(Math.abs(ray({ x: 20, y: 12.5 }, 0, 8, plan) - 2.66) < 0.03)
  assert.equal(ray({ x: 20, y: 12 }, 0, 8, plan), 8)
  Object.assign(g, { x: 20.3, y: 13.3 })
  for (let i = 0; i < 145; i++) {
    walk(g, { ...idle, x: 1 }, true, 1 / 60, plan)
    assert.ok(clear(g.x, g.y, 0.2, plan))
  }
  assert.ok(g.x > 26 && g.y < 12.1)
})
test('the cove and pond stop footsteps, flashlight rays and Dash landings', () => {
  const r = round()
  assert.equal(clear(1, 1, 0.2, plan), false)
  assert.equal(clear(17.1, 21.7, 0.2, plan), false)
  assert.ok(Math.abs(ray({ x: 15.15, y: 21.7 }, 0, 4, plan) - 1.1) < 0.02)
  Object.assign(r.ghost, { x: 44, y: 13.9, a: 0 })
  const bank = ray(r.ghost, 0, 8, plan)
  assert.ok(bank > 2 && bank < 2.75)
  tick(r, new Map([[0, { ...idle, dash: true }]]), 1 / 60, () => {})
  for (let i = 0; i < 20; i++) tick(r, new Map(), 1 / 60, () => {})
  assert.equal(r.dashLeft, 0)
  assert.ok(r.ghost.x <= 44 + bank - 0.199 && r.ghost.x > 46)
  assert.ok(clear(r.ghost.x, r.ghost.y, 0.2, plan))
})
test('a shuttle follows each bend at steady speed with a clear landing along the whole route', () => {
  for (const i of plan.rails.keys()) {
    let prev = shuttle(i, 240, 240, plan)
    for (let n = 1; n <= 600; n++) {
      const next = shuttle(i, 240 - n / 60, 240, plan)
      assert.ok(clear(next.x, next.y, 0.35, plan))
      const d = Math.hypot(next.x - prev.x, next.y - prev.y)
      assert.ok(d <= SHUTTLE_SPEED / 60 + 1e-6)
      if (n < 340) assert.ok(d > SHUTTLE_SPEED / 60 - 0.001)
      prev = next
    }
  }
})
test('Blender export contains the rides and a closed train path with three inversions', () => {
  const data = readFileSync('public/waves.mesh')
  const names = new Set()
  let offset = 0
  while (offset < data.length) {
    names.add(data.toString('utf8', offset, offset + 24).split('\0')[0])
    offset += 32 + 13 * data.readUInt32LE(offset + 24) + 4 * data.readUInt32LE(offset + 28)
  }
  assert.equal(offset, data.length)
  for (const name of [
    'waves',
    'lake',
    'wildThing',
    'train',
    'poolDeck',
    'surf',
    'slides',
    'carousel',
    'ferris',
    'cabin11',
    'float2',
  ])
    assert.ok(names.has(name), name)
  assert.deepEqual(track[0].slice(1), track.at(-1).slice(1))
  let upsideDown = 0
  for (const [i, p] of track.entries()) {
    if (i) assert.ok(p[0] > track[i - 1][0])
    if (i && p[9] < 0 && track[i - 1][9] >= 0) upsideDown++
    for (const j of [4, 7, 10]) assert.ok(Math.abs(Math.hypot(...p.slice(j, j + 3)) - 1) < 0.0001)
  }
  assert.equal(upsideDown, 3)
})

test('park ambience follows public keepers while the museum has its own indoor beds', () => {
  const r = round(2),
    state = { venue: 'waves', stage: 'hunt', round: r }
  const keeper = r.keepers[0]
  Object.assign(keeper, { x: 10, y: 12 })
  const left = atmosphere(state)
  assert.ok(left.train > 0.5)
  assert.deepEqual(left.levels.slice(0, 2), [0, 0])
  Object.assign(r.ghost, { x: 37, y: 11 })
  assert.deepEqual(atmosphere(state), left)
  Object.assign(keeper, { x: 37, y: 11 })
  const right = atmosphere(state)
  assert.equal(right.train, 0)
  assert.ok(right.levels[3] > left.levels[3])
  keeper.down = true
  assert.deepEqual(atmosphere(state).levels, left.levels)
  r.dark = 3
  assert.equal(atmosphere(state).dark, true)
  state.stage = 'paused'
  assert.equal(atmosphere(state).dark, false)
  assert.ok(atmosphere(state).levels[2] < left.levels[2])
  const lobby = atmosphere({ stage: 'lobby', venue: 'museum' })
  assert.ok(lobby.levels[0] > 0 && lobby.levels[1] > 0)
  assert.deepEqual(lobby.levels.slice(2), [0, 0])
})
