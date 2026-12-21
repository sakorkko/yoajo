import {finish,loaded} from './loading.js'
// Start model downloads before synchronous map setup runs, overlapping network I/O with CPU init.
import {loadCar,reindeer} from './models.js'
import {region,blocked,cover,groundHeight,onStream} from './surfaces.js'
import {onIceTrack} from './iceTrack.js'
import {setWinter,winter} from './season.js'
import * as T from 'three/webgpu'
import {getVolume,setVolume} from './volume.js'
import {brakes,createCar,createTrike,setPaint as setCarPaint} from './car.js'
import {addNature} from './nature.js'
import {ground,landCover,westBounds,eastBounds,mainBankHeight} from './stage.js'
import {streets} from './streets.js'
import {sideRoads,bankHeight} from './sideroads.js'
import {coach,playableBus} from './bus.js'
import type {createAudio} from './audio.js'
import type {createRadio} from './radio.js'
import type {createPhoto} from './photo.js'
import type {createSled} from './skidoo.js'
import type {createHeli} from './heli.js'
import {traffic} from './traffic.js'
import {trials} from './trials.js'
import {scenery} from './scenery.js'
import {addYards} from './yards.js'
import {chimneys} from './buildings.js'
import {addReindeer,addSmoke} from './nightlife.js'
import {lighting} from './lights.js'
import {atmosphere,windSpeed} from './atmosphere.js'
import {trails} from './trails.js'
import {createSnowFx} from './snowfx.js'
import * as driving from './driving.js'
import {canEnterCar,canExitCar,createPerson,createWalker,enterCar,exitCar,stepWalk,updateFootCamera} from './walking.js'
let {vehicle:v,network,mainRoad,place,drive,nearest}=driving
import {altitude} from './elevation.js'
import {bridgeHeight} from './bridge.js'
const grade=(x:number,z:number,y:number)=>{
  if(cover(x,z,y)==='ice')return groundHeight(x,z,y)
  const bridge=bridgeHeight(x,z,y)
  if(bridge!==undefined)return bridge
  const base=altitude(x,z)-.686
  if(!winter)return base
  const pile=Math.max(bankHeight(x,z),mainBankHeight(x,z))
  return pile>base&&pile-base<1.5?pile:base
}
// Winter banks have steep edges; average across the wheel/ski footprint so the body tilts smoothly without snapping.
function attitude(p:T.Vector3,dx:number,dz:number,banked:boolean){
  if(!banked)return [
    (grade(p.x+dx*2,p.z+dz*2,p.y)-grade(p.x-dx*2,p.z-dz*2,p.y))*.25,
    (grade(p.x-dz,p.z+dx,p.y)-grade(p.x+dz,p.z-dx,p.y))*.5,
  ] as const
  const hl=v.bus?3:v.cycling?.63:v.sled?1:1.35
  const hw=v.bus?1.05:v.cycling?.54:v.sled?.52:.8
  let front=0,back=0,left=0,right=0
  for(const f of [-1,0,1]){
    const u=f*hl
    for(const s of [-1.15,-.85,.85,1.15]){
      const w=s*hw,h=grade(p.x+dx*u-dz*w,p.z+dz*u+dx*w,p.y)
      if(f>0)front+=h;else if(f<0)back+=h
      if(s>0)right+=h;else left+=h
    }
  }
  return [
    T.MathUtils.clamp(Math.atan((front-back)/4/(hl*2)),-.32,.32),
    T.MathUtils.clamp(Math.atan((right-left)/6/(hw*2)),-.32,.32),
  ] as const
}
import town from './town.js'

const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
// iOS Safari ignores user-scalable=no and still triggers pinch and double-tap zoom on rapid taps.
const block=(e:Event)=>e.preventDefault()
for(const ev of ['gesturestart','gesturechange','dblclick'])document.addEventListener(ev,block,{passive:false})
document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false})
el('touch').oncontextmenu=block
let lastTap=0,tapX=0,tapY=0
document.addEventListener('touchstart',e=>{
  const t=e.changedTouches[0]
  if(t){tapX=t.clientX;tapY=t.clientY}
},{passive:true})
document.addEventListener('touchend',e=>{
  const now=e.timeStamp,rapid=now-lastTap<350;lastTap=now
  if(!rapid||!e.cancelable)return
  e.preventDefault()
  const t=e.changedTouches[0]
  const btn=(e.target as Element|null)?.closest<HTMLElement>('button:not([data-key])')
  if(btn&&t&&Math.hypot(t.clientX-tapX,t.clientY-tapY)<12&&document.elementFromPoint(t.clientX,t.clientY)?.closest('button')===btn)btn.click()
},{passive:false})

