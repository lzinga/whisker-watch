import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { serve } from '../tools/serve.mjs'

await mkdir('.test', { recursive: true })
const server = serve(3752, '127.0.0.1')
const url = 'http://127.0.0.1:3752/whisker-watch/'
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
try {
  const tv = await browser.newPage({ viewport: { width: 1100, height: 640 } })
  const phone = await browser.newPage({ viewport: { width: 740, height: 360 }, hasTouch: true })
  const errors = []
  for (const page of [tv, phone]) page.on('pageerror', (e) => errors.push(e.message))
  await tv.route('**/assets/scene-*.js', (route) => route.abort())
  await tv.goto(url)
  await tv.click('#host')
  await tv.click('#hostMap')
  await tv.waitForSelector('#lobby:visible')
  const code = await tv.innerText('#roomCode')
  await phone.addInitScript(() => {
    // Drop the real PeerJS data channel, leaving the signaling service up.
    const send = RTCDataChannel.prototype.send
    window.joins = []
    RTCDataChannel.prototype.send = function (data) {
      const msg = JSON.parse(data)
      if (msg.type === 'join') {
        window.channel = this
        window.joins.push(msg.token)
        if (window.dropJoins) {
          this.close()
          return
        }
      }
      return send.call(this, data)
    }
  })
  await phone.goto(url + '#join=' + code)
  await phone.tap('#entryForm .gold')
  await phone.getByRole('button', { name: 'Pippin', exact: true }).tap()
  await phone.tap('#opt')
  const seated = async () => {
    await phone.waitForSelector('#phone:visible')
    await phone.waitForSelector('#opt[aria-pressed=true]')
    assert.equal(await phone.innerText('#chosenName'), 'Pippin')
    assert.ok(await phone.isHidden('#retryTV'))
    assert.ok(await phone.evaluate(() => new Set(window.joins).size === 1))
  }
  await seated()
  await phone.evaluate(() => {
    window.dropJoins = true
    window.channel.close()
  })
  await phone.waitForSelector('#retryTV:visible')
  assert.equal(await phone.innerText('#reconnectName'), 'Pippin')
  assert.equal(await phone.textContent('#reconnectRoom'), 'Room ' + code)
  await phone.waitForFunction(() =>
    document.querySelector('#reconnectStep').textContent.includes('Next try in 3s'),
  )
  await phone.screenshot({ path: '.test/retry-phone.png' })
  const before = await phone.evaluate(() => {
    window.dropJoins = false
    return window.joins.length
  })
  await phone.tap('#retryTV')
  await phone.waitForFunction((n) => window.joins.length > n, before, { timeout: 1500 })
  await seated()
  console.log('Try now bypassed the countdown and reclaimed the same cat and volunteer choice')
  await phone.setViewportSize({ width: 320, height: 568 })
  await phone.evaluate(() => {
    window.dropJoins = true
    window.channel.close()
  })
  await phone.waitForFunction(() =>
    document.querySelector('#reconnectStep').textContent.includes('stopped'),
  )
  assert.equal(await phone.evaluate(() => window.joins.length), before + 1 + 6)
  await phone.screenshot({ path: '.test/retry-stopped.png' })
  await phone.evaluate(() => {
    window.dropJoins = false
  })
  await phone.tap('#retryTV')
  await seated()
  assert.deepEqual(errors, [])
  console.log('Six automatic retries stopped, then manual recovery succeeded on a rotated phone')
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
