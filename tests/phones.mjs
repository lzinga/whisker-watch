import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.test', { recursive: true })
import { serve } from '../tools/serve.mjs'
const url = process.env.WATCH_URL || 'http://127.0.0.1:3721/whisker-watch/'
const server = process.env.WATCH_URL ? undefined : serve(3721, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
})
const errors = []
async function page(name, width, height) {
  // Keep the touch layout and live timers intact on software GPUs. Only
  // reduce backing pixels when running the low-resolution test explicitly.
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: name !== 'tv',
    deviceScaleFactor: process.argv.includes('--low-dpi') && name !== 'phone2' ? 0.4 : 1,
  })
  p.setDefaultTimeout(20000)
  await p.addInitScript((device) => {
    window.buzzes = []
    Object.defineProperty(navigator, 'vibrate', {
      value:
        device === 'phone2'
          ? undefined
          : (pulse) => {
              window.buzzes.push(pulse)
              return true
            },
    })
    // Observe the actual keeper channel without exposing any game state in production.
    if (device === 'phone2') {
      const decode = (data) => JSON.parse(data)
      const send = RTCDataChannel.prototype.send
      const watched = new WeakSet()
      window.receipts = { focus: 0, wide: 0, lock: 0, confirmed: 0 }
      RTCDataChannel.prototype.send = function (data) {
        if (!watched.has(this)) {
          watched.add(this)
          this.addEventListener('message', (e) => {
            const packet = decode(e.data)
            if (packet.ack && packet.ack[1] > 0) window.receipts.confirmed = packet.ack[0]
          })
        }
        const packet = decode(data)
        const seen = window.receipts
        if (packet.type === 'input' && packet.play) {
          if (packet.input.lock && !seen.lock) seen.lock = packet.seq
          if (packet.input.focus && !seen.focus) seen.focus = packet.seq
          if (!packet.input.focus && seen.focus && !seen.wide) seen.wide = packet.seq
        }
        return send.call(this, data)
      }
    }
    window.tracks = []
    window.plucks = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      // The synthesized pluck rounds up to a whole sample.
      if (this.buffer && Math.abs(this.buffer.duration - 0.68) < 1 / this.buffer.sampleRate && !this.loop)
        window.plucks++
      return start.apply(this, args)
    }
    const Audio = window.Audio
    window.Audio = class extends Audio {
      constructor(...args) {
        super(...args)
        window.tracks.push(this)
      }
    }
  }, name)
  p.on('pageerror', (err) => {
    console.log(name, err.message)
    errors.push(err.message)
  })
  p.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.log(name, msg.text().slice(0, 450))
  })
  p.on('requestfailed', (r) => console.log(r.url(), r.failure()))
  p.on('crash', () => errors.push(name + ' page crashed'))
  p.name = name
  return p
}
async function shot(p, file) {
  // On a software GPU, saving three screens can consume the live round clock.
  // Keep the same touch, music, reconnect and rematch assertions in either run.
  if (process.argv.includes('--no-screenshots') && !file.startsWith('debug-')) return
  await p.screenshot({ path: '.test/' + file + '.png', timeout: 12000 })
}
async function inspect(p) {
  console.log(
    p.name,
    await p
      .locator('body')
      .innerText({ timeout: 2000 })
      .catch(() => '?'),
  )
  await shot(p, 'debug-' + p.name).catch(() => {})
}
// Exercise the production touch handlers before joining, so time spent
// checking each gesture on a software GPU can't drain a real round's lamp.
async function checkFocus(b) {
  await b.goto(url)
  await b.evaluate(() => {
    for (const id of ['home', 'pounce', 'dash', 'blackout', 'meow', 'tricks'])
      document.getElementById(id).hidden = true
    document.getElementById('hud').hidden = false
  })
  const aim = await b.locator('#aim').boundingBox()
  const pull = (fraction) => b.mouse.move(aim.x + (aim.width * (1 - fraction)) / 2, aim.y + aim.height / 2)
  const check = async (active) =>
    assert.equal(await b.getAttribute('#focus', 'aria-pressed'), String(active))
  await b.tap('#aim')
  await b.waitForSelector('#aim.fixedAim')
  await pull(0)
  await b.mouse.down()
  await pull(0.65)
  await check(false)
  await pull(0.87)
  await check(true)
  await pull(0.68)
  await check(true)
  await pull(0.48)
  await check(false)
  await b.mouse.up()

  await b.waitForSelector('#aim.fixedAim')
  await b.tap('#aim')
  await b.waitForSelector('#aim:not(.fixedAim)')
  const button = await b.locator('#focus').boundingBox()
  await b.mouse.move(button.x + button.width / 2, button.y + button.height / 2)
  await b.mouse.down()
  await check(true)
  await b.waitForTimeout(420)
  await b.mouse.up()
  await check(false)
  await b.tap('#focus')
  await check(true)
  await pull(0.9)
  await b.mouse.down()
  await b.locator('#focus').press('Enter')
  await check(false)
  await pull(0.95)
  await check(false)
  await pull(0.4)
  await pull(0.95)
  await check(true)
  await b.mouse.up()
  await check(false)
  // Keep both thumbs down and check system cancellation as well as release.
  const touch = await b.context().newCDPSession(b)
  const contact = (x, y, id) => ({ x, y, id })
  const sendTouch = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  for (const end of ['touchCancel', 'touchEnd']) {
    await sendTouch('touchStart', [contact(222, 248, 1), contact(528, 277, 2)])
    await sendTouch('touchMove', [contact(263, 248, 1), contact(481, 277, 2)])
    await b.waitForSelector('#move.held')
    await b.waitForSelector('#aim.held.focused')
    await sendTouch(end, [])
    await b.waitForSelector('#aim.held', { state: 'detached' })
    await b.waitForSelector('#move.held', { state: 'detached' })
    await check(false)
  }
  await touch.detach()
  console.log('Focus lock, hold, thumb drift, release and touch cancellation passed')
}
const pages = []
try {
  const tv = await page('tv', 1366, 768)
  pages.push(tv)
  await tv.goto(url)
  await tv.evaluate(() => document.fonts.ready)
  await shot(tv, 'title')
  await tv.setViewportSize({ width: 390, height: 844 })
  await shot(tv, 'portrait')
  await tv.setViewportSize({ width: 1366, height: 768 })
  await tv.click('#meet')
  await tv.waitForSelector('#portrait:visible')
  await tv.click('#nextCat')
  await tv.waitForSelector('#palette-fur')
  assert.equal(await tv.inputValue('#petName'), 'Bluebell')
  await shot(tv, 'studio')
  await tv.fill('#palette-fur', '#884488')
  await tv.click('#dismiss')
  await tv.click('#host')
  await tv.waitForSelector('#lobby:visible')
  const code = await tv.innerText('#roomCode')
  await tv.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (link) => {
          window.invite = link
        },
      },
    })
  })
  await tv.click('#link')
  const invite = await tv.evaluate(() => window.invite)
  assert.equal(new URL(invite).search, '')
  assert.equal(new URL(invite).hash, '#join=' + code)
  await shot(tv, 'lobby')
  const a = await page('phone1', 844, 390)
  pages.push(a)
  await a.goto(invite)
  await a.click('#entryForm .gold')
  await a.waitForSelector('#phone:visible')
  await shot(a, 'picker')
  await a.setViewportSize({ width: 390, height: 844 })
  await a.waitForSelector('body.sideways #opt:visible')
  await shot(a, 'picker-portrait')
  await a.click('#opt')
  await a.waitForSelector('#opt[aria-pressed=true]')
  await a.setViewportSize({ width: 844, height: 390 })
  const b = await page('phone2', 740, 360)
  pages.push(b)
  await checkFocus(b)
  await b.goto(url)
  await b.click('#join')
  await b.fill('#code', code)
  await b.click('#entryForm .gold')
  await b.waitForSelector('#phone:visible')
  assert.equal(b.url(), invite)
  assert.equal(await b.locator('[data-cat="0"]').isDisabled(), true)
  const overflow = await b.locator('#cats button').evaluateAll((buttons) => {
    return buttons
      .filter((button) => {
        const text = document.createRange()
        text.selectNodeContents(button.lastChild)
        const label = text.getBoundingClientRect()
        const box = button.getBoundingClientRect()
        return label.left < box.left || label.right > box.right || box.bottom > innerHeight
      })
      .map((button) => button.textContent)
  })
  assert.deepEqual(overflow, [], 'Cat names must fit inside their buttons on a landscape phone')
  for (const name of [
    'Marley',
    'Pippin',
    'Lucky',
    'Frisky',
    'Mochi',
    'Sushi',
    'Bramble',
    'Butternut',
    'Mittens',
    'Oregano',
    'Snickers',
  ]) {
    const cat = b.getByRole('button', { name, exact: true })
    await cat.waitFor()
    const rect = await cat.boundingBox()
    assert.ok(rect.x >= 0 && rect.x + rect.width <= 740 && rect.y >= 0 && rect.y + rect.height <= 360)
    await cat.tap()
    await b.waitForSelector('#cats [aria-pressed=true]:has-text("' + name + '")')
    await a.waitForSelector('#cats button:disabled:has-text("' + name + '")')
    await tv.waitForSelector('#players :text("' + name + '")')
    await shot(b, name.toLowerCase() + '-picker')
  }
  if (process.argv.includes('--picker-preview')) await b.screenshot({ path: '.test/phone-roster.png' })
  await shot(tv, 'ready')
  await a.click('#phoneStart')
  await tv.waitForSelector('#skipIntro:visible')
  for (const phone of [a, b]) {
    await phone.waitForSelector('body.watchTV')
    assert.equal(
      await phone
        .locator('.screen:visible, #hud:visible, #tools:visible, #backdrop:visible, canvas:visible')
        .count(),
      0,
    )
  }
  await tv.click('#skipIntro')
  await tv.waitForSelector('#skipIntro', { state: 'hidden' })
  await tv.waitForSelector('#hud:visible')
  await a.waitForSelector('#pounce:visible')
  await b.waitForSelector('#focus:visible')
  await tv.waitForTimeout(400)
  await shot(tv, 'gallery')
  await b.waitForSelector('body.controller #padCard:visible')
  assert.ok(await b.locator('#meter').isHidden())
  assert.ok(await b.locator('#mission').isHidden())
  for (const id of ['move', 'aim']) {
    const box = await b.locator('#' + id).boundingBox()
    assert.ok(box.x > 0 && box.x + box.width < 740)
  }
  const focus = await b.locator('#focus').boundingBox()
  assert.ok(focus.x + focus.width < (await b.locator('#settings').boundingBox()).x)
  for (const id of ['lamp', 'map', 'world', 'effects']) assert.ok(await b.locator('#' + id).isHidden())
  for (const screen of [tv, a]) await screen.waitForSelector('#world:visible')
  await tv.waitForFunction(
    () =>
      window.tracks.length === 3 &&
      window.tracks.some((t) => t.currentTime > 0 && t.playbackRate < 1) &&
      window.plucks > 1 &&
      window.tracks.every((t) => t.paused),
  )
  assert.equal(await tv.innerText('#identity'), 'Lights Out')
  assert.equal(await a.locator('#tricks button').count(), 6)
  await shot(a, 'ghost')
  // A single Focus tap locks the lens.
  await b.tap('#aim')
  await b.waitForSelector('#aim.fixedAim')
  await b.waitForFunction(() => window.receipts.lock && window.receipts.confirmed >= window.receipts.lock)
  await b.tap('#focus')
  await b.waitForSelector('#focus[aria-pressed=true]')
  await b.waitForFunction(() => window.receipts.focus && window.receipts.confirmed >= window.receipts.focus)
  assert.equal(await b.innerText('#focus b'), 'Wide')
  if (process.argv.includes('--focus-preview')) await b.screenshot({ path: '.test/focus-preview.png' })
  await shot(b, 'focused')
  await b.tap('#focus')
  await b.waitForSelector('#focus[aria-pressed=false]')
  await b.waitForFunction(() => window.receipts.wide && window.receipts.confirmed >= window.receipts.wide)
  console.log('Confirmed lens inputs', await b.evaluate(() => window.receipts))
  await shot(b, 'keeper')
  await b.setViewportSize({ width: 360, height: 740 })
  await b.waitForSelector('body.sideways #padCard:visible')
  await shot(b, 'keeper-portrait')
  await b.tap('#settings')
  await b.waitForSelector('#mirror:visible')
  await shot(b, 'settings-portrait')
  await b.tap('#stayMenu')
  // Aiming works even if saving screenshots has drained the lantern.
  // In portrait lock, dragging down the browser should point right on TV.
  const rotated = await b.locator('#aim').boundingBox()
  await b.mouse.move(rotated.x + rotated.width / 2, rotated.y + rotated.height * 0.75)
  await b.mouse.down()
  await b.waitForSelector('#aim.held')
  const knob = await b.locator('#aim span').boundingBox()
  assert.ok(knob.y + knob.height / 2 > rotated.y + rotated.height / 2 + 10)
  await b.mouse.up()
  await b.setViewportSize({ width: 740, height: 360 })
  await b.waitForSelector('body.controller:not(.sideways) #move:visible')
  await a.tap('[aria-label="Slam gate 1"]')
  await a.waitForSelector('#tricks button:disabled')
  await a.tap('#blackout')
  await a.waitForSelector('#blackout:disabled')
  await a.waitForFunction(() => window.buzzes.some((v) => Array.isArray(v) && v.join(',') === '122,51,56'))
  // An ordinary aim gesture must keep the beam wide.
  const aim = await b.locator('#aim').boundingBox()
  await b.mouse.move(aim.x + aim.width / 2, aim.y + aim.height / 2)
  await b.mouse.down()
  await b.mouse.move(aim.x + aim.width * 0.32, aim.y + aim.height / 2)
  assert.equal(await b.getAttribute('#focus', 'aria-pressed'), 'false')
  await b.mouse.up()
  const box = await b.locator('#move').boundingBox()
  await b.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2)
  await b.mouse.down()
  await b.waitForTimeout(1250)
  await b.mouse.up()
  await shot(b, 'walk')
  await b.tap('#settings')
  await b.waitForSelector('#mirror:visible')
  assert.equal(await b.innerText('[data-setting=buzz]'), 'Visual warnings')
  assert.ok(await b.locator('[data-setting=music]').isHidden())
  await shot(b, 'settings')
  await b.tap('#mirror')
  await b.waitForSelector('#mirror[aria-pressed=true]')
  await b.tap('#economy')
  await b.waitForSelector('#economy[aria-pressed=true]')
  await b.tap('#stayMenu')
  assert.ok((await b.locator('#move').boundingBox()).x > 400)
  await b.mouse.move(470, 220)
  await b.mouse.down()
  await b.waitForSelector('#move.held')
  const floating = await b.locator('#move').boundingBox()
  assert.ok(Math.abs(floating.x + floating.width / 2 - 470) < 2)
  await b.mouse.up()
  await b.waitForSelector('#move.held', { state: 'detached' })
  await tv.click('#pauseBtn')
  await tv.waitForSelector('#roundOver:visible')
  await a.waitForSelector('body.watchTV')
  await b.waitForSelector('body.watchTV')
  await tv.click('#again')
  await a.waitForSelector('#pounce:visible')
  // Give the reconnect its own round clock. Screenshot capture under
  // software WebGL can take most of the first two-minute round.
  await tv.click('#pauseBtn')
  await tv.click('#returnLobby')
  await a.waitForSelector('#opt[aria-pressed=true]')
  await tv.click('#start')
  await tv.waitForSelector('#hud:visible')
  await a.waitForSelector('#pounce:visible')
  await a.reload()
  await a.waitForSelector('#pounce:visible')
  assert.equal(a.url(), invite)
  await a.tap('#dash')
  await a.waitForSelector('#dash:disabled')
  await tv.click('#pauseBtn')
  await tv.click('#returnLobby')
  await a.waitForSelector('#opt[aria-pressed=true]')
  await a.click('#opt')
  await a.waitForSelector('#opt[aria-pressed=false]')
  await tv.click('#start')
  await tv.waitForSelector('#hud:visible')
  assert.deepEqual(errors, [])
  console.log('Three clients passed')
} catch (err) {
  console.error(err)
  for (const p of pages) await inspect(p)
  process.exitCode = 1
} finally {
  await browser.close()
  await server?.close()
  process.exit(process.exitCode || 0)
}
