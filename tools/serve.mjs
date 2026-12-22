import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { ExpressPeerServer } from 'peer'
import express from 'express'

// Only the built site is shared on the LAN. Use the same port for signaling.
// Pages serves the unmodified HTML and uses PeerJS Cloud.
export function serve(port = 3714, host = '0.0.0.0') {
  const app = express(),
    server = createServer(app)
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
    .map((n) => n.address)
  const base = '/whisker-watch/'
  const localPage = () =>
    readFileSync('dist/index.html', 'utf8').replace(
      '<head>',
      '<head><meta name="local-signal" content="' + port + '">',
    )
  app.use('/signal', ExpressPeerServer(server, { path: '/' }))
  app.get('/', (req, res) => res.redirect(base))
  app.get([base, base + 'index.html'], (req, res) =>
    res.type('html').set('Cache-Control', 'no-store').send(localPage()),
  )
  app.use(base, express.static('dist', { index: false }))
  server.listen(port, host, () => {
    const addresses = host === '0.0.0.0' && ips.length ? ips : [host]
    console.log('On your TV computer, open the address for your Wi-Fi adapter.')
    for (const ip of addresses) console.log('  http://' + ip + ':' + port + base)
    console.log('Keep this window open. Press Ctrl+C to stop.')
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!existsSync('dist/index.html')) {
    const { build } = await import('vite')
    await build()
  }
  serve()
}
