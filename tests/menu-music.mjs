import { chromium } from 'playwright'
import { serve } from '../tools/serve.mjs'
import assert from 'node:assert/strict'

const server = serve(3725, '127.0.0.1')
const url = 'http://127.0.0.1:3725/whisker-watch/'
async function check(policy) {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    args: ['--autoplay-policy=' + policy, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => {
      window.songs = []
      const source = AudioContext.prototype.createMediaElementSource
      AudioContext.prototype.createMediaElementSource = function (audio) {
        window.songs.push(audio)
        return source.call(this, audio)
      }
      // Measure the game's actual output bus with effects switched off.
      localStorage.setItem('watch-effects', 'off')
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest === this.context.destination) {
          window.menuAnalyser = this.context.createAnalyser()
          connect.call(this, window.menuAnalyser)
        }
        return connect.call(this, dest, ...args)
      }
      window.musicAudible = () => {
        if (!window.menuAnalyser || window.menuAnalyser.context.state !== 'running') return false
        const pcm = new Float32Array(window.menuAnalyser.fftSize)
        window.menuAnalyser.getFloatTimeDomainData(pcm)
        return pcm.some((v) => Math.abs(v) > 0.001)
      }
    })
    const audible = () =>
      page.waitForFunction(
        () => window.songs[0]?.loop && window.songs[0].currentTime > 0.25 && window.musicAudible(),
      )
    await page.goto(url)
    const music = page.locator('#menuMusic')
    if (policy === 'document-user-activation-required') {
      await page.waitForTimeout(500)
      assert.equal(await music.getAttribute('aria-label'), 'Play music')
      assert.equal(await page.evaluate(() => window.musicAudible()), false)
      await music.click()
    }
    await audible()
    await page.waitForSelector('#menuMusic[aria-pressed=true]')
    assert.ok(await page.evaluate(() => window.songs[0].src.endsWith('/audio/ghouls.mp3')))
    await music.click()
    await page.waitForFunction(() => window.songs.every((s) => s.paused) && !window.musicAudible())
    await page.reload()
    assert.equal(await page.getAttribute('[data-setting=music]', 'aria-pressed'), 'false')
    assert.equal(await page.evaluate(() => window.musicAudible()), false)
    await page.click('#settings')
    await page.click('[data-setting=music]')
    await page.click('#dismiss')
    await audible()
    await page.click('#join')
    assert.ok(await page.evaluate(() => window.songs.every((s) => s.paused)))
    await page.click('#entry [data-back]')
    await audible()
    assert.deepEqual(errors, [])
    console.log(policy, 'passed. Audible menu, mute persistence, Settings, join and return checked.')
  } finally {
    await browser.close()
  }
}
try {
  await check('no-user-gesture-required')
  await check('document-user-activation-required')
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  server.close()
  process.exit(process.exitCode || 0)
}
