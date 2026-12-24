const stillFrame=location.hash==='#render'
const imageURL='cottage.png'
const soundURL='hearth.wav'
const $=id=>document.getElementById(id)
let ac,source,decoded,enabled=false,paused=false,loaded=false,epoch=0,frame=-1,elapsed=0,hide,raf,lock
function time(){
  return paused?elapsed:elapsed+(performance.now()-epoch)*.001
}
function animate(){
  if(!paused&&!stillFrame)raf=requestAnimationFrame(animate)
  const t=time(),i=Math.floor(t*30)
  if(frame===i||!loaded)return
  draw(t);frame=i
}
function playFire(){
  if(source){source.stop();source.disconnect();source=null}
  if(!decoded||!enabled||paused)return
  source=ac.createBufferSource();source.buffer=decoded;source.loop=true
  source.connect(ac.destination)
  source.start(0,wrap(time()))
}
async function audioToggle(){
  enabled=!enabled
  try{
    if(enabled){
      ac??=new AudioContext()
      await ac.resume()
      if(!decoded){
        const bytes=soundURL.startsWith('data:')?Uint8Array.from(atob(soundURL.split(',')[1]),c=>c.charCodeAt(0)).buffer:await (await fetch(soundURL)).arrayBuffer()
        decoded=await ac.decodeAudioData(bytes)
      }
    }
    playFire()
    $('sound').querySelector('span').textContent=enabled?'Mute fire':'Hear the fire'
    $('sound').setAttribute('aria-pressed',String(enabled))
  }catch(e){enabled=false;$('sound').querySelector('span').textContent='Retry sound';console.error(e)}
}
function toggle(){
  elapsed=time();epoch=performance.now();paused=!paused
  $('pause').setAttribute('aria-label',paused?'Play':'Pause')
  $('transport').setAttribute('d',paused?'M7 5L18 12 7 19Z':'M8 5v14M16 5v14')
  playFire()
  cancelAnimationFrame(raf)
  if(!paused)animate()
  keepAwake()
}
// Only ask to keep the display awake during active fullscreen viewing.
async function keepAwake(){
  if(!navigator.wakeLock)return
  if(paused||!document.fullscreenElement||document.hidden){
    await lock?.release().catch(()=>{});lock=null
  }else if(!lock||lock.released){
    try{lock=await navigator.wakeLock.request('screen')}catch{}
  }
}
document.addEventListener('fullscreenchange',keepAwake)
document.addEventListener('visibilitychange',keepAwake)
function full(){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.()}
function reveal(){
  document.body.classList.remove('idle');clearTimeout(hide)
  hide=setTimeout(()=>{if(!paused)document.body.classList.add('idle')},3200)
}
$('full').onclick=full
$('pause').onclick=toggle
$('sound').onclick=audioToggle
document.querySelector('main').ondblclick=full
for(const type of ['pointerdown','pointermove','focusin'])window.addEventListener(type,reveal)
window.addEventListener('keydown',e=>{
  reveal()
  if(e.repeat)return
  // TV remotes can navigate the three controls without a pointer.
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    const buttons=Array.from(document.querySelectorAll('nav button'))
    const i=buttons.indexOf(document.activeElement)
    const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1
    buttons[i<0?1:(i+delta+buttons.length)%buttons.length].focus()
  }
  if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){
    e.preventDefault()
    $('sound').focus()
    audioToggle()
  }
  if(e.key===' '&&(e.target.tagName!=='BUTTON'||!e.target.matches(':focus-visible'))){e.preventDefault();toggle()}
  if(e.key.toLowerCase()==='m')audioToggle()
  if(e.key.toLowerCase()==='f')full()
})
window.ready=new Promise((resolve,reject)=>{
  art.onerror=reject
  art.onload=()=>{
    try{
      mesh()
      if(!gl)document.querySelector('main').style.backgroundImage='url("'+imageURL+'")'
      epoch=performance.now();loaded=true;draw(0);reveal()
      if(!stillFrame)animate()
      resolve(!!gl)
    }catch(e){reject(e)}
  }
  art.src=imageURL
})
