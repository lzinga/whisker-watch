// Run with npm run playtest -- [rotations] [players] [beginners] [museum|waves|bay]. Offline only.
// A rotation gives each seat one turn as ghost on each map. Everyone uses
// TV sightings. Rotate how far experienced keepers will travel to help.
import { beaconStrength, pad } from '../src/beacon.ts'
import assert from 'node:assert/strict'
import {
  clear,
  command,
  consumed,
  createRound,
  distance,
  idle,
  pounceTarget,
  ray,
  reveal,
  sees,
  tick,
} from '../src/game.ts'
import { layouts, terrain } from '../src/layout.ts'

const fps = 60
const players = Number(process.argv[3] ?? 8)
const beginners = Number(process.argv[4] ?? Math.floor(players / 2))
assert(Number.isInteger(beginners) && beginners >= 1 && beginners < players)
assert(Number.isInteger(players) && players >= 2 && players <= 8)
const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x)
const nearest = (p, choices) =>
  choices.reduce((a, b) => (!a || distance(p, b) < distance(p, a) ? b : a), undefined)
function dice(seed) {
  let v = seed >>> 0
  return () => (v = (Math.imul(v, 1664525) + 1013904223) >>> 0) / 4294967296
}
// Route thumbstick inputs around the actual terrain. Cache a coarse flow field per
// destination, including separate routes for each closed gate. Never move actors directly.
const maps = new Map()
function navigator(board) {
  if (maps.has(board)) return maps.get(board)
  const width = board.width,
    size = width * board.height,
    nodes = Array(size),
    routes = new Map()
  for (let i = 0; i < size; i++) {
    const x = (i % width) + 0.5,
      y = Math.floor(i / width) + 0.5
    if (clear(x, y, 0.25, board)) nodes[i] = { x, y, i, edges: [] }
  }
  for (const p of nodes)
    if (p)
      for (const delta of [-width, -1, 1, width]) {
        const q = nodes[p.i + delta]
        if (q && distance(p, q) === 1 && clear((p.x + q.x) / 2, (p.y + q.y) / 2, 0.23, board))
          p.edges.push(q)
      }
  function anchor(p) {
    const i = Math.floor(p.y) * width + Math.floor(p.x)
    if (nodes[i]) return nodes[i]
    const near = []
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++) {
        const n = nodes[i + x + y * width]
        if (n) near.push(n)
      }
    return nearest(p, near)
  }
  function steer(p, goal) {
    const d = distance(p, goal)
    if (d < 3 && ray(p, angle(p, goal), d, board) >= d) return goal
    const to = anchor(goal),
      from = anchor(p)
    if (!to || !from || from === to) return goal
    if (!routes.has(to)) {
      const via = new Int16Array(size).fill(-1),
        queue = [to]
      via[to.i] = to.i
      for (const q of queue)
        for (const t of q.edges)
          if (via[t.i] === -1) {
            via[t.i] = q.i
            queue.push(t)
          }
      routes.set(to, via)
    }
    const next = routes.get(to)
    let step = nodes[next[from.i]] ?? goal
    if (step.i != null && distance(p, step) < 1.3) step = nodes[next[step.i]]
    return step
  }
  maps.set(board, steer)
  return steer
}

