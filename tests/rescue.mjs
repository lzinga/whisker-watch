// A local TV and one spare keeper use the real Room simulation in a test page.
// Set a reproducible ambush at spawn. No test hooks are shipped in the game.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { serve } from '../tools/serve.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.test', { recursive: true })
const bundle = await build({
  stdin: {
    contents:
      "import {Room} from './src/room.ts'; import {idle} from './src/game.ts'; window.Room=Room;window.idle=idle",
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  write: false,
})
const srv = serve(3721, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
  ],
})
const url = 'http://127.0.0.1:3721/whisker-watch/'
const errors = []
async function join(code) {
  const p = await browser.newPage({ viewport: { width: 812, height: 375 }, hasTouch: true })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url + '?room=' + code)
  await p.tap('#entryForm .gold')
  await p.waitForSelector('#phone:visible')
  return p
}
try {
  const stage = await browser.newPage()
  stage.on('pageerror', (e) => errors.push(e.message))
  await stage.goto(url)
  await stage.addScriptTag({ content: bundle.outputFiles[0].text })
  await stage.evaluate(() => {
    window.events = []
    window.tv = new window.Room(
      '',
      () => {},
      (e) => window.events.push(e.kind),
    )
    window.help = { ...window.idle }
    let before = performance.now()
    setInterval(() => {
      const t = performance.now(),
        dt = Math.min(0.25, (t - before) / 1000)
      window.tv.update(t, dt, window.idle)
      window.spare?.update(t, dt, window.help)
      before = t
    }, 16)
  })
  await stage.waitForFunction(() => !window.tv.status, null, { timeout: 7000 })
  const code = await stage.evaluate(() => window.tv.code)
  const ghost = await join(code)
  await ghost.tap('#opt')
  await ghost.waitForSelector('#opt[aria-pressed=true]')
  const keeper = await join(code)
  await stage.evaluate(() => {
    window.spare = new window.Room(
      window.tv.code,
      () => {},
      () => {},
    )
  })
  await stage.waitForFunction(() => window.spare.me === 2)
  await stage.evaluate(() => {
    window.tv.start()
    window.tv.skipIntro()
    const r = window.tv.state.round
    r.nextFlash = r.time - 40
    Object.assign(r.ghost, { x: 7.2, y: 3.24 })
    Object.assign(r.keepers[0], { x: 8.1, y: 3.24, a: 0 })
    Object.assign(r.keepers[1], { x: 10.5, y: 3.24, a: 0 })
    window.tv.sync()
  })
  await ghost.waitForSelector('#pounce.ready')
  await ghost.tap('#pounce')
  await keeper.waitForSelector('#meow:visible')
  await keeper.tap('#meow')
  await stage.waitForFunction(() => window.events.includes('meow'))
  const b = await keeper.locator('#move').boundingBox()
  await keeper.mouse.move(b.x + b.width * 0.16, b.y + b.height / 2)
  await keeper.mouse.down()
  await keeper.waitForTimeout(520)
  await keeper.mouse.up()
  await keeper.screenshot({ path: '.test/spirit.png' })
  const state = await stage.evaluate(() => {
    const r = window.tv.state.round
    window.help.u = -1
    return [r.bells, r.keepers[0].down, r.lastStand, Math.abs(r.keepers[0].spiritX) > 0.1]
  })
  assert.deepEqual(state, [1, true, true, true])
  await stage.waitForFunction(() => window.events.includes('revive'))
  await keeper.waitForSelector('#focus:visible')
  await stage.evaluate(() => {
    window.help.u = 1
  })
  assert.equal(await stage.evaluate(() => window.tv.state.round.bells), 1)
  assert.deepEqual(errors, [])
  console.log('Pounce, sleep, spirit movement, Meow, teammate revival and retained bell passed')
} catch (e) {
  console.error(e, errors)
  process.exitCode = 1
} finally {
  await browser.close()
  srv.close()
  process.exit(process.exitCode || 0)
}
