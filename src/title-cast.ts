// Anchors are in the original 1672 × 941 museum painting. The face stays
// still: upper and lower lids meet over the eye, and the pinna turns at its base.
type Context = CanvasRenderingContext2D
type Eye = [x: number, y: number, rx: number, ry: number, angle: number]
type Pivot = {
  axis: [baseX: number, baseY: number, tipX: number, tipY: number]
  behind: string
  swing: number
}
type Cat = Pivot & {
  eyes: [Eye, Eye]
  fur: [string, string]
  ear: Path2D
  blinkAt: number
  flickAt: number
}

const cast: Cat[] = [
  {
    // Plum
    eyes: [
      [1005, 478, 23, 18, -0.25],
      [1078, 501, 28, 21, 0.36],
    ],
    fur: ['#4f3c42', '#73544b'],
    ear: new Path2D('M974 461 Q997 401 1015 396 Q1028 389 1056 445 Q1016 440 974 461Z'),
    axis: [1016, 450, 1017, 397],
    behind: '#35455a',
    swing: -0.22,
    blinkAt: 1.02,
    flickAt: 2.3,
  },
  {
    // Bluebell
    eyes: [
      [1205, 559, 16, 12, -0.72],
      [1253, 574, 19, 14, 0.6],
    ],
    fur: ['#735044', '#916551'],
    ear: new Path2D('M1264 543 Q1295 521 1311 523 Q1323 525 1310 581 Q1294 550 1264 543Z'),
    axis: [1292, 551, 1310, 523],
    behind: '#21495c',
    swing: 0.29,
    blinkAt: 3.2,
    flickAt: 0.58,
  },
  {
    // Mochi
    eyes: [
      [619, 547, 15, 12, -0.25],
      [653, 537, 11, 8, 0.74],
    ],
    fur: ['#906b55', '#c09570'],
    ear: new Path2D('M569 562 Q557 518 565 510 Q571 502 602 528 Q580 536 569 562Z'),
    axis: [582, 537, 565, 510],
    behind: '#182545',
    swing: -0.32,
    blinkAt: 4.65,
    flickAt: 6.1,
  },
  {
    // Sushi
    eyes: [
      [762, 596, 13, 11, -0.37],
      [795, 587, 10, 11, 0.15],
    ],
    fur: ['#5b4441', '#937160'],
    ear: new Path2D('M721 606 Q705 571 712 563 Q716 557 751 573 Q732 579 721 606Z'),
    axis: [731, 584, 712, 563],
    behind: '#243048',
    swing: -0.33,
    blinkAt: 2.1,
    flickAt: 4.85,
  },
  {
    // Mittens
    eyes: [
      [1380, 474, 12.5, 10, -0.57],
      [1422, 483, 15, 12, 0.35],
    ],
    fur: ['#100e1e', '#352d3a'],
    ear: new Path2D('M1432 454 Q1466 430 1471 442 Q1478 452 1468 485 Q1457 462 1432 454Z'),
    axis: [1455, 465, 1470, 442],
    behind: '#51617b',
    swing: 0.31,
    blinkAt: 5.45,
    flickAt: 3.65,
  },
  {
    // Snickers
    eyes: [
      [1525, 406, 12, 10, -0.6],
      [1570, 418, 16, 12, 0.42],
    ],
    fur: ['#0c0d1a', '#302b35'],
    ear: new Path2D('M1581 391 Q1617 367 1625 377 Q1630 390 1612 428 Q1606 403 1581 391Z'),
    axis: [1603, 404, 1623, 377],
    behind: '#425571',
    swing: 0.3,
    blinkAt: 1.67,
    flickAt: 7.7,
  },
  {
    // Marley
    eyes: [
      [952, 289, 14, 11, -0.22],
      [982, 279, 10, 9, 0.65],
    ],
    fur: ['#ce6a29', '#f5a44b'],
    ear: new Path2D('M908 301 Q893 258 904 256 Q912 253 936 269 Q918 276 908 301Z'),
    axis: [918, 280, 904, 256],
    behind: '#154777',
    swing: -0.3,
    blinkAt: 3.93,
    flickAt: 1.48,
  },
  {
    // Bramble
    eyes: [
      [1100, 268, 12, 10, -0.36],
      [1130, 259, 8, 10, 0.56],
    ],
    fur: ['#0e0e1b', '#302a33'],
    ear: new Path2D('M1057 276 Q1049 234 1058 233 Q1063 231 1088 249 Q1071 258 1057 276Z'),
    axis: [1069, 259, 1058, 233],
    behind: '#0b3753',
    swing: -0.28,
    blinkAt: 2.7,
    flickAt: 5.24,
  },
  {
    // Butternut
    eyes: [
      [1249, 249, 10, 9, -0.71],
      [1282, 258, 13, 10, 0.29],
    ],
    fur: ['#7c4730', '#bd7840'],
    ear: new Path2D('M1291 237 Q1316 216 1322 223 Q1327 228 1319 260 Q1310 244 1291 237Z'),
    axis: [1307, 245, 1322, 223],
    behind: '#143449',
    swing: 0.32,
    blinkAt: 0.55,
    flickAt: 8.1,
  },
  {
    // Oregano's ears have a flat, clipped edge.
    eyes: [
      [1395, 226, 10, 9, -0.58],
      [1433, 234, 13, 10, 0.36],
    ],
    fur: ['#706478', '#95858a'],
    ear: new Path2D('M1447 209 L1459 200 Q1474 201 1480 208 L1477 244 Q1464 216 1447 209Z'),
    axis: [1466, 223, 1470, 204],
    behind: '#1f364b',
    swing: 0.24,
    blinkAt: 5.95,
    flickAt: 3.02,
  },
]

