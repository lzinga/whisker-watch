// One TV and seven independent PeerJS connections, without eight WebGL
// renderers competing for a software GPU. Delay both directions in order.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { serve } from '../tools/serve.mjs'
import assert from 'node:assert/strict'

const bundle = await build({
  stdin: {
    contents: "export {Room, prefix} from './src/room.ts'; export {idle} from './src/game.ts'",
    resolveDir: process.cwd(),
  },
  globalName: 'game',
  bundle: true,
  write: false,
})
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' })
const server = serve(3722, '127.0.0.1')
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:3722/whisker-watch/')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.evaluate(() => {
    const { Room, idle, prefix } = window.game
    const original = RTCDataChannel.prototype.send
    const pending = new WeakMap()
    let i = 0
    RTCDataChannel.prototype.send = function (data) {
      const now = performance.now()
      const at = Math.max(now + [50, 70, 60][i++ % 3], pending.get(this) || 0)
      pending.set(this, at)
      setTimeout(() => {
        if (this.readyState === 'open') original.call(this, data)
      }, at - now)
    }
    const create = (code) =>
      new Room(
        code,
        () => {},
        () => {},
      )
    const tv = (window.tv = create(''))
    const phones = (window.phones = [])
    window.connect = () => {
      for (let i = 0; i < 7; i++) {
        sessionStorage.removeItem(prefix + tv.code)
        phones.push({ room: create(tv.code), input: { ...idle } })
      }
    }
    let last = performance.now()
    setInterval(() => {
      const t = performance.now(),
        dt = Math.min(0.25, (t - last) / 1000)
      last = t
      tv.update(t, dt, idle)
      for (const { room, input } of phones) room.update(t, dt, input)
    }, 16)
  })
  await page.waitForFunction(() => !window.tv.status)
  await page.evaluate(() => window.connect())
  await page.waitForFunction(() =>
    window.phones.every((p) => p.room.me >= 0 && p.room.state.players.length === 7),
  )
  assert.ok(
    await page.evaluate(() =>
      window.phones.every(({ room }) => {
        const seat = window.tv.clients.get(room.me)
        return !seat.connection.metadata?.token && seat.token === room.token && room.token.length === 24
      }),
    ),
    'Each seat must receive its reconnect token outside PeerJS metadata',
  )
  await page.evaluate(() => {
    window.tv.start()
    window.tv.state.round.nextFlash = 0
    window.tv.state.delay = 0.05
  })
  await page.waitForFunction(() => window.phones.every((p) => p.room.state.stage === 'hunt'))
  const early = await page.evaluate(() => {
    const tv = window.tv
    window.keepers = window.phones.filter((p) => p.room.me !== tv.state.round.ghostId)
    const { room, input } = window.keepers[0]
    const actor = (round) => round.keepers.find((k) => k.id === room.me)
    const start = actor(tv.state.round).x
    const now = performance.now()
    Object.assign(input, { x: 1, focus: true, v: -1 })
    room.sendInput(now, input)
    const projected = room.motion.project(room.state.round, room.me, input, now + 25, 25)
    return {
      live: actor(tv.state.round).x - start,
      predicted: actor(projected).x - start,
      focus: actor(projected).focus,
    }
  })
  assert.equal(early.live, 0)
  assert.ok(early.predicted > 0 && early.focus)
  await page.waitForFunction(() =>
    window.keepers[0].room.state.round.keepers.some((k) => k.focus && k.walking),
  )
  await page.evaluate(() => {
    for (const { room, input } of window.phones)
      Object.assign(input, { x: 0, y: room.me % 2 ? 1 : -1, focus: room.me % 2 === 0 })
  })
  await page.waitForFunction(() => {
    const r = window.tv.state.round
    return [r.ghost, ...r.keepers].every((p) => p.walking && p.focus === (p !== r.ghost && p.id % 2 === 0))
  })
  await page.evaluate(() => window.phones.forEach((p) => Object.assign(p.input, window.game.idle)))
  await page.waitForFunction(() =>
    window.phones.every(({ room }) => {
      const r = room.state.round
      return (
        [r.ghost, ...r.keepers].every((p) => !p.walking && !p.focus) &&
        window.tv.clients.get(room.me).net.receipt()[0] > 0
      )
    }),
  )
  // A lamp command already on its way to the TV must expire on pause.
  const count = await page.evaluate(() => {
    const { room, input } = window.keepers[0]
    input.lamp = true
    room.sendInput(performance.now(), input)
    window.tv.pause()
    window.tv.pause()
    return window.keepers.filter(({ room }) => room.state.round.ghost.x === -100).length
  })
  assert.equal(count, 6)
  await page.waitForTimeout(450)
  const result = await page.evaluate(() => ({
    steady: window.phones.every(({ room }) => {
      const r = room.state.round
      const visible = room.motion.project(r, room.me, window.game.idle, performance.now(), 0)
      return (
        room.state.stage === 'hunt' &&
        visible.keepers.every((k) => {
          const live = window.tv.state.round.keepers.find((p) => p.id === k.id)
          return !k.dim && !live.dim && Math.hypot(k.x - live.x, k.y - live.y) < 0.005
        })
      )
    }),
    connections: window.tv.clients.size,
  }))
  assert.deepEqual(result, { steady: true, connections: 7 })
  assert.deepEqual(errors, [])
  console.log(
    'Seven PeerJS phones passed with 50–70 ms added each way. Prediction, focus, stops, ghost privacy and pause verified.',
  )
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
