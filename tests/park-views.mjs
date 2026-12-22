// Capture clean model studies with the real game lighting, shaders and ride animation.
// These cameras run in the test browser only.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { serve } from '../tools/serve.mjs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

await mkdir('.test', { recursive: true })
const code = await build({
  stdin: {
    contents: `
import {Museum} from './src/scene.ts'
import {createRound} from './src/game.ts'
window.stage=new Museum(document.querySelector('canvas'),document.createElement('canvas'))
window.round=createRound([0,1].map(id=>({id,cat:id,online:true,volunteer:id===0})),()=>0,'waves')
`,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  format: 'iife',
  platform: 'browser',
})
const server = serve(3721, '127.0.0.1')
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|uniform|WebGL/i.test(msg.text()))
      errors.push(msg.text().slice(0, 250))
  })
  await page.goto('http://127.0.0.1:3721/whisker-watch/')
  await page.setContent(
    '<style>body{margin:0;background:#0c122c}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
  )
  await page.addScriptTag({ content: code.outputFiles[0].text })
  await page.evaluate(async () => {
    await window.stage.init()
    window.round.keepers[0].online = false
    window.round.ghost.x = -100
  })
  const views = [
    ['lakeshore', 24, 14.86, 50.6, 0.845, 0.58, 1.66],
    ['pond', 16.8, 21.3, 12.63, 0.664, 0.63, 1.35],
    ['wild-thing', 11.25, 7.5, 15.58, 0.52, 1.96, 0.27],
    ['wave-pool', 36.15, 7.5, 14.53, 0.78, 0.59, 1.55],
    ['water-slides', 37.2, 21.7, 14.1, 0.63, 2.04, 1.96],
    ['ferris-wheel', 10.5, 22, 13.9, 0.44, 2.49, 2.5],
  ]
  for (const [name, ...args] of views) {
    await page.evaluate(async ([x, y, w, pitch, h, t]) => {
      const m = window.stage,
        r = window.round
      r.time = r.duration - t
      m.draw(r, 0, false, 1, 1000 * t)
      m.frame(x, y, w, pitch, h)
      await m.scene.whenReadyAsync()
      m.scene.render()
    }, args)
    await page.screenshot({ path: '.test/' + name + '.png' })
  }
  assert.deepEqual(errors, [])
  console.log('Park overview and close-up cameras rendered successfully')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
  process.exit(process.exitCode || 0)
}
