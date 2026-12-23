import { chromium } from 'playwright'
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { serve } from '../tools/serve.mjs'
await mkdir('.test', { recursive: true })
const app = await build({
  stdin: {
    contents: `export {Museum} from './src/scene.ts'
    export {createRound,view} from './src/game.ts'
    export {default as cats} from './src/cats.json'`,
    resolveDir: process.cwd(),
  },
  globalName: 'game',
  bundle: true,
  write: false,
})
const server = serve(3726, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 420, height: 420 },
    reducedMotion: 'no-preference',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.location().url + ' ' + msg.text().slice(-600))
  })
  await page.route('**/gallery.mesh', (route) => route.fulfill({ path: 'public/gallery.mesh' }))
  await page.goto('http://127.0.0.1:3726/whisker-watch/')
  await page.setContent(`<link rel="icon" href="./moon.svg"><style>
    body{margin:0;background:#0b1025;color:#ffebbc;font:700 21px Georgia;display:flex}
    #world,#fx{position:fixed;visibility:hidden}
    figure{margin:0;text-align:center}
    figcaption{line-height:48px}
    canvas{display:block}
  </style><canvas id="world"></canvas><canvas id="fx"></canvas>`)
  await page.addScriptTag({ content: app.outputFiles[0].text })
  await page.evaluate(async () => {
    const { Museum, createRound, view, cats } = window.game
    const world = document.getElementById('world')
    const m = (window.museum = new Museum(world, document.getElementById('fx')))
    await m.init()
    window.round = (index) => {
      const r = createRound(
        [0, 1, 2].map((id) => ({ id, cat: id, online: true, volunteer: id === 2 })),
        () => 0,
      )
      Object.assign(r.keepers[0], { x: 9, y: 10, a: Math.PI / 2, cat: index })
      Object.assign(r.keepers[1], { x: 12.75, y: 10, down: true, cat: index === 1 ? 3 : 1 })
      return view(r, 0)
    }
    m.draw(window.round(0), 0, false, 0, 1000)
    await m.scene.whenReadyAsync()
    window.render = (index, scene) => {
      const r = window.round(index),
        k = r.keepers[0]
      if (scene === 1) r.keepers[1].meow = 3.8
      if (scene === 2) k.fear = 5
      const serial = 1 + index * 3 + scene
      for (let j = 0; j < 4; j++) m.draw(r, 0, false, serial, serial * 4800 + 1100 + j * 60)
      // Capture the open-eye pose if the comparison landed mid-blink.
      if (m.faces.get('head' + index).blink > 0.1) {
        m.draw(r, 0, false, serial, serial * 4800 + 1540)
      }
      // Zoom the in-game camera in to see the actual animated face.
      m.frame(k.x + 0.105, k.y, 2.14, 0.61, 0.88)
      m.scene.render()
      const panel = document.createElement('figure'),
        canvas = document.createElement('canvas')
      canvas.width = canvas.height = 420
      canvas.getContext('2d').drawImage(world, 0, 0, 420, 420)
      const caption = document.createElement('figcaption')
      caption.textContent = ['Calm', 'A nearby meow', 'Ghost close'][scene]
      panel.append(canvas, caption)
      document.body.append(panel)
      if (scene === 2) {
        // With the camera and head frozen, the eyes and ears must still
        // render differently when the expression is neutralized.
        const before = world.toDataURL()
        const pose = m.faces.get('head' + index)
        if (pose.puff < 0.5) throw Error('Missing bristle response')
        pose.puff = 0
        m.scene.render()
        if (before === world.toDataURL()) throw Error('Missing tail deformation for ' + cats[index].name)
        const faceOnly = world.toDataURL()
        pose.reset()
        m.scene.render()
        if (faceOnly === world.toDataURL())
          throw Error('Missing facial deformation for ' + cats[index].name)
      }
    }
  })
  for (const name of ['Plum', 'Mittens', 'Oregano', 'Mochi', 'Snickers', 'Lucky', 'Frisky', 'Pippin']) {
    await page.evaluate((name) => {
      document.querySelectorAll('figure').forEach((el) => el.remove())
      const i = window.game.cats.findIndex((c) => c.name === name)
      for (let scene = 0; scene < 3; scene++) window.render(i, scene)
    }, name)
    await page.screenshot({ path: '.test/expressions-' + name.toLowerCase() + '.png', fullPage: true })
  }
  if (process.argv.includes('--frames')) {
    // A short, deterministic camera close-up of the game animation.
    // Advance the game clock at 24 fps even on a slow software renderer.
    await mkdir('.test/reaction', { recursive: true })
    await page.setViewportSize({ width: 540, height: 540 })
    await page.evaluate(() => {
      const m = window.museum,
        r = window.round(0),
        [k, friend] = r.keepers
      m.previous = 0
      const frame = m.frame.bind(m)
      m.frame = () => frame(k.x, k.y, 2.16, 0.715, 0.92)
      window.capture = (index) => {
        const t = index / 24
        r.time = r.duration - t
        k.y = 8.35 + 2.85 * Math.min(1.15, t)
        k.walking = t < 1.15
        friend.y = k.y
        friend.meow = t >= 1.15 ? Math.max(0, 4 - (t - 1.15)) : 0
        r.flash = t >= 2.95 ? Math.max(0, 0.82 - (t - 2.95)) : 0
        k.fear = t < 3.5 || t >= 5.8 ? 0 : Math.min(5, 1 + Math.floor((t - 3.5) * 3.3))
        m.draw(r, 0, false, 100, 550 + t * 1000)
        return document.getElementById('world').toDataURL().split(',')[1]
      }
    })
    for (let i = 0; i < 180; i += 6) {
      const shots = await page.evaluate(
        (i) => Array.from({ length: 6 }, (_, n) => window.capture(i + n)),
        i,
      )
      for (const [j, png] of shots.entries())
        await writeFile('.test/reaction/' + (i + j) + '.png', Buffer.from(png, 'base64'))
    }
  }
  assert.deepEqual(errors, [])
  console.log('Rendered calm, listening and frightened poses on five cats and checked the face shader.')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
