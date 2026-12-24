import './style.css'
import './lobby.css'
import './opening.css'
import './controller.css'
import { Opening } from './opening.ts'
import { Practice } from './practice.ts'
import { Tour } from './tour.ts'
import { lightTitle } from './title.ts'
import QRCode from 'qrcode'
import cats from './cats.json'
import { controls, playDelta } from './touch.ts'
import { intervals } from './feedback.ts'
import { beaconStrength, cooldown as towerCooldown } from './beacon.ts'
import { sizeFor, titles, attractions, floorTilt, terrain, type Variant } from './layout.ts'
import {
  idle,
  lampRate,
  isDuel,
  ghostHealth,
  sprinting,
  CAPACITY,
  GOLD_TIME,
  REVIVE,
  REFILL,
  POUNCE,
  pounceTarget,
  targets,
  sees,
  type SoundEvent,
} from './game.ts'
import { Room, leader, ready, prefix } from './room.ts'
import { CALL_COOLDOWN, type LobbyCall } from './protocol.ts'
import { Sound, type Setting } from './sound.ts'
import { PackError } from './packs.ts'
import { markers, ringColor, LOCATE_COOLDOWN, LOCATE_TIME } from './tracking.ts'
import { TvMap } from './tv-map.ts'
import type { Museum } from './scene.ts'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => el<HTMLButtonElement>(id)
const text = (id: string, s: string) => {
  if (el(id).textContent !== s) el(id).textContent = s
}
const show = (id: string, on: boolean) => {
  el(id).hidden = !on
}
const code = el<HTMLInputElement>('code')
const dialog = el<HTMLDialogElement>('dialog')
const sound = new Sound()
const opening = new Opening()
const tour = new Tour(sound)
let room: Room | undefined, museum: Museum | undefined
let tvMap: TvMap | undefined
let requestedGhostScene = false
let practice: Practice | undefined
let mode = '',
  key = '',
  wide = false,
  invite = ''
