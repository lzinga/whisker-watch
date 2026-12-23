import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HallDirector, handoff } from '../src/hall-score.ts'
import { createRound } from '../src/game.ts'

const fixture = () =>
  createRound(
    [0, 1, 2].map((id) => ({ id, cat: id, online: true, volunteer: id === 0 })),
    () => 0,
  )

test('both quiet themes use a two-beat turnaround into and out of the recording', () => {
  for (const [venue, bpm] of [
    ['museum', 78],
    ['waves', 72],
  ]) {
    const slow = 60 / bpm,
      fast = 60 / 109
    const start = { section: 'quiet', venue, downbeat: 1, bar: 0 }
    const rise = handoff(start, 'hall/sneak', venue, 3.2)
    assert.ok(Math.abs((rise.at - 1) / slow - Math.round((rise.at - 1) / slow)) < 1e-8)
    assert.ok(Math.abs(rise.next.downbeat - rise.at - slow - fast) < 1e-8)
    const settle = handoff(rise.next, 'quiet', venue, 8)
    assert.equal(settle.outgoing, fast)
    assert.equal(settle.incoming, slow)
    assert.ok(Math.abs(settle.next.downbeat - settle.at - fast - slow) < 1e-8)
  }
})

test('the arrangement keeps its place across a chase and a loop boundary', () => {
  const bar = 240 / 109
  const start = { section: 'hall/sneak', venue: 'museum', downbeat: 0.5, bar: 6 }
  const chase = handoff(start, 'hall/chase', 'museum', 0.5 + 2.1 * bar)
  assert.equal(chase.next.bar, 1)
  assert.ok(Math.abs(chase.next.downbeat - 0.5 - 3 * bar) < 1e-8)
  const finish = handoff(chase.next, 'hall/finale', 'museum', chase.next.downbeat + 0.3)
  assert.equal(finish.next.bar, 2)
  assert.ok(Math.abs(finish.next.downbeat - 0.5 - 4 * bar) < 1e-8)
})

test('a brief lantern hit gets a phrase, a retreat and a return to quiet music', () => {
  const d = new HallDirector(),
    r = fixture()
  assert.equal(d.section(r, 7, 0), 'quiet')
  assert.equal(d.section(r, 3, 2), 'hall/sneak')
  assert.equal(d.section(r, 4.5, 5), 'hall/sneak')
  r.lit = true
  assert.equal(d.section(r, 4, 6), 'hall/chase')
  r.lit = false
  assert.equal(d.section(r, 7, 10), 'hall/chase')
  assert.equal(d.section(r, 7, 11), 'hall/drift')
  assert.equal(d.section(r, 7, 20), 'quiet')
})
test('a grab starts the chase and endgame conditions take priority', () => {
  const d = new HallDirector(),
    r = fixture()
  r.victim = r.keepers[0].id
  assert.equal(d.section(r, 1, 1), 'hall/chase')
  r.lastStand = true
  assert.equal(d.section(r, 1, 2), 'hall/finale')
  r.lastStand = false
  r.time = 30
  assert.equal(d.section(r, 9, 3), 'hall/finale')
})