const fsBtn=el('fs'),fsHint=el('fs-hint')
const fsDoc=document as Document&{webkitFullscreenEnabled?:boolean;webkitFullscreenElement?:Element|null;webkitExitFullscreen?:()=>Promise<void>|void}
const fsRoot=document.documentElement as HTMLElement&{webkitRequestFullscreen?:()=>Promise<void>|void}
const standaloneQuery=matchMedia('(display-mode:standalone),(display-mode:fullscreen)')
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0
// iPhone Safari has no element Fullscreen API; check UA too so emulated iPhones take the hint path.
const iphone=/iPhone|iPod/.test(navigator.userAgent)
const canFullscreen=!iphone&&Boolean((fsDoc.fullscreenEnabled&&fsRoot.requestFullscreen)||(fsDoc.webkitFullscreenEnabled&&fsRoot.webkitRequestFullscreen))
const isFullscreen=()=>Boolean(fsDoc.fullscreenElement||fsDoc.webkitFullscreenElement)
const isStandalone=()=>standaloneQuery.matches||(navigator as {standalone?:boolean}).standalone===true
function syncFs(){
  const hide=!touch||isStandalone()||isFullscreen()
  fsBtn.hidden=hide
  if(hide)fsHint.hidden=true
}
syncFs()
for(const ev of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(ev,syncFs)
standaloneQuery.addEventListener('change',syncFs)
fsBtn.onclick=()=>{
  if(canFullscreen){
    const run=isFullscreen()?(fsDoc.exitFullscreen?.()??fsDoc.webkitExitFullscreen?.()):(fsRoot.requestFullscreen?.()??fsRoot.webkitRequestFullscreen?.())
    Promise.resolve(run).catch(()=>{fsHint.hidden=false})
  }else fsHint.hidden=!fsHint.hidden
}
fsHint.onclick=()=>fsHint.hidden=true
const world=el<HTMLCanvasElement>('world'),dialog=el<HTMLDialogElement>('map'),garage=el('garage')
const photo=new Image(),eastPhoto=new Image(),logo=new Image()
logo.src='./salmela.webp'
photo.src='./paakontie.avif'
eastPhoto.src='./saha-east.avif'
const renderer=new T.WebGPURenderer({canvas:world,antialias:true})
const initRenderer=renderer.init()
await Promise.all([photo.decode(),eastPhoto.decode(),logo.decode(),document.fonts.load('800 14px Barlow'),initRenderer])
await loaded(.8,'Planting trees')
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.08,430)
function resize(){
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight,false)
}
resize()
window.addEventListener('resize',resize)
const [sky,floor]=await Promise.all([atmosphere(scene,renderer),ground(scene,photo,eastPhoto),addNature(scene,landCover(photo,eastPhoto))])
await loaded(.88,'Paving roads')
const paving=sideRoads(scene,floor)
await loaded(.9,'Placing buildings')
const lamps=streets(scene,floor.asphalt,floor.lawn,paving[0])
scenery(scene,nearest)
addYards(scene)
addSmoke(scene,chimneys)
// Freeze static world matrices once so the renderer skips traversing them each frame.
scene.updateMatrixWorld(true)
scene.traverse(o=>{if(o!==scene&&o!==sky.sun&&o!==sky.sun.target)o.matrixAutoUpdate=false})
await loaded(.92,'Adding traffic')
const coaches=[coach(logo,false),coach(logo,true)]
const drivers=traffic(scene,coaches)
const herd=addReindeer(scene,reindeer)
const trial=trials(scene,move)
type RideName='coupe'|'w124'|'trike'|'bus'|'heli'|'skidoo'|'lynx'
type RideMap={
  coupe:ReturnType<typeof createCar>
  w124:ReturnType<typeof createCar>
  trike:ReturnType<typeof createTrike>
  bus:ReturnType<typeof playableBus>
  heli:ReturnType<typeof createHeli>
  skidoo:ReturnType<typeof createSled>
  lynx:ReturnType<typeof createSled>
}
const rideNames:RideName[]=['coupe','w124','trike','bus','heli','skidoo','lynx']
const car=new T.Group()
const bus=playableBus(coaches,brakes)
car.add(bus.group)
const rides:Partial<RideMap>={bus}
let trike:RideMap['trike']|undefined,heli:RideMap['heli']|undefined,sled:RideMap['skidoo']|undefined
let paintColor='#4a4e53',ride:RideMap[RideName]=bus,rideName:RideName='bus',wheels:T.Object3D[]=[],pendingRide:RideName='coupe'
function setPaint(color:string){paintColor=color;setCarPaint(color);trike?.setPaint(color)}
scene.add(car)
const walker=createWalker(),person=createPerson(),tracks=trails(scene),snowfx=createSnowFx(scene)
scene.add(person.group)
const light=lighting(scene,car,lamps,[floor.asphalt,floor.lawn,floor.land,...paving])
// three.js keys every shader on the exact set of lights, so letting each ride's own lamps appear and
// disappear recompiled every material in town on a ride switch (seconds). The ride lamps stay hidden as
// templates; this fixed pool copies the active ride's lamps every frame.
const pool={spots:[new T.SpotLight(),new T.SpotLight()],points:[new T.PointLight(),new T.PointLight()]}
for(const l of pool.spots)scene.add(l,l.target)
scene.add(...pool.points)
const rideLamps=new Map<T.Object3D,{spots:T.SpotLight[],points:T.PointLight[]}>()
function registerLamps(group:T.Object3D){
  const spots:T.SpotLight[]=[],points:T.PointLight[]=[]
  group.traverse(o=>{
    if(o instanceof T.SpotLight)spots.push(o)
    else if(o instanceof T.PointLight)points.push(o)
    else return
    o.visible=false
  })
  rideLamps.set(group,{spots,points})
}
registerLamps(bus.group)
const rideLoads=new Map<RideName,Promise<RideMap[RideName]>>()
async function buildRide(name:RideName,warm:boolean):Promise<RideMap[RideName]>{
  let created:RideMap[RideName]
  if(name==='coupe'||name==='w124'){
    const model=name==='coupe'?'r32':'w124'
    const c=createCar(model,await loadCar(model) as T.Group)
    light.rig(model,c.group)
    created=c
  }else if(name==='trike'){
    trike=createTrike();trike.setPaint(paintColor)
    created=trike
  }else if(name==='heli'){
    const {createHeli}=await import('./heli.js')
    heli=createHeli()
    created=heli
  }else if(name==='skidoo'||name==='lynx'){
    const [{createSled},group]=await Promise.all([import('./skidoo.js'),loadCar(name)])
    created=createSled(group as T.Group,brakes)
    tracks.setSled(name,group as T.Group)
    snowfx.setSled(name,group as T.Group)
  }else{
    created=bus
  }
  registerLamps(created.group)
  created.group.visible=false
  car.add(created.group)
  ;(rides as Record<RideName,RideMap[RideName]>)[name]=created
  if(warm){
    // Precompile any new pipelines asynchronously while parked underground so the switch never stalls.
    const prevY=created.group.position.y,culled:T.Object3D[]=[],shown:T.Object3D[]=[],seen=new Set<string>()
    created.group.position.y=-1000;created.group.visible=true
    created.group.traverse(o=>{
      if(o instanceof T.Light)return
      if(!o.visible){shown.push(o);o.visible=true}
      const m=(o as T.Mesh).material as T.Material|undefined
      if(!m||!o.frustumCulled)return
      const key=`${m.id}:${+('isInstancedMesh' in o)}:${+o.receiveShadow}`
      if(seen.has(key))return
      seen.add(key);o.frustumCulled=false;culled.push(o)
    })
    await renderer.compileAsync(scene,camera)
    for(const o of culled)o.frustumCulled=true
    for(const o of shown)o.visible=false
    created.group.visible=false;created.group.position.y=prevY
  }
  return created
}
function ensureRide(name:RideName,warm=true){
  if(rides[name])return Promise.resolve(rides[name]!)
  let p=rideLoads.get(name)
  if(!p){p=buildRide(name,warm);rideLoads.set(name,p)}
  return p
}
function applyRide(name:RideName){
  audio?.silence()
  const active=name==='trike',leavingHeli=ride===heli&&name!=='heli'
  v.sled=name==='skidoo'||name==='lynx'
  sled=v.sled?rides[name as 'skidoo'|'lynx']:undefined
  v.bus=name==='bus'
  rideName=name
  for(const id of rideNames){
    const r=rides[id]
    if(r)r.group.visible=id===name
    el(id).setAttribute('aria-pressed',String(id===name))
  }
  el('paint').hidden=(el('paint').previousElementSibling as HTMLElement).hidden=v.sled||v.bus||Boolean(heli?.group.visible)
  el('livery').hidden=!v.bus
  drivers.reset()
  trial.ride(name,rides[name]!.group)
  v.cycling=active
  el('neon').hidden=(el('neon').previousElementSibling as HTMLElement).hidden=active||v.sled||v.bus||Boolean(heli?.group.visible)
  v.speed=v.slip=v.steer=v.lift=v.vy=v.dip=0
  ride=rides[name]!;wheels='wheels' in ride?ride.wheels:[]
  localStorage.setItem('yoajo.ride',name)
  if(leavingHeli)heli?.reset()
  if(v.road&&(leavingHeli||v.airborne||v.bus&&(v.road.distance<1||blocked(v.pos.x,v.pos.z,v.angle,v)))){
    lastMap=-1
    place(v.pos.x,v.pos.z,Math.cos(v.angle-v.road.street.angle)<0)
  }
  updateHints()
}
function selectRide(name:string){
  const id=(rideNames.includes(name as RideName)?name:'coupe') as RideName
  pendingRide=id
  if(rides[id]){applyRide(id);return}
  el(id).setAttribute('aria-busy','true')
  ensureRide(id).then(()=>{
    el(id).removeAttribute('aria-busy')
    if(pendingRide===id)applyRide(id)
  })
}
for(const name of rideNames)el(name).onclick=()=>selectRide(name)
function selectLivery(green:boolean){
  bus.livery(green)
  el('livery').textContent=green?'Salmela • Green ⇄':'Salmela • Cream ⇄'
  localStorage.setItem('yoajo.green',String(green))
}
el('livery').onclick=()=>selectLivery(localStorage.getItem('yoajo.green')!=='true')
selectLivery(localStorage.getItem('yoajo.green')==='true')
function setTraffic(on:boolean){
  drivers.toggle(on)
  el('traffic').setAttribute('aria-pressed',String(on))
  el('traffic').textContent=on?'Traffic on':'Traffic off'
  localStorage.setItem('yoajo.traffic',String(on))
}
el('traffic').onclick=()=>setTraffic(el('traffic').getAttribute('aria-pressed')!=='true')
setTraffic(localStorage.getItem('yoajo.traffic')!=='false')
// Hides everything but the touch controls, for screenshots and night cruising. On touch screens a tap on the view brings it back.
function setHud(on:boolean){
  el('hud').classList.toggle('off',!on)
  el('hudToggle').setAttribute('aria-pressed',String(on))
  el('hudToggle').textContent=on?'HUD on':'HUD off'
}
el('hudToggle').onclick=()=>setHud(el('hud').classList.contains('off'))
const volumeSlider=el('volume') as HTMLInputElement
volumeSlider.value=String(getVolume())
volumeSlider.oninput=()=>setVolume(Number(volumeSlider.value))
world.addEventListener('click',()=>{if(!photoMode?.active&&el('hud').classList.contains('off')&&matchMedia('(pointer:coarse)').matches)setHud(true)})
function copyLamp(from:T.PointLight|T.SpotLight|undefined,to:T.PointLight|T.SpotLight){
  to.intensity=from?.intensity??0
  if(!from)return
  to.color.copy(from.color);to.distance=from.distance;to.decay=from.decay
  from.getWorldPosition(to.position)
  if(from instanceof T.SpotLight&&to instanceof T.SpotLight){
    to.angle=from.angle;to.penumbra=from.penumbra
    from.target.getWorldPosition(to.target.position)
  }
}
function syncLamps(){
  const {spots,points}=rideLamps.get(ride.group)!
  pool.spots.forEach((l,i)=>copyLamp(spots[i],l))
  pool.points.forEach((l,i)=>copyLamp(points[i],l))
}
const softbox=new T.PointLight(0xb9cfff,24,8)
scene.add(softbox)
// Start at the foot of the big bridge's west ramp, facing across the river towards town.
place(...town.bridge[0] as [number,number])
await loaded(.95,'Warming up')

