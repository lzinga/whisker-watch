import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRound, idle, view } from '../src/game.ts'
import { applyChanges, pack } from '../src/link.ts'
import { Budget, readJoin, readMessage, readResponse, roleInput } from '../src/protocol.ts'

test('the first message carries just the seat token and cannot be replayed as a control', () => {
  const token = 'A'.repeat(24)
  const join = JSON.stringify({ type: 'join', token })
  assert.deepEqual(readJoin(join), { type: 'join', token })
  assert.equal(readMessage(join), undefined)
  for (const data of [
    null,
    '{}',
    '{',
    new Uint8Array(4),
    join.repeat(3),
    JSON.stringify({ type: 'join', token, id: 1 }),
    JSON.stringify({ type: 'join', token: token.slice(1) }),
    JSON.stringify({ type: 'start' }),
  ])
    assert.equal(readJoin(data), undefined)
})

test('input and lobby messages have bounded, typed fields and no caller-selected player id', () => {
  const move = { type: 'input', seq: 1, play: 2, input: { ...idle, x: 0.2, focus: true } }
  for (const msg of [
    move,
    { type: 'cat', cat: 0 },
    { type: 'volunteer', yes: false },
    { type: 'call', voice: 'meow' },
    { type: 'call', voice: 'boo' },
    { type: 'call', voice: 'ding' },
    { type: 'leave' },
    { type: 'refresh' },
    { type: 'start' },
    { type: 'skipIntro' },
    { type: 'pong', sent: 12.3 },
    { type: 'locate', play: 2 },
  ])
    assert.deepEqual(readMessage(JSON.stringify(msg)), msg)
  for (const msg of [
    { ...move, id: 7 },
    { type: 'locate', play: 2, id: 7 },
    { type: 'locate', play: -1 },
    { type: 'locate' },
    { ...move, seq: 0 },
    { ...move, play: 1.5 },
    { ...move, input: {} },
    ...[{ x: 2 }, { y: null }, { v: '1' }, { trick: 100 }, { lamp: 1 }, { focus: [] }, { unknown: 1 }].map(
      (change) => ({ ...move, input: { ...idle, ...change } }),
    ),
    { type: 'volunteer', yes: 'false' },
    { type: 'cat', cat: -1 },
    { type: 'call', voice: 'meow', id: 2 },
    { type: 'call', voice: 'unknown' },
    { type: 'start', id: 1 },
    { type: 'skipIntro', id: 1 },
    { type: 'invalid' },
  ])
    assert.equal(readMessage(JSON.stringify(msg)), undefined)
  assert.equal(readMessage(' '.repeat(800) + JSON.stringify(move)), undefined)
  assert.equal(readMessage({ type: 'leave' }), undefined)
})

test('only controls belonging to the TV-assigned role reach the game', () => {
  const mixed = {
    ...idle,
    x: 1,
    u: 1,
    focus: true,
    pounce: true,
    dash: true,
    lamp: true,
    lock: true,
    meow: true,
    blackout: true,
    trick: 0,
  }
  assert.deepEqual(roleInput(mixed, true), {
    ...idle,
    x: 1,
    pounce: true,
    dash: true,
    blackout: true,
    trick: 0,
  })
  assert.deepEqual(roleInput(mixed, false), { ...idle, x: 1, u: 1, focus: true, lock: true, meow: true })
})

test('budgets permit sustained controls, tolerate bursts and recover independently', () => {
  const a = new Budget(90, 120),
    b = new Budget(90, 120)
  for (let i = 0; i < 600; i++) assert.ok(a.take(i * 16))
  for (let i = 0; i < 120; i++) assert.ok(a.take(10000))
  assert.equal(a.take(10000), false)
  assert.ok(b.take(10000))
  assert.ok(a.take(10020))
})

test('both phone roles can read full TV updates on every map, including an eight-player round', () => {
  for (const [size, venue] of [
    [2, 'museum'],
    [8, 'museum'],
    [8, 'waves'],
    [8, 'bay'],
  ]) {
    const players = Array.from({ length: size }, (_, id) => ({ id, cat: id, online: true, volunteer: !id }))
    const r = createRound(players, () => 0, venue)
    for (const id of [0, 1]) {
      const state = { venue, stage: 'hunt', players, serial: 1, delay: 0, reason: '', round: view(r, id) }
      const sync = { type: 'sync', seq: 5, play: 1, id, ack: [1, 16], state }
      assert.ok(readResponse(JSON.stringify(sync)))
      for (const bad of [
        { hp: -0.1 },
        { hp: 101 },
        { beacon: 33 },
        { drop: { x: 2, y: 2 } },
        { goldOffered: true, drop: { x: -1, y: 4 } },
      ]) {
        const invalid = { ...state, round: { ...state.round, ...bad } }
        assert.equal(readResponse(JSON.stringify({ ...sync, state: invalid })), undefined)
      }
      const invalidDash = { ...state, round: { ...state.round, dashLeft: 3 } }
      assert.equal(readResponse(JSON.stringify({ ...sync, state: invalidDash })), undefined)
      assert.equal(readResponse(JSON.stringify({ ...sync, ack: [] })), undefined)
      assert.equal(readResponse(JSON.stringify({ ...sync, state: { ...state, round: {} } })), undefined)
      assert.equal(
        readResponse(
          JSON.stringify({ ...sync, state: { ...state, players: [{ ...players[id], cat: 99 }] } }),
        ),
        undefined,
      )
      const before = structuredClone(state.round)
      for (const bad of [
        [0, 5000, 18, -1],
        [0, 5000, 0, 4400],
        [0, 5000, pack(before).length - 1, 999],
        [0, 1.5],
        [0, Infinity],
      ]) {
        assert.equal(applyChanges(state.round, bad), false)
        assert.deepEqual(state.round, before)
      }
    }
  }
})
