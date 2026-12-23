import assert from 'node:assert/strict'
import { markers } from '../src/tracking.ts'

// Observe the real TV canvas and the phone's PeerJS request, with no debug
// endpoints in the game. Both fixtures connect the keeper as the second seat.
export async function checkLocator(tv, keeper, ghost) {
  await keeper.waitForSelector('#findMe:visible')
  assert.ok(await ghost.isHidden('#findMe'))
  assert.equal(await keeper.getAttribute('#padSymbol', 'd'), markers[1].path)
  const name = await keeper.textContent('#padName')
  await tv.evaluate((name) => {
    const ctx = document.querySelector('#effects').getContext('2d')
    const fill = ctx.fillText
    window.locatorCheck = {
      highlight: false,
      at: 0,
      restore: () => {
        ctx.fillText = fill
      },
    }
    ctx.fillText = function (text, ...rest) {
      if (text === name || text.startsWith(name + ' · ')) {
        const seen = window.locatorCheck
        if (this.fillStyle === '#080e24') seen.highlight = true
        seen.at = performance.now()
      }
      return fill.call(this, text, ...rest)
    }
  }, name)
  await keeper.tap('#findMe')
  await keeper.waitForSelector('#findMe:disabled')
  await tv.waitForFunction(() => window.locatorCheck.highlight)
  await keeper.waitForSelector('#findMe:enabled')
  await tv.waitForFunction(() => performance.now() - window.locatorCheck.at > 350)
  await tv.evaluate(() => window.locatorCheck.restore())
  console.log('Keeper located on the TV, name hidden again and cooldown cleared')
}