const keys=new Set()
const held=(a:string,b:string)=>keys.has(a)||keys.has(b)
let audio:ReturnType<typeof createAudio>|undefined,audioLoad:Promise<ReturnType<typeof createAudio>>|undefined,radio:ReturnType<typeof createRadio>|undefined,radioLoad:Promise<ReturnType<typeof createRadio>>|undefined,music=false,muted=false,view=0,orbit=.46,dragging=false,started=false
let photoMode:ReturnType<typeof createPhoto>|undefined,photoLoad:Promise<ReturnType<typeof createPhoto>>|undefined,trialLocked=false
const photoBtn=el<HTMLButtonElement>('photo')
function ensurePhoto(){
  if(photoMode)return Promise.resolve(photoMode)
  return photoLoad??=import('./photo.js').then(m=>(photoMode=m.createPhoto({
    canvas:world,camera,renderer,hud:el('hud'),groundHeight,
    anchor:()=>walker.active?walker.pos:v.pos,
    render:()=>renderer.render(scene,camera),
    onEnter:()=>{exitPointerLock();keys.clear();audio?.silence();audio?.stopHorn()},
    onExit:()=>{keys.clear();lastMap=-1},
  })))
}
function openPhoto(){
  if(photoMode?.active||!garage.hidden||dialog.open||trial.target())return
  ensurePhoto().then(p=>{if(!p.active&&garage.hidden&&!dialog.open&&!trial.target())p.enter()})
}
photoBtn.onclick=openPhoto
function ensureAudio(){
  if(audio)return Promise.resolve(audio)
  return audioLoad??=import('./audio.js').then(m=>(audio=m.createAudio()))
}
let lastMap=-1,lockReleasedAt=0