// Only the tails visible beyond the sweaters and balcony have a silhouette.
type Limb = Pivot & { outline: Path2D; visible?: Path2D }
type Tail = Limb & { start: number; duration: number; repeat: number }
const tails: Tail[] = [
  {
    // Marley
    outline: new Path2D(
      'M879 353 Q872 347 871 318 C864 340 829 335 838 302 C848 265 894 273 898 316 Q896 341 906 353Z',
    ),
    axis: [890, 351, 855, 295],
    behind: '#12456a',
    swing: -0.14,
    start: 0.15,
    duration: 1.6,
    repeat: 8.3,
  },
  {
    // Bluebell
    outline: new Path2D(
      'M1300 667 Q1325 645 1313 598 Q1340 567 1370 601 Q1396 636 1368 671 Q1351 712 1307 720Z',
    ),
    visible: new Path2D(
      'M1310 558 Q1328 595 1323 618 L1327 627 L1323 625 Q1323 651 1302 662 L1308 722 H1410 V558Z',
    ),
    axis: [1306, 694, 1347, 593],
    behind: '#374e5e',
    swing: -0.094,
    start: 0.83,
    duration: 2.1,
    repeat: 10.6,
  },
  {
    // Snickers
    outline: new Path2D('M1610 472 Q1628 464 1623 437 C1620 405 1651 406 1658 428 Q1668 478 1619 504Z'),
    axis: [1618, 489, 1640, 419],
    behind: '#625668',
    swing: -0.11,
    start: 2.07,
    duration: 1.55,
    repeat: 7.4,
  },
  {
    // Mochi
    outline: new Path2D('M543 655 Q482 609 510 563 C524 534 569 540 560 581 Q553 592 566 607 L550 637Z'),
    visible: new Path2D(
      'M478 520 H570 V570 L556 581 L560 581 L554 589 L559 586 L556 596 L562 605 L550 621 L549 661 H478Z',
    ),
    axis: [551, 641, 537, 554],
    behind: '#0b1834',
    swing: -0.115,
    start: 3.1,
    duration: 1.91,
    repeat: 9.7,
  },
  {
    // Bramble
    outline: new Path2D('M1027 354 Q1003 307 1055 294 L1064 307 Q1045 317 1051 353Z'),
    axis: [1039, 349, 1044, 302],
    behind: '#0d4162',
    swing: -0.11,
    start: 4.35,
    duration: 1.4,
    repeat: 11.7,
  },
  {
    // Mittens
    outline: new Path2D('M1464 536 Q1483 521 1470 491 C1467 458 1496 457 1510 482 Q1532 516 1493 548Z'),
    axis: [1484, 539, 1490, 470],
    behind: '#86756d',
    swing: 0.08,
    start: 4.93,
    duration: 1.73,
    repeat: 8.9,
  },
  {
    // Oregano
    outline: new Path2D('M1487 278 Q1506 274 1500 256 C1500 233 1537 242 1529 274 Q1526 298 1496 302Z'),
    axis: [1493, 292, 1514, 250],
    behind: '#273146',
    swing: 0.14,
    start: 6.12,
    duration: 1.82,
    repeat: 12.4,
  },
  {
    // Sushi's short bobtail
    outline: new Path2D('M696 639 C680 615 690 593 706 596 Q725 596 724 621 L708 632Z'),
    axis: [704, 632, 703, 598],
    behind: '#263145',
    swing: -0.16,
    start: 6.62,
    duration: 0.93,
    repeat: 7.8,
  },
]

