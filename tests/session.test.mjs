import { yowls } from '../src/yowls.ts'
import { bayTheme, bayBell } from '../src/bay-score.ts'
import { terrain } from '../src/layout.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { command, createRound, tick, view, idle, clear } from '../src/game.ts'

test('input is sanitized, stale or malformed axes cannot teleport a cat', () => {
  assert.deepEqual(command({ x: Infinity, y: NaN, focus: 'true', dash: 1, pounce: 'yes' }), idle)
  assert.equal(command({ u: 1e4 }).u, 1)
  assert.equal(command({ x: -50 }).x, -1)
})

test('eight players can complete repeated hunts with no out-of-bounds or stale scoring', () => {
  const seats = Array.from({ length: 8 }, (_, id) => ({
    id,
    cat: 7 - id,
    volunteer: id === 5 || id === 7,
    online: true,
  }))
  const inputs = new Map(seats.map(({ id }) => [id, { ...idle, x: Math.cos(id), y: Math.sin(id) }]))
  for (const roll of [0, 0.99]) {
    const r = createRound(seats, () => roll)
    assert.equal(r.ghostId, roll === 0 ? 5 : 7)
    assert.equal(r.keepers.length, 7)
    assert.equal(r.time, 240)
    assert.equal(r.bells, 0)
    assert.equal(r.hp, 100)
    for (let frame = 0; frame < 14402 && !r.result; frame++) {
      if (frame % 140 === 0) {
        for (const c of inputs.values()) {
          ;[c.x, c.y] = [c.y, -c.x]
          c.focus = !c.focus
        }
      }
      inputs.get(r.ghostId).dash = frame % 271 === 0
      inputs.get(r.ghostId).pounce = frame % 431 === 0
      inputs.get(r.ghostId).blackout = frame % 1100 === 0
      inputs.get(r.ghostId).trick = frame % 1080 === 0 ? 4 : -1
      tick(r, inputs, 1 / 60, () => {})
      if (frame % 30 === 0) {
        // The ghost can be inside a thin wall in flight. The landing must be clear.
        const g = r.ghost
        assert.ok(
          clear(g.x + Math.cos(g.a) * r.dashLeft, g.y + Math.sin(g.a) * r.dashLeft, 0.2, terrain(r)),
        )
        for (const a of r.keepers) assert.ok(clear(a.x, a.y, 0.2, terrain(r)))
      }
    }
    assert.ok(r.result)
    const result = JSON.stringify(r)
    tick(r, inputs, 1 / 60, () => assert.fail('ended game emitted an event'))
    assert.equal(JSON.stringify(r), result)
  }
})

test('all recordings and tracks ship in the static site', () => {
  const clips = readdirSync('public/audio', { recursive: true }).filter((n) => n.endsWith('.mp3'))
  assert.equal(new Set(yowls).size, 6)
  const bay = [bayTheme, bayBell, 'bay/foghorn']
  assert.equal(clips.length, 38 + yowls.length + bay.length)
  const paths = new Set(clips.map((path) => path.replaceAll('\\', '/')))
  for (const call of [...yowls, ...bay]) assert.ok(paths.has(call + '.mp3'), call)
  assert.ok(paths.has('silas.mp3'))
  for (const part of ['sneak', 'chase', 'drift', 'finale']) assert.ok(paths.has('hall/' + part + '.mp3'))
  assert.ok(paths.has('foley/lantern-hit.mp3'))
  for (const place of ['lake', 'crickets', 'coaster', 'draft', 'chimes'])
    assert.ok(clips.some((file) => file.endsWith(place + '.mp3')))
  for (const file of ['ghouls.mp3', 'manor.mp3', 'mansion.mp3']) assert.ok(clips.includes(file))
})