function exitPointerLock(){
  if(document.pointerLockElement===world)document.exitPointerLock()
}
function updateHints(){
  const shiftBtn=document.querySelector<HTMLElement>('#touch [data-key="ShiftLeft"]')!
  if(walker.active){
    el('dial').hidden=true
    el('resume').textContent='Resume walk'
    el('prompt').innerHTML='<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk <kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>Mouse</kbd> Look <kbd>C</kbd> View <kbd>M</kbd> Map'
    el('prompt').hidden=false
    el('controls').textContent='WASD to walk • Shift to sprint • Space to jump • Mouse to look • C for first person • F to enter'
    el('horn').hidden=true
    shiftBtn.textContent='Run'
    el('handbrake').textContent='Jump'
  }else if(ride===heli){
    el('dial').hidden=el('prompt').hidden=el('horn').hidden=false
    el('resume').textContent='Resume flight'
    el('prompt').innerHTML='<kbd>Space</kbd> Climb <kbd>Shift</kbd> Descend <kbd>W</kbd><kbd>S</kbd> Fly <kbd>A</kbd><kbd>D</kbd> Turn <kbd>C</kbd> View <kbd>M</kbd> Map'
    el('controls').textContent='Space to climb • Shift to descend • W/S to fly forward/back • A/D to turn • Release to hover • F to exit after landing • R to recover'
    shiftBtn.textContent='Down'
    el('handbrake').textContent='Up'
  }else{
    el('dial').hidden=false
    el('resume').textContent=v.cycling||v.sled?'Resume ride':'Resume drive'
    el('prompt').innerHTML='<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <span id="action">'+(v.sled?'Carve':v.cycling?'Pedal':'Drive')+' • Shift to wheelie</span> <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map'
    el('prompt').hidden=started
    el('controls').textContent=v.sled?'W or ↑ to accelerate • A/D to carve • Space to brake • Hold S to reverse • Shift to lift skis • F to get off':(v.cycling?'W to pedal • A/D to steer • S or Space to brake • Hold Shift to wheelie':'WASD or arrows to drive • Hold brake to reverse • Space to drift • Hold Shift to wheelie')+' • Shift + Space to drift on a wheelie • F to get out'
    el('horn').hidden=false
    shiftBtn.textContent='Lift'
    el('handbrake').textContent=v.sled?'Brake':'HB'
  }
}
function canLeave(){
  return !v.airborne&&canExitCar(v)&&(ride!==heli||!heli?.height&&Math.abs(v.steer)<.05)
}
function updateActionHint(){
  const ready=walker.active?canEnterCar(walker,v):canLeave()
  const hint=el('hint'),footBtn=el('foot')
  const show=ready&&garage.hidden&&!dialog.open
  hint.hidden=!show
  if(show){
    const label=walker.active?(v.cycling||v.sled?'Get on':'Get in'):(v.cycling||v.sled?'Get off':'Get out')
    if(hint.dataset.label!==label){
      hint.dataset.label=label
      hint.innerHTML='<kbd>F</kbd> '+label
    }
  }
  footBtn.hidden=!ready
  footBtn.textContent=walker.active?'In':'Out'
}
function forceEnterCar(){
  if(!walker.active)return
  enterCar(walker,v,true)
  exitPointerLock();orbit=0;lastMap=-1;updateHints()
}
function toggleFoot(){
  if(walker.active){
    if(enterCar(walker,v)){
      exitPointerLock();keys.clear();orbit=0;lastMap=-1;updateHints()
    }
  }else if(canLeave()&&exitCar(walker,v)){
    keys.clear();audio?.silence();audio?.stopHorn();started=true;lastMap=-1;updateHints()
  }
}
el('foot').onclick=toggleFoot
const initialRide=(localStorage.getItem('yoajo.ride')||'coupe') as RideName
const startName:RideName=rideNames.includes(initialRide)?initialRide:'coupe'
pendingRide=startName
await ensureRide(startName,false)
applyRide(startName)