function ease(t: number) {
  const v = Math.min(1, Math.max(0, t))
  return v * v * (3 - 2 * v)
}

// Every third low pass Bramble winds up, reaches, then lowers his paw.
const swatPhase = (t: number) => (t - 3.53) % ((6 * Math.PI) / 1.76)
const paw: Limb = {
  outline: new Path2D(
    'M1148 284 Q1149 269 1154 249 Q1153 237 1161 233 Q1166 224 1173 227 Q1182 225 1184 235 Q1191 240 1184 251 Q1178 260 1170 294 Q1157 300 1148 284Z',
  ),
  axis: [1159, 292, 1170, 228],
  swing: 0.27,
  behind: '#0c3552',
}
function swat(ctx: Context, art: HTMLImageElement, t: number) {
  const p = swatPhase(t)
  if (p < 0 || p > 1.05) return
  const windup = ease(p / 0.34)
  const strike = ease((p - 0.34) / 0.22)
  const settle = ease((p - 0.58) / 0.47)
  const wrist = ease((p - 0.4) / 0.2) - ease((p - 0.63) / 0.42)
  const angle = paw.swing * (windup - strike) - 0.14 * (strike - settle)
  const reach = 15 * (strike - ease((p - 0.61) / 0.43))
  pivot(ctx, art, paw, angle, 0.13 * (windup - ease((p - 0.34) / 0.24)) - 0.25 * wrist, reach)
}

function wispAt(t: number) {
  const p = swatPhase(t)
  const dodge = ease((p - 0.49) / 0.34) - ease((p - 0.92) / 1.32)
  const lift = ease((p - 0.5) / 0.24) - ease((p - 0.77) / 1.12)
  return {
    dx: 18 * Math.sin(t * 0.88) + 6 * Math.sin(t * 1.66) + 38 * dodge,
    dy: 11 * Math.sin(t * 1.76) + 4 * Math.sin(t * 0.63) - 32 * lift,
    tilt: 0.053 * Math.sin(t * 1.51) + 0.13 * lift - 0.08 * dodge,
  }
}

// Slide the painted iris underneath a fixed, soft-edged socket. Reuse one
// small buffer so the eyelids, lashes and surrounding fur stay put.
const iris = document.createElement('canvas')
iris.width = iris.height = 64
const lens = iris.getContext('2d')!
function followWisp(ctx: Context, art: HTMLImageElement, eyes: Cat['eyes'], time: number) {
  const { dx, dy } = wispAt(time)
  const x = 1136 + dx - (eyes[0][0] + eyes[1][0]) / 2
  const y = 128 + dy - (eyes[0][1] + eyes[1][1]) / 2
  const distance = Math.hypot(x, y)
  // The portrait already looks up. Give both eyes the same small correction.
  const gazeX = (0.05 * x) / distance + 0.15 * Math.tanh(dx / 24)
  const gazeY = (0.035 * y) / distance + 0.11 * Math.tanh(dy / 15)
  for (const [cx, cy, rx, ry, angle] of eyes) {
    const r = Math.ceil(Math.max(rx, ry))
    const d = r * 2
    lens.save()
    lens.drawImage(art, cx - r - gazeX * rx, cy - r - gazeY * ry, d, d, 0, 0, d, d)
    lens.globalCompositeOperation = 'destination-in'
    lens.translate(r, r)
    lens.rotate(angle)
    lens.scale(rx, ry)
    const rim = lens.createRadialGradient(0, 0, 0.69, 0, 0, 0.96)
    rim.addColorStop(0, '#fff')
    rim.addColorStop(1, '#fff0')
    lens.fillStyle = rim
    lens.fillRect(-2, -2, 4, 4)
    lens.restore()
    ctx.drawImage(iris, 0, 0, d, d, cx - r, cy - r, d, d)
  }
}

