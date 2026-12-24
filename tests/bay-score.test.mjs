import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BayDirector, bayTheme, bayBell, bayJoin, BayScore } from '../src/bay-score.ts'
import { cycle, sweep } from '../src/beacon.ts'
import { createRound } from '../src/game.ts'

const round = () =>
  createRound(
    [0, 1, 2].map((id) => ({ id, cat: id, online: true, volunteer: id === 0 })),
    () => 0,
    'bay',
  )

test('Lantern Bay sustains a brief hit, then relaxes in stages until the final sprint', () => {
  const d = new BayDirector()
  const r = round()
  assert.equal(d.select(r, 12, 0), 'search')
  assert.equal(d.select(r, 4, 1), 'stalk')
  assert.equal(d.select(r, 5, 5), 'stalk')
  r.lit = true
  assert.equal(d.select(r, 7, 6), 'chase')
  r.lit = false
  assert.equal(d.select(r, 8, 11), 'chase')
  assert.equal(d.select(r, 9, 12), 'retreat')
  assert.equal(d.select(r, 9, 18), 'search')
  r.dark = 2
  assert.equal(d.select(r, 9, 19), 'stalk')
  r.dark = 0
  r.victim = 0
  assert.equal(d.select(r, 9, 20), 'chase')
  r.victim = -1
  r.time = 30
  assert.equal(d.select(r, 9, 35), 'chase')
  r.time = 12
  assert.equal(d.select(r, 9, 36), 'finale')
})

test('the next phrase preserves the rocking pulse with time to schedule each change', () => {
  assert.deepEqual(bayJoin(1, 2.8, 'stalk'), { at: 4, offset: 27 })
  assert.deepEqual(bayJoin(1, 4.1, 'chase'), { at: 5.5, offset: 52.5 })
  assert.deepEqual(bayJoin(1, 6.96, 'finale'), { at: 8.5, offset: 73.5 })
  assert.deepEqual(bayJoin(1, 12.5, 'retreat'), { at: 13, offset: 84 })
})

test('the lighthouse re-enters mid-sweep after a blackout and rests during cooldown', () => {
  const starts = [],
    stops = []
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }
  const node = () => ({ connect: (dest) => dest })
  const ac = {
    currentTime: 0,
    createGain: () => ({ ...node(), gain: param }),
    createBiquadFilter: () => ({ ...node(), frequency: param, Q: {} }),
    createStereoPanner: () => ({ ...node(), pan: param }),
    createBufferSource: () => ({
      ...node(),
      start(t, offset) {
        starts.push([this.buffer.id, offset])
      },
      stop() {
        stops.push(this.buffer.id)
      },
    }),
  }
  const files = new Map()
  const score = new BayScore(ac, node(), files)
  const r = round()
  const state = { stage: 'hunt', round: r, serial: 1 }
  assert.equal(score.mix(state, 10, 1), false)
  for (const id of [bayTheme, bayBell]) {
    files.set(id, { id, duration: id === bayTheme ? 96 : sweep })
  }
  score.mix(state, 10, 1)
  for (const t of [0, 1, 2, 4, sweep]) {
    ac.currentTime = t + 1
    r.dark = t === 2 ? 1 : 0
    r.beacon = cycle - t
    score.mix(state, 10, 1)
  }
  assert.deepEqual(starts, [
    [bayTheme, 0],
    [bayBell, 0],
    [bayBell, 4],
  ])
  assert.deepEqual(stops, [bayBell, bayBell])
  score.stop()
  assert.equal(score.playing, false)
  assert.equal(stops.at(-1), bayTheme)
})