// Vite can swap handling code live. Preserve the parked location on a full scene rebuild.
if(import.meta.hot){
  const key='yoajo.reload'
  const saved=sessionStorage.getItem(key)
  if(saved){
    sessionStorage.removeItem(key)
    const state=JSON.parse(saved)
    place(state.x,state.z)
    v.pos.set(state.x,state.y,state.z)
    v.angle=state.angle;v.km=state.km;view=state.view;orbit=state.orbit
    started=state.started;el('prompt').hidden=started
    if(state.muted)sound()
  }
  import.meta.hot.on('vite:beforeFullReload',()=>{
    sessionStorage.setItem(key,JSON.stringify({...v.pos,angle:v.angle,km:v.km,view,orbit,started,muted}))
  })
  import.meta.hot.accept('./driving.js',next=>{
    if(!next)return
    Object.assign(next.vehicle,v)
    ;({vehicle:v,network,mainRoad,place,drive,nearest}=next)
    v.road=nearest(v.pos.x,v.pos.z)
    lastMap=-1
  })
}
function radioState(){
  radio?.setPlaying(music&&!muted&&!dialog.open)
  el('radio').setAttribute('aria-pressed',String(music&&!muted))
  el('air').hidden=!music||muted
}
function sound(){
  muted=!muted
  drivers.shout.muted=muted
  if(muted)audio?.stopHorn()
  el('sound').setAttribute('aria-pressed',String(!muted))
  el('waves').setAttribute('d',muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8m3-11q7 7 0 14')
  radioState()
}
el('radio').onclick=()=>{
  music=!music
  if(!radio){
    radioLoad??=import('./radio.js').then(m=>{radio=m.createRadio();radioState();return radio})
  }
  if(muted&&music)sound()
  else radioState()
}
el('sound').onclick=sound
el('camera').onclick=()=>{
  if(walker.active){
    walker.view=(walker.view+1)%2
    walker.pitch=T.MathUtils.clamp(walker.pitch,walker.view?-1.2:-.85,walker.view?1.2:.55)
  }else{
    view=(view+1)%3;orbit=0
  }
}

function palette(id:string,colors:Record<string,string>,apply:(color:string)=>void){
  for(const [name,value] of Object.entries(colors)){
    const swatch=document.createElement('button')
    swatch.style.backgroundColor=value
    swatch.title=name
    swatch.setAttribute('aria-label',name)
    swatch.onclick=()=>{
      apply(value)
      for(const b of el(id).children)b.setAttribute('aria-pressed',String(b===swatch))
      localStorage.setItem('yoajo.'+id,name)
    }
    el(id).append(swatch)
  }
  const saved=localStorage.getItem('yoajo.'+id)
  const buttons=[...el(id).children] as HTMLElement[]
  const selected=buttons.find(b=>b.title===saved)||buttons[0]
  selected.click()
}
palette('paint',{Gunmetal:'#4a4e53',Iris:'#894aff',Pacific:'#1478ff',Arctic:'#e8f4ff',Cherry:'#e21041',Citrus:'#ff971a',Lagoon:'#00b493',Graphite:'#292738'},setPaint)
palette('neon',{Ice:'#00f5ff',Pink:'#ff128d',Violet:'#8722ff',Lime:'#78ff1f',Ember:'#ff4016',White:'#edf4ff',Off:'#000000'},light.tint)
function tune(){
  if(garage.hidden)forceEnterCar()
  garage.hidden=!garage.hidden
  el('hud').hidden=!garage.hidden
  keys.clear();audio?.silence();v.lift=0
  orbit=garage.hidden?0:.93
}
el('tune').onclick=el('done').onclick=tune

const area={...region}
const atlas=el<HTMLCanvasElement>('atlas')
atlas.height=Math.round(atlas.width*region.h/region.w)
const help=el('description')
const mapHint=help.textContent
const labels=[['Kurjentie',1260,-820],['Keskustie',1190,-355],['Kirkkokuja',960,80],['Kemijoki',670,-442],['Siltatie',700,354],['Itäpuolentie',1380,-145],['Saareksentie',1225,-970],['Viiantie',1690,-455]] as const
// Pre-render the static radar map layer once so per-frame updates only blit and draw the marker.
const radarPad=220,radarBox={x:region.x-radarPad,z:region.z-radarPad,w:region.w+radarPad*2,h:region.h+radarPad*2}
let radarBg:HTMLCanvasElement|undefined
function getRadarBg(){
  if(radarBg)return radarBg
  radarBg=document.createElement('canvas')
  radarBg.width=Math.ceil(radarBox.w);radarBg.height=Math.ceil(radarBox.h)
  const rc=radarBg.getContext('2d')!
  rc.fillStyle='#080d1f';rc.fillRect(0,0,radarBg.width,radarBg.height)
  rc.translate(-radarBox.x,-radarBox.z)
  rc.globalAlpha=.28
  rc.drawImage(photo,westBounds.x,westBounds.z,westBounds.w,westBounds.h)
  rc.drawImage(eastPhoto,eastBounds.x,eastBounds.z,eastBounds.w,eastBounds.h)
  rc.globalAlpha=1
  rc.lineJoin='round';rc.lineCap='round'
  for(const [path,color] of [[network,'#9babc9'],[mainRoad,'#54e6ef']] as const){
    rc.lineWidth=11/1.55;rc.strokeStyle='#071423';rc.stroke(path)
    rc.lineWidth=6/1.55;rc.strokeStyle=color;rc.stroke(path)
  }
  return radarBg
}
function drawMap(canvas:HTMLCanvasElement,full=false,target?:{x:number,z:number}){
  const c=canvas.getContext('2d')!,{width:w,height:h}=canvas
  const p=walker.active?walker.pos:v.pos,heading=walker.active?walker.yaw:v.angle
  const scale=full?w/area.w:1.55
  c.save()
  c.fillStyle='#080d1f';c.fillRect(0,0,w,h)
  if(full){
    c.scale(scale,scale);c.translate(-area.x,-area.z)
    c.globalAlpha=.65
    c.drawImage(photo,westBounds.x,westBounds.z,westBounds.w,westBounds.h)
    c.drawImage(eastPhoto,eastBounds.x,eastBounds.z,eastBounds.w,eastBounds.h)
    c.globalAlpha=1
    c.lineJoin='round';c.lineCap='round'
    for(const [path,color] of [[network,'#9babc9'],[mainRoad,'#54e6ef']] as const){
      c.lineWidth=6/scale;c.strokeStyle='#071423';c.stroke(path)
      c.lineWidth=3/scale;c.strokeStyle=color;c.stroke(path)
    }
  }else{
    c.translate(w*.5,h*.57);c.rotate(-heading);c.scale(scale,scale)
    c.translate(-p.x,-p.z)
    c.drawImage(getRadarBg(),radarBox.x,radarBox.z,radarBox.w,radarBox.h)
  }
  if(full){
    c.fillStyle='white';c.font='800 '+19/scale+'px Barlow'
    c.lineWidth=4/scale;c.strokeStyle='#111d25'
    for(const [name,x,z] of labels){c.strokeText(name,x,z);c.fillText(name,x,z)}
    for(const [name,x,z] of [['Keskustie Bridge',1078,-130],['Kemijoki Bridge',475,158],['Churches',798,51],['K-Market',1151,-465],['Sale',1270,-774],['Kunnantalo',1150,-393],['Veljekset Vaara',1963,-337]] as const){
      c.fillStyle='#ff5191';c.beginPath();c.arc(x,z,7/scale,0,Math.PI*2);c.stroke();c.fill()
      c.font='800 '+15/scale+'px Barlow';c.fillStyle='#ffafcd';c.strokeText(name,x+17,z+7);c.fillText(name,x+17,z+7)
    }
  }
  if(target){
    c.beginPath();c.arc(target.x,target.z,17/scale,0,Math.PI*2)
    c.lineWidth=5/scale;c.strokeStyle='#56fff0';c.stroke()
    c.beginPath();c.arc(target.x,target.z,6/scale,0,Math.PI*2)
    c.fillStyle='white';c.fill()
  }
  if(walker.active){
    c.save()
    c.translate(v.pos.x,v.pos.z);c.rotate(v.angle);c.scale(1/scale,1/scale)
    c.fillStyle='#56fff0';c.strokeStyle='#171526';c.lineWidth=4
    c.fillRect(-7,-13,14,26);c.strokeRect(-7,-13,14,26)
    c.restore()
  }
  c.translate(p.x,p.z);c.rotate(heading);c.scale(1/scale,1/scale)
  c.beginPath();c.moveTo(0,-24);c.lineTo(17,17);c.lineTo(0,11);c.lineTo(-17,17);c.closePath()
  c.lineWidth=6;c.strokeStyle='#171526';c.stroke();c.fillStyle='#ff418b';c.fill()
  c.restore()
}
function pause(){
  keys.clear()
  if(dialog.open)dialog.close()
  else{
    exitPointerLock()
    audio?.silence()
    Object.assign(area,region)
    help.textContent=mapHint
    drawMap(atlas,true)
    dialog.showModal()
  }
  radioState()
}
function move(x:number,z:number,reverse=false){
  forceEnterCar()
  drivers.reset()
  place(x,z,reverse)
  heli?.reset()
  lastMap=-1;orbit=0;keys.clear();audio?.stopHorn()
  if(dialog.open)pause()
}
function mapPointer(e:MouseEvent){
  const r=atlas.getBoundingClientRect()
  const u=(e.clientX-r.left)/r.width,w=(e.clientY-r.top)/r.height
  const x=area.x+u*area.w,z=area.z+w*area.h
  if(e.type==='wheel'){
    e.preventDefault()
    area.w=T.MathUtils.clamp(area.w*Math.exp((e as WheelEvent).deltaY*.0015),225,region.w)
    area.h=area.w*region.h/region.w
    area.x=T.MathUtils.clamp(x-u*area.w,region.x,region.x+region.w-area.w)
    area.z=T.MathUtils.clamp(z-w*area.h,region.z,region.z+region.h-area.h)
  }
  const dest=nearest(x,z)
  const open=!blocked(x,z,dest.street.angle,v)
  if(open){dest.x=x;dest.z=z}
  if(e.type==='click'){
    trial.quit()
    move(dest.x,dest.z)
    if(open)v.pos.set(x,groundHeight(x,z),z)
    return
  }
  help.textContent=(dest.distance>6&&open?'Near ':'Teleport to ')+dest.street.name+' • '+Math.round(Math.hypot(dest.x-(walker.active?walker.pos.x:v.pos.x),dest.z-(walker.active?walker.pos.z:v.pos.z)))+' m'
  drawMap(atlas,true,dest)
}
atlas.onclick=atlas.onpointermove=atlas.onwheel=mapPointer
atlas.onpointerleave=()=>{help.textContent=mapHint;drawMap(atlas,true)}
function setSeason(on:boolean){
  // Summer has no ice, so whoever is out on the river goes back to the road.
  const p=walker.active?walker.pos:v.pos,stranded=!on&&cover(p.x,p.z,p.y)==='ice'
  setWinter(on)
  el('season').setAttribute('aria-pressed',String(on))
  el('season').textContent=on?'Winter':'Summer'
  if(stranded)move(v.pos.x,v.pos.z)
}
el('season').onclick=()=>setSeason(!winter)
setSeason(winter)
el('reset').onclick=()=>move(v.pos.x,v.pos.z,Math.cos(v.angle-v.road!.street.angle)<0)
el('reverse').onclick=()=>{forceEnterCar();v.speed=v.slip=v.steer=v.lift=0;v.angle+=Math.PI;lastMap=-1;pause()}
el('resume').onclick=el('pause').onclick=el('gps').onclick=pause
dialog.oncancel=e=>{e.preventDefault();pause()}

function press(code:string){
  keys.add(code)
  if(!walker.active){
    if(!muted&&(ride!==heli||code==='KeyH')){
      ensureAudio().then(a=>{if(!muted&&code==='KeyH'&&keys.has(code))a.horn(v.cycling,true)})
    }
    started=true;el('prompt').hidden=true
  }
}
function release(code:string){
  if(keys.delete(code)&&!walker.active&&code==='KeyH'&&!muted)audio?.horn(v.cycling,false)
}
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement!==world)lockReleasedAt=performance.now()
})
const shortcuts:Record<string,string>={KeyR:'reset',KeyM:'pause',KeyV:'sound',KeyC:'camera',KeyB:'radio',KeyG:'tune',Escape:'pause',KeyP:'pause',KeyO:'photo',KeyT:'retry',KeyX:'quit',KeyU:'hudToggle'}
window.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(dialog.open){if(e.code==='KeyM')pause();return}
  if(!garage.hidden){
    if(e.code==='Escape'||e.code==='KeyG')tune()
    return
  }
  if(e.code==='Escape'){
    if(document.pointerLockElement===world){document.exitPointerLock();return}
    if(performance.now()-lockReleasedAt<250)return
  }
  if(e.code==='KeyF'){
    e.preventDefault();toggleFoot();return
  }
  if(shortcuts[e.code]){
    e.preventDefault();el(shortcuts[e.code]).click()
  }else if(e.code.startsWith('Shift')||['KeyW','KeyS','KeyA','KeyD','Space','KeyH'].includes(e.code)||e.code.startsWith('Arrow')){
    e.preventDefault();press(e.code)
  }
})
window.addEventListener('keyup',e=>release(e.code))
// A clicked button would keep focus, and Space (the handbrake) would press it again.
document.addEventListener('mousedown',e=>{if(e.target instanceof Element&&e.target.closest('button'))e.preventDefault()})
for(const b of document.querySelectorAll<HTMLElement>('[data-key]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);press(b.dataset.key!)}
  b.onlostpointercapture=()=>release(b.dataset.key!)
}
function turnCamera(dx:number,dy:number,sens:number){
  if(walker.active){
    walker.yaw+=dx*sens
    walker.pitch=T.MathUtils.clamp(walker.pitch-dy*sens,walker.view?-1.2:-.85,walker.view?1.2:.55)
  }else orbit+=dx*.008
}
world.onpointerdown=e=>{
  if(photoMode?.active)return
  world.setPointerCapture(e.pointerId);dragging=true
  if(walker.active&&garage.hidden&&!dialog.open&&e.pointerType==='mouse'&&document.pointerLockElement!==world){
    try{Promise.resolve(world.requestPointerLock()).catch(()=>{})}catch{}
  }
}
world.onpointermove=e=>{if(!photoMode?.active&&dragging&&document.pointerLockElement!==world)turnCamera(e.movementX,e.movementY,.005)}
window.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===world&&walker.active&&garage.hidden&&!dialog.open)turnCamera(e.movementX,e.movementY,.003)
})
world.onlostpointercapture=()=>dragging=false
// Losing focus drops held keys so the car can't drive on by itself. Only a hidden tab opens the menu:
// embedded browsers (like an editor's preview panel) blur the page whenever the host app takes focus.
window.addEventListener('blur',()=>keys.clear())
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    audio?.silence()
    if(!dialog.open&&garage.hidden&&!photoMode?.active&&(started||music))pause()
  }
})

