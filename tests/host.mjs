// Run against the built Pages layout with local signaling. Host must work
// directly from the menu, without Practice or Cat Studio warming up first.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { checkLocator } from './locate.mjs'
import { serve } from '../tools/serve.mjs'

const server = serve(3737, '127.0.0.1')
const url = 'http://127.0.0.1:3737/whisker-watch/'
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
const errors = []
async function menu() {
  const page = await browser.newPage({ viewport: { width: 1152, height: 648 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  return page
}
async function lobby(page) {
  await page.waitForSelector('#lobby:visible')
  assert.match(await page.innerText('#roomCode'), /^[A-Z2-9]{6}$/)
  assert.equal(await page.locator('#qr').evaluate((el) => el.width), 420)
  await page.close()
}

try {
  const tv = await menu()
  const downloads = []
  await tv.route('**/gallery.mesh*', (route) => {
    downloads.push(new URL(route.request().url()))
    return downloads.length === 1 ? route.fulfill({ status: 200, body: 'truncated' }) : route.continue()
  })
  await tv.click('#host')
  await lobby(tv)
  assert.equal(downloads.length, 2)
  assert.ok(downloads[0].searchParams.has('v'))
  assert.ok(downloads[1].searchParams.has('retry'))
  console.log('Incomplete museum download recovered automatically')

  const missing = await menu()
  await missing.route('**/waves.mesh*', (route) => route.fulfill({ status: 404 }), { times: 2 })
  await missing.click('#host')
  await missing.waitForSelector('#retryLoad:visible')
  assert.match(await missing.innerText('#status'), /Wild Waves/)
  await missing.click('#retryLoad')
  await lobby(missing)
  console.log('Manual retry opened the lobby after a missing model')

  const stale = await menu()
  await stale.route('**/assets/scene-*.js', (route) => route.abort(), { times: 1 })
  await stale.click('#host')
  await stale.waitForSelector('#retryLoad:visible')
  assert.equal(await stale.innerText('#retryLoad'), 'Load latest version')
  await stale.click('#retryLoad')
  await stale.waitForURL('**/?v=*')
  await stale.click('#host')
  await lobby(stale)
  console.log('Outdated script URL recovered with a fresh page')

  const blocked = await menu()
  await blocked.evaluate(() => {
    const canvas = document.querySelector('#world')
    const get = canvas.getContext.bind(canvas)
    canvas.getContext = (type, options) => (type.includes('webgl') ? null : get(type, options))
  })
  await blocked.click('#host')
  await blocked.waitForSelector('#hostMap:visible')
  assert.match(await blocked.innerText('#status'), /WebGL/)
  await blocked.click('#hostMap')
  await blocked.waitForSelector('#lobby:visible')
  const code = await blocked.innerText('#roomCode')
  const sceneRequests = []
  async function phone() {
    const p = await browser.newPage({ viewport: { width: 740, height: 360 }, hasTouch: true })
    p.on('pageerror', (error) => errors.push(error.message))
    await p.route('**/assets/scene-*.js', (route) => {
      sceneRequests.push(p)
      return route.abort()
    })
    await p.goto(url + '#join=' + code)
    await p.tap('#entryForm .gold')
    await p.waitForSelector('#phone:visible')
    await p.waitForFunction(() =>
      [...document.querySelectorAll('#cats img')].every((image) => image.naturalWidth === 200),
    )
    return p
  }
  const first = await phone()
  await first.tap('#opt')
  await first.waitForSelector('#opt[aria-pressed=true]')
  const second = await phone()
  await first.waitForSelector('#party span:nth-child(2)')
  assert.equal(await second.locator('#party span svg').count(), 1)
  await first.tap('[data-call=meow]')
  await blocked.waitForSelector('#players .seat:first-child strong:text("Meow!")')
  assert.equal(await first.locator('#calls button:disabled').count(), 3)
  assert.ok(await second.isEnabled('[data-call=boo]'))
  await second.tap('[data-call=boo]')
  await blocked.waitForSelector('#players .seat:nth-child(2) strong:text("Boo!")')
  await first.waitForSelector('[data-call=ding]:enabled')
  await first.tap('[data-call=ding]')
  await blocked.waitForSelector('#players .seat:first-child strong:text("Ding!")')
  assert.equal(sceneRequests.length, 0, 'Joining should not download the 3D scene')
  await blocked.click('#start')
  await blocked.click('#skipIntro')
  await blocked.waitForSelector('#hud:visible')
  await first.waitForSelector('#pounce:visible')
  await second.waitForSelector('#focus:visible')
  assert.ok(sceneRequests.includes(first) && !sceneRequests.includes(second))
  assert.ok(await first.isHidden('#world'))
  assert.ok(await first.isVisible('#effects'))
  await first.waitForFunction(() =>
    [...document.querySelectorAll('#tricks button')].every((button) => parseFloat(button.style.left) > 0),
  )
  await first.tap('#tricks button:first-child')
  await first.waitForSelector('#tricks button:disabled')
  assert.ok(await blocked.isHidden('#world'))
  assert.ok(await blocked.isVisible('#effects'))
  await blocked.waitForFunction(() => document.querySelector('#effects').width === innerWidth)
  await checkLocator(blocked, second, first)
  await blocked.click('#pauseBtn')
  await blocked.click('#returnLobby')
  await blocked.click('#wavesMap')
  await blocked.click('#start')
  await blocked.waitForSelector('#hud:visible')
  assert.equal(await blocked.innerText('#identity'), 'Wild Waves')
  await blocked.click('#pauseBtn')
  await blocked.click('#returnLobby')
  await blocked.click('#bayMap')
  await blocked.click('#start')
  await blocked.waitForSelector('#hud:visible')
  assert.equal(await blocked.innerText('#identity'), 'Lantern Bay')
  await first.waitForSelector('button[aria-label="Haunt the lighthouse"]:visible')
  console.log('Two phones joined without 3D, the ghost used a trick and the TV hosted all three maps')
  assert.deepEqual(errors, [])
} catch (error) {
  console.error(error, errors)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