function keeper(bot, k, team, station, glimpse, board, now, drop, lightTower) {
  const { skilled, rand } = bot
  if (k.down) return { meow: !k.meow }
  if (k.caught) return idle
  if (glimpse && rand() < (skilled ? 0.94 : 0.52)) {
    bot.last = glimpse
    bot.until = now + (skilled ? 1.9 : 0.9)
  }
  const seen = bot.until > now ? bot.last : null
  const friend = nearest(
    k,
    team.filter((p) => p.caught || p.down),
  )
  const help =
    friend && distance(k, friend) < (skilled && bot.coordinated ? 15 : 8) && (skilled || bot.helpful)
  const recharge = !k.gold && k.battery < (skilled ? 7 : 2) && (skilled || bot.charges)
  const urgent = seen && distance(k, seen) < (skilled ? 6 : 3.4)
  if (!bot.goal || distance(k, bot.goal) < 1.6 || now > bot.change) {
    bot.goal = bot.places[Math.floor(rand() * bot.places.length)]
    bot.change = now + 6 + rand() * 6
  }
  const goal = urgent
    ? seen
    : drop || (help ? friend : recharge ? station : seen && skilled ? seen : lightTower ? pad : bot.goal)
  const d = distance(k, goal)
  const walk = angle(k, navigator(board)(k, goal))
  const facing = angle(k, goal)
  const focused = skilled && d > 3 && d < 4.7 && k.battery > 3
  const helping = goal === friend || goal === seen
  const hold = helping && d < (k.battery < 4 ? 1.65 : focused ? 4.35 : 2.9) && ray(k, facing, d, board) >= d
  // Keep the lantern trained on a sighting while backing up.
  const retreat = skilled && goal === seen && d < 2.5 && !focused
  const speed = retreat ? -1 : hold || (goal === station && d < 0.85) ? 0 : skilled ? 1 : 0.72
  // Feel the proximity warning, but never aim at an invisible position.
  const aim = helping
    ? facing + (rand() - 0.5) * (skilled ? 0.26 : 1.12)
    : k.fear && (skilled || rand() < 0.55)
      ? k.a + bot.spin * (skilled ? 0.87 : 1.48)
      : walk
  return {
    x: speed * Math.cos(walk),
    y: speed * Math.sin(walk),
    u: Math.cos(aim),
    v: Math.sin(aim),
    focus: helping && focused,
    lock: retreat,
  }
}