const worldWeather=()=>{
  const fog=(scene.fog as T.FogExp2|null)?.density??.0046
  const wind=winter?Math.min(1,Math.max(0,(windSpeed.value-.5)/3.7)):0
  return {wind,fog:winter?Math.min(1,Math.max(0,(fog-.0085)/.005))*(1-.75*wind):0}
}

const streetName=(p:T.Vector3,road:ReturnType<typeof nearest>)=>
  cover(p.x,p.z,p.y)==='ice'?onIceTrack(p.x,p.z)?'Ice track':onStream(p.x,p.z,p.y)?'Jurvanoja':'Kemijoki':road.distance>9?cover(p.x,p.z,p.y)==='road'?'Service road':'Off road':road.street.name
function hud(gas:boolean,slide:boolean){
  if(lastMap<0||Math.abs(lastMap-v.km)>.00025||ride===heli&&Math.abs(v.steer)>.01){drawMap(el<HTMLCanvasElement>('radar'),false,trial.target());lastMap=v.km}
  el('street').textContent=ride===heli&&heli?.height?'Airborne':streetName(v.pos,v.road!)
  el('odo').textContent=v.km.toFixed(2)+' KM'
  const km=Math.round(Math.abs(v.speed)*3.6),gear=Math.min(6,1+Math.floor(km/33))
  const rpm=v.sled?sled!.rpm:ride===heli?km/152:v.cycling?km/36:Math.min(1,(km+6)/(gear*33+5))
  el('rpm').setAttribute('stroke-dasharray',rpm*100+' 100')
  el('gear').textContent=ride===heli?Math.round(heli!.height)+' M':v.cycling?'P':v.speed<0?'R':v.sled?'D':km?String(gear):'N'
  el('speed').textContent=String(km).padStart(3,'0')
  if(!v.sled&&ride!==heli)audio?.update({rpm,speed:v.speed,throttle:gas,slide,slip:v.slip,gear,muted,vehicle:rideName,surface:cover(v.pos.x,v.pos.z,v.pos.y),winter,weather:worldWeather()})
}
function render(dt:number){
  if(photoMode?.active){photoMode.update(dt);renderer.render(scene,camera);return}
  const gas=held('KeyW','ArrowUp'),brake=held('KeyS','ArrowDown'),slide=keys.has('Space')
  const input=Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft'))
  const tuning=!garage.hidden,flying=ride===heli
  const wasAirborne=v.airborne
  let travelled=0
  if(!tuning){
    const shift=held('ShiftLeft','ShiftRight')
    if(walker.active){
      const forward=Number(gas)-Number(brake)
      for(let t=dt;t>0;t-=1/120){
        const step=Math.min(t,1/120)
        stepWalk(walker,step,{forward,right:input,sprint:shift,jump:slide},v)
        drivers.step(step,v,nearest,walker.pos)
      }
      const road=nearest(walker.pos.x,walker.pos.z)
      el('street').textContent=streetName(walker.pos,road)
      const mapKey=walker.distance+walker.yaw*4
      if(lastMap<0||Math.abs(lastMap-mapKey)>.12){drawMap(el<HTMLCanvasElement>('radar'));lastMap=mapKey}
    }else{
      for(let t=dt;t>0;t-=1/120){
        const step=Math.min(t,1/120)
        if(flying)heli!.fly(v,step,Number(gas)-Number(brake),input,Number(slide)-Number(shift))
        else if(v.sled)travelled+=sled!.ride(v,step,gas,brake,slide,input,shift)
        else travelled+=drive(step,gas,brake,slide,input,shift)
        drivers.step(step,v,nearest)
        herd.step(step,v,nearest)
      }
      if(wasAirborne&&!v.airborne&&!muted)audio?.thump(.65)
      if(flying)v.road=nearest(v.pos.x,v.pos.z)
      for(const wheel of wheels)wheel.rotation.x-=travelled/(v.bus?.52:.34)
      if(v.cycling&&gas&&!brake&&(!slide||shift))trike!.pedal(travelled)
      hud(gas,slide)
      if(!dragging&&Math.abs(v.speed)>.1)orbit=T.MathUtils.damp(orbit,0,4,dt)
    }
  }else if(!dragging)orbit+=dt*.23
  trial.update(dt,v,camera)
  const locked=Boolean(trial.target())
  if(locked!==trialLocked){trialLocked=locked;photoBtn.disabled=locked}
  updateActionHint()
  const p=v.pos,angle=v.angle
  const dx=Math.sin(angle),dz=-Math.cos(angle)
  const banked=winter&&cover(p.x,p.z,p.y)!=='ice'
  const [slope,rawBank]=attitude(p,dx,dz,banked)
  const path=v.airborne?T.MathUtils.clamp(v.vy*Math.sign(v.speed)/Math.max(12,Math.abs(v.speed)),-.24,.24):slope
  // Level the axles with the landing surface before the nose digs in.
  const clearance=v.airborne&&v.vy<0?p.y-groundHeight(p.x,p.z,p.y):2
  const pitch=T.MathUtils.lerp(slope,T.MathUtils.damp(car.rotation.x,path,banked?10:13,dt),T.MathUtils.smoothstep(clearance,0,2))
  const bank=v.airborne?0:rawBank
  car.position.copy(p);car.position.y+=.028
  car.scale.y=1-v.dip*(v.bus?.25:.6)
  if(flying){
    car.rotation.set(0,-angle,0)
    heli!.animate(v,walker.active?0:dt)
  }else{
    const roll=bank-v.steer*Math.min(.047,Math.abs(v.speed)*.003)
    car.rotation.set(pitch,-angle,T.MathUtils.damp(car.rotation.z,roll,banked?10:14,dt),'YXZ')
    if(!v.sled)wheels[0].rotation.y=wheels[1].rotation.y=-v.steer*.38
  }
  const braking=!flying&&!walker.active&&(brake||slide)
  brakes.color.set(braking?'#ff6655':'#ff0625')
  // Pitch about the rear axle, preserving its position on the road.
  const lift=T.MathUtils.smoothstep(v.lift,0,1)
  if(v.bus)bus.wheelie(lift)
  else if(v.sled)sled!.animate(v,travelled,braking,!walker.active&&!tuning&&view!==2)
  else if(!flying){
    const axle=wheels[2].position
    const body=ride.group
    body.rotation.x=lift*(v.cycling?.83:.215)
    body.position.copy(axle).applyQuaternion(body.quaternion).negate().add(axle)
  }
  if(trike)trike.bulb.scale.y=T.MathUtils.damp(trike.bulb.scale.y,!walker.active&&keys.has('KeyH')?.024:.049,24,dt)
  if(v.cycling&&trike){
    trike.cat.rotation.set(-.35*lift,.34*Math.sin(performance.now()*.0016),-.16*v.steer)
  }
  person.update(walker,dt)
  const cameraY=camera.position.y
  if(walker.active&&!tuning){
    updateFootCamera(walker,camera,dt)
    camera.clearViewOffset()
  }else if(flying){
    heli!.camera(camera,v,orbit,view,tuning)
  }else if(v.sled){
    sled!.camera(camera,v,orbit,view,tuning,pitch)
  }else{
    const swing=1-T.MathUtils.smoothstep(Math.abs(v.slip),.04,.46)
    const follow=angle+orbit+(view===2?0:lift*swing*(v.cycling?.41:v.bus?-.74:.66)-v.slip*.85)
    const hood=!tuning&&view===2
    const back=v.bus?(hood?-6.24:(tuning?15:view?20:14+lift*3.5)+Math.max(0,1-camera.aspect)*10):v.cycling?(hood?-.27:tuning?3.2:view?6:4.45):hood?-1.35:(tuning?6.7:view?10:6.85)+Math.max(0,1-camera.aspect)*4.5
    const height=v.bus?(hood?2.54+lift*6:tuning?3.5:view?8:4.85+lift*1.6):v.cycling?(hood?1.64+lift*.28:tuning?1.22:view?3.1:1.98):hood?1.39+lift*.54:tuning?1.62:view?4.6:2.48
    camera.position.set(p.x-Math.sin(follow)*back,p.y+height-pitch*back*.5,p.z+Math.cos(follow)*back)
    const look=tuning?0:v.bus&&hood?17:5.5
    const aim=v.bus?(hood?1.7+lift*7:1.75+lift*2.35):tuning?.78:hood?1.08+lift*1.35:v.cycling?.94+lift*.24:1.28
    camera.lookAt(p.x+Math.sin(follow)*look,p.y+aim+pitch*look*.5,p.z-Math.cos(follow)*look)
  }
  if(!walker.active&&!flying&&!tuning){
    const y=camera.position.y
    camera.position.y=T.MathUtils.damp(T.MathUtils.clamp(cameraY,y-.5,y+.5),y,18,dt)
  }
  if(!walker.active||tuning){
    camera.fov=(tuning?48:54)+Math.abs(v.speed)*.18
    if(tuning)camera.setViewOffset(innerWidth,innerHeight,innerWidth<551?0:-innerWidth*.15,innerWidth<551?innerHeight*.15:0,innerWidth,innerHeight)
    else camera.clearViewOffset()
  }
  if(v.sled&&!tuning){
    const volume=(walker.active?.34:1)*Math.min(1,4.7/camera.position.distanceTo(p))
    const throttle=!walker.active&&!slide&&(brake?v.speed<0:gas)
    audio?.update({rpm:walker.active?.15:sled!.rpm,speed:v.speed,throttle,slide,slip:v.slip,gear:1,muted,vehicle:rideName,surface:cover(p.x,p.z,p.y),winter,weather:worldWeather(),sled:{soft:sled!.soft,volume}})
  }
  const focus=walker.active?walker.pos:p
  softbox.position.copy(camera.position);softbox.position.y+=2
  softbox.intensity=tuning?135:42
  sky.sun.target.position.copy(focus)
  sky.sun.position.copy(focus).add(sky.offset)
  sky.update(camera,dt);light.update(braking,v.airborne,v.sled,!flying&&!walker.active&&!tuning&&!v.sled&&!v.cycling&&(slide||Math.abs(v.slip)>.24)&&Math.abs(v.speed)>6,dt,wheels[2]?.position??p,focus)
  drivers.draw(v,camera,focus)
  tracks.update(v,wheels,walker,v.sled?rideName as 'skidoo'|'lynx':undefined)
  snowfx.update(v,wheels,dt,braking,gas,flying||tuning||walker.active,driving.bankClip.left,driving.bankClip.right,v.sled?rideName as 'skidoo'|'lynx':undefined)
  syncLamps()
  renderer.render(scene,camera)
}
// Precompile one representative per unique material/instancing/shadow layout so every pipeline is ready without walking all 1,800 meshes.
// Hidden meshes (the other rides, the walker) are shown for the warm-up too; otherwise their first appearance compiles for seconds.
const culled:T.Object3D[]=[],seen=new Set<string>(),hidden:T.Object3D[]=[]
scene.traverse(o=>{if(!o.visible&&!(o instanceof T.Light)){hidden.push(o);o.visible=true}})
scene.traverseVisible(o=>{
  const m=(o as T.Mesh).material as T.Material|undefined
  if(!m||!o.frustumCulled)return
  const key=`${m.id}:${+('isInstancedMesh' in o)}:${+o.receiveShadow}`
  if(seen.has(key))return
  seen.add(key);o.frustumCulled=false;culled.push(o)
})
await renderer.compileAsync(scene,camera)
for(const o of culled)o.frustumCulled=true
for(const o of hidden)o.visible=false
let last=performance.now()
function frame(now:number){
  const dt=Math.max(0,Math.min(.1,(now-last)/1000));last=now
  if(!dialog.open)render(dt)
  requestAnimationFrame(frame)
}
frame(last)
finish()
