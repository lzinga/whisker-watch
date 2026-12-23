// Exercise the shipped TV and ghost UI with a keeper phone and five simulated keepers.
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

const park = process.argv.includes('--waves')
const variant = park ? 'waves' : 'grand'
const title = park ? 'Wild Waves' : 'Grand Gallery'
const errors = []
async function device(width, height, touch = false) {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: touch })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' && /shader|uniform|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300))
  })
  return p
}
try {
  const tv = await device(1440, 810)
  await tv.goto(url)
  await tv.click('#host')
  await tv.waitForSelector('#lobby:visible')
  const code = await tv.innerText('#roomCode')
  const ghost = await device(844, 390, true)
  await ghost.goto(url + '?room=' + code)
  await ghost.tap('#entryForm .gold')
  await ghost.waitForSelector('#phone:visible')
  await ghost.tap('#opt')
  await ghost.waitForSelector('#opt[aria-pressed=true]')
  const keeper = await device(740, 360, true)
  await keeper.goto(url + '?room=' + code)
  await keeper.tap('#entryForm .gold')
  await keeper.waitForSelector('#phone:visible')
  const bots = await device(640, 360)
  await bots.goto(url)
  await bots.addScriptTag({ content: bundle.outputFiles[0].text })
  await bots.evaluate((code) => {
    window.clients = Array.from({ length: 5 }, () => {
      // This isolated page shares storage, unlike separate phones.
      sessionStorage.clear()
      return new window.Room(
        code,
        () => {},
        () => {},
      )
    })
    setInterval(() => {
      for (const c of window.clients) c.update(performance.now(), 0.03, window.idle)
    }, 30)
  }, code)
  await tv.waitForFunction(() => document.getElementById('count').textContent.startsWith('7 /'))
  assert.equal(await tv.innerText('#hallName'), 'Grand Gallery')
  if (park) {
    await tv.click('#wavesMap')
    await ghost.waitForFunction(() => document.querySelector('#player').textContent.includes('Wild Waves'))
    assert.equal(await tv.innerText('#hallName'), title)
    await tv.screenshot({ path: '.test/waves-lobby.png' })
  }
  await tv.click('#start')
  await tv.click('#skipIntro')
  await tv.waitForSelector('#hud:visible')
  await ghost.waitForSelector('#pounce:visible')
  await bots.waitForFunction(
    (v) => window.clients.every((c) => c.state.round?.variant === v && c.state.round.keepers.length === 6),
    variant,
  )
  assert.equal(await tv.innerText('#identity'), title)
  await ghost.waitForFunction(() => document.querySelector('#tricks button')?.style.left)
  await ghost.waitForTimeout(600)
  await tv.screenshot({ path: '.test/' + variant + '-tv.png' })
  await ghost.screenshot({ path: '.test/' + variant + '-ghost.png' })
  await keeper.waitForSelector('#focus:visible')
  await keeper.screenshot({ path: '.test/' + variant + '-keeper.png' })
  await keeper.tap('#map')
  await keeper.waitForFunction(() => document.getElementById('mapText').textContent === 'Close map')
  // At this aspect ratio, the full floor occupies the middle 62.5% of the display.
  await keeper.waitForFunction(() =>
    ['move', 'aim', 'focus', 'lamp'].every((id) => {
      const box = document.getElementById(id).getBoundingClientRect()
      return box.right <= innerWidth * 0.1875 || box.left >= innerWidth * 0.8125
    }),
  )
  await keeper.screenshot({ path: '.test/' + variant + '-keeper-map.png' })
  await keeper.tap('#map')
  for (const [width, height] of [
    [844, 390],
    [740, 360],
    [667, 375],
  ]) {
    await ghost.setViewportSize({ width, height })
    await ghost.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    // A random exhibit rattle temporarily disables trick buttons. Wait for the
    // next playable frame after the resize, including on software WebGL.
    await ghost.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('#tricks button')]
      return (
        buttons.length === 6 &&
        buttons.every((b) => {
          const { x, y, width, height } = b.getBoundingClientRect()
          return (
            !b.disabled &&
            width >= 40 &&
            x >= 0 &&
            x + width <= innerWidth &&
            y >= 0 &&
            y + height <= innerHeight &&
            b.contains(document.elementFromPoint(x + width / 2, y + height / 2))
          )
        })
      )
    })
  }
  if (park) {
    await ghost.tap('[aria-label="Haunt Wave Pool"]')
    await bots.waitForFunction(() => window.clients.every((c) => c.state.round.effect === 1))
    await ghost.waitForSelector('#tricks button:enabled')
  }
  await ghost.tap('[aria-label="Slam gate 1"]')
  await bots.waitForFunction(() => window.clients.every((c) => c.state.round.effect === 4))
  await tv.click('#pauseBtn')
  await tv.click('#returnLobby')
  await ghost.waitForSelector('#opt[aria-pressed=true]')
  await bots.evaluate(() => window.clients.splice(0).forEach((c) => c.close()))
  await tv.waitForFunction(() => document.getElementById('count').textContent.startsWith('2 /'))
  if (park) {
    assert.equal(await tv.innerText('#hallName'), 'Wild Waves')
    await tv.click('#museumMap')
  }
  assert.equal(await tv.innerText('#hallName'), 'Lights Out')
  await tv.click('#start')
  await tv.waitForSelector('#draw:visible')
  assert.ok(await tv.locator('#skipIntro').isHidden())
  await tv.waitForSelector('#hud:visible')
  await ghost.waitForSelector('#pounce:visible')
  await keeper.waitForSelector('#focus:visible')
  assert.equal(await tv.innerText('#identity'), 'Lights Out')
  await ghost.screenshot({ path: '.test/compact-rematch.png' })
  assert.deepEqual(errors, [])
  console.log(
    title +
      ', seven players, six touch targets on three screen sizes, synced gate and compact rematch passed',
  )
} catch (e) {
  console.error(e, errors)
  process.exitCode = 1
} finally {
  await browser.close()
  srv.close()
  process.exit(process.exitCode || 0)
}
