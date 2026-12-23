import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Link, Motion, pack, applyChanges } from '../src/link.ts'
import {
  tick,
  createRound,
  retain,
  command,
  consumed,
  idle,
  walk,
  distance,
  clear,
  view,
} from '../src/game.ts'
import { terrain } from '../src/layout.ts'

const round = (venue = 'museum') =>
  createRound(
    [0, 1, 2].map((id) => ({ id, cat: id, volunteer: !id, online: true })),
    () => 0,
    venue,
  )
const right = command({ x: 1 })
const left = command({ x: -1 })
const near = (n, want, tolerance = 1e-7) =>
  assert.ok(Math.abs(n - want) <= tolerance, n + ' expected ' + want)

test('TV receipts advance only after simulation and never apply the same input twice', () => {
  const link = new Link()
  for (const invalid of [-1, 0, 1.1, NaN, Infinity]) assert.equal(link.receive(invalid), false)
  assert.ok(link.receive(1))
  assert.deepEqual(link.receipt(), [0, 0])
  link.stepped(16.6)
  assert.deepEqual(link.receipt(), [1, 17])
  assert.ok(!link.receive(1))
  link.stepped(16.6)
  assert.ok(link.receive(2))
  assert.ok(link.receive(3))
  assert.ok(!link.receive(2))
  assert.deepEqual(link.receipt(), [1, 33])
  link.stepped(8)
  assert.deepEqual(link.receipt(), [3, 8])
})

test('turns, stick starts and releases, aim and lens switches bypass the send timer', () => {
  const m = new Motion()
  assert.ok(m.urgent(idle))
  m.sent(1, idle)
  assert.ok(!m.urgent(idle))
  assert.ok(m.urgent(command({ x: 0.03 })))
  m.sent(10, right)
  assert.equal(m.interval(right, 0), 120)
  assert.equal(m.interval(command({ x: 0.98 }), 0), 27)
  assert.ok(!m.urgent(command({ x: 0.98, y: 0.04 })))
  for (const c of [idle, left, { ...right, focus: true }, { ...right, u: 1 }]) assert.ok(m.urgent(c))
  m.sent(20, { ...right, u: 1 })
  assert.ok(m.urgent(right))
})

test('snapshot deadlines hold their rate across TV ticks and skip missed slots after a stall', () => {
  const link = new Link()
  let sent = 0
  for (let now = 0; now < 1000; now += 16) {
    if (now < link.next) continue
    link.schedule(now, false)
    sent++
  }
  assert.equal(sent, 25)
  link.schedule(1500, false)
  assert.equal(link.next, 1540)
  link.sample(240)
  link.schedule(1510, true)
  assert.equal(link.next, 1600)
})

test('remote movement follows simulation time through jitter without rewinding or overshooting', () => {
  const m = new Motion(),
    r = round(),
    k = r.keepers[0]
  const deliveries = [0, 9, -8, 3, -6]
  let next = 0,
    prev = 2,
    worst = 0
  for (let now = 0; now <= 1200; now += 10) {
    const arrival = next + deliveries[(next / 40) % deliveries.length]
    if (now >= arrival) {
      r.time = r.duration - next / 1000
      Object.assign(k, { x: 2 + next * 0.002, y: 1, walking: true })
      m.remote.capture(r, 0, arrival)
      next += 40
    }
    const x = m.project(r, 0, idle, now, 0).keepers[0].x
    assert.ok(x >= prev && x <= k.x)
    if (now >= 200) worst = Math.max(worst, Math.abs(x - prev - 0.02))
    prev = x
  }
  assert.ok(worst < 0.009, 'uneven steps: ' + worst)
  assert.equal(m.project(r, 0, idle, 1310, 110).keepers[0].x, k.x)
})

test('remote turns take the short arc and a hidden ghost loses all earlier poses', () => {
  const m = new Motion(),
    r = round()
  const frame = (tick, x, a, drawAt = tick) => {
    r.time = r.duration - tick / 1000
    Object.assign(r.ghost, { x, y: 1, a })
    m.remote.capture(r, 1, tick)
    return m.project(r, 1, idle, drawAt, drawAt - tick).ghost
  }
  frame(0, 3, 3.1)
  const turn = frame(40, 3.1, -3.1, 68)
  assert.ok(Math.abs(turn.a) > 3.13)
  near(turn.x, 3.05)
  assert.equal(frame(80, -100, 0).x, -100)
  assert.equal(frame(120, 3.2, 0).x, 3.2)
  assert.equal(frame(160, 5.9, 0).x, 5.9)
  r.victim = 1
  assert.equal(frame(200, 6, 0).x, 6)
  r.victim = -1
  assert.equal(frame(240, 6.1, 0).x, 6.1)
  m.reset()
  assert.equal(frame(280, 6.2, 0).x, 6.2)
})

