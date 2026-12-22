import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRound, view } from '../src/game.ts'
import { Expression } from '../src/expression.ts'
import { layouts } from '../src/layout.ts'

function setup(venue = 'museum') {
  const r = createRound(
    [0, 1, 2].map((id) => ({ id, cat: id, online: true, volunteer: id === 2 })),
    () => 0,
    venue,
  )
  const [k, other] = r.keepers
  Object.assign(k, { x: 9, y: 10, a: Math.PI / 2 })
  Object.assign(other, { x: 11, y: 10 })
  return { r, k, other }
}
function look(r, movers = [], t = 0, dt = 0.1, face = new Expression(), gentle = false) {
  face.update(r.keepers[0], r, movers, 0, t, dt, gentle)
  return face
}
test('proximity tenses the face in five steps, then relaxes more slowly', () => {
  const { r, k } = setup()
  for (let fear = 0; fear <= 5; fear++) {
    k.fear = fear
    assert.equal(look(r).fear, fear / 5)
  }
  k.fear = 0
  const f = look(r)
  k.fear = 5
  look(r, [], 0.1, 0.1, f)
  const first = f.fear
  assert.ok(first > 0 && first < 1)
  k.fear = 0
  look(r, [], 0.2, 0.1, f)
  assert.ok(f.fear < first && first - f.fear < first / 2)
  k.caught = true
  assert.equal(look(r).fear, 1)
})

test('gaze follows public motion, never a hidden ghost, and leaves aim and game state untouched', () => {
  const { r, k, other } = setup()
  k.fear = 4
  Object.assign(r.ghost, { x: 7.5, y: 10 })
  const a = look(r, [], 1)
  r.ghost.x = 10.5
  assert.deepEqual(look(r, [], 1), a)
  assert.equal(look(view(r, other.id)).fear, 0)
  other.walking = true
  const saved = structuredClone(r)
  const glance = look(r)
  assert.ok(glance.gaze > glance.turn && glance.turn > 0)
  assert.deepEqual(r, saved)
  k.focus = true
  assert.ok(look(r).turn < glance.turn)
  other.walking = false
  assert.ok(look(r, [{ x: 7, y: 10 }]).turn < 0)
  assert.equal(look(r, [{ x: 0, y: 10 }]).turn, 0)
  other.down = true
  other.meow = 4
  assert.ok(look(r).surprise > 0)
  other.meow = 1
  assert.equal(look(r).surprise, 0)
})

test('local rattles, haunted rides and slams are directional, thunder and blackouts are global', () => {
  for (const venue of ['museum', 'waves']) {
    const { r, k } = setup(venue)
    for (const effect of [0, 4]) {
      r.effect = effect
      r.effectTime = effect === 4 ? 4 : 2.6
      const source = layouts[r.variant].targets[effect]
      Object.assign(k, { x: source.x + 2, y: source.y })
      const response = look(r)
      assert.ok(response.turn < 0 && response.surprise > 0)
      k.x += 14
      assert.equal(look(r).surprise, 0)
    }
    r.effect = -1
    r.flash = 0.8
    assert.equal(look(r).blink, 1)
    r.flash = 0.5
    assert.ok(look(r).blink === 0 && look(r).surprise > 0)
    r.flash = 0
    r.dark = 2.9
    assert.ok(look(r).surprise > 0.5)
  }
})

test('walking prompts glances, sleeping clears reactions and reduced motion retains a steady expression', () => {
  const { r, k } = setup()
  const still = look(r, [], 1)
  k.walking = true
  assert.ok(look(r, [], 1).gaze > still.gaze)
  k.fear = 4
  const pose = look(r, [], 2)
  r.flash = 0.82
  look(r, [], 2, 0.1, pose, true)
  assert.deepEqual(
    [pose.fear, pose.gaze, pose.turn, pose.blink, pose.twitch, pose.surprise],
    [0.8, 0, 0, 0, 0, 0],
  )
  k.down = true
  look(r, [], 2, 0.1, pose)
  assert.deepEqual(pose, new Expression())
})

test('tail bristles after a scare, settles more slowly and resets between rounds', () => {
  const { r, k } = setup()
  const pose = look(r)
  k.fear = 1
  look(r, [], 0.1, 0.1, pose)
  assert.equal(pose.puff, 0)
  k.fear = 5
  look(r, [], 0.2, 0.1, pose)
  assert.ok(pose.puff > 0 && pose.puff < pose.fear)
  for (let j = 0; j < 8; j++) look(r, [], 0.3 + j / 10, 0.1, pose)
  assert.ok(pose.puff > 0.98)
  k.fear = 0
  look(r, [], 1.2, 0.1, pose)
  assert.ok(pose.puff > pose.fear && pose.puff < 1)
  for (let j = 0; j < 40; j++) look(r, [], 1.3 + j / 10, 0.1, pose)
  assert.ok(pose.puff < 0.001)
  r.flash = 0.8
  look(r, [], 6, 0.1, pose)
  assert.ok(pose.puff > 0.5)
  pose.reset()
  assert.equal(pose.puff, 0)
  k.caught = true
  look(r, [], 7, 0.1, pose, true)
  assert.equal(pose.puff, 1)
  k.down = true
  look(r, [], 8, 0.1, pose)
  assert.equal(pose.puff, 0)
})