function closeLid(ctx: Context, [x, y, rx, ry, a]: Eye, [shade, light]: Cat['fur'], shut: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(a)
  ctx.scale(rx, ry)
  ctx.beginPath()
  ctx.ellipse(0, 0, 1.24, 1.27, 0, 0, 2 * Math.PI)
  ctx.clip()
  // The upper eyelid sweeps most of the way. The cheek lifts into the
  // lower lid, leaving a soft crescent at the bottom of the closed eye.
  const top = -1.52 + 1.94 * shut
  const bottom = 1.52 - 1.18 * shut
  const edge = (side: number) => {
    const mid = side < 0 ? top : bottom
    const end = (1 - shut) * side * 0.52 + shut * 0.16
    ctx.beginPath()
    ctx.moveTo(-1.31, end)
    ctx.quadraticCurveTo(0, mid * 2 - end, 1.31, end)
  }
  for (const side of [-1, 1]) {
    const skin = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.25)
    skin.addColorStop(0, light)
    skin.addColorStop(0.77, side < 0 ? shade : light)
    skin.addColorStop(1, shade + '00')
    edge(side)
    ctx.lineTo(1.31, side * 1.32)
    ctx.lineTo(-1.31, side * 1.32)
    ctx.fillStyle = skin
    ctx.fill()
  }
  // A tapered lash follows the lid instead of flattening the painted pupil.
  const end = (shut - 1) * 0.52 + shut * 0.16
  const outer = end + (top - end) * 0.39
  ctx.beginPath()
  ctx.moveTo(-1.02, outer)
  ctx.quadraticCurveTo(0, 2 * top - outer, 1.02, outer)
  ctx.quadraticCurveTo(0, 2 * top - outer - 0.37, -1.02, outer)
  ctx.fillStyle = '#160e18'
  ctx.fill()
  ctx.restore()
}

// The wisp is a separate cutout with a little window light behind it.
const wisp = new Path2D(
  'M1075 137 Q1076 126 1098 132 C1107 83 1173 82 1186 139 C1197 154 1220 137 1228 162 Q1214 157 1192 169 Q1208 192 1241 191 Q1193 224 1151 201 Q1109 197 1101 161 Q1087 158 1081 140Z',
)
function floatWisp(ctx: Context, art: HTMLImageElement, { dx, dy, tilt }: ReturnType<typeof wispAt>) {
  ctx.save()
  // Soft pool of light in the window behind the moving spirit.
  ctx.save()
  ctx.translate(1151, 151)
  ctx.scale(1.5, 1)
  const sky = ctx.createRadialGradient(0, 0, 0, 0, 0, 85)
  sky.addColorStop(0, '#165572')
  sky.addColorStop(0.76, '#123c54')
  sky.addColorStop(1, '#123c5400')
  ctx.fillStyle = sky
  ctx.fillRect(-85, -85, 170, 170)
  ctx.restore()
  ctx.translate(1144 + dx, 151 + dy)
  ctx.rotate(tilt)
  ctx.translate(-1144, -151)
  ctx.shadowColor = '#66ffeb'
  ctx.shadowBlur = 11
  ctx.fillStyle = '#86dddf'
  ctx.fill(wisp)
  ctx.shadowBlur = 0
  ctx.clip(wisp)
  ctx.drawImage(art, 1073, 91, 171, 129, 1073, 91, 171, 129)
  ctx.restore()
}

// Feather each hinge into the fur so only the tip leaves the silhouette.
function hinge(ctx: Context, part: Pivot, color: string) {
  const [x, y, u, v] = part.axis
  const fade = ctx.createLinearGradient(x, y, u, v)
  fade.addColorStop(0.08, color + '00')
  fade.addColorStop(part === paw ? 0.31 : 0.47, color)
  return fade
}