test('a delayed snapshot replays only the pending portion of a turn, focus and stop', () => {
  const r = round(),
    p = r.keepers[0],
    m = new Motion()
  const start = p.x
  const turn = command({ y: 1, u: -1, focus: true })
  m.sent(10, right)
  m.sent(60, turn)
  m.sent(100, idle)
  walk(p, right, false, 0.02)
  const saved = structuredClone(r)
  m.confirm([1, 20])
  const result = m.project(r, 1, idle, 130, 35).keepers[0]
  near(result.x, start + 2.85 * 0.05)
  near(result.y, p.y + 1.95 * 0.04)
  near(result.a, Math.PI)
  assert.ok(!result.walking && !result.focus)
  const stopped = m.project(r, 1, idle, 155, 60).keepers[0]
  near(distance(result, stopped), 0)
  assert.deepEqual(r, saved)
  // New aim and focus are visible even before another command goes out.
  const aim = m.project(r, 1, command({ v: -1, focus: true }), 160, 65).keepers[0]
  near(aim.a, -Math.PI / 2)
  assert.equal(aim.focus, true)
  assert.equal(aim.battery, p.battery)
})

test('lamp taps stay visible until confirmed, even after the sender consumes them', () => {
  const m = new Motion(),
    r = round(),
    p = r.keepers[0]
  const tap = command({ lamp: true })
  assert.equal(retain({ ...tap }, tap).lamp, false)
  assert.equal(retain({ ...idle }, tap).lamp, true)
  m.sent(10, tap)
  consumed(tap)
  assert.ok(m.lampOff(p, tap))
  assert.ok(m.project(r, 1, tap, 30, 20).keepers[0].dim)
  m.confirm([1, 18])
  p.dim = true
  assert.ok(m.lampOff(p, tap))
  const on = command({ lamp: true, focus: true })
  const focused = m.project(r, 1, on, 55, 5).keepers[0]
  assert.ok(!focused.dim && focused.focus)
  m.sent(55, on)
  consumed(on)
  m.confirm([1, 40])
  assert.ok(!m.lampOff(p, on))
  m.reset()
  assert.ok(m.lampOff(p, idle))
  assert.equal(m.next, 3)
  m.sent(100, idle)
  m.confirm([2, 400])
  assert.ok(m.lampOff(p, idle))
})

test('compact updates carry fractional HP, a drop, fixed aim and the pickup timer', () => {
  const r = round()
  const phone = structuredClone(r)
  const link = new Link()
  link.base = pack(phone)
  r.hp = 52.341
  r.goldOffered = true
  r.drop = { x: 5.123, y: 2 }
  r.keepers[0].lock = true
  r.keepers[0].fear = 5
  assert.ok(applyChanges(phone, link.diff(pack(r))))
  assert.equal(phone.hp, r.hp)
  assert.deepEqual(phone.drop, r.drop)
  assert.ok(phone.keepers[0].lock && phone.keepers[0].fear === 5)
  link.base = pack(phone)
  r.drop = null
  r.keepers[0].gold = 7.25
  assert.ok(applyChanges(phone, link.diff(pack(r))))
  assert.equal(phone.drop, null)
  assert.equal(phone.keepers[0].gold, 7.25)
  const before = structuredClone(phone)
  assert.equal(applyChanges(phone, [1, 100001]), false)
  assert.deepEqual(phone, before)
})

test('the ghost phone predicts the same escape speed as the TV until the light clears', () => {
  const r = round()
  const m = new Motion()
  Object.assign(r.ghost, { x: 3, y: 2 })
  Object.assign(r.keepers[0], { x: 2, y: 2, a: 0 })
  Object.assign(r.keepers[1], { x: 10, y: 2, a: 0 })
  tick(r, new Map(), 1 / 60, () => {})
  assert.ok(r.lit)
  m.sent(10, right)
  const commands = new Map([[0, right]])
  const fast = m.project(r, 0, right, 110, 100).ghost
  for (let i = 0; i < 6; i++) tick(r, commands, 1 / 60, () => {})
  near(fast.x, r.ghost.x)
  m.confirm([1, 100])
  r.keepers[0].a = Math.PI
  tick(r, commands, 1 / 60, () => {})
  assert.ok(!r.lit)
  m.confirm([1, 100 + 1000 / 60])
  const normal = m.project(r, 0, right, 210 + 1000 / 60, 100).ghost
  for (let i = 0; i < 6; i++) tick(r, commands, 1 / 60, () => {})
  near(normal.x, r.ghost.x, 0.005)
})