let failure: { title: string; hint: string; reload?: boolean } | undefined
let busy: Promise<void> | undefined
const input = { ...idle }
const touch = controls(input)
// Send starts, turns and releases from the pointer event itself. The regular
// timer still refreshes held commands and handles reconnects.
for (const event of [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'lostpointercapture',
  'click',
]) {
  el('controls').addEventListener(event, () => {
    if (!room || room.host || mode !== 'hud' || dialog.open) return
    const now = performance.now()
    if (event !== 'pointermove' || now - room.lastSync >= 14) room.sendInput(now, input)
  })
}
const resetInput = () => {
  practice?.resetInput()
  room?.motion.reset()
  touch.reset()
  // A hidden tab may stop running timers before the next input tick.
  if (room && !room.host && room.state.stage === 'hunt') room.sendInput(performance.now(), input)
}
const option = (name: string) => {
  try {
    return localStorage.getItem('watch-' + name) === 'on'
  } catch {
    return false
  }
}
for (const id of ['mirror', 'economy', 'catSymbols']) {
  const apply = (value: boolean) => {
    button(id).setAttribute('aria-pressed', String(value))
    if (id === 'mirror') el('controls').classList.toggle('swap', value)
    else if (id === 'catSymbols') {
      if (museum) museum.showSymbols = value
      if (tvMap) tvMap.showSymbols = value
    } else if (museum) museum.low = value
  }
  apply(option(id))
  button(id).onclick = () => {
    const next = button(id).getAttribute('aria-pressed') !== 'true'
    apply(next)
    try {
      localStorage.setItem('watch-' + id, next ? 'on' : 'off')
    } catch {}
  }
}
function reconnectProgress(session: Room, now: number) {
  text('reconnectStep', session.reconnectDetail(now))
  text(
    'loadHint',
    !navigator.onLine
      ? 'Your phone looks offline. Check Wi-Fi, then try again.'
      : session.stopped
        ? 'Check the room code on the TV. If it changed, scan the new QR code.'
        : 'Keep this tab open. Check your Wi-Fi and make sure the game is still on the TV.',
  )
  const retry = button('retryTV')
  const disabled = !session.canRetryNow(now)
  if (retry.disabled !== disabled) retry.disabled = disabled
}
button('retryTV').onclick = () => room?.retryNow()
function loading(message: string) {
  const reconnect = !!room?.reconnecting && !failure
  el('waiting').classList.toggle('reconnecting', reconnect)
  for (const id of ['reconnectSeat', 'reconnectStep', 'retryTV']) show(id, reconnect)
  text('status', failure?.title ?? message)
  show('loadHint', reconnect || !!failure)
  if (room && reconnect) {
    const me = room.me
    const seat = room.state.players.find((p) => p.id === me)
    text('reconnectRoom', 'Room ' + room.code)
    text('reconnectName', seat ? cats[seat.cat].name : '')
    const portrait = el<HTMLImageElement>('reconnectPortrait')
    const src = seat && (museum ?? tvMap)?.photos[seat.cat]
    show('reconnectPortrait', !!src)
    if (src && portrait.src !== src) portrait.src = src
    reconnectProgress(room, performance.now())
  } else text('loadHint', failure?.hint ?? '')
  show('retryLoad', !!failure)
  show('hostMap', !!failure && !!room?.host)
  text('retryLoad', failure?.reload ? 'Load latest version' : 'Try again')
}
async function loadMuseum() {
  let instance: Museum | undefined
  let imported = false
  try {
    const { Museum } = await import('./scene.ts')
    imported = true
    instance = new Museum(el('world'), el('effects'))
    await instance.init()
    instance.low = option('economy')
    instance.showSymbols = button('catSymbols').getAttribute('aria-pressed') === 'true'
    instance.radarCanvas = el<HTMLCanvasElement>('radar')
    museum = instance
    tvMap = undefined
    key = ''
  } catch (err) {
    instance?.engine.dispose()
    if (room && !room.host && tvMap) {
      console.warn('Keeping the private 2D ghost map because 3D could not start.', err)
      return
    }
    console.error(err)
    if (!imported) {
      // Browsers can remember a failed module URL for the life of the tab.
      failure = {
        title: 'The 3D game didn’t download',
        hint: 'Check your connection and load the latest version of the game.',
        reload: true,
      }
    } else if (err instanceof PackError) {
      failure = {
        title: (err.pack === 'gallery' ? 'The museum' : titles[err.pack]) + ' didn’t download',
        hint: 'Check your connection and try again.',
      }
    } else if (err instanceof Error && /WebGL not supported/i.test(err.message)) {
      failure = {
        title: 'WebGL is unavailable',
        hint: 'Try a browser with graphics acceleration turned on.',
      }
    } else {
      failure = {
        title: 'The 3D scene couldn’t start',
        hint: 'Close other games or tabs and try again.',
      }
    }
  }
}
function models() {
  if (museum) return Promise.resolve()
  if (!busy) {
    failure = undefined
    busy = loadMuseum().then(() => {
      busy = undefined
      refresh()
    })
  }
  return busy
}
button('retryLoad').onclick = () => {
  if (failure?.reload) {
    const url = new URL(location.href)
    url.searchParams.set('v', Date.now().toString())
    location.replace(url)
  } else if (practice) button('practice').click()
  else if (room) {
    void models()
    refresh()
  }
}
button('hostMap').onclick = () => {
  if (!room?.host || !failure) return
  tvMap = new TvMap(el('effects'))
  tvMap.showSymbols = button('catSymbols').getAttribute('aria-pressed') === 'true'
  failure = undefined
  refresh()
}
// Rotate every screen when the browser stays portrait. A real rotation
// restores the normal layout immediately, without a fullscreen request.
function fitPhone() {
  const sideways = innerWidth < innerHeight
  if (document.body.classList.contains('sideways') === sideways) return false
  document.body.classList.toggle('sideways', sideways)
  return true
}
window.addEventListener('resize', () => {
  if (fitPhone()) resetInput()
})
function screen(name: string) {
  if (name === mode) return
  if (dialog.open) dialog.close()
  if (mode === 'draw') opening.close(museum)
  mode = name
  document.body.classList.remove('controller')
  el('controls').classList.remove('asleep')
  show('padCard', false)
  fitPhone()
  for (const e of document.querySelectorAll<HTMLElement>('.screen, #hud')) e.hidden = e.id !== mode
  show('tools', name !== 'draw' && name !== 'replay')
  show('menuMusic', name === 'home')
  if (name === 'home' && sound.settings.music) sound.unlock('menu')
  const showtime = name === 'draw' && !!room?.host && !!museum
  document.body.classList.toggle('presenting', showtime)
  const game = name === 'hud' || name === 'replay'
  document.body.classList.toggle('play', game)
  document.body.classList.toggle('spectator', !!room?.host)
  show('backdrop', !game && !showtime)
  el('backdrop').classList.toggle('soft', name !== 'home')
  show('world', (game && !tvMap) || showtime)
  show('effects', game || showtime)
  wide = false
  el('controls').classList.remove('overview')
  resetInput()
}
let simulation: number | undefined
let advanceTV: (() => void) | undefined
function home() {
  practice = undefined
  tvMap = undefined
  document.body.classList.remove('practicing')
  show('practiceBar', false)
  show('practicePower', false)
  show('practiceProgress', false)
  show('motion', true)
  clearInterval(simulation)
  advanceTV = undefined
  room?.close()
  room = undefined
  sound.stop()
  museum?.reset()
  key = ''
  history.replaceState(null, '', location.pathname)
  screen('home')
}
function entry(value = '') {
  if (mode === 'home') sound.stop()
  screen('entry')
  code.value = value
  if (!value) code.focus()
}
function joinPath(value: string) {
  return location.pathname + '#join=' + encodeURIComponent(value.toUpperCase())
}
function open(host: boolean, rejoining = false) {
  museum?.reset()
  // A browser reload restores the seat immediately. The first new touch unlocks audio.
  if (!rejoining) {
    sound.unlock(host)
    sound.note(550, 770, 0.23)
  }
  screen('waiting')
  text('status', host ? 'Opening the gallery…' : 'Finding the TV…')
  key = ''
  if (!host) history.replaceState(null, '', joinPath(code.value))
  room = new Room(host ? '' : code.value.toUpperCase(), refresh, (e) => {
    if (e.kind === 'greet' && e.only && room?.state.round) museum?.greet(room.state.round, e.only)
    sound.cue(e)
  })
  room.onLobbyCall = (id, voice) => {
    const seat = el('players').children[id]
    if (!seat) return
    sound.lobbyCall(voice, id)
    const bubble = document.createElement('strong')
    bubble.textContent = { meow: 'Meow!', boo: 'Boo!', ding: 'Ding!' }[voice]
    seat.append(bubble)
    setTimeout(() => bubble.remove(), 1400)
  }
  // Sample on the TV immediately before rendering. Keep an independent
  // timer for slow frames, so input and the round clock never wait for paint.
  let previous = performance.now()
  const advance = () => {
    const now = performance.now()
    if (host || !document.hidden) room?.update(now, Math.min(0.25, (now - previous) / 1000), input)
    previous = now
  }
  if (host) advanceTV = advance
  simulation = window.setInterval(() => {
    if (!host || performance.now() - previous >= 24) advance()
  }, 1000 / 60)
  // Joining a room never needs WebGL. Keepers only need their controller.
  // The chosen ghost can play on the private map while the 3D scene loads.
  requestedGhostScene = false
  if (host) void models()
  else if (!museum) {
    failure = undefined
    tvMap = new TvMap(el('effects'), true)
  }
  refresh()
  wake()
}
async function wake() {
  try {
    if ((room || practice) && navigator.wakeLock) await navigator.wakeLock.request('screen')
  } catch {}
}
function refresh() {
  if (!room) return
  const { state, me, host, status } = room
  const { players, stage, round: r } = state
  const active = players.filter((p) => p.online),
    vols = active.filter((p) => p.volunteer)
  const display = museum ?? tvMap
  if (failure || status || !display || (!host && me < 0)) {
    key = ''
    screen('waiting')
    loading(status || 'Lighting the lanterns…')
    return
  }
  const newKey = [stage, state.venue, state.serial, state.reason, me, JSON.stringify(players)].join('/')
  if (newKey === key) return
  key = newKey
  const canStart = ready(state),
    captain = leader(state) === me
  const pool =
    vols.length === 0
      ? 'Everyone is in the draw'
      : vols.length + ' volunteer' + (vols.length === 1 ? '' : 's')
  if (stage === 'lobby') {
    if (host) {
      screen('lobby')
      const url = new URL(joinPath(room.code), location.origin)
      if (invite !== url.href) {
        invite = url.href
        QRCode.toCanvas(el<HTMLCanvasElement>('qr'), invite, {
          margin: 3,
          width: 420,
          color: { dark: '#091028', light: '#fff9e9' },
        })
        show('localHint', ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
      }
      text('roomCode', room.code)
      text('hallName', titles[sizeFor(active.length, state.venue)])
      button('museumMap').setAttribute('aria-pressed', String(state.venue === 'museum'))
      button('bayMap').setAttribute('aria-pressed', String(state.venue === 'bay'))
      button('wavesMap').setAttribute('aria-pressed', String(state.venue === 'waves'))
      text('count', active.length + ' / 8 players')
      el('lobby').classList.toggle('atPark', state.venue !== 'museum')
      text('pool', pool)
      // Preserve the other cats' animations and latency labels when one player changes.
      const roster = el('players')
      for (let i = 0; i < 8; i++) {
        const p = players.find((p) => p.id === i)
        const seat = roster.children[i] as HTMLElement | undefined
        const signature = p ? [p.cat, p.online, p.volunteer].join('/') : 'empty'
        if (seat?.dataset.seat === signature) continue
        const slot = document.createElement('div')
        slot.dataset.seat = signature
        slot.className = 'seat'
        if (p) {
          const cat = cats[p.cat]
          slot.style.setProperty('--ring', cat.ring)
          slot.classList.toggle('offline', !p.online)
          slot.innerHTML =
            '<img alt="" src="' +
            display.photos[p.cat] +
            '"><b>' +
            (p.online ? cat.name : 'Offline') +
            '</b><small data-ping="' +
            p.id +
            '"></small>' +
            (p.volunteer
              ? '<i title="Ghost volunteer"><svg role="img" aria-label="Volunteer"><use href="#ghost"/></svg></i>'
              : '')
        } else {
          slot.innerHTML = '<svg aria-hidden="true"><use href="#paw"/></svg><b>Open</b>'
        }
        if (seat) seat.replaceWith(slot)
        else roster.append(slot)
      }
      text(
        'hint',
        canStart
          ? 'Ghost, steal ' +
              active.length +
              ' bells. Cats, drain the ghost’s health or survive until dawn.'
          : active.length
            ? 'One more phone and the hunt can begin!'
            : 'Join with two or more phones to start.',
      )
      button('start').disabled = !canStart
    } else {
      screen('phone')
      const mine = players.find((p) => p.id === me)!
      text(
        'player',
        (state.venue !== 'museum' ? titles[state.venue] : 'Room ' + room.code) + ' · Player ' + (me + 1),
      )
      // The same player numbers and colors stay visible if someone swaps cats.
      el('party').innerHTML = players
        .map((p) => {
          const cat = cats[p.cat]
          const volunteer =
            p.volunteer && p.online ? '<svg aria-label="Ghost volunteer"><use href="#ghost"/></svg>' : ''
          return (
            '<span style="--ring:' +
            cat.ring +
            '" class="' +
            (p.online ? '' : 'offline') +
            '"><b>' +
            (p.id === me ? 'You' : 'P' + (p.id + 1)) +
            '</b>' +
            cat.name +
            volunteer +
            '</span>'
          )
        })
        .join('')
      el('cats').innerHTML = cats
        .map((cat, i) => {
          const used = players.find((p) => p.id !== me && p.cat === i)
          return (
            '<button style="--ring:' +
            cat.ring +
            '" data-cat="' +
            i +
            '" aria-pressed="' +
            (mine.cat === i) +
            '" ' +
            (used
              ? 'disabled data-owner="P' +
                (used.id + 1) +
                '" aria-label="' +
                cat.name +
                ', player ' +
                (used.id + 1) +
                '"'
              : '') +
            '><img alt="" src="' +
            display.photos[i] +
            '">' +
            cat.name +
            '</button>'
          )
        })
        .join('')
      const portrait = el<HTMLImageElement>('chosenPortrait')
      if (portrait.src !== display.photos[mine.cat]) portrait.src = display.photos[mine.cat]
      text('chosenName', cats[mine.cat].name)
      el('phone').style.setProperty('--ring', cats[mine.cat].ring)
      button('opt').setAttribute('aria-pressed', String(mine.volunteer))
      text('odds', !canStart ? 'Waiting for a friend…' : pool)
      show('odds', players.length < 6)
      show('phoneStart', captain)
      button('phoneStart').disabled = !canStart
    }
  } else if (r) {
    const ghost = r.ghostId === me,
      cat = cats[r.ghost.cat]
    if (!host && ghost && tvMap && !requestedGhostScene && (stage === 'draw' || stage === 'hunt')) {
      requestedGhostScene = true
      void models()
    }
    if (stage === 'draw') {
      screen('draw')
    } else if (stage === 'hunt') {
      screen('hud')
      const keeper = !host && !ghost
      document.body.classList.toggle('controller', keeper)
      show('padCard', keeper)
      show('world', !keeper && !tvMap)
      show('effects', !keeper)
      if (keeper) {
        const mine = r.keepers.find((p) => p.id === me)!
        el('hud').style.setProperty('--fur', ringColor(mine.cat))
        const symbol = markers[mine.id]
        el('padSymbol').setAttribute('d', symbol.path)
        el('padName').setAttribute('aria-label', cats[mine.cat].name + ', ' + symbol.name)
        el<HTMLImageElement>('padCat').src = display.photos[mine.cat]
        text('padName', cats[mine.cat].name)
      }
      show('controls', !host)
      show('pauseBtn', host)
      show('identity', host || ghost)
      text('identity', ghost ? 'You’re the ghost' : titles[r.variant])
      el('controls').classList.toggle('hunter', ghost)
      if (ghost)
        attractions.forEach((name, i) =>
          tricks[i].setAttribute(
            'aria-label',
            r.variant === 'bay'
              ? 'Haunt ' + ['the lighthouse', 'the boathouse', 'the kitchen', 'the shed'][i]
              : r.variant === 'waves'
                ? 'Haunt ' + name
                : 'Rattle exhibit ' + (i + 1),
          ),
        )
      for (const id of ['pounce', 'dash', 'blackout', 'tricks']) show(id, ghost)
      for (const id of ['aim', 'focus', 'targeting']) show(id, keeper)
      show('lamp', false)
      show('meow', false)
      show('map', false)
    } else {
      // Phones can vote or request a rematch immediately. A vote or a
      // reconnect during playback must not restart the TV's replay.
      const available = host && stage === 'end' && room.replay.ready
      if (available && mode === 'replay') return
      if (available && mode === 'hud' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        return playReplay()
      screen('roundOver')
      show('watchAgain', available)
      const paused = stage === 'paused'
      text('summary', paused ? 'Whisker Watch' : cat.name + ' was the ghost')
      text('result', paused ? 'Hunt paused' : r.win ? 'Keepers win!' : 'Ghost wins!')
      text('reason', paused ? state.reason : r.result)
      text('again', paused ? 'Resume' : 'Play again')
      show('again', paused ? host : host || captain)
      button('again').disabled = paused ? state.reason.startsWith('Waiting') : !canStart
      show('returnLobby', host)
      show('endExit', !host)
      show('endOpt', !host && !paused)
      button('endOpt').setAttribute('aria-pressed', String(!!players.find((p) => p.id === me)?.volunteer))
    }
  }
}
let replayStart = 0
let captionUntil = 0
function playReplay() {
  const display = museum ?? tvMap
  if (!room?.host || room.state.stage !== 'end' || !room.replay.ready || !display) return
  const r = room.state.round!
  screen('replay')
  museum?.reset()
  replayStart = performance.now()
  captionUntil = 0
  text('replayWinner', r.win ? 'Keepers win!' : 'Ghost wins!')
  el<HTMLImageElement>('replayFace').src = display.photos[r.ghost.cat]
  text('replayCaption', cats[r.ghost.cat].name + ' was the ghost')
  el('replayFill').style.transform = 'scaleX(0)'
}
function finishReplay() {
  if (mode !== 'replay') return
  screen('roundOver')
  key = ''
  refresh()
}
function replayFrame(now: number) {
  if (!room?.host || room.state.stage !== 'end') return
  const replay = room.replay.at(Math.max(0, now - replayStart) / 1000)
  if (!replay) return finishReplay()
  const r = replay.round
  const animationTime = replayStart + 1000 * (replay.history[0].time - r.time)
  if (tvMap) tvMap.draw(r, true)
  else museum?.draw(r, -1, false, room.state.serial, animationTime, { replay })
  el('replayFill').style.transform = 'scaleX(' + replay.progress + ')'
  if (now >= captionUntil) {
    const name = cats[r.ghost.cat].name
    const victim = r.keepers.find((k) => k.id === r.victim)
    const litBy = r.lit && r.keepers.find((k) => sees(k, r.ghost, terrain(r)))
    const caption = victim
      ? name + ' grabs ' + cats[victim.cat].name + '!'
      : litBy
        ? cats[litBy.cat].name + ' spots ' + name + '!'
        : name + ' was the ghost'
    if (el('replayCaption').textContent !== caption) {
      text('replayCaption', caption)
      captionUntil = now + 1050
    }
  }
}
button('watchAgain').onclick = playReplay
button('skipReplay').onclick = finishReplay

button('skipIntro').onclick = () => {
  if (room?.host) room.skipIntro()
  else room?.do({ type: 'skipIntro' })
}
const tricks = targets.map((_, i) => {
  const target = document.createElement('button')
  const door = i >= 4
  target.setAttribute('aria-label', door ? 'Slam gate ' + (i - 3) : 'Rattle exhibit ' + (i + 1))
  target.innerHTML = '<svg><use href="#' + (door ? 'bars' : 'haunt') + '"/></svg>'
  target.className = door ? 'gate' : 'rattle'
  target.onclick = () => {
    input.trick = i
  }
  el('tricks').appendChild(target)
  return target
})
function cooldown(action: 'pounce' | 'blackout' | 'dash' | 'meow', seconds: number, blocked = false) {
  const node = button(action),
    label = node.querySelector('b')!
  const name = action[0].toUpperCase() + action.slice(1)
  const value = seconds > 0 ? seconds.toFixed(1) : name
  if (label.textContent !== value) label.textContent = value
  node.disabled = blocked || seconds > 0
}
let qualityAt = 0
function quality(now: number) {
  if (!room || now < qualityAt) return
  qualityAt = now + 450
  const status = room.quality
  text('connection', status?.label() ?? '')
  el('connection').classList.toggle('poor', !!status?.quality)
  for (const badge of document.querySelectorAll<HTMLElement>('[data-ping]')) {
    const net = room.clients.get(Number(badge.dataset.ping))?.net
    badge.textContent = net?.rtt ? Math.round(net.rtt) + ' ms' : ''
  }
}
function pulse(now: number) {
  const fx = sound.feedback,
    node = el('edgePulse')
  if (!fx.enabled || !fx.edge) {
    node.style.opacity = '0'
    return
  }
  const fear = practice?.cat.fear ?? room?.state.round?.keepers.find((k) => k.id === room?.me)?.fear ?? 0
  const hazard = fx.signal === 'scare' || fx.signal === 'proximity'
  const period = fx.signal === 'proximity' ? intervals[fear] : Math.max(230, fx.until - fx.edge)
  const level = period ? Math.max(0, 1 - (now - fx.edge) / period) : 0
  const color = hazard
    ? fear > 3 || fx.signal === 'scare'
      ? '#ff665b'
      : '#ffc66b'
    : fx.signal === 'storm'
      ? '#a4ccff'
      : '#6affd3'
  const shadow = (color === '#ff665b' ? 'inset 0 0 38px 8px ' : 'inset 0 0 26px 5px ') + color
  if (node.dataset.color !== color) {
    node.style.boxShadow = shadow
    node.dataset.color = color
  }
  node.style.opacity = matchMedia('(prefers-reduced-motion: reduce)').matches
    ? '0'
    : String(level * level * 0.85)
}
function hunt(now: number) {
  if (!room || !room.state.round) return
  const { state, me, host } = room,
    r = state.round!
  const ghost = me === r.ghostId,
    sec = Math.ceil(r.time)
  text('clock', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'))
  text('keepers', (ghost ? 'Bells ' : 'Bells stolen ') + r.bells + '/' + r.goal)
  text('haunted', 'Ghost ' + ghostHealth(r) + ' HP')
  el('clock').classList.toggle('urgent', r.time <= 30)
  const k = r.keepers.find((p) => p.id === me)
  const sleeping = !!k?.down
  const caught = r.victim >= 0
  const victim = r.keepers.find((p) => p.id === r.victim)
  const grab = Math.max(0, r.hold - r.grab).toFixed(1)
  const asleep = r.keepers.filter((p) => p.online && p.down)
  const percent = (v: number) => Math.min(100, Math.ceil(v * 100)) + '%'
  const champion = r.keepers.find((p) => p.online && p.gold)
  let meter = 'Ghost health',
    fill = r.hp / 100
  let goal = r.lastStand
    ? 'Last keeper! Shine on a sleeping cat'
    : r.time <= 30
      ? 'Hold on until sunrise!'
      : 'Survive until sunrise or drain the ghost’s health'
  if (host && r.variant === 'bay' && r.time > 30) {
    if (!r.beacon) goal = 'Step on the brass sun to light the tower'
    else if (r.beacon > towerCooldown) goal = 'The tower reveals the ghost · Aim your lanterns!'
  }
  if (asleep.length)
    goal = (r.lastStand ? 'Last keeper · ' : '') + 'Wake ' + cats[asleep[0].cat].name + ' with your light'
  if (asleep.length === 1 && isDuel(r)) goal = 'Waking up in ' + asleep[0].wake.toFixed(1) + 's'
  if (r.dark) goal = 'Lights out!'
  if (host && r.lit)
    goal =
      beaconStrength(r) && !r.keepers.some((k) => sees(k, r.ghost, terrain(r)))
        ? 'Ghost spotted! Aim your lanterns'
        : 'Hit! Keep the ghost in the light'
  if (host && r.drop) goal = 'Last cat! Run to the Golden Lantern'
  if (host && champion)
    goal =
      cats[champion.cat].name +
      ' · Golden Lantern · ' +
      Math.ceil(champion.gold) +
      's' +
      (asleep.length ? ' · Shine on a friend!' : '')
  if (victim) goal = cats[victim.cat].name + ' grabbed! · ' + grab + 's'
  if (ghost) {
    const target = pounceTarget(r)
    const ready = !!target
    button('pounce').classList.toggle('ready', ready)
    const suggestBlackout = r.lit && !r.blackout
    const suggestDash = r.lit && !r.dash && !suggestBlackout
    button('blackout').classList.toggle('ready', suggestBlackout)
    button('dash').classList.toggle('ready', suggestDash)
    if (ready) goal = 'Pounce on ' + cats[target.cat].name + '!'
    else if (suggestBlackout) goal = 'Speed boost! Steer away or tap Blackout'
    else if (suggestDash) goal = 'Steer behind cover or tap Dash!'
    else if (r.lit) goal = 'Speed boost! Steer out of the beam'
    else if (victim) goal = 'Grabbing ' + cats[victim.cat].name + ' · ' + grab + 's'
    else if (r.trick) goal = 'Tricks ready in ' + Math.ceil(r.trick) + 's'
    else if (r.variant === 'bay') goal = 'Hide inside the cottage to dodge the tower light'
    else if (r.variant === 'waves') goal = 'Tap a ride to haunt it or a gate to slam it'
    else goal = 'Tap a display to rattle it or a gate to slam it'
    if (!ready && !victim && !r.lit && r.duration - r.time < 6)
      goal = 'Get close and pounce to steal ' + r.goal + ' bells'
    for (const action of ['pounce', 'dash', 'blackout'] as const) {
      const cd = r[action]
      cooldown(action, cd, action === 'pounce' ? !ready : action === 'blackout' && caught)
    }
  }
  if (k) {
    const elapsed = now - (room.locators.get(me) ?? -Infinity)
    button('findMe').disabled = elapsed < LOCATE_COOLDOWN
    text('locateText', elapsed < LOCATE_TIME ? 'On TV' : 'Find me')
    const awake = !sleeping
    for (const id of ['targeting', 'aim', 'focus']) show(id, awake)
    show('meow', sleeping)
    if (sleeping !== el('controls').classList.contains('asleep')) {
      resetInput()
      el('controls').classList.toggle('asleep', sleeping)
      el('move').querySelector('b')!.textContent = sleeping ? 'Spirit' : 'Move'
    }
    if (sleeping) {
      cooldown('meow', k.meow)
      meter = 'Revival · ' + percent(k.revive / REVIVE)
      fill = k.revive / REVIVE
      goal = k.revive
        ? 'Your friends are waking you!'
        : isDuel(r)
          ? 'Waking up in ' + k.wake.toFixed(1) + 's'
          : 'Meow for help · Wake in ' + Math.ceil(k.wake) + 's'
    } else {
      fill = k.battery / CAPACITY
      meter = !k.battery ? 'Dim · Find oil' : 'Oil  ' + percent(fill)
      const blocked = !!k.out || k.caught || !k.online
      touch.light(false, blocked || (!k.gold && !k.battery))
      goal = input.lock ? 'Tap Aim to release' : 'Tap Aim to fix direction'
      if (k.fear) goal = k.fear === 5 ? 'Pounce range!' : 'Ghost nearby!'
      if (input.focus) goal = 'Focused beam'
      if (sprinting(k)) goal = 'Run!'
      if (k.safe) goal = 'Protected'
      if (k.battery < 7) goal = 'Find a green oil ring'
      if (k.refill) goal = 'Filling lantern · ' + percent(k.refill / REFILL)
      if (r.drop) goal = 'Run to the Golden Lantern'
      if (k.gold) {
        meter = 'Gold · ' + Math.ceil(k.gold) + 's'
        fill = k.gold / GOLD_TIME
        goal = 'Double rescue speed!'
      }
      if (k.out) goal = 'Light disabled · ' + k.out.toFixed(1) + 's'
      if (k.caught) goal = 'Grabbed! · ' + grab + 's'
    }
  }
  if (victim && (!k || k.caught)) {
    meter = 'Pounce'
    fill = r.grab / r.hold
  }
  text('meterText', meter)
  el('bar').style.width = percent(fill)
  el('bar').classList.toggle('alert', (!k && !!victim) || fill < 0.22)
  el('bar').classList.toggle('golden', !!k?.gold && !k.caught)
  text('mission', goal)
  pulse(now)
  // A keeper phone is a controller. Skip the 3D scene, map and motion
  // projection entirely, while keeping the private warnings and audio.
  if (k) return
  const drawView = host ? r : room.motion.project(r, me, input, now, Math.max(0, now - room.lastContact))
  const locators = host ? room.locators : undefined
  if (tvMap) tvMap.draw(drawView, false, locators, now, me)
  else if (museum) {
    museum.lastPulse = sound.feedback.signal === 'proximity' ? sound.feedback.edge : 0
    museum.draw(drawView, me, wide, state.serial, now, { locators })
  } else return
  const hotspots = (tvMap ?? museum!).hotspots
  if (ghost)
    tricks.forEach((btn, i) => {
      const p = hotspots[i]
      btn.style.left = p.x + 'px'
      btn.style.top = p.y + 'px'
      btn.disabled = !!(r.trick || r.effectTime || caught)
    })
}
function practiceCue(event: SoundEvent) {
  sound.cue(event)
  if (event.kind === 'scare') sound.feedback.play('scare', performance.now())
}
function frame(now: number) {
  requestAnimationFrame(frame)
  advanceTV?.()

  if (!room) {
    if (practice && museum && mode === 'hud' && !dialog.open && !document.hidden) {
      practice.step(now, input, practiceCue)
      const { cat, state, unlimited } = practice
      if (state.venue === 'bay') {
        const lit = state.round.beacon > towerCooldown
        text(
          'mission',
          lit
            ? 'Watch the sweep · Aim your lantern at the ghost'
            : state.round.beacon
              ? 'The cottage shields the ghost from the tower'
              : 'Step on the brass sun to start the lighthouse',
        )
      }
      const busy = practice.busy
      show('practicePower', !busy)
      show('practiceTrail', practice.following)
      const ready = practice.following && !!pounceTarget(state.round)
      if (practice.following && !busy) {
        const status = state.round.lit ? 'Lit · Safe' : ready ? 'In reach' : 'Pounce ' + POUNCE
        text('practiceRange', practice.gap.toFixed(2) + ' · ' + status)
        el('practiceRange').classList.toggle('near', !state.round.lit && cat.fear >= 4)
      }
      button('practicePounce').classList.toggle('inReach', ready)
      button('practicePounce').disabled = busy || (practice.following && !ready)
      show('practiceProgress', busy)
      if (busy)
        text(
          'practiceProgress',
          cat.caught
            ? 'Grabbed at ' +
                practice.gap.toFixed(2) +
                ' · ' +
                Math.max(0, state.round.hold - state.round.grab).toFixed(1) +
                's'
            : 'Asleep · Waking in ' + Math.ceil(cat.wake) + 's',
        )
      button('practiceScare').disabled = busy
      practiceCat.disabled = busy
      button('practiceMeow').disabled = cat.caught || cat.meow > 0
      for (const id of ['targeting', 'aim', 'focus', 'lamp']) show(id, !busy)
      show('motion', !cat.caught)
      const empty = cat.battery <= 0
      const lens = cat.dim ? 'Off' : cat.focus ? 'Focus' : 'Wide'
      const left = Math.ceil(cat.battery / lampRate(cat))
      text(
        'practiceLevel',
        cat.refill
          ? 'Refilling…'
          : empty && !cat.dim
            ? 'Dim · No oil'
            : lens + ' · ' + (unlimited ? '∞' : left + 's'),
      )
      el('practiceFill').style.width = (100 * cat.battery) / CAPACITY + '%'
      el('practiceFill').classList.toggle('low', cat.battery <= 6)
      button('practiceRefill').disabled = unlimited || cat.battery === CAPACITY
      touch.light(cat.dim, empty || busy)
      button('lamp').disabled = busy
      button('lamp').setAttribute('aria-pressed', String(!cat.dim))
      const lamp = button('lamp').querySelector('b')!
      const label = cat.dim ? 'Light on' : 'Light off'
      if (lamp.textContent !== label) lamp.textContent = label
      sound.update(state, 0, now)
      sound.feedback.update(cat.fear, now, true)
      pulse(now)
      museum.lastPulse = sound.feedback.edge
      museum.draw(state.round, 0, wide, state.serial, now, practice)
    }
    if (tour.playing) tour.frame()
    if (mode === 'home' && !dialog.open) {
      lightTitle(now)
      paintMusic()
    }
    return
  }
  sound.update(room.state, room.me, now, now - room.lastContact)
  if (mode === 'waiting' && room.reconnecting && !failure) reconnectProgress(room, now)
  quality(now)
  if (mode === 'replay') replayFrame(now)
  const display = museum ?? tvMap
  if (mode === 'draw' && display && room.state.round)
    opening.frame(display, room.state, room.me, leader(room.state) === room.me, sound)
  if (mode === 'hud' && (!dialog.open || room.host)) hunt(now)
}
window.addEventListener('orientationchange', resetInput)
function popup(id: string) {
  for (const k of ['guide', 'preferences', 'confirm', 'studio', 'listening']) show(k, k === id)
  resetInput()
  show('phoneMenu', id === 'preferences' && mode === 'hud' && !!room && !room.host)
  show('mirror', !room?.host)
  show('catSymbols', !practice && (!room || room.host))
  show('vibrationNote', !room?.host && !navigator.vibrate)
  show('tryWarning', !!navigator.vibrate && !room?.host && room?.state.stage !== 'hunt')
  document.querySelector<HTMLButtonElement>('[data-setting="music"]')!.hidden = !!room && !room.host
  document.querySelector<HTMLButtonElement>('[data-setting="buzz"]')!.hidden = !!room?.host
  if (!dialog.open) dialog.showModal()
}
button('dismiss').onclick = button('stay').onclick = button('stayMenu').onclick = () => dialog.close()
button('leave').onclick = () => popup('confirm')
button('soundRoom').onclick = () => {
  popup('listening')
  sound.stop()
  tour.play()
}
dialog.addEventListener('close', () => {
  if (el('listening').hidden) return
  tour.stop()
  if (mode === 'home' && sound.settings.music) sound.unlock('menu')
})
button('rules').onclick = () => popup('guide')
button('meet').onclick = async () => {
  popup('studio')
  show('catTools', false)
  show('portraitStatus', true)
  text('portraitStatus', 'Getting the cats ready…')
  const [{ studio }] = await Promise.all([import('./studio.ts'), models()])
  if (!dialog.open || el('studio').hidden) return
  if (!museum) {
    text('portraitStatus', failure ? failure.title + '. ' + failure.hint : 'Try again.')
    return
  }
  show('portraitStatus', false)
  show('catTools', true)
  studio(museum, dialog)
}
button('settings').onclick = () => popup('preferences')
button('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {}
}
if (!document.fullscreenEnabled) show('fullscreen', false)
// A music preference alone doesn't mean the browser has allowed playback.
const musicButton = button('menuMusic')
function paintMusic() {
  const playing = sound.menuPlaying
  if (musicButton.getAttribute('aria-pressed') === String(playing)) return
  const action = playing ? 'Mute music' : 'Play music'
  musicButton.setAttribute('aria-pressed', String(playing))
  musicButton.setAttribute('aria-label', action)
  musicButton.title = action
  text('musicAction', action)
}
musicButton.onclick = () => {
  const playing = sound.menuPlaying
  sound.unlock('menu')
  if (playing || !sound.settings.music) sound.toggle('music')
  document
    .querySelector('[data-setting="music"]')!
    .setAttribute('aria-pressed', String(sound.settings.music))
  paintMusic()
}
button('tryWarning').onclick = () => {
  const blocked = !sound.feedback.preview()
  if (blocked) text('vibrationNote', 'This browser blocked vibration. Watch the screen edges for warnings.')
  show('vibrationNote', blocked)
}
for (const control of document.querySelectorAll<HTMLButtonElement>('[data-setting]')) {
  const setting = control.dataset.setting as Setting
  const paint = () => {
    control.setAttribute('aria-pressed', String(sound.settings[setting]))
    if (setting === 'buzz') button('tryWarning').disabled = !sound.settings.buzz
  }
  control.onclick = () => {
    sound.unlock(mode === 'home' ? 'menu' : !!room?.host)
    sound.toggle(setting)
    paint()
  }
  paint()
  if (setting === 'buzz' && !navigator.vibrate) {
    control.firstChild!.textContent = 'Visual warnings'
    text('vibrationNote', 'Vibration is unavailable on this device.')
  }
}
for (const back of document.querySelectorAll<HTMLButtonElement>('[data-back]')) back.onclick = home
const practiceCat = el<HTMLSelectElement>('practiceCat')
const practiceMap = el<HTMLSelectElement>('practiceMap')
for (const [i, cat] of cats.entries()) practiceCat.add(new Option(cat.name, String(i)))
practiceCat.selectedIndex = cats.findIndex((cat) => cat.name === 'Mochi')

function newPractice() {
  practice = new Practice(practiceCat.selectedIndex, practiceMap.value as Variant)
  practice.unlimited = button('practiceUnlimited').getAttribute('aria-pressed') === 'true'
  museum?.reset()
  resetInput()
  sound.feedback.cancel()
  button('practiceZoom').setAttribute('aria-pressed', 'false')
  paintFollow()
  if (wide) button('map').click()
}
button('practice').onclick = async () => {
  sound.stop()
  sound.unlock(true)
  screen('waiting')
  newPractice()
  const session = practice
  const ready = models()
  loading('Lighting the lanterns…')
  await ready
  if (!session || session !== practice) return
  if (!museum) {
    loading('Lighting the lanterns…')
    return
  }
  screen('hud')
  document.body.classList.add('practicing')
  show('practicePower', true)
  el('controls').classList.remove('hunter', 'asleep')
  for (const id of ['controls', 'aim', 'focus', 'targeting', 'lamp', 'practiceBar', 'map', 'radar'])
    show(id, true)
  for (const id of ['pauseBtn', 'identity', 'pounce', 'dash', 'blackout', 'tricks', 'meow']) show(id, false)
  button('lamp').disabled = false
  touch.light(false, false)
  text('mapText', 'Map')
  practiceHint()
  wake()
}
function practiceHint() {
  text(
    'mission',
    matchMedia('(pointer: fine)').matches
      ? 'WASD / arrows to move · Mouse to aim · Space to focus · F for light'
      : 'Practice · Move and aim with your thumbs',
  )
}
practiceCat.onchange = () => {
  practiceCat.blur()
  if (practice) practice.cat.cat = practiceCat.selectedIndex
}
practiceMap.onchange = () => {
  practiceMap.blur()
  if (practice) {
    newPractice()
    practiceHint()
  }
}
button('practiceZoom').onclick = () => {
  if (!practice) return
  if (wide) button('map').click()
  practice.closeUp = !practice.closeUp
  if (practice.closeUp && !practice.busy) practice.cat.a = Math.PI / 2
  button('practiceZoom').setAttribute('aria-pressed', String(practice.closeUp))
}
button('practiceRefill').onclick = () => {
  practice?.recharge()
  sound.cue({ kind: 'charge' })
}
button('practiceUnlimited').onclick = () => {
  if (!practice) return
  practice.unlimited = !practice.unlimited
  if (practice.unlimited) practice.recharge()
  button('practiceUnlimited').setAttribute('aria-pressed', String(practice.unlimited))
}
function paintFollow() {
  button('practiceFollow').setAttribute('aria-pressed', String(!!practice?.following))
  button('practiceHold').setAttribute('aria-pressed', String(!!practice?.holding))
  text('practiceHold', practice?.holding ? 'Resume' : 'Hold')
  show('practiceTrail', !!practice?.following)
}
button('practiceFollow').onclick = () => {
  practice?.toggleFollow()
  paintFollow()
}
button('practiceHold').onclick = () => {
  if (!practice?.following || practice.busy) return
  practice.holding = !practice.holding
  paintFollow()
}
button('practicePounce').onclick = () => {
  if (!practice || practice.busy) return
  if (wide) button('map').click()
  resetInput()
  practice.pounce(practiceCue)
}
button('practiceMeow').onclick = () => {
  if (practice?.cat.down) input.meow = true
  else sound.cue({ kind: 'meow' })
  sound.feedback.play('meow', performance.now())
}
button('practiceScare').onclick = () => {
  if (!practice) return
  practice.scare()
  museum?.startle(practice.cat.cat)
  sound.cue({ kind: 'pounce' })
  sound.cue({ kind: 'scare' })
  sound.feedback.play('scare', performance.now())
}

window.addEventListener('keyup', (e) => practice?.keys.delete(e.key.toLowerCase()))
window.addEventListener('pointermove', (e) => {
  if (
    !practice ||
    !museum?.anchor ||
    e.pointerType !== 'mouse' ||
    e.buttons ||
    dialog.open ||
    mode !== 'hud'
  )
    return
  if ((e.target as HTMLElement).closest('button,select,#practiceBar')) return
  const { x, y, width } = museum.anchor
  const tilt = floorTilt(wide)
  const point = playDelta(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2)
  const scale = el('world').clientWidth / width
  const dx = point.x - (practice.cat.x - x) * scale
  const dy = point.y - (practice.cat.y - y) * tilt * scale
  if (Math.hypot(dx, dy) > 10) practice.aim(Math.atan2(dy, dx * tilt))
})
button('host').onclick = () => open(true)
button('join').onclick = () => entry()
el('entryForm').onsubmit = (e) => {
  e.preventDefault()
  open(false)
}
const callButtons = el('calls').querySelectorAll<HTMLButtonElement>('button')
for (const call of callButtons)
  call.onclick = () => {
    if (!room || room.host || room.state.stage !== 'lobby' || call.disabled) return
    room.do({ type: 'call', voice: call.dataset.call as LobbyCall })
    for (const b of callButtons) b.disabled = true
    el('calls').style.setProperty('--cooldown', CALL_COOLDOWN + 'ms')
    setTimeout(() => {
      for (const b of callButtons) b.disabled = false
    }, CALL_COOLDOWN)
  }
el('cats').onclick = (e) => {
  const data = (e.target as HTMLElement).closest('button')?.dataset.cat
  if (data) room?.do({ type: 'cat', cat: Number(data) })
}
for (const id of ['opt', 'endOpt'])
  button(id).onclick = () =>
    room?.do({ type: 'volunteer', yes: button(id).getAttribute('aria-pressed') !== 'true' })
button('link').onclick = async () => {
  try {
    await navigator.clipboard.writeText(invite)
    text('link', 'Link copied')
  } catch {
    window.prompt('Invite link', invite)
  }
  setTimeout(() => text('link', 'Copy invite link'), 2000)
}
button('museumMap').onclick = () => room?.chooseVenue('museum')
button('bayMap').onclick = () => room?.chooseVenue('bay')
button('wavesMap').onclick = () => room?.chooseVenue('waves')
button('start').onclick = () => room?.start()
button('phoneStart').onclick = () => room?.do({ type: 'start' })
button('findMe').onclick = () => room?.findMe(performance.now())
button('pauseBtn').onclick = () => room?.pause()
button('returnLobby').onclick = () => room?.lobby()
button('again').onclick = () => {
  if (room?.state.stage === 'paused') room.pause()
  else if (room?.host) room.start()
  else room?.do({ type: 'start' })
}
button('map').onclick = () => {
  wide = !wide
  el('controls').classList.toggle('overview', wide)
  show('radar', !wide)
  text('mapText', wide ? 'Close map' : 'Map')
}
window.addEventListener('blur', resetInput)
window.addEventListener('keydown', (e) => {
  if (dialog.open) return
  if (mode === 'draw' && !button('skipIntro').hidden && ['Escape', 'Enter', ' '].includes(e.key)) {
    e.preventDefault()
    if (!e.repeat) button('skipIntro').click()
    return
  }
  if (mode === 'replay' && ['Escape', 'Enter', ' '].includes(e.key)) {
    e.preventDefault()
    finishReplay()
    return
  }
  if (
    mode !== 'hud' &&
    mode !== 'draw' &&
    mode !== 'entry' &&
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)
  ) {
    const items = [...document.querySelectorAll<HTMLButtonElement>('.screen:not([hidden]) button')].filter(
      (b) => !b.disabled && b.offsetWidth,
    )
    if (items.length) {
      const i = items.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'Enter') {
        if (i < 0 && document.activeElement === document.body) {
          e.preventDefault()
          items[0].click()
        }
      } else {
        e.preventDefault()
        items[
          i < 0
            ? 0
            : (i + items.length + (['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1)) % items.length
        ].focus()
      }
    }
  }
  if (practice && mode === 'hud') {
    if (e.target instanceof HTMLSelectElement) return
    const key = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      e.preventDefault()
      practice.keys.add(key)
    } else {
      const shortcuts: Record<string, string> = {
        ' ': 'focus',
        f: 'lamp',
        m: 'practiceMeow',
        r: 'practiceScare',
        p: 'practicePounce',
        g: 'practiceFollow',
        h: 'practiceHold',
        z: 'practiceZoom',
        escape: 'practiceExit',
      }
      if (Object.hasOwn(shortcuts, key)) {
        e.preventDefault()
        if (!e.repeat) button(shortcuts[key]).click()
      }
    }
    return
  }
  if (!room?.host) return
  if (e.key.toLowerCase() === 'p') room.pause()
  if (e.key === 'Escape' && room.state.stage === 'hunt') room.pause()
})
document.addEventListener('visibilitychange', () => {
  resetInput()
  if (!document.hidden) wake()
  else if (room?.host && room.state.stage === 'hunt') room.pause()
})
window.addEventListener('contextmenu', (e) => {
  if (mode === 'hud') e.preventDefault()
})
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as HTMLElement).closest('button')
    if (b === musicButton || b?.id === 'soundRoom' || b?.closest('#listening') || tour.playing) return
    // A click or tap can unlock audio after a blocked autoplay attempt.
    if (
      mode === 'home' &&
      b?.id !== 'practice' &&
      b?.id !== 'join' &&
      b?.id !== 'host' &&
      (!dialog.open || el('listening').hidden)
    )
      sound.unlock('menu')
    if (!b) return
    if (room) sound.unlock(room.host)
    if (mode === 'hud' || b.id === 'host') return
    if (!room && mode !== 'home' && !practice) sound.unlock(false)
    sound.note(523, 523, 0.18, 0, 0.037)
    sound.note(784, 784, 0.28, 0.049, 0.022)
  },
  true,
)
code.onpaste = (e) => {
  const raw = e.clipboardData?.getData('text') ?? ''
  const value = raw.match(/[?#&](?:room|join)=([a-z0-9]{6})\b/i)?.[1] ?? raw.replace(/[\s-]/g, '')
  if (/^[a-z0-9]{6}$/i.test(value)) {
    e.preventDefault()
    code.value = value.toUpperCase()
  }
}
window.addEventListener(
  'pointerdown',
  () => {
    if ((room || practice) && (!sound.fx || sound.context?.state !== 'running'))
      sound.unlock(practice ? true : room!.host)
  },
  true,
)
const query =
  new URLSearchParams(location.hash.slice(1)).get('join') ||
  new URLSearchParams(location.search).get('room')
if (query && /^[A-Z0-9]{6}$/i.test(query)) {
  // Retire legacy query links before a refresh or a same-tab reconnection.
  history.replaceState(null, '', joinPath(query))
  entry(query.toUpperCase())
  let saved = false
  try {
    saved = !!sessionStorage.getItem(prefix + code.value)
  } catch {}
  if (saved) open(false, true)
} else screen('home')
requestAnimationFrame(frame)
