import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Vite fingerprints the JS chunks but copies public/ unchanged. Tie each
// model URL to its own contents so an old Pages response can't win a race.
function pack(name) {
  const bytes = readFileSync(new URL('./public/' + name + '.mesh', import.meta.url))
  return { size: bytes.length, version: createHash('sha256').update(bytes).digest('hex').slice(0, 16) }
}

export default defineConfig({
  base: './',
  server: { port: 3714 },
  build: { target: 'es2022' },
  define: {
    __PACKS__: JSON.stringify({ gallery: pack('gallery'), waves: pack('waves'), bay: pack('bay') }),
  },
})
