import { layouts } from '../src/layout.ts'
import { Practice } from '../src/practice.ts'
import cats from '../src/cats.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import {
  pickGhost,
  chooseCat,
  createRound,
  command,
  clear,
  ray,
  sees,
  beamStrength,
  ghostHealth,
  lightSeconds,
  lens,
  GOLD_TIME,
  distance,
  sprinting,
  rescueTarget,
  view,
  tick,
  stations,
  gate,
  shuttle,
  hall,
  idle,
  POUNCE,
} from '../src/game.ts'
const seats = (n = 2) =>
  Array.from({ length: n }, (_, i) => ({ id: i, cat: i, online: true, volunteer: false }))
const round = (n = 2) => createRound(seats(n), () => 0)
function run(r, seconds, cmd = {}) {
  const input = new Map(Object.entries(cmd).map(([id, value]) => [Number(id), command(value)]))
  const events = []
  for (let i = 0; i < Math.round(seconds * 60); i++) tick(r, input, 1 / 60, (e) => events.push(e))
  return events
}
const place = (actor, { x, y }, a = 0) => Object.assign(actor, { x, y, a })
test('a volunteer wins outright, multiple volunteers share the draw and offline volunteers are ignored', () => {
  const s = seats(5)
  assert.equal(
    pickGhost(s, () => 0.9999),
    4,
  )
  s[1].volunteer = true
  assert.equal(
    pickGhost(s, () => 0.88),
    1,
  )
  s[2].volunteer = true
  s[4].volunteer = true
  s[2].online = false
  assert.equal(
    pickGhost(s, () => 0.49),
    1,
  )
  assert.equal(
    pickGhost(s, () => 0.5),
    4,
  )
  assert.throws(() => pickGhost(s.slice(0, 1)))
})
test('cat claims are exclusive and do not change the seat or volunteer flag', () => {
  const s = seats()
  s[0].volunteer = true
  assert.equal(chooseCat(s, 1, 0), false)
  assert.equal(chooseCat(s, 0, 7), true)
  assert.equal(chooseCat(s, 1, 0), true)
  assert.equal(chooseCat(s, 0, -1), false)
  assert.equal(chooseCat(s, 0, cats.length), false)
  for (let i = 0; i < 5; i++) assert.equal(createRound(s).ghostId, 0)
})
const family = [
  'Plum',
  'Bluebell',
  'Marley',
  'Pippin',
  'Lucky',
  'Mochi',
  'Snickers',
  'Frisky',
  'Sushi',
  'Bramble',
  'Butternut',
  'Mittens',
  'Oregano',
]
test('the picker has exactly the family cats in multiplayer order', () => {
  assert.deepEqual(
    cats.map((cat) => cat.name),
    family,
  )
})
for (const name of family)
  test(name + ' can be a keeper or volunteer in a full room without sharing a cat', () => {
    const s = seats(8)
    const cat = cats.findIndex((c) => c.name === name)
    assert.ok(cat >= 0)
    // Free a starting slot before another player switches to its cat.
    if (cat < s.length) assert.ok(chooseCat(s, cat, s.length))
    assert.ok(chooseCat(s, 7, cat))
    assert.equal(chooseCat(s, 1, cat), false)
    const r = createRound(s, () => 0)
    assert.equal(r.keepers.find((k) => k.id === 7).cat, cat)
    s[7].volunteer = true
    assert.equal(createRound(s, () => 0, 'waves').ghost.cat, cat)
  })
test('a shuttle carries a centered keeper slowly while the rim and ghost stay still', () => {
  const r = round(3)
  const start = shuttle(0, r.time, r.duration)
  place(r.ghost, start)
  place(r.keepers[0], start)
  place(r.keepers[1], { x: start.x, y: start.y + 0.52 })
  run(r, 1)
  assert.ok(Math.abs(r.keepers[0].x - start.x - 0.9) < 1e-5)
  assert.equal(r.keepers[1].x, start.x)
  assert.equal(r.ghost.x, start.x)
})

