import cats from './cats.json'
import type { Museum } from './scene.ts'

type Cat = (typeof cats)[number]
const swatches = { fur: 'Fur', point: 'Markings', eyes: 'Eyes', sweater: 'Sweater', ring: 'Ring' }
const keys = Object.keys(swatches) as (keyof typeof swatches)[]
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const save = (href: string, name: string) => {
  const link = document.createElement('a')
  link.download = name
  link.href = href
  link.click()
}

export function studio(museum: Museum, dialog: HTMLDialogElement) {
  const canvas = get<HTMLCanvasElement>('portrait')
  const name = get<HTMLInputElement>('petName')
  const photo = get<HTMLInputElement>('photo')
  const ref = get<HTMLImageElement>('reference')
  const roster: Cat[] = cats.map((c) => ({ ...c }))
  let index = 0,
    angle = 0.24,
    lastX = 0
  const colors = get('swatches')
  colors.replaceChildren()
  const paint = () => {
    const cat = roster[index]
    canvas.style.setProperty('--collar', cat.ring)
    museum.portrait(canvas, index, angle, cat)
  }
  for (const k of keys) {
    const label = document.createElement('label')
    label.textContent = swatches[k]
    const input = document.createElement('input')
    input.type = 'color'
    input.id = 'palette-' + k
    input.oninput = () => {
      roster[index][k] = k === 'ring' ? input.value : input.value.slice(1)
      paint()
    }
    label.append(input)
    colors.append(label)
  }
  function select(n: number) {
    index = (n + cats.length) % cats.length
    angle = 0.24
    const cat = roster[index]
    name.value = cat.name
    get('catNumber').textContent = index + 1 + ' / ' + cats.length
    for (const k of keys) get<HTMLInputElement>('palette-' + k).value = (k === 'ring' ? '' : '#') + cat[k]
    paint()
  }
  name.oninput = () => {
    roster[index].name = name.value.trim() || cats[index].name
  }
  get('nextCat').onclick = () => select(index + 1)
  get('prevCat').onclick = () => select(index - 1)
  get('resetCat').onclick = () => {
    roster[index] = { ...cats[index] }
    select(index)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    lastX = e.clientX
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    angle -= ((e.clientX - lastX) * Math.PI * 2) / canvas.clientWidth
    lastX = e.clientX
    paint()
  }
  canvas.onkeydown = (e) => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    angle += e.key === 'ArrowRight' ? -0.26 : 0.26
    paint()
  }
  get('exportCat').onclick = () => save(canvas.toDataURL(), 'cat-' + (index + 1) + '.png')
  get('exportRoster').onclick = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(roster, null, 2) + '\n'], { type: 'application/json' }),
    )
    save(url, 'cats.json')
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  function clearPhoto() {
    if (ref.src) URL.revokeObjectURL(ref.src)
    ref.removeAttribute('src')
    ref.hidden = true
  }
  photo.onchange = () => {
    clearPhoto()
    const file = photo.files?.[0]
    if (file) {
      ref.src = URL.createObjectURL(file)
      ref.hidden = false
    }
  }
  dialog.addEventListener(
    'close',
    () => {
      museum.closePortrait()
      clearPhoto()
      photo.value = ''
    },
    { once: true },
  )
  select(index)
}
