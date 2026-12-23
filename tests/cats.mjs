// Renders the real meshes with both the Cat Studio and game cameras.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { serve } from '../tools/serve.mjs'

// A named portrait skips the full multiplayer and map comparison for model edits.
const portrait = process.argv.find((arg) => arg.startsWith('--cat='))?.slice(6)
const exportPicker = process.argv.includes('--export-picker')
const portraitsOnly = exportPicker || portrait || process.argv.includes('--portraits')
await mkdir('.test', { recursive: true })
const app = await build({
  stdin: {
    contents: `
 import { Museum } from './src/scene.ts'
 import { createRound } from './src/game.ts'
 import { Vector3 } from '@babylonjs/core/Maths/math.vector'
 window.V3 = Vector3
 import cats from './src/cats.json'
 window.stage=new Museum(document.querySelector('#world'),document.querySelector('#effects'))
 window.cats=cats
 window.play=(venue)=>createRound([0,1,2].map(id=>({id,cat:id,online:true,volunteer:id===2})),()=>0,venue)
 `,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  format: 'iife',
  platform: 'browser',
})
const server = serve(3732, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
async function renderCats() {
  const page = await browser.newPage({ viewport: { width: 1100, height: 574 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text().slice(-500))
      console.error(msg.text().slice(-500))
    }
  })
  await page.route('**/gallery.mesh', (route) => route.fulfill({ path: 'public/gallery.mesh' }))
  await page.route('**/waves.mesh', (route) => route.fulfill({ path: 'public/waves.mesh' }))
  const family = [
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
  if (portraitsOnly)
    await page.route('**/whisker-watch/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Portrait</title>' }),
    )
  await page.goto('http://127.0.0.1:3732/whisker-watch/')
  if (!portraitsOnly) {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.click('#meet')
    await page.waitForSelector('#portrait:visible', { timeout: 90000 })
    for (const name of [...family].reverse()) {
      await page.click('#prevCat')
      assert.equal(await page.inputValue('#petName'), name)
      await page.screenshot({ path: '.test/' + name.toLowerCase() + '-studio.png' })
    }
    for (let i = 0; i <= family.length; i++) await page.click('#nextCat')
    assert.equal(await page.inputValue('#petName'), 'Bluebell')
    await page.screenshot({ path: '.test/studio.png' })
    await page.click('#nextCat')
    assert.equal(await page.inputValue('#petName'), 'Marley')
    for (let i = 2; i < 5; i++) await page.click('#nextCat')
    assert.equal(await page.inputValue('#petName'), 'Mochi')
    await page.screenshot({ path: '.test/mochi-studio.png' })
    await page.click('#dismiss')
    await page.setViewportSize({ width: 1100, height: 574 })
    await page.reload()
  }
  await page.setContent(`<link rel="icon" href="./moon.svg"><style>
 body{margin:0;background:#0b1127;color:#fff3cf;font:700 23px Georgia}
 #cast{display:grid;grid-template-columns:repeat(2,1fr)}
 #cast.all{display:flex;flex-wrap:wrap;justify-content:center}
 #cast.all figure{width:300px}
 #cast.pair figure{background:none;overflow:visible}
 #cast.pair{background:radial-gradient(ellipse at 48% 40%,#345369,#192a40 65%,#0c1429)}
 #cast.pair figure:first-child figcaption{width:200%;bottom:3.8%;color:#ffe2a8}
 #cast.pair figure:last-child figcaption{display:none}
 figure{margin:0;position:relative;height:574px;text-align:center;overflow:hidden;
 background:radial-gradient(ellipse at 60% 37%,#365270 0%,#1c2944 44%,#0b1127 75%)}
 figure:before{content:"";position:absolute;bottom:9%;left:25%;width:50%;height:7%;background:radial-gradient(ellipse,#03051ab5,transparent 70%)}
 figure canvas{position:relative;width:97%}
 figcaption{position:absolute;bottom:4.4%;width:100%;text-shadow:0 1px 3px #05091e}
 .all figure{height:330px}
 .all figcaption{font-size:20px}
 #world,#effects{position:fixed;inset:0;width:100vw;height:100vh;visibility:hidden}
 </style><canvas id="world"></canvas><canvas id="effects"></canvas><div id="cast"></div>`)
  await page.addScriptTag({ content: app.outputFiles[0].text })
  await page.evaluate(async () => {
    const m = window.stage
    await Promise.race([
      m.init(),
      new Promise((_, reject) => setTimeout(() => reject(Error('Loading cats timed out')), 90000)),
    ])
    window.drawCat = (i, angle) => {
      const tag = document.createElement('figure'),
        c = document.createElement('canvas')
      c.width = c.height = 640
      const caption = document.createElement('figcaption')
      caption.textContent = window.cats[i].name
      tag.append(c, caption)
      document.querySelector('#cast').append(tag)
      m.portrait(c, i, angle, window.cats[i])
      return c
    }
    if (window.cats.length !== m.photos.length) throw Error('Missing phone portraits')
    window.drawCat(0, 0.16)
    window.drawCat(1, 0.3)
  })
  const shot = (name) => page.screenshot({ path: '.test/' + name + '.png' })
  assert.deepEqual(errors, [])
  if (exportPicker) {
    // Only the game's own 3D roster is rendered in this fresh browser context.
    const portraits = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 200
      return window.cats.map((cat, i) => {
        window.stage.portrait(canvas, i, 0.22, cat)
        return [cat.name, canvas.toDataURL('image/webp', 0.91)]
      })
    })
    await mkdir('src/portraits', { recursive: true })
    for (const [name, url] of portraits) {
      assert.match(name, /^[a-zA-Z0-9 -]+$/)
      assert.match(url, /^data:image\/webp;base64,/)
      await writeFile('src/portraits/' + name + '.webp', Buffer.from(url.split(',')[1], 'base64'))
    }
    console.log('Exported', portraits.length, 'phone portraits')
    return
  }
  async function portraitPair(name) {
    const filename = await page.evaluate((name) => {
      const i = window.cats.findIndex((c) => c.name.toLowerCase() === name.toLowerCase())
      if (i < 0) throw Error('Unknown cat ' + name)
      const panel = document.querySelector('#cast')
      panel.replaceChildren()
      panel.className = 'pair'
      window.drawCat(i, 0.12)
      window.drawCat(i, 0.96)
      return window.cats[i].name.toLowerCase()
    }, name)
    await shot(filename)
    assert.deepEqual(errors, [])
  }
  if (portrait) return portraitPair(portrait)
  await shot('duo')
  await page.evaluate(() => {
    document.querySelector('#cast').replaceChildren()
    for (const name of ['Bramble', 'Mittens']) {
      const i = window.cats.findIndex((c) => c.name === name)
      window.drawCat(i, 0.12)
    }
  })
  await shot('bramble-mittens')
  await page.evaluate(() => {
    document.querySelector('#cast').replaceChildren()
    for (const name of ['Plum', 'Oregano']) {
      const i = window.cats.findIndex((c) => c.name === name)
      window.drawCat(i, 0.12)
    }
  })
  await shot('plum-oregano')
  await page.evaluate(() => {
    document.querySelector('#cast').replaceChildren()
    for (const name of ['Mochi', 'Snickers']) {
      const i = window.cats.findIndex((c) => c.name === name)
      window.drawCat(i, 0.08)
    }
  })
  await shot('mochi-snickers')
  await page.evaluate(() => {
    const panel = document.querySelector('#cast')
    panel.replaceChildren()
    const mittens = window.cats.findIndex((c) => c.name === 'Mittens')
    window.drawCat(mittens, 0)
    window.drawCat(mittens, -0.67)
  })
  await shot('mittens-expression')
  for (const name of [...family].reverse()) await portraitPair(name)
  await page.setViewportSize({ width: 2100, height: 660 })
  await page.evaluate(() => {
    const panel = document.querySelector('#cast')
    panel.replaceChildren()
    panel.className = 'all'
    for (let i = 0; i < window.cats.length; i++) window.drawCat(i, i % 2 === 0 ? 0.16 : 0.31)
  })
  await shot('cast')
  if (portraitsOnly) return assert.deepEqual(errors, [])
  await page.evaluate(() => {
    const m = window.stage
    for (const name of ['Mochi', 'Snickers', 'Oregano', 'Lucky', 'Frisky', 'Pippin']) {
      const i = window.cats.findIndex((cat) => cat.name === name)
      const c = document.querySelectorAll('figure canvas')[i]
      const angle = i % 2 === 0 ? 0.16 : 0.31
      const original = c.toDataURL()
      m.portrait(c, i, angle, { ...window.cats[i], point: '8753ee', fur: 'a4cdff' })
      if (original === c.toDataURL()) throw Error(name + ' palette did not change')
      m.portrait(c, i, angle, window.cats[i])
      if (original !== c.toDataURL()) throw Error('Reset did not restore ' + name)
      m.closePortrait()
    }
    document.querySelector('#cast').remove()
    for (const c of document.querySelectorAll('canvas')) c.style.visibility = 'visible'
  })
  await page.setViewportSize({ width: 1040, height: 520 })
  // Freeze the clock so only the lamp glass changes, not the floor texture.
  const checkLamp = async (serial, now) => {
    const changes = await page.evaluate(
      ([serial, now]) => {
        const m = window.stage,
          r = window.testRound
        const render = (dim) => {
          r.keepers[0].dim = dim
          m.draw(r, 0, false, serial, now)
          return document.getElementById('world').toDataURL()
        }
        const on = render(false),
          off = render(true)
        return on !== off && on === render(false)
      },
      [serial, now],
    )
    assert.equal(changes, true, 'The brass lantern must respond to its keeper')
  }
  for (const [i, name] of ['museum', 'waves'].entries()) {
    await page.evaluate(
      async ([venue, i]) => {
        const m = window.stage,
          r = window.play(venue)
        const a = r.keepers[0],
          b = r.keepers[1]
        Object.assign(a, { a: 1.06, walking: true })
        Object.assign(b, { x: a.x + 1.48, y: a.y + 0.28, a: 1.98 })
        m.draw(r, 0, false, i + 1, 1304)
        await m.scene.whenReadyAsync()
        m.draw(r, 0, false, i + 1, 1350)
        window.testRound = r
      },
      [name, i],
    )
    await shot(name + '-kittens')
    await checkLamp(i + 1, 1350)
    await page.evaluate((i) => {
      const r = window.testRound
      r.keepers[1].down = true
      window.stage.draw(r, 0, false, i + 1, 1400)
    }, i)
    await shot(name + '-sleep')
    for (const [index, cat] of family.entries()) {
      const time = 1460 + 120 * index
      await page.evaluate(
        ([i, cat, time]) => {
          const r = window.testRound
          r.keepers[1].cat = window.cats.findIndex(
            (c) => c.name === (cat === 'Mittens' ? 'Bramble' : 'Bluebell'),
          )
          r.keepers[0].cat = window.cats.findIndex((c) => c.name === cat)
          r.keepers[0].down = r.keepers[1].down = false
          window.stage.draw(r, 0, false, i + 1, time)
        },
        [i, cat, time],
      )
      const prefix = cat.toLowerCase() + '-' + name
      await shot(prefix)
      await checkLamp(i + 1, time)
      await page.evaluate(
        ([i, time]) => {
          const r = window.testRound
          r.keepers[0].down = true
          window.stage.draw(r, 1, false, i + 1, time + 60)
          if (!window.stage.get('wisp' + r.keepers[0].cat).isEnabled()) throw Error('Missing spirit')
        },
        [i, time],
      )
      await shot(prefix + '-sleep')
    }
  }
  // Compare the light texture apex with the glass in camera space after
  // turning, walking, raising the paw, or switching to the larger TV models.
  await page.evaluate(() => {
    const m = window.stage,
      V = window.V3,
      r = window.play('museum')
    const k = r.keepers[0]
    Object.assign(k, { x: 9, y: 10, walking: true })
    r.keepers[1].online = false
    let now = 2200
    window.aim = (angle, focus, view, dim = false) => {
      Object.assign(k, { a: angle, focus, dim })
      m.draw(r, view, false, 3, (now += 55))
      const ctx = m.light.light.getContext()
      const read = (p) => ctx.getImageData(Math.floor(p.x * 20), Math.floor(p.y * 20), 1, 1).data[0]
      if (dim) {
        if (read(m.light.emitters[k.cat])) throw Error('Light remained on the floor after switching off')
        return
      }
      const glass = V.TransformCoordinates(
        new V(-0.534, 0.233, -0.398),
        m.get('paw' + k.cat + '_-1').getWorldMatrix(),
      )
      const point = m.light.emitters[k.cat]
      const floor = new V(point.x, 0, -point.y)
      const project = (p) => V.TransformCoordinates(p, m.scene.getTransformMatrix())
      const a = project(glass),
        b = project(floor)
      if (Math.hypot(a.x - b.x, a.y - b.y) > 0.001) throw Error('Beam detached from the paw')
      if (read(point) < 125) throw Error('No light at lantern glass')
      const behind = (d) => read({ x: k.x - d * Math.cos(k.a), y: k.y - d * Math.sin(k.a) })
      if (behind(0.72) < 15 || behind(1.45) !== 0)
        throw Error(JSON.stringify({ angle, focus, view, point, near: behind(0.72), far: behind(1.45) }))
    }
    for (const name of ['Snickers', 'Mochi', 'Oregano', 'Mittens', 'Plum']) {
      k.cat = window.cats.findIndex((c) => c.name === name)
      for (const [angle, focus, id] of [
        [0, false, 0],
        [1.57, true, 0],
        [3.14, false, -1],
        [-1.57, true, 2],
      ]) {
        window.aim(angle, focus, id)
        const grip = m.get('paw' + k.cat + '_-1')
        if (Math.abs(grip.position.x + (window.cats[k.cat].shoulderSpread ?? 0)) > 0.001)
          throw Error('Shoulder offset lost during animation')
      }
      window.aim(0.21, false, 0, true)
    }
    window.aim(0.21, false, 0)
  })
  await shot('lantern-wide')
  await page.evaluate(() => window.aim(0.21, true, 0))
  await shot('lantern-focus')
  await page.evaluate(() => window.aim(0.21, false, 0, true))
  await shot('lantern-off')
  assert.deepEqual(errors, [])
  console.log(
    'Rendered the full roster, restored swatches, checked standing and sleeping poses in both venues.',
  )
}

try {
  await renderCats()
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