test('all spawns, charging stations and shuttle routes are on the floor', () => {
  for (let n = 2; n <= 8; n++) {
    const r = round(n)
    for (const p of [r.ghost, ...r.keepers, ...layouts[r.variant].cells])
      assert.ok(clear(p.x, p.y, 0.2, layouts[r.variant]), JSON.stringify(p))
  }
  for (const plan of Object.values(layouts))
    for (const i of plan.rails.keys())
      for (let s = 0; s < 180; s += 0.2) {
        const p = shuttle(i, s, 180, plan)
        assert.ok(clear(p.x, p.y, 0.2, plan))
      }
})
test('each charging station is reachable from spawn without walking through an exhibit', () => {
  const queue = [[4, 40]],
    seen = new Set()
  while (queue.length) {
    const [x, y] = queue.pop(),
      id = x + ',' + y
    if (seen.has(id) || !clear(x / 4, y / 4)) continue
    seen.add(id)
    queue.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1])
  }
  for (const [x, y] of hall.stations) assert.ok(seen.has(Math.round(x * 4) + ',' + Math.round(y * 4)))
})
test('ghost coordinates are private outside a keeper’s own light and reveal range', () => {
  const r = round(3)
  place(r.ghost, { x: 4, y: 3 })
  place(r.keepers[0], { x: 2, y: 3 })
  place(r.keepers[1], { x: 7, y: 3 })
  assert.equal(view(r, 1).ghost.x, 4)
  assert.equal(view(r, 2).ghost.x, -100)
  assert.equal(view(r, 0).ghost.x, 4)
  r.flash = 0.7
  assert.equal(view(r, 2).ghost.x, 4)
  place(r.ghost, { x: 7, y: 8 })
  assert.ok(ray(r.keepers[1], Math.PI / 2, 5) < 5)
  assert.equal(view(r, 2).ghost.x, -100)
})
test('reviving a tethered spirit preserves the bell and protects only that keeper', () => {
  const r = round(3),
    [k, friend] = r.keepers
  place(k, { x: 4, y: 2 })
  place(friend, { x: 10, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  run(r, 1 / 60, { 0: { pounce: true } })
  assert.equal(r.victim, 1)
  const events = run(r, 2)
  assert.ok(events.some((e) => e.kind === 'lastStand'))
  assert.equal(r.bells, 1)
  assert.ok(k.down)
  const calls = run(r, 1.5, { 1: { meow: true, x: 1 } })
  assert.equal(calls.filter((e) => e.kind === 'meow').length, 1)
  assert.ok(Math.hypot(k.spiritX, k.spiritY) <= 3.00001)
  assert.deepEqual([k.x, k.y], [4, 2])
  place(r.ghost, { x: 19, y: 2 })
  place(friend, { x: 2, y: 2 })
  run(r, 2.9)
  assert.ok(k.down)
  run(r, 0.2)
  assert.ok(!k.down && k.safe > 4.8)
  assert.equal(r.bells, 1)
  place(r.ghost, { x: 3, y: 2 })
  friend.dim = true
  run(r, 0.1, { 0: { pounce: true } })
  assert.equal(r.victim, friend.id)
  assert.equal(k.caught, false)
})
test('light blocks a pounce and only the grabbed keeper sees the unlit attack', () => {
  const r = round(3)
  const [cat, friend] = r.keepers
  place(cat, { x: 4, y: 2 })
  place(friend, { x: 10, y: 2 })
  place(r.ghost, { x: 5, y: 2 })
  run(r, 1 / 60, { 0: { pounce: true } })
  assert.ok(r.lit)
  assert.equal(r.victim, -1)
  cat.a = Math.PI
  run(r, 1 / 60, { 0: { pounce: true } })
  assert.equal(r.victim, cat.id)
  assert.equal(view(r, cat.id).ghost.x, 5)
  assert.equal(view(r, friend.id).ghost.x, -100)
  assert.equal(view(r, -1).ghost.x, -100)
})
test('a lit ghost gains speed without losing steering, takes damage and vanishes out of the beam', () => {
  const r = round()
  const k = r.keepers[0]
  place(k, { x: 2, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  assert.equal(ghostHealth(r), 100)
  run(r, 1 / 60)
  run(r, 0.25, { 0: { x: 1, pounce: true } })
  assert.equal(r.victim, -1)
  assert.ok(Math.abs(r.ghost.x - 3 - 4.45 * 0.25) < 0.001)
  const health = ghostHealth(r)
  assert.ok(health < 100 && view(r, -1).ghost.x > 0)
  run(r, 1 / 60, { 1: { u: -1 } })
  assert.equal(view(r, -1).ghost.x, -100)
  const x = r.ghost.x
  run(r, 0.25, { 0: { x: 1 } })
  assert.ok(Math.abs(r.ghost.x - x - 3.27 * 0.25) < 0.001)
  assert.equal(ghostHealth(r), health)
})
test('only retreating in the open triggers a short keeper sprint with a cooldown', () => {
  const r = round()
  const k = r.keepers[0]
  place(k, { x: 12.41, y: 10 })
  place(r.ghost, { x: 10.99, y: 10 })
  run(r, 1 / 60, { 1: { x: 1 } })
  assert.equal(k.sprint, 0)
  place(k, { x: 4, y: 2 })
  place(r.ghost, { x: 2, y: 2 })
  run(r, 1 / 60, { 1: { x: -1 } })
  run(r, 1 / 60, { 1: { x: 1, focus: true } })
  assert.equal(k.sprint, 0)
  const x = k.x
  run(r, 0.25, { 1: { x: 1 } })
  assert.ok(sprinting(k))
  assert.ok(Math.abs(k.x - x - 4.25 * 0.25) < 0.001)
  run(r, 0.5)
  run(r, 1 / 60, { 1: { x: 1 } })
  assert.ok(!sprinting(k) && k.sprint > 0)
  run(r, 4)
  run(r, 1 / 60, { 1: { x: 1 } })
  assert.ok(sprinting(k))
})
test('fixed aim permits a retreat and a sweep, then unlocks back to movement', () => {
  const r = round()
  const k = r.keepers[0]
  place(k, { x: 4, y: 2 })
  place(r.ghost, { x: 5.8, y: 2 })
  run(r, 0.15, { 1: { x: -1, lock: true } })
  assert.ok(k.x < 4 && k.lock && r.lit && sprinting(k))
  assert.equal(k.a, 0)
  run(r, 0.1, { 1: { x: -1, lock: true, v: 1 } })
  run(r, 0.1, { 1: { x: -1, lock: true } })
  assert.equal(k.a, Math.PI / 2)
  assert.ok(!r.lit)
  run(r, 0.1, { 1: { x: -1 } })
  assert.equal(k.a, Math.PI)
  assert.ok(!k.lock)
})
test('the most urgent warning uses actual pounce reach and clear sight', () => {
  const r = round()
  const k = r.keepers[0]
  place(k, { x: 2, y: 2 })
  for (const [gap, fear] of [
    [5.1, 0],
    [4, 1],
    [3, 2],
    [2, 3],
    [1.7, 4],
    [POUNCE, 5],
  ]) {
    place(r.ghost, { x: 2 + gap, y: 2 })
    run(r, 1 / 60)
    assert.equal(k.fear, fear)
  }
  place(k, { x: 12.41, y: 10 })
  place(r.ghost, { x: 10.99, y: 10 })
  run(r, 1 / 60)
  assert.equal(k.fear, 4)
})
test('the last cat can collect a reachable Golden Lantern only once and rescue in 1.5 seconds', () => {
  const r = round(3),
    [k, friend] = r.keepers
  place(r.ghost, { x: 19, y: 2 })
  place(k, { x: 2, y: 2 })
  place(friend, { x: 11, y: 2 })
  friend.down = true
  k.battery = 0
  run(r, 1 / 60)
  assert.ok(r.drop && r.goldOffered && r.lastStand)
  assert.ok(clear(r.drop.x, r.drop.y) && distance(k, r.drop) <= 2.5)
  place(k, r.drop)
  const events = run(r, 1 / 60)
  assert.equal(events.filter((e) => e.kind === 'gold').length, 1)
  assert.equal(r.drop, null)
  assert.equal(k.gold, GOLD_TIME)
  assert.ok(lens(k)[1] > 0.54 && lens(k)[0] > 3.4)
  place(friend, { x: k.x + 2, y: k.y })
  run(r, 1.45, { 1: { focus: true } })
  assert.ok(friend.down && k.focus && !k.battery)
  run(r, 0.05)
  assert.ok(!friend.down && !r.lastStand && k.gold)
  friend.down = true
  place(friend, { x: 13, y: 2 })
  run(r, 6.5)
  assert.equal(k.gold, 0)
  assert.equal(r.drop, null)
  assert.ok(r.lastStand && !k.battery && lens(k)[0] < 3)
})
test('Golden Lantern preserves oil and adds 50 percent damage, Blackout still works', () => {
  const r = round(3),
    [k, f] = r.keepers
  place(k, { x: 3, y: 2 })
  place(r.ghost, { x: 4, y: 2 })
  place(f, { x: 12, y: 2 })
  run(r, 0.25)
  const loss = 100 - r.hp
  const oil = k.battery
  k.gold = 8
  run(r, 0.25)
  assert.ok(Math.abs(100 - r.hp - loss * 2.5) < 1e-6)
  assert.equal(k.battery, oil)
  run(r, 1 / 60, { 0: { blackout: true } })
  assert.ok(!r.lit && k.out && k.gold)
})
test('a drop avoids the oil ring on the direct route to a rescue', () => {
  const r = round(3)
  const [k, f] = r.keepers
  place(k, { x: 13.6, y: 8.2 })
  place(f, { x: 18.5, y: 12.1 })
  f.down = true
  run(r, 1 / 60)
  assert.ok(r.drop && r.active.every((i) => distance(r.drop, stations[i]) > 2))
})
test('a revival removes an unclaimed lantern and a duel never spawns one', () => {
  const r = round(3),
    [k, f] = r.keepers
  f.down = true
  run(r, 1 / 60)
  assert.ok(r.drop)
  f.down = false
  run(r, 1 / 60)
  assert.equal(r.drop, null)
  assert.equal(k.gold, 0)
  const duel = round()
  run(duel, 1)
  assert.ok(!duel.drop && !duel.goldOffered)
})
test('practice follows the same range, light and hold rules and resumes after waking', () => {
  const practice = new Practice(0, 'gallery')
  const r = practice.state.round
  const step = (now) => practice.step(now, { ...idle }, () => {})
  place(practice.cat, { x: 4, y: 2 })
  practice.toggleFollow()
  place(r.ghost, { x: 4 + POUNCE + 0.1, y: 2 })
  step(100)
  assert.ok(!practice.pounce(() => {}))
  step(210)
  assert.ok(r.lit && practice.gap <= POUNCE)
  assert.ok(!practice.busy && !practice.pounce(() => {}))
  practice.holding = true
  practice.cat.a = Math.PI
  step(230)
  assert.ok(!r.lit && !practice.busy)
  practice.holding = false
  step(250)
  assert.ok(practice.cat.caught)
  step(2850)
  assert.ok(practice.cat.down)
  step(5950)
  assert.ok(!practice.busy && practice.following && practice.gap > POUNCE)
})
test('another beam interrupts a grab and a player cannot pounce through a display', () => {
  const r = round(3),
    [k, f] = r.keepers
  place(k, { x: 4, y: 2 })
  place(f, { x: 10, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  run(r, 0.23, { 0: { pounce: true } })
  place(f, { x: 1.5, y: 2 })
  const e = run(r, 0.05)
  assert.ok(e.some((a) => a.kind === 'save'))
  assert.equal(r.victim, -1)
  assert.equal(r.bells, 0)
  assert.ok(!k.caught)
  r.pounce = 0
  place(k, { x: 12.41, y: 10 })
  place(r.ghost, { x: 10.99, y: 10 })
  run(r, 0.1, { 0: { pounce: true } })
  assert.equal(r.victim, -1)
})
test('one-on-one requires two bells, with a wake-up and immunity after the first', () => {
  const r = round(),
    k = r.keepers[0]
  place(k, { x: 4, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  run(r, 2.5, { 0: { pounce: true } })
  assert.ok(k.down && k.wake > 0)
  assert.equal(r.result, '')
  run(r, 3.1)
  assert.ok(!k.down && k.safe > 4.8)
  run(r, 5.1)
  run(r, 2.51, { 0: { pounce: true } })
  assert.equal(r.bells, 2)
  assert.equal(r.win, false)
  assert.match(r.result, /bells/)
})
test('knocking out all keepers wins even below the bell goal', () => {
  const r = round(3)
  place(r.keepers[0], { x: 4, y: 2 })
  place(r.keepers[1], { x: 4.3, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  run(r, 7.1, { 0: { pounce: true } })
  assert.equal(r.bells, 2)
  assert.match(r.result, /asleep/)
  assert.equal(r.win, false)
})
test('every lobby size starts at 100 HP and retains its pounce and clock rules', () => {
  for (const [players, hold, time] of [
    [2, 2.5, 120],
    [3, 2, 180],
    [4, 1.8, 180],
    [5, 1.6, 180],
    [6, 1.4, 240],
    [7, 1.4, 240],
    [8, 1.4, 240],
  ]) {
    const r = round(players)
    assert.deepEqual([r.hp, r.goal, r.hold, r.time], [100, players, hold, time])
    place(r.ghost, { x: 1, y: 2 })
    place(r.keepers[0], { x: 1, y: 3 })
    run(r, 0.3, { 0: { x: 1 }, 1: { x: 1 } })
    assert.ok(r.ghost.x > r.keepers[0].x)
  }
})
test('three-player focused hits get one bonus and never multiply the golden boost', () => {
  function damage(players, focus, gold = 0) {
    const r = round(players)
    for (const k of r.keepers) place(k, { x: 1.4, y: 2 })
    place(r.ghost, { x: 3, y: 2 })
    r.keepers[0].gold = gold
    run(r, 0.5, { 1: { focus }, 2: { focus } })
    return 100 - r.hp
  }
  const wide = damage(3, false)
  assert.ok(wide > 0)
  assert.ok(Math.abs(damage(3, true) / wide - 1.25) < 1e-6)
  assert.ok(Math.abs(damage(3, true, 6) / wide - 1.5) < 1e-6)
  assert.equal(damage(4, true), damage(4, false))
})

test('damage never pauses at HP milestones, never resets Dash and caps the team bonus', () => {
  const r = round(8)
  for (const p of r.keepers) place(p, { x: 1.4, y: 2 })
  place(r.ghost, { x: 1.4, y: 2 })
  r.hp = 76
  r.dash = 5
  const events = run(r, 1)
  assert.equal(events.filter((e) => e.kind === 'milestone').length, 1)
  assert.ok(Math.abs(r.hp - (76 - 140 / lightSeconds[8])) < 1e-6)
  assert.ok(Math.abs(r.dash - 4) < 1e-6)
  const before = r.hp
  run(r, 1 / 60)
  assert.ok(r.hp < before)
  run(r, 24)
  assert.equal(r.hp, 0)
  assert.ok(r.win)
})
test('a glancing hit in a crowd does less damage but still blocks Pounce and breaks a grab', () => {
  const hit = (players, a) => {
    const r = round(players)
    for (const k of r.keepers) k.dim = true
    const [k] = r.keepers
    place(r.ghost, { x: 3, y: 2 })
    place(k, { x: 1.6, y: 2 }, a)
    k.dim = false
    run(r, 0.5, { 0: { pounce: true } })
    assert.equal(r.victim, -1)
    assert.ok(r.lit)
    return r
  }
  assert.equal(hit(5, 0.53).hp, hit(5, 0).hp)
  const r = hit(8, 0.53)
  assert.ok(r.hp < 100 && r.hp > hit(8, 0).hp)
  const [k, helper] = r.keepers
  k.dim = true
  run(r, 0.1, { 0: { pounce: true } })
  assert.equal(r.victim, k.id)
  place(helper, { x: 1.4, y: 2 }, 0.53)
  helper.dim = false
  const events = run(r, 0.1)
  assert.ok(events.some((e) => e.kind === 'save'))
  assert.equal(r.victim, -1)
})
test('a reserve beam can follow the rescue cue without revealing the ghost', () => {
  const r = round(8)
  const [k, far, near, grabbed] = r.keepers
  place(k, { x: 1, y: 2 })
  k.battery = 0
  Object.assign(far, { x: 12, y: 2, down: true })
  assert.equal(rescueTarget(r, k), undefined)
  Object.assign(near, { x: 3, y: 2, down: true })
  assert.equal(rescueTarget(r, k), near)
  Object.assign(grabbed, { x: 5, y: 2, caught: true })
  const phone = view(r, k.id)
  assert.ok(phone.ghost.x < 0)
  assert.equal(rescueTarget(phone, k).id, grabbed.id)
  grabbed.online = false
  near.down = false
  r.lastStand = true
  assert.equal(rescueTarget(r, k), far)
})
test('a forgotten teammate wakes after 18 seconds with protection and the ghost keeps the bell', () => {
  const r = round(8)
  const [k] = r.keepers
  for (const p of r.keepers) p.dim = true
  place(k, { x: 4, y: 2 })
  place(r.ghost, { x: 3, y: 2 })
  run(r, r.hold, { 0: { pounce: true } })
  assert.equal(k.wake, 18)
  run(r, 17.9)
  assert.ok(k.down)
  const events = run(r, 0.2)
  assert.equal(events.filter((e) => e.kind === 'revive').length, 1)
  assert.ok(!k.down && !k.dim && k.safe > 4.8)
  assert.equal(r.bells, 1)
})
test('keeper lanterns stay on, use oil, dim when empty and refill at rotating pumps', () => {
  const r = round(),
    k = r.keepers[0]
  run(r, 1)
  assert.ok(Math.abs(k.battery - 29) < 0.001)
  run(r, 1, { 1: { focus: true } })
  assert.ok(Math.abs(k.battery - 27) < 0.001)
  run(r, 3, { 1: { lamp: true } })
  assert.equal(k.dim, false)
  assert.ok(Math.abs(k.battery - 24) < 0.001)
  run(r, 14, { 1: { focus: true } })
  assert.equal(k.battery, 0)
  assert.equal(k.focus, false)
  const dim = beamStrength(k, { x: k.x + 1, y: k.y })
  assert.ok(dim > 0 && dim < 0.5)
  assert.equal(sees(k, { x: k.x + 2.2, y: k.y }), false)
  run(r, 1 / 60, { 1: { lamp: true } })
  assert.equal(sees(k, { x: k.x + 1, y: k.y }), true)
  run(r, 1 / 60, { 1: { lamp: true, focus: true } })
  assert.equal(k.focus, false)
  assert.ok(sees(k, { x: k.x + 1, y: k.y }))
  const used = r.active[0]
  place(k, stations[used])
  run(r, 0.7)
  assert.ok(k.battery > 29)
  assert.equal(new Set(r.active).size, 2)
  assert.ok(!r.active.includes(used))
})
test('blackout disables nearby beams. Gates block beams and movement until they rise', () => {
  const r = round(3),
    [k, f] = r.keepers
  place(r.ghost, { x: 15.69, y: 7.55 })
  place(k, { x: 14.25, y: 7.55 })
  place(f, { x: 2, y: 2 })
  run(r, 1 / 60, { 0: { trick: 4 } })
  assert.ok(gate(r))
  assert.equal(r.lit, false)
  run(r, 0.5, { 1: { x: 1 } })
  assert.ok(k.x < 14.7)
  run(r, 3.6)
  assert.equal(gate(r), undefined)
  assert.equal(r.lit, true)
  run(r, 0.1, { 0: { blackout: true } })
  assert.equal(r.lit, false)
  assert.ok(r.dark > 2)
  assert.equal(f.out, 0)
  run(r, 3)
  assert.equal(r.lit, true)
  assert.ok(r.blackout > 16)
})
test('Dash crosses a closed gate with a clear landing and the next trick has a cooldown', () => {
  const r = round(3)
  place(r.ghost, { x: 14, y: 7.55 })
  run(r, 1 / 60, { 0: { dash: true, trick: 4 } })
  assert.ok(r.ghost.x > 14 && r.ghost.x < 14.25)
  assert.equal(r.dash, 5)
  assert.ok(r.dashLeft > 0)
  assert.equal(view(r, 1).dashLeft, 0)
  run(r, 0.35)
  assert.equal(r.dashLeft, 0)
  assert.ok(r.ghost.x > 15.3)
  assert.ok(clear(r.ghost.x, r.ghost.y))
  run(r, 0.2, { 0: { trick: 2 } })
  assert.equal(r.effect, 4)
  run(r, 7)
  place(r.keepers[0], { x: 6, y: 3.4 })
  const e = run(r, 1 / 60, { 0: { trick: 0 } })
  assert.ok(e.some((a) => a.kind === 'rattle'))
  assert.equal(r.keepers[0].fear, 3)
})
test('keepers survive at sunrise and the final warning only plays once', () => {
  const r = round()
  r.time = 30.05
  r.nextEvent = -1
  r.nextFlash = -1
  const e = run(r, 31)
  assert.equal(r.win, true)
  assert.match(r.result, /sunrise/)
  assert.equal(e.filter((a) => a.kind === 'finale').length, 1)
})
test('the exported Blender mesh includes each part of every cat and the hall', () => {
  const data = readFileSync('public/gallery.mesh')
  const parts = []
  let p = 0
  while (p < data.length) {
    parts.push(data.toString('utf8', p, p + 24).replaceAll('\0', ''))
    p += 32 + data.readUInt32LE(p + 24) * 13 + data.readUInt32LE(p + 28) * 4
  }
  assert.equal(p, data.length)
  assert.equal(parts.filter((part) => /^head\d+$/.test(part)).length, cats.length)
  for (let i = 0; i < cats.length; i++)
    for (const part of [
      'sleep' + i,
      'head' + i,
      'body' + i,
      'paw' + i + '_1',
      'paw' + i + '_-1',
      'foot' + i + '_1',
      'foot' + i + '_-1',
    ])
      assert.ok(parts.includes(part))
  for (const part of [
    'gallery',
    'grand',
    'cell',
    'wisp',
    'gate',
    'display0',
    'display3',
    'shuttle',
    'ghost',
  ])
    assert.ok(parts.includes(part))
  // Editable .blend files are generated locally from these scripts.
  for (const source of ['make.py', 'geometry.py', 'felines.py', 'waves.py', 'landscape.py'])
    assert.ok(existsSync('models/' + source), source)
  assert.ok(readFileSync('public/waves.mesh').length > 0)
})