function ghost(bot, r, board) {
  const { skilled, rand } = bot,
    g = r.ghost
  if (r.victim >= 0 || r.dashLeft) return idle
  const targets = r.keepers.filter((k) => !k.down && !k.safe)
  const score = (k) =>
    distance(k, g) + (skilled ? targets.filter((t) => t !== k && distance(t, k) < 4).length * 1.6 : 0)
  const victim = targets.sort((a, b) => score(a) - score(b))[0] ?? nearest(g, r.keepers)
  const d = distance(g, victim)
  const ready = pounceTarget(r)
  const blackout = !r.blackout && d < (skilled ? 3 : 4) && (skilled || rand() < 0.19)
  const flee = !blackout && ((r.lit && (skilled || rand() < 0.4)) || (skilled && r.pounce && d < 3.8))
  const turn = angle(g, navigator(board)(g, victim))
  const heading = flee
    ? angle(victim, g) + (rand() - 0.5) * 1.4
    : turn + (rand() - 0.5) * (skilled ? 0.14 : 0.45)
  const dash = !r.dash && !ready && (flee || (d > 4 && rand() < (skilled ? 0.24 : 0.06)))
  const trick = !r.trick && !r.effectTime && rand() < (skilled ? 0.14 : 0.035) ? Math.floor(rand() * 6) : -1
  const speed = skilled ? 1 : 0.86
  return {
    x: speed * Math.cos(heading),
    y: speed * Math.sin(heading),
    pounce: !!ready,
    blackout,
    dash,
    trick,
  }
}
function match(venue, rotation, volunteer) {
  const seed = rotation * 10987 + volunteer * 389 + 2125
  const seats = Array.from({ length: players }, (_, id) => ({
    id,
    cat: id,
    volunteer: id === volunteer,
    online: true,
  }))
  // Shuffle seating so difficulty isn't tied to a particular spawn.
  const random = dice(seed)
  for (let i = players - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[seats[i], seats[j]] = [seats[j], seats[i]]
  }
  const r = createRound(seats, random, venue),
    hall = layouts[r.variant]
  const inputs = new Map()
  const bots = Array.from({ length: players }, (_, id) => {
    const rand = dice(seed * 37 + id * 914759)
    const skilled = id >= beginners
    return {
      skilled,
      coordinated: rotation % 2 === 0,
      rand,
      next: Math.floor(rand() * 15),
      spin: rand() > 0.5 ? 1 : -1,
      helpful: rand() < 0.68,
      charges: rand() < 0.65,
      places: hall.cells,
      delay: 3 + Math.floor(rand() * 5),
      sleep: 0,
    }
  })
  const stats = {
    map: r.variant,
    style: rotation % 2 === 0 ? 'together' : 'split',
    short: 0,
    contacts: 0,
    goldUses: 0,
    goldWakes: 0,
    ghost: bots[volunteer].skilled ? 'gamer' : 'beginner',
    saves: 0,
    towers: 0,
    spots: 0,
    escapes: 0,
    wakes: 0,
    miss: 0,
    taps: 0,
    blackoutBells: 0,
    charges: 0,
    lostCharge: 0,
    sleep: [],
    newBells: 0,
    repeat: 0,
    dim: 0,
    awake: 0,
    first: 0,
  }
  let frame = 0,
    last = -1,
    blackout = -1,
    litFor = 0,
    now = 0
  const log = ({ kind }) => {
    if (kind === 'blackout') blackout = now + 3
    if (kind === 'beacon') stats.towers++
    if (kind === 'save' && beaconStrength(r) && !r.keepers.some((k) => sees(k, r.ghost, terrain(r))))
      stats.escapes++
    if (kind === 'save') stats.saves++
    if (kind === 'charge') stats.charges++
    if (kind === 'gold') stats.goldUses++
    if (kind === 'revive') {
      stats.wakes++
      if (r.keepers.some((k) => k.gold)) stats.goldWakes++
    }
    if (kind === 'pounce' || kind === 'beam') stats.first ||= now
    if (kind === 'bell' && now < blackout) stats.blackoutBells++
  }
  for (; !r.result; frame++) {
    now = frame / fps
    const board = terrain(r)
    const decide = (actor, isGhost) => {
      const bot = bots[actor.id]
      if (frame >= bot.next) {
        const glimpse =
          !isGhost && reveal(r, -1) > (bot.skilled ? 0.05 : 0.15) ? { x: r.ghost.x, y: r.ghost.y } : null
        const station = nearest(
          actor,
          r.active.map((i) => hall.cells[i]),
        )
        const action = isGhost
          ? ghost(bot, r, board)
          : keeper(
              bot,
              actor,
              r.keepers,
              station,
              glimpse,
              board,
              now,
              r.drop,
              venue === 'bay' && !r.beacon && !r.dark && distance(actor, pad) < (bot.skilled ? 5 : 2.5),
            )
        bot.pending = command(action)
        bot.at = frame + bot.delay
        bot.next =
          frame + Math.round(fps * (bot.skilled ? 0.16 + bot.rand() * 0.12 : 0.41 + bot.rand() * 0.32))
      }
      if (frame === bot.at) inputs.set(actor.id, bot.pending)
    }
    decide(r.ghost, true)
    for (const k of r.keepers) decide(k, false)
    const pressed = inputs.get(volunteer)?.pounce
    const old = r.active.slice()
    const charging = r.keepers.filter((k) => k.refill > 0)
    const exposed = beaconStrength(r)
    tick(r, inputs, 1 / fps, log)
    if (!exposed && beaconStrength(r)) stats.spots++
    for (const input of inputs.values()) consumed(input)
    if (r.lit) litFor++
    else if (litFor) {
      stats.contacts++
      if (litFor < fps * 0.4) stats.short++
      litFor = 0
    }
    for (const k of charging)
      if (k.battery < 26 && old.some((i) => !r.active.includes(i) && distance(k, hall.cells[i]) < 1.05))
        stats.lostCharge++
    if (pressed) {
      stats.taps++
      if (r.victim < 0) stats.miss++
    }
    for (const k of r.keepers) {
      const bot = bots[k.id]
      if (k.down) {
        if (!bot.sleep) {
          if (!bot.skilled) stats.newBells++
          if (last === k.id) stats.repeat++
          last = k.id
        }
        bot.sleep++
      } else {
        if (bot.sleep) stats.sleep.push(bot.sleep / fps)
        bot.sleep = 0
        stats.awake++
        if (!k.battery) stats.dim++
      }
      if (frame % 6 === 0 && sees(k, r.ghost, board)) bot.hit = true
    }
  }
  for (const b of bots) if (b.sleep) stats.sleep.push(b.sleep / fps)
  return {
    ...stats,
    bells: r.bells,
    seconds: frame / fps,
    hp: r.hp,
    goldDrops: Number(r.goldOffered),
    win: r.win,
    timeout: !r.time,
    participants: r.keepers.filter((k) => bots[k.id].hit).length,
  }
}

