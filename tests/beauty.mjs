import { chromium } from 'playwright'
import { build } from 'esbuild'
import { serve } from '../tools/serve.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

await mkdir('.test', { recursive: true })
const server = serve(3724, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.location().url + ' ' + msg.text().slice(0, 350))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const url = 'http://127.0.0.1:3724/whisker-watch/'
  const shot = (name) => page.screenshot({ path: '.test/' + name + '.png' })
  if (!process.argv.includes('--stages')) {
    await page.addInitScript(() => {
      // Mirror the output of the game bus. Never request a microphone or a
      // display capture. The resulting file is the actual interactive tour.
      window.decks = []
      const media = AudioContext.prototype.createMediaElementSource
      AudioContext.prototype.createMediaElementSource = function (element) {
        window.decks.push(element)
        return media.call(this, element)
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest === this.context.destination && !window.rec) {
          window.bus = this.context.createMediaStreamDestination()
          connect.call(this, window.bus)
          window.rec = new MediaRecorder(window.bus.stream, {
            mimeType: 'audio/webm;codecs=opus',
            audioBitsPerSecond: 192000,
          })
          window.done = new Promise(
            (resolve) =>
              (window.rec.ondataavailable = (e) => {
                const f = new FileReader()
                f.onload = () => resolve(f.result.split(',')[1])
                f.readAsDataURL(e.data)
              }),
          )
          // The menu opens the audio graph before the tour begins.
          document
            .getElementById('soundRoom')
            .addEventListener('click', () => window.rec.start(), { once: true })
        }
        return connect.call(this, dest, ...args)
      }
    })
    await page.goto(url)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(420)
    await shot('title')
    await page.click('#soundRoom')
    await page.waitForSelector('#chapters button[aria-current=true]')
    await page.waitForTimeout(1750)
    await shot('listening')
    const chapters = []
    if (!process.argv.includes('--quick')) {
      for (let i = 1; i <= 6; i++) {
        await page.waitForSelector('#chapters button:nth-child(' + i + ')[aria-current=true]', {
          timeout: 9500,
        })
        chapters.push(await page.innerText('#tourTitle'))
        if (i === 3)
          assert.ok(await page.evaluate(() => window.decks[1].currentTime > 0 && !window.decks[1].paused))
      }
      await page.waitForFunction(
        () => document.querySelector('#tourPlay').textContent === 'Play tour',
        null,
        { timeout: 11000 },
      )
      const bytes = await page.evaluate(() => {
        window.rec.stop()
        return window.done
      })
      await writeFile('.test/tour.webm', Buffer.from(bytes, 'base64'))
      console.log(chapters)
    }
    for (const [width, height] of [
      [780, 360],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await page.click('#chapters button:nth-child(4)')
      await page.waitForTimeout(280)
      const overflow = await page
        .locator('#dialog')
        .evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      assert.deepEqual(overflow, [0, 0], 'Sound room overflow at ' + width)
      await shot('listen-' + width)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
      await shot('home-' + width)
      assert.equal(await page.locator('dialog:visible').count(), 0)
      await page.click('#soundRoom')
    }
    await page.click('#dismiss')
    await page.waitForFunction(
      () => window.decks[0].loop && !window.decks[0].paused && window.decks.slice(1).every((d) => d.paused),
    )
    assert.equal(await page.evaluate(() => window.decks.length), 3)
    await page.click('#settings')
    await page.click('[data-setting="music"]')
    await page.click('#dismiss')
    await page.click('#soundRoom')
    assert.equal(await page.innerText('#tourMix').then((t) => t.toLowerCase()), 'effects only')
    assert.ok(await page.evaluate(() => window.decks.every((d) => d.paused)))
    await page.click('#tourPlay')
    await page.click('#dismiss')
    await page.click('#settings')
    await page.click('[data-setting="effects"]')
    await page.click('#dismiss')
    await page.click('#soundRoom')
    assert.equal(await page.innerText('#tourTitle'), 'Sound is off')
    await page.click('#dismiss')
    assert.deepEqual(errors, [])
  }
  if (!process.argv.includes('--menu')) {
    const script = await build({
      stdin: {
        contents: `
 import {Museum} from './src/scene.ts'
 import {createRound,tick} from './src/game.ts'
 window.step=r=>tick(r,new Map(),1/60,()=>{})
 window.scene=new Museum(document.querySelector('#world'),document.querySelector('#effects'))
 window.round=(count,venue)=>createRound(Array.from({length:count},(_,id)=>({id,cat:id,volunteer:id===0,online:true})),()=>0,venue)
 `,
        resolveDir: process.cwd(),
      },
      write: false,
      bundle: true,
      format: 'iife',
      platform: 'browser',
    })
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto(url)
    const css = await page.locator('link[rel=stylesheet]').first().getAttribute('href')
    await page.setContent(
      '<link rel="stylesheet" href="' +
        css +
        '"><link rel="icon" href="./moon.svg"><style>body{margin:0;background:#0c122c}canvas{display:block;position:fixed;inset:0;width:100vw;height:100vh}</style><canvas id="world"></canvas><canvas id="effects"></canvas>',
    )
    await page.evaluate(() => document.fonts.load('900 18px Nunito').then(() => {}))
    await page.addScriptTag({ content: script.outputFiles[0].text })
    await page.evaluate(() => window.scene.init())
    for (const [serial, name] of ['museum-night', 'grand-night', 'park-night'].entries()) {
      await page.evaluate(async (serial) => {
        const m = window.scene,
          r = window.round(serial ? 7 : 4, serial === 2 ? 'waves' : 'museum')
        r.time = r.duration - 14.8
        r.keepers.forEach((k, i) => (k.a = [0.46, 0.1, -0.38, 1.15, -0.8, 0.3][i]))
        m.draw(r, -1, false, serial + 1, 14800)
        await m.scene.whenReadyAsync()
        m.draw(r, -1, false, serial + 1, 14836)
      }, serial)
      await shot(name)
      if (serial === 0) {
        await page.evaluate(() => {
          const r = (window.last = window.round(4, 'museum'))
          Object.assign(r.keepers[0], { x: 13.25, y: 12.2, a: 0.04, cat: 5 })
          Object.assign(r.keepers[1], { x: 19, y: 12.4, down: true, wake: 10, cat: 8 })
          Object.assign(r.keepers[2], { x: 7, y: 8.45, down: true, wake: 7, cat: 12 })
          Object.assign(r.ghost, { x: 12, y: 11.6 })
          r.hp = 62
          window.step(r)
          if (!r.drop || r.keepers[0].fear !== 5 || r.lit)
            throw Error('Expected a lantern and a hidden pursuer')
          window.scene.draw(r, -1, false, 1, 14872)
        })
        await shot('last-keeper')
        await page.evaluate(() => {
          const r = window.last
          Object.assign(r.keepers[0], r.drop)
          Object.assign(r.ghost, { x: 18.05, y: 11.3 })
          window.step(r)
          if (!r.keepers[0].gold || !r.lit || r.hp >= 62) throw Error('Golden beam missed')
          window.scene.draw(r, -1, false, 1, 14908)
        })
        await shot('golden-lantern')
      }
      if (serial === 2) {
        await page.evaluate(async () => {
          const r = window.round(7, 'waves')
          r.dark = 2
          window.scene.draw(r, -1, false, 3, 14880)
        })
        await shot('power-cut')
        // Simulate a run of slow GPU frames without delaying the game clock.
        const [world, names, controls] = await page.evaluate(() => {
          const m = window.scene,
            r = window.round(7, 'waves')
          for (let i = 1; i <= 9; i++) m.draw(r, -1, false, 3, 14880 + i * 160)
          return [m.engine.getRenderWidth(), m.ctx.canvas.width, innerWidth]
        })
        assert.ok(
          world < names && names >= controls * 0.65,
          'Only 3D should enter the lowest resolution tier',
        )
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('Beauty check passed')
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