const parts = new Map<Pivot, { base: HTMLCanvasElement; tip?: HTMLCanvasElement }>()
function cutout(art: HTMLImageElement, part: Cat | Limb) {
  const cached = parts.get(part)
  if (cached) return cached
  const [x, y, u, v] = part.axis
  const r = Math.ceil(Math.hypot(u - x, v - y)) + 36
  const d = r * 2
  const makeLayer = (tip: boolean) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = d
    // Keep the small, static cutouts on the CPU. Rebuild them after a lost
    // canvas context so the silhouette never paints over a missing cutout.
    const layer = canvas.getContext('2d', { willReadFrequently: true })!
    canvas.addEventListener('contextlost', () => parts.delete(part), { once: true })
    layer.save()
    layer.translate(r - x, r - y)
    layer.clip('ear' in part ? part.ear : part.outline)
    layer.drawImage(art, x - r, y - r, d, d, x - r, y - r, d, d)
    layer.globalCompositeOperation = 'destination-in'
    layer.fillStyle = hinge(layer, part, '#ffffff')
    layer.fillRect(x - r, y - r, d, d)
    if ('outline' in part) {
      // Overlap the two segments at the joint so the fur stays continuous.
      const joint = layer.createLinearGradient(x, y, u, v)
      joint.addColorStop(tip ? 0.38 : 0.55, tip ? '#fff0' : '#fff')
      joint.addColorStop(tip ? 0.55 : 0.72, tip ? '#fff' : '#fff0')
      layer.fillStyle = joint
      layer.fillRect(x - r, y - r, d, d)
    }
    layer.restore()
    return canvas
  }
  const layers = { base: makeLayer(false), tip: 'outline' in part ? makeLayer(true) : undefined }
  parts.set(part, layers)
  return layers
}

function pivot(ctx: Context, art: HTMLImageElement, part: Cat | Limb, angle: number, curl = 0, reach = 0) {
  const [x, y, u, v] = part.axis
  const { base, tip } = cutout(art, part)
  const r = base.width / 2
  const outline = 'ear' in part ? part.ear : part.outline
  ctx.save()
  // Long tails sweep behind the foreground cheek tufts.
  if ('visible' in part && part.visible) ctx.clip(part.visible)
  ctx.globalAlpha = ease((Math.abs(angle) + Math.abs(curl) / 2) * 25)
  ctx.strokeStyle = ctx.fillStyle = hinge(ctx, part, part.behind)
  ctx.lineWidth = part === paw ? 5 : tip ? 1.5 : 2.5
  if (part === paw) {
    ctx.shadowColor = part.behind
    ctx.shadowBlur = 7
  }
  ctx.lineJoin = 'round'
  ctx.stroke(outline)
  ctx.fill(outline)
  ctx.shadowBlur = 0
  ctx.globalAlpha = 1
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.drawImage(base, -r, -r)
  if (reach > 0) {
    // Slide the forearm out of the cuff, keeping the pads rigid at the wrist.
    ctx.translate(0, -reach)
    ctx.drawImage(base, -r, -r)
  }
  if (tip) {
    const midX = (u - x) * 0.5
    const midY = (v - y) * 0.5
    ctx.translate(midX, midY)
    ctx.rotate(curl)
    ctx.drawImage(tip, -r - midX, -r - midY)
  }
  ctx.restore()
}

function sweep(p: number) {
  return ease(p / 0.29) - 1.48 * ease((p - 0.29) / 0.41) + 0.48 * ease((p - 0.7) / 0.3)
}

export function animateCast(ctx: Context, art: HTMLImageElement, t: number, still: boolean) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  if (still) return { dx: 0, dy: 0 }
  const ghost = wispAt(t)
  floatWisp(ctx, art, ghost)
  swat(ctx, art, t)
  for (const tail of tails) {
    const phase = ((t - tail.start) % tail.repeat) / tail.duration
    if (phase < 0 || phase >= 1) continue
    // The tip follows the base a fraction of a beat later.
    pivot(ctx, art, tail, tail.swing * sweep(phase / 0.9), tail.swing * sweep((phase - 0.1) / 0.9))
  }
  for (const [i, cat] of cast.entries()) {
    const reaction = 0.09 + ((i * 0.137) % 0.32)
    followWisp(ctx, art, cat.eyes, t - reaction)
    // Slightly vary each cat's rhythm without scheduling timers off-screen.
    const clock = t + 0.21 * Math.sin(t * 0.76 + i * 2.4)
    const blink = (clock - cat.blinkAt) % (4.63 + ((i * 1.31) % 3.5))
    if (blink >= 0 && blink < 0.32) {
      const shut = ease(blink / 0.095) - ease((blink - 0.15) / 0.17)
      for (const eye of cat.eyes) closeLid(ctx, eye, cat.fur, shut)
    }
    const twitch = (clock - cat.flickAt) % (7.55 + ((i * 1.6) % 5.2))
    if (twitch >= 0 && twitch < 0.43) {
      const flick =
        ease(twitch / 0.11) - 1.19 * ease((twitch - 0.11) / 0.15) + 0.19 * ease((twitch - 0.26) / 0.17)
      pivot(ctx, art, cat, cat.swing * flick)
    }
  }
  return ghost
}