const total = (rows, key) => rows.reduce((n, r) => n + Number(r[key]), 0)
const percent = (n, d) => Math.round((100 * n) / (d || 1)) + '%'
function report(rows) {
  const mean = (key) => +(total(rows, key) / rows.length).toFixed(1)
  const sleeps = rows.flatMap((r) => r.sleep).sort((a, b) => a - b)
  const n = rows.length,
    bells = total(rows, 'bells')
  return {
    games: n,
    wins: n - total(rows, 'win'),
    glancingHits: percent(total(rows, 'short'), total(rows, 'contacts')),
    ghostWins: percent(n - total(rows, 'win'), n),
    dawn: total(rows, 'timeout'),
    seconds: mean('seconds'),
    first: mean('first'),
    bells: mean('bells'),
    hp: mean('hp'),
    goldDrops: total(rows, 'goldDrops'),
    goldUses: total(rows, 'goldUses'),
    goldWakes: total(rows, 'goldWakes'),
    hitters: mean('participants'),
    saves: mean('saves'),
    wakes: mean('wakes'),
    sleep90: Math.round(sleeps[Math.floor(sleeps.length * 0.9)] || 0),
    sleepOver20: sleeps.filter((t) => t > 20).length,
    darkBells: percent(total(rows, 'blackoutBells'), bells),
    beginnerVictims: percent(total(rows, 'newBells'), bells),
    repeat: percent(total(rows, 'repeat'), bells),
    miss: percent(total(rows, 'miss'), total(rows, 'taps')),
    dim: percent(total(rows, 'dim'), total(rows, 'awake')),
    charges: mean('charges'),
    lostCharges: total(rows, 'lostCharge'),
  }
}
const venues = process.argv[5] ? [process.argv[5]] : ['museum', 'waves', 'bay']
assert(
  venues.every((v) => ['museum', 'waves', 'bay'].includes(v)),
  'Choose museum, waves or bay',
)
const rotations = Number(process.argv[2] ?? 4)
assert(Number.isInteger(rotations) && rotations > 0)
const results = [],
  saved = Math.random
try {
  for (const stage of venues)
    for (let i = 0; i < rotations; i++)
      for (let seat = 0; seat < players; seat++) {
        // The production tick also rolls storms, distractions, voices and recharge locations.
        Math.random = dice(9128723 + i * 12345 + seat * 3577)
        results.push(match(stage, i, seat))
      }
} finally {
  Math.random = saved
}
const groups = { All: report(results) }
for (const ghost of ['beginner', 'gamer']) {
  const rows = results.filter((r) => r.ghost === ghost)
  groups[ghost + ' ghost'] = report(rows)
}
for (const style of ['together', 'split']) {
  const rows = results.filter((r) => r.style === style)
  if (rows.length) groups[style === 'together' ? 'Long rescues' : 'Nearby rescues'] = report(rows)
}
for (const map of new Set(results.map((r) => r.map))) {
  for (const ghost of ['beginner', 'gamer']) {
    groups[map + ' / ' + ghost] = report(results.filter((r) => r.map === map && r.ghost === ghost))
  }
}
console.log(
  players +
    ' players with ' +
    beginners +
    ' beginners per match. Wins count the ghost side. Times are in seconds.',
)
if (venues.includes('bay')) {
  const bay = results.filter((r) => r.map === 'bay')
  console.log('Lantern Bay totals', {
    sweeps: total(bay, 'towers'),
    sightings: total(bay, 'spots'),
    rescues: total(bay, 'escapes'),
  })
}
console.table(groups, ['games', 'wins', 'ghostWins', 'seconds', 'bells', 'hitters', 'saves', 'wakes'])
console.log(
  'Nap duration at the 90th percentile, long naps, missed charges, missed pounce taps and time at zero battery',
)
console.table(groups, ['sleep90', 'sleepOver20', 'lostCharges', 'miss', 'dim'])
console.log('Other match averages and shares across all games')
const {
  dawn,
  first,
  hp,
  goldDrops,
  goldUses,
  goldWakes,
  glancingHits,
  darkBells,
  beginnerVictims,
  repeat,
  charges,
} = groups.All
console.table([
  {
    dawn,
    first,
    hp,
    goldDrops,
    goldUses,
    goldWakes,
    glancingHits,
    darkBells,
    beginnerVictims,
    repeat,
    charges,
  },
])