test('Dash travels smoothly on the ghost phone through uneven updates and lands on the TV position', () => {
  const r = round(),
    m = new Motion(),
    link = new Link()
  Object.assign(r.ghost, { x: 9, y: 2, a: Math.PI })
  const phone = structuredClone(r)
  link.base = pack(phone)
  let previous = 9,
    received = 0
  for (let frame = 0; frame < 42; frame++) {
    const now = frame * 10
    tick(r, new Map([[0, frame ? idle : { ...right, dash: true }]]), 0.01, () => {})
    if ([0, 4, 13, 14, 22, 30, 34, 41].includes(frame)) {
      const values = pack(r)
      assert.ok(applyChanges(phone, link.diff(values)))
      link.base = values
      received = now
    }
    const projected = m.project(phone, 0, left, now, now - received)
    assert.ok(projected.ghost.x >= previous && projected.ghost.x - previous < 0.15)
    near(projected.ghost.x, r.ghost.x, 0.002)
    previous = projected.ghost.x
  }
  near(previous, 11.75, 0.002)
})

test('prediction respects the museum gates, park terrain, stale links and forced stops', () => {
  for (const venue of ['museum', 'waves']) {
    const r = round(venue),
      p = r.keepers[0],
      m = new Motion()
    if (venue === 'museum') {
      Object.assign(p, { x: 14.5, y: 7.55 })
      r.effect = 4
      r.effectTime = 3
    }
    m.sent(0, right)
    const predicted = m.project(r, 1, right, 270, 270).keepers[0]
    assert.ok(clear(predicted.x, predicted.y, 0.2, terrain(r)))
    assert.ok(predicted.x - p.x <= 2.85 * 0.2 + 0.0001)
    if (venue === 'museum') assert.ok(predicted.x <= 14.67)
    assert.deepEqual(m.project(r, 1, right, 360, 360).keepers[0], p)
    for (const state of [{ caught: true }, { down: true }, { online: false }]) {
      const original = { ...p }
      Object.assign(p, state)
      assert.deepEqual(m.project(r, 1, right, 370, 10).keepers[0], p)
      Object.assign(p, original)
    }
    m.reset()
    m.sent(400, left)
    r.dash = 5
    assert.deepEqual(m.project(r, 0, left, 470, 12).ghost, r.ghost)
    r.victim = 1
    assert.deepEqual(m.project(r, 0, left, 490, 32).ghost, r.ghost)
    assert.equal(m.project(view(r, 1), 1, idle, 500, 4).ghost.x, -100)
  }
})

// Simulate ordered PeerJS transport in both directions. Inputs and snapshots
// travel on different schedules. The baseline is a zero-latency local walk.
for (const [delay, jitter] of [
  [0, 0],
  [30, 0],
  [60, 0],
  [60, 10],
]) {
  test('walk, reverse, focus and release at ' + 2 * delay + ' ms RTT with ' + jitter + ' ms jitter', () => {
    const m = new Motion(),
      tv = new Link(),
      r = round()
    const player = r.keepers[0],
      ideal = { ...player },
      phone = structuredClone(view(r, 1))
    tv.base = pack(phone)
    let current = idle,
      sent = -Infinity,
      contact = 0,
      worst = 0,
      final = 0
    const inputs = [],
      packets = []
    const due = (at, i) => at + delay + [0, 1, -1, 0][i % 4] * jitter
    for (let t = 0; t <= 1100; t += 10) {
      const c =
        t < 100
          ? idle
          : t < 330
            ? right
            : t < 520
              ? left
              : t < 740
                ? command({ y: 1, focus: true, u: -1 })
                : idle
      if (m.urgent(c) || t - sent >= m.interval(c, tv.quality)) {
        inputs.push({ seq: m.next, at: due(t, m.next), c })
        m.sent(t, c)
        sent = t
      }
      while (inputs.length && inputs[0].at <= t) {
        const receive = inputs.shift()
        assert.ok(tv.receive(receive.seq))
        current = receive.c
      }
      walk(player, current, false, 0.01)
      if (tv.receipt()[0] || t >= delay) tv.stepped(10)
      walk(ideal, c, false, 0.01)
      const now = t + 10
      if (now % 40 === 0) {
        const data = pack(view(r, 1))
        packets.push({ at: due(now, now / 40), diff: tv.diff(data), ack: tv.receipt() })
        tv.base = data
      }
      while (packets.length && packets[0].at <= now) {
        const p = packets.shift()
        assert.ok(applyChanges(phone, p.diff))
        m.confirm(p.ack)
        contact = now
      }
      const frame = m.project(phone, 1, c, now, now - contact)
      assert.equal(frame.ghost.x, -100)
      assert.equal(frame.keepers[0].focus, c.focus)
      final = distance(frame.keepers[0], ideal)
      worst = Math.max(worst, final)
    }
    near(worst, 0, jitter ? 0.13 : 0.002)
    near(final, distance(player, ideal), 0.002)
  })
}
