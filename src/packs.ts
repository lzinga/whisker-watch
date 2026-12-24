type Pack = 'gallery' | 'waves' | 'bay'
declare const __PACKS__: Record<Pack, { size: number; version: string }>

export class PackError extends Error {
  readonly pack: Pack
  constructor(pack: Pack, cause: unknown) {
    super('Could not load ' + pack + '.mesh', { cause })
    this.pack = pack
  }
}

// Validate the record boundaries before allocating vertex buffers. A truncated
// download or HTML error page must never be interpreted as mesh sizes.
function complete(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  let offset = 0
  while (offset + 32 <= bytes.byteLength) {
    const vertices = view.getUint32(offset + 24, true)
    const indices = view.getUint32(offset + 28, true)
    offset += 32 + vertices * 13 + indices * 4
  }
  return offset > 0 && offset === bytes.byteLength
}

export async function downloadPack(pack: Pack) {
  // Direct esbuild model previews run without the Vite manifest.
  const info = typeof __PACKS__ === 'undefined' ? undefined : __PACKS__[pack]
  const url = new URL('./' + pack + '.mesh', document.baseURI)
  if (info) url.searchParams.set('v', info.version)
  async function download() {
    const res = await fetch(url)
    if (!res.ok) throw Error('HTTP ' + res.status)
    const bytes = await res.arrayBuffer()
    if ((info && bytes.byteLength !== info.size) || !complete(bytes)) throw Error('Incomplete model file')
    return bytes
  }
  try {
    return await download()
  } catch {
    url.searchParams.set('retry', Date.now().toString())
    try {
      return await download()
    } catch (cause) {
      throw new PackError(pack, cause)
    }
  }
}
