import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pendingInput, createRound, tick, view, reveal, idle, joinHunt, clear } from '../src/game.ts'
import { Feedback, intervals, signals, tension, easePressure, warnings } from '../src/feedback.ts'
import { pack, applyChanges, Link, Motion } from '../src/link.ts'
import { Sound } from '../src/sound.ts'
import { deflection } from '../src/touch.ts'

const seat = (id) => ({ id, cat: id, volunteer: id === 0, online: true })
const hunt = () => createRound([0, 1, 2].map(seat), () => 0)
test('fear is private and a sleeping spirit never reveals a ghost', () => {
  const r = hunt()
  const k = r.keepers[0]
  k.fear = 4
  assert.equal(view(r, 2).keepers[0].fear, 0)
  assert.equal(view(r, -1).keepers[0].fear, 4)
  k.down = true
  k.spiritX = 1
  Object.assign(r.ghost, { x: k.x + 1, y: k.y })
  r.flash = 0.7
  assert.equal(view(r, 1).ghost.x, -100)
  assert.equal(view(r, 0).ghost.x, k.x + 1)
  assert.ok(view(r, -1).opacity > 0)
  r.flash = 0
  assert.equal(view(r, -1).ghost.x, -100)
})
test('the ghost fades near the edge without changing capture distance or crossing a wall', () => {
  const r = hunt(),
    k = r.keepers[0]
  Object.assign(k, { x: 9, y: 2, a: 0 })
  Object.assign(r.ghost, { x: 12.39, y: 2 })
  const edge = reveal(r, 1)
  assert.ok(edge > 0 && edge < 1)
  tick(r, new Map(), 0.016, () => {})
  assert.ok(r.exposure > 0)
  r.ghost.x += 0.08
  assert.ok(reveal(r, 1) < edge)
  tick(r, new Map(), 0.016, () => {})
  assert.equal(r.lit, false)
  Object.assign(k, { x: 13.9, y: 4 })
  Object.assign(r.ghost, { x: 16, y: 4 })
  assert.equal(reveal(r, 1), 0)
})
test('only awake online keepers trigger chase music. Attacks, hearts, bells and dawn raise intensity', () => {
  const r = hunt(),
    [one, two] = r.keepers
  Object.assign(one, { x: r.ghost.x, y: r.ghost.y, online: false })
  assert.equal(tension(r).target, 0)
  one.online = true
  one.down = true
  assert.equal(tension(r).target, 0)
  Object.assign(two, { x: r.ghost.x - 3.2, y: r.ghost.y })
  assert.ok(Math.abs(tension(r).target - 0.5) < 1e-6)
  r.dash = 5
  assert.equal(tension(r).target, 0.84)
  r.victim = two.id
  assert.equal(tension(r).target, 1)
  r.victim = -1
  two.x = 1
  r.bells = 1
  assert.ok(tension(r).target > 0)
  r.hearts = 1
  assert.ok(tension(r).target > 0.28)
  r.time = 4
  assert.ok(tension(r).target > 0.6)
  r.lastStand = true
  assert.equal(tension(r).target, 0.82)
  assert.ok(easePressure(0, 1, 0.25) > 1 - easePressure(1, 0, 0.25))
})
test('proximity builds to three beats before pounce range and leaves a gap between groups', () => {
  let duty = 0
  for (let level = 1; level <= 5; level++) {
    const pattern = warnings[level]
    assert.equal(pattern.length, [0, 1, 3, 3, 5, 5][level])
    assert.ok(pattern.reduce((a, b) => a + b, 0) < intervals[level])
    const on = pattern.reduce((total, ms, i) => total + (i % 2 ? 0 : ms), 0)
    assert.ok(on / intervals[level] > duty)
    duty = on / intervals[level]
  }
})
test('phone pulses work without audio, prioritize thunder, and stop with stale data or settings', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: () => null, setItem() {} },
    configurable: true,
  })
  globalThis.document = { hidden: false, addEventListener() {} }
  const calls = []
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (v) => calls.push(v) })
  const sound = new Sound(),
    r = hunt(),
    state = { stage: 'hunt', round: r }
  r.keepers[0].fear = 1
  sound.update(state, 1, 1000, 25)
  sound.update(state, 1, 1110, 33)
  r.keepers[0].fear = 5
  sound.update(state, 1, 1200, 20)
  sound.feedback.play('storm', 1250)
  sound.feedback.play('pounce', 1260)
  sound.update(state, 1, 1450, 25)
  assert.deepEqual(calls, [warnings[1], warnings[5], signals.storm])
  sound.update(state, 1, 1600, 22)
  assert.equal(calls.at(-1), warnings[5])
  sound.update(state, 1, 1700, 651)
  assert.equal(calls.at(-1), 0)
  assert.equal(sound.feedback.edge, 0)
  sound.toggle('buzz')
  sound.update(state, 1, 2000, 22)
  sound.feedback.preview()
  assert.equal(calls.length, 5)
  sound.toggle('buzz')
  sound.feedback.preview()
  assert.equal(calls.at(-1), warnings[4])
  sound.feedback.play('storm', 2100)
  sound.feedback.play('scare', 2110)
  sound.feedback.play('low', 2120)
  assert.equal(calls.at(-1), signals.scare)
  delete navigator.vibrate
  const visual = new Feedback()
  visual.update(4, 3120, true)
  assert.equal(visual.edge, 3120)
  document.hidden = true
  visual.update(4, 3160, true)
  assert.equal(visual.edge, 0)
})
test('proximity sounds two falling notes, stays quiet on a hit and ignores stale links', () => {
  const r = hunt()
  const state = { stage: 'hunt', round: r, serial: 0 }
  const notes = []
  const s = Object.assign(Object.create(Sound.prototype), {
    context: {}, feedback: { update() {} }, note: (...args) => notes.push(args),
    dangerAt: 0, lastStep: 0, serial: 0,
  })
  const original = globalThis.document
  globalThis.document = { hidden: false }
  try {
    r.keepers[0].fear = 4
    s.update(state, 1, 1000)
    assert.equal(notes.length, 2)
    assert.ok(notes.every(([start, end]) => start > end))
    s.update(state, 1, 1300)
    s.update(state, 1, 3000, 800)
    r.lit = true
    s.update(state, 1, 3200)
    assert.equal(notes.length, 2)
  } finally {
    globalThis.document = original
  }
})
test('crossfades wait for playback, share the chase tempo and reach full volume', () => {
  const s = Object.create(Sound.prototype)
  const param = () => ({
    value: 0,
    setTargetAtTime(n) {
      this.value = n
    },
  })
  const deck = (readyState) => ({
    audio: {
      readyState,
      paused: false,
      playbackRate: 1,
      pause() {
        this.paused = true
      },
    },
    gain: { gain: param() },
  })
  const [a, b] = [deck(4), deck(1)]
  Object.assign(s, {
    context: { currentTime: 0 },
    settings: { music: true },
    track: 1,
    decks: [a, b],
    master: { gain: param() },
    filter: { frequency: param() },
    pressure: 0,
    fade: { old: 0, elapsed: 0 },
  })
  const state = { stage: 'hunt', round: hunt() }
  s.mix({ ...state, stage: 'draw', delay: 1.5 }, 0.1, 0)
  assert.equal(a.audio.playbackRate, 0.89)
  s.mix(state, 0.2, 50)
  assert.equal(s.fade.elapsed, 0)
  b.audio.readyState = 4
  for (let i = 0; i < 7; i++) s.mix(state, 0.25, 300 + i * 250)
  assert.equal(a.audio.playbackRate, 0.78)
  assert.equal(b.audio.playbackRate, a.audio.playbackRate)
  assert.ok(Math.abs(a.gain.gain.value ** 2 + b.gain.gain.value ** 2 - 1) < 1e-6)
  for (let i = 0; i < 7; i++) s.mix(state, 0.25, 2100 + i * 250)
  assert.equal(a.audio.paused, true)
  assert.equal(b.gain.gain.value, 1)
  const quiet = s.master.gain.value
  state.round.trick = 7
  s.mix(state, 0.25, 3900)
  assert.ok(b.audio.playbackRate > 0.88 && s.master.gain.value > quiet)
  state.round.lit = true
  for (let i = 0; i < 10; i++) s.mix(state, 0.25, 4200 + i * 250)
  assert.ok(b.audio.playbackRate > 1.18 && b.audio.playbackRate <= 1.2)
  s.mix({ stage: 'lobby' }, 0.25, 7200)
  assert.equal(b.audio.playbackRate, 1)
})
test('hidden ghosts vanish from compact updates and predicted positions immediately', () => {
  const r = hunt(),
    link = new Link(),
    motion = new Motion()
  r.flash = 0.8
  const copy = structuredClone(view(r, -1))
  link.base = pack(copy)
  motion.project(copy, 1, idle, 100, 10)
  r.flash = 0
  r.time -= 1
  const next = pack(view(r, -1))
  assert.ok(applyChanges(copy, link.diff(next)))
  assert.deepEqual(pack(copy), next)
  assert.equal(motion.project(copy, 1, idle, 140, 10).ghost.x, -100)
  assert.equal(applyChanges(copy, [2, 0, 100000, 7]), false)
  assert.deepEqual(pack(copy), next)
  link.sample(35)
  assert.equal(link.quality, 0)
  link.sample(450)
  assert.equal(link.quality, 2)
})
test('a late join fills a free keeper slot without rerolling the ghost or resetting progress', () => {
  const r = hunt()
  r.time = 141
  r.exposure = 1.42
  assert.equal(joinHunt(r, seat(4)), true)
  assert.equal(joinHunt(r, seat(4)), false)
  assert.equal(joinHunt(r, seat(0)), false)
  const k = r.keepers.at(-1)
  assert.ok(clear(k.x, k.y))
  assert.deepEqual([k.id, r.ghostId, r.time, r.exposure], [4, 0, 141, 1.42])
})
test('thumb drift is ignored and diagonal speed is capped', () => {
  assert.equal(deflection(2, 1, 32).x, 0)
  const v = deflection(80, 80, 32)
  assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) < 1e-6)
  assert.ok(deflection(16, 0, 32).x < 0.5)
})

test('a delayed TV frame releases movement but preserves the pending Blackout tap once', () => {
  const r = hunt(),
    cmd = pendingInput({ ...idle, x: 1, blackout: true }, 650)
  assert.equal(cmd.x, 0)
  const cues = []
  tick(r, new Map([[0, cmd]]), 0.02, (e) => cues.push(e.kind))
  assert.ok(cues.includes('blackout'))
  assert.equal(pendingInput({ ...idle, x: 1 }, 650), undefined)
  assert.equal(pendingInput({ ...idle, dash: true }, 2000), undefined)
})
