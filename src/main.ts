import {latest} from './page/changelog.js'
import {fail,finish,loaded,onLeave,picked,reached,rest,trouble,within} from './loading.js'
import {breathe} from './page/pace.js'
import {apply,decimal,lang,put,setLang,t,type Key} from './page/i18n.js'
// Start model downloads before synchronous map setup runs, overlapping network I/O with CPU init.
import {animalPart,loadCar,models} from './render/models.js'
import {region,obstacle,world as everywhere,blocked,inside,cover,groundHeight,onRiver,onStream,footing,onDeck,onVerge,waterAt} from './map/surfaces.js'
import {onIceTrack} from './map/iceTrack.js'
import {SEASONS,season,setSeason as turnTo,setThick,snow,thick,winter,type Season} from './weather/season.js'
import {burning,cycle,cycling,daylight,fadeAll,night,setTime,time,times} from './weather/daytime.js'
import {cut,filming,roll} from './weather/timelapse.js'
import * as T from 'three/webgpu'
import {getVolume,setVolume} from './sound/volume.js'
import {brakes,createCar,createTrike,GOLD} from './rides/car.js'
import {createArrival,reach} from './ui/arrival.js'
import {createLand,drawClosed} from './ui/land.js'
import {lay,takeOff,type Area} from './ui/startMap.js'
import {bays,graves,guardRails,mailboxes,power,lynx,streetLamps,tractor,trees,vehicles,yardProps} from './town/placement.js'
import {parked,reachable,type Parked} from './rides/parked.js'
import {createParkedCar} from './rides/parkedCar.js'
import {addNature} from './nature/nature.js'
import {addPlants} from './nature/plants.js'
import {ditch,overRails} from './map/ditches.js'
import type {Wheels} from './sound/tyres.js'
import {ground,landCover,bounds} from './render/stage.js'
import {streets} from './map/streets.js'
import {sideRoads} from './map/sideroads.js'
import {coach,playableBus} from './rides/bus.js'
import type {createSamples} from './sound/samples.js'
import type {createRadio} from './sound/radio.js'
import type {createPhoto} from './ui/photo.js'
import {large,phone,release,unit} from './page/phone.js'
import {deaths,survived} from './page/guard.js'
import {createMode} from './page/mode.js'
import {createThumbs} from './ui/thumbs.js'
import {createGamepad} from './ui/gamepad.js'
import * as ui from './ui/ui.js'
import {automatic,connect,graphics,look,sight,toward} from './render/graphics.js'
import {focusOn} from './render/focus.js'
import {createPicture} from './render/picture.js'
import {createRearMirror} from './render/rearMirror.js'
import {tendPipelines} from './render/pipelines.js'
import {quicken} from './render/draws.js'
import {gather} from './render/queue.js'
import {createGraphicsScreen} from './ui/graphicsScreen.js'
import {nearby} from './render/nearby.js'
import {fell,fellHeight,fellNames,fellReady,fellSlope,fellStart,fellPacked,fellRoad,fellSnow,loadFell,onFell,upland} from './fell/fell.js'
import type {FellLand} from './fell/fellLand.js'
import type {CarName,GarageName,Input,Ride,RideName} from './rides/rides.js'
import {afloat} from './rides/skimming.js'
import {settle} from './rides/sledBody.js'
import {lift as regain,poise} from './rides/sledding.js'
import {wrapAngle} from './missions/ghost.js'
import {astern,lensOf,viewOf,type Frame,type RideModel} from './rides/rideModel.js'
import type {SledName} from './rides/skidoo.js'
import {traffic} from './traffic/traffic.js'
import {addPeople} from './people/peopleModel.js'
import {trials} from './missions/trials.js'
import {climbs} from './missions/climb.js'
import {createRunPanel} from './ui/runPanel.js'
import {errandRuns} from './missions/errandHud.js'
import {errandProps} from './missions/errandProps.js'
import {createRoof,tops,type Top} from './rides/roof.js'
import {hay,roped} from './missions/rope.js'
import {errands} from './missions/errandPlaces.js'
import type {ErrandId} from './missions/errands.js'
import {watch,win} from './missions/achievements.js'
import {listAchievements,showGoal} from './ui/achievementList.js'
import {leaderboards} from './ui/leaderboards.js'
import {scoring} from './missions/results.js'
import {transfers} from './page/transfer.js'
import {twelvePack} from './missions/mayrakoira.js'
import {stepTrains} from './traffic/train.js'
import {trainSound} from './sound/trainSound.js'
import {createPolice} from './traffic/police.js'
import {policeModel,siren} from './traffic/policeModel.js'
import {drifting} from './ui/driftHud.js'
import {scenery} from './town/scenery.js'
import {addYards} from './town/yards.js'
import {addPistes,skiPath,sledPath} from './map/pistes.js'
import {addSigns} from './town/signs.js'
import {addGraves} from './town/graves.js'
import {addKuksa} from './town/kuksa.js'
import {addSpeedCameras,speedCameras} from './traffic/speedCameras.js'
import {createSpeedPicture} from './traffic/speedPicture.js'
import {createAlbum} from './ui/album.js'
import {addPalju,paljuFlue,paljuSled} from './town/palju.js'
import {bath} from './secrets/bath.js'
import {shotgun,type Driver} from './online/shotgun.js'
import {addEggs} from './secrets/eggs.js'
import {addLaavut} from './secrets/campfires.js'
import {camps} from './secrets/laavut.js'
import {ear,hush} from './sound/eggSounds.js'
import {createWeatherSound} from './sound/weatherSound.js'
import {drop} from './secrets/santa.js'
import {createPotkuri} from './rides/potkuri.js'
import {createTractor,parkTractor} from './rides/tractor.js'
import {astray,hook,offered,sendHome,towed,towing,unhook,wheelsOf} from './rides/trailers.js'
import {createTrailers} from './rides/trailerModel.js'
import {CAMPERS,campersFound,find,GNOMES,gnomesFound,has,onFind,whenFound,type Opener} from './secrets/secrets.js'
import {lock,ownRide,shut,startOver} from './rides/garage.js'
import {change,keep,kept,mode as playing,whenPicked} from './page/saves.js'
import {abduction} from './secrets/ufo.js'
import {chimneys} from './town/buildings.js'
import {addAnimals} from './people/animalModel.js'
import {addSmoke} from './town/nightlife.js'
import {buildingLights,lighting,shine} from './render/lights.js'
import {Lamplight} from './render/lamplight.js'
import {atmosphere,pickWeather,pickedWeather,setWeather,weatherKinds,windSpeed} from './weather/atmosphere.js'
import {createLightning} from './weather/lightning.js'
import {createWhirl} from './nature/whirl.js'
import {createWindborne} from './weather/windborne.js'
import {indoors,rain,strikes,wet,wind} from './weather/weather.js'
import {trails} from './snow/trails.js'
import {free,stuck} from './rides/stuck.js'
import {addSnow} from './snow/snowfield.js'
import {OVER} from '../server/protocol.js'
import {crust,fallen,firmAt,lands,snowTop,thaw} from './snow/snowpack.js'
import {addMist} from './weather/mist.js'
import {mirrors} from './weather/wetness.js'
import {createMirror,flat} from './render/mirror.js'
import {addQuarry,byPond} from './map/quarryModel.js'
import {WATERLINE} from './map/quarry.js'
import {WATER_Y} from './map/pier.js'
import {createSnowFx} from './snow/snowfx.js'
import {createRain} from './weather/rain.js'
import {createSpray} from './rides/spray.js'
import {makeRoom} from './online/spots.js'
import * as driving from './rides/driving.js'
import type {Vehicle} from './rides/driving.js'
import {body as felt} from './rides/pro.js'
import {turnTuner} from './ui/tuning.js'
import {createPerson} from './people/personModel.js'
import {canExitCar,carOffset,createWalker,enterCar,exitCar,stepWalk,updateFootCamera} from './people/walking.js'
let {vehicle:v,coast,rides,network,mainRoad,lanes,paths,place,mount,drive,nearest,pull,clearing}=driving
import {altitude} from './map/elevation.js'
import {bridgeHeight,deckHeight} from './map/bridge.js'
const grade=(x:number,z:number,y:number)=>{
  if(cover(x,z,y)==='ice')return firmAt(x,z,y)
  const bridge=bridgeHeight(x,z,y)
  if(bridge!==undefined)return bridge
  return altitude(x,z)-.686
}
function attitude(p:T.Vector3,dx:number,dz:number){
  return [
    (grade(p.x+dx*2,p.z+dz*2,p.y)-grade(p.x-dx*2,p.z-dz*2,p.y))*.25,
    (grade(p.x-dz,p.z+dx,p.y)-grade(p.x+dz,p.z-dx,p.y))*.5,
  ] as const
}
import town from './map/town.js'

const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
// Wires a menu setting: a switch, or a choice of two where `on` means the first option. `set` runs when the player changes it.
function setting(id:string,on:boolean,set:(on:boolean)=>void){
  const [first,second]=el(id).querySelectorAll('input')
  if(second)second.checked=!on
  first.checked=on
  el(id).onchange=()=>set(first.checked)
}
// iOS Safari ignores user-scalable=no and still triggers pinch and double-tap zoom on rapid taps.
const block=(e:Event)=>e.preventDefault()
for(const ev of ['gesturestart','gesturechange','dblclick'])document.addEventListener(ev,block,{passive:false})
document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false})
const coarse=matchMedia('(pointer:coarse)').matches
if(coarse)document.addEventListener('contextmenu',block)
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
  const tappable='button,label',btn=(e.target as Element|null)?.closest<HTMLElement>(tappable)
  if(btn&&t&&Math.hypot(t.clientX-tapX,t.clientY-tapY)<12&&document.elementFromPoint(t.clientX,t.clientY)?.closest(tappable)===btn)btn.click()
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
  // A full-screen page may ask for keys that the browser takes otherwise: Ctrl+W, the clutch and the gas, closes the tab,
  // and Escape, the menu, ends the full screen. Holding Escape still does.
  if(isFullscreen())(navigator as {keyboard?:{lock?(keys:string[]):Promise<void>}}).keyboard?.lock?.(['KeyW','Escape']).catch(()=>{})
  const hide=!isFullscreen()&&(!touch&&!canFullscreen||isStandalone())
  fsBtn.hidden=hide
  fsBtn.setAttribute('aria-pressed',String(isFullscreen()))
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
const photo=new Image(),landPhoto=new Image(),stripPhoto=new Image(),logo=new Image(),signArt=new Image(),plantArt=new Image()
logo.src='./salmela.webp'
signArt.src='./signs.webp'
plantArt.src='./plants.webp'
photo.src=large('paakontie.avif')
landPhoto.src=large('maa.avif')
stripPhoto.src=large('strips.avif')
// Reversed depth keeps far windows from flickering through the walls a few centimetres behind them.
const renderer=new T.WebGPURenderer({canvas:world,antialias:true,alpha:false,reversedDepthBuffer:true})
renderer.lighting=new Lamplight()
const initRenderer=renderer.init()
await Promise.all([photo.decode(),landPhoto.decode(),stripPhoto.decode(),logo.decode(),signArt.decode(),plantArt.decode(),document.fonts.load('800 14px Barlow'),document.fonts.load('800 14px Nunito'),document.fonts.load('14px Liikenne'),initRenderer])
// A graphics card that is lost takes the picture with it, while the game loads or later.
const lose=renderer.onDeviceLost,complain=renderer.onError
renderer.onDeviceLost=info=>{lose.call(renderer,info);fail(`${info.api} device lost: ${info.message}`)}
renderer.onError=info=>{complain.call(renderer,info);const {type,message}=info as unknown as {type:string,message:string};trouble(`${type}: ${message}`.slice(0,160))}
const pipelines=tendPipelines(renderer)
gather(renderer)
quicken(renderer)
await loaded('planting')
// Without shadows there is a quarter less to compile. So a phone has them only if they are on as it loads, and nobody after a loading that died.
renderer.shadowMap.enabled=phone?graphics.shadows==='on':!deaths
renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.08,sight())
onLeave(()=>{
  scene.traverse(o=>{if(o instanceof T.Mesh)for(const a of [o instanceof T.InstancedMesh?o.instanceMatrix:undefined,o.geometry.index,...Object.values(o.geometry.attributes)] as (T.BufferAttribute|undefined)[])if(a?.array)release(a.array)})
  for(const canvas of document.querySelectorAll('canvas'))if(canvas!==world)canvas.width=canvas.height=0
})
function resize(){
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight,false)
}
resize()
window.addEventListener('resize',resize)
// Towards the sun or the moon.
const sunward=new T.Vector3(0,1,0)
const [sky,floor,woods]=await Promise.all([atmosphere(scene,renderer),ground(scene,photo,landPhoto,stripPhoto),addNature(renderer,scene,trees,landCover(landPhoto),sunward)])
// What casts the trees' shadows is drawn for the sun only.
sky.sun.shadow.camera.layers.enable(1)
const moveMist=addMist(scene,trees)
await loaded('paving')
const paving=sideRoads(scene,floor)
await loaded('placing')
const lamps=await streets(scene,models,{streetLamps,guardRails,power,mailboxes},floor.asphalt,floor.lawn,paving[0])
await breathe()
scenery(scene,models,bays)
await breathe()
addYards(scene,models,yardProps)
const groomed=addPistes(scene)
await breathe()
addSigns(scene,signArt)
await breathe()
const deepSnow=addSnow(scene,floor)
await breathe()
const plants=addPlants(scene,trees,plantArt,floor.under,deepSnow.whole)
// Nobody asks for them after this, and there are 200 000.
trees.length=0
await breathe()
addKuksa(scene,floor.maps.grass_ground)
addQuarry(scene)
await breathe()
addPalju(scene,models)
await breathe()
addLaavut(scene,models)
await breathe()
addGraves(scene,graves)
await breathe()
parkTractor(scene,models)
addSmoke(scene,[...chimneys,paljuFlue])
await breathe()
// Freeze static world matrices once so the renderer skips traversing them each frame.
scene.updateMatrixWorld(true)
scene.traverse(o=>{if(o!==scene&&o!==sky.sun&&o!==sky.sun.target)o.matrixAutoUpdate=false})
await breathe()
// The far corners of a wide view lie well past camera.far.
const attachNear=nearby(scene,()=>1.7*sight(),a=>(renderer.backend as typeof renderer.backend&{has(of:T.BufferAttribute):boolean}).has(a))
const arrival=createArrival(el('space'),streetLamps.map(lamp=>lamp.foot))
// Draws the trains, once they are loaded.
let drawTrains=()=>{}
const trains=import('./traffic/trainModel.js').then(m=>m.addTrains(scene,camera))
// The mirror lies in the river for whoever stands above it or looks out over it, and else in the road ahead.
const slope=new T.Vector3(0,1,0),ahead=new T.Vector3()
let mirrorY=Infinity
for(const m of [floor.lawn,floor.land,deepSnow.material])flat.add(m)
plants.group.traverse(o=>{if(o instanceof T.Mesh)flat.add(o.material)})
const reflections=createMirror(renderer,scene,camera,sky.sun,(at,up)=>{
  const {x,y,z}=walker.active?walker.pos:v.pos
  camera.getWorldDirection(ahead).setY(0).normalize()
  const eye=camera.position,bridge=deckHeight(x,z,y)!==undefined
  const river=[0,8,18,30].some(d=>onRiver(eye.x+ahead.x*d,eye.z+ahead.z*d))&&(bridge||cover(eye.x,eye.z)!=='road'),pond=byPond(eye.x,eye.z)
  const near=groundHeight(x,z,y),far=groundHeight(x+ahead.x*22,z+ahead.z*22,y),level=river?27.04:pond?WATERLINE:near+.02
  const steep=river||pond||Math.abs(far-near)>2.5?0:(far-near)/22,jump=Math.abs(level-mirrorY)>1.5
  mirrorY=jump?level:mirrorY+(level-mirrorY)*.35
  up.copy(slope.lerp(new T.Vector3(-ahead.x*steep,1,-ahead.z*steep).normalize(),jump?1:.08).normalize())
  at.set(x,mirrorY,z)
  return river||pond
},()=>byPond(camera.position.x,camera.position.z))
// How far one sees on the fell, in metres.
const HORIZON=45000
const picture=createPicture(renderer,scene,camera,reflections)
/** How much room someone on foot takes, for the focus. */
const WALKER={w:.4,nose:.4,tail:.4,tall:1.9}
// The fell, the second place one can go to. Its land, its woods and its buildings are built when one first goes there.
let fellLand:FellLand|undefined,fellOpens:Promise<void>|undefined,fellMap:Partial<Record<'contours'|'tracks',Path2D>>={}
// Stamps the trunks and stones round a place on the fell, which must be there before its snow is laid.
let wooded=(_x:number,_z:number)=>{}
const fellLife:((dt:number,eye:T.Vector3)=>void)[]=[]
/** Lines for a map, from the coordinates of their points with a pair of NaN after each line. */
function drawn(points:ArrayLike<number>){
  let path='',pen='M'
  for(let i=0;i<points.length;i+=2)if(isNaN(points[i]))pen='M';else{path+=pen+points[i].toFixed(1)+' '+points[i+1].toFixed(1);pen='L'}
  return new Path2D(path)
}
const uplands=new T.Group()
uplands.visible=false
scene.add(uplands)
async function buildFell(warm:boolean){
  const [land,{addFellLand},places]=await Promise.all([loadFell(),import('./fell/fellLand.js'),import('./fell/fellPlaces.js')])
  const built=addFellLand(uplands,land,deepSnow),{fellTracks}=places
  fellMap={...fellMap,contours:drawn(land.contours),tracks:drawn(fellTracks.flatMap(([,line])=>[...line.flat(),NaN,NaN]))}
  if(warm)redraw()
  for(const solid of places.fellSolids(fellHeight))obstacle(...solid)
  const {addFellNature,driftAt}=await import('./fell/fellNature.js')
  const nature=await addFellNature(uplands,models,{height:fellHeight,snow:fellSnow,free:places.fellFree(fellPacked,fellRoad)})
  lands.push((x,z)=>onFell(x,z)?fellSnow(x,z)+driftAt(x,z):undefined);thaw()
  wooded=(x,z)=>{for(const solid of nature.solids(x,z))obstacle(...solid)}
  wooded(v.pos.x,v.pos.z)
  fellLife.push(dt=>{wooded(v.pos.x,v.pos.z);nature.update(dt,camera,v)})
  // What lives there: each is told the time that has passed and where the camera is, while one is there.
  fellLife.push(places.addFellPlaces(uplands,await places.loadFellPlaces(),fellHeight,fellSnow))
  // The shaders are made before anyone gets there, or the first picture would stop the game.
  // Then all of it is drawn once, small and unseen, which sends it to the GPU while the map is still open.
  if(warm){
    const alone=()=>{
      const back:(()=>void)[]=[]
      // What has lights stays, since the shaders depend on them.
      for(const o of scene.children)if(o!==uplands&&o!==deepSnow.group&&o.visible&&!lit(o)){o.visible=false;back.push(()=>o.visible=true)}
      deepSnow.dress(built.snow);back.push(()=>deepSnow.dress(deepSnow.material))
      for(const kept of [uplands,deepSnow.group])kept.traverse(o=>{const {visible,frustumCulled}=o;o.visible=true;o.frustumCulled=false;back.push(()=>Object.assign(o,{visible,frustumCulled}))})
      return ()=>back.forEach(put=>put())
    }
    const lit=(o:T.Object3D)=>{let has=false;o.traverse(l=>has||=l instanceof T.Light);return has}
    const eye=new T.PerspectiveCamera(54,16/9,.1,HORIZON);eye.position.set(7090,-60,21010);eye.lookAt(7050,-150,20840)
    nature.update(0,eye)
    let putBack=alone();const compiled=picture.compile();putBack();await compiled
    putBack=alone();built.update(eye);picture.beside(eye,64,36);putBack()
  }
  fellLand=built
}
const openFell=(warm=true)=>fellOpens??=buildFell(warm).catch(error=>{fellOpens=undefined;throw error})
// Without a dive a phone gets the land of a new place little by little too: `settling` until it is there.
let seen=sight(),settling=phone
function draw(){
  const high=onFell(v.pos.x,v.pos.z)&&!!fellLand,far=high?HORIZON:seen=toward(seen,sight(),arrival.on?1000:1)
  uplands.visible=high;deepSnow.dress(high?fellLand!.snow:deepSnow.material)
  if(high)fellLand!.update(camera)
  if(!arrival.on&&camera.far!==far){camera.far=far;camera.updateProjectionMatrix()}
  // During the fall the surroundings of the vehicle load a little every frame, while the pictures cover them.
  const eye=arrival.on||settling?walker.active?walker.pos:v.pos:camera.position,pace=arrival.held||settling?8:arrival.on?1:Infinity
  camera.getWorldDirection(ahead).setY(0).normalize()
  // Low draws none of the finest square.
  const covered=deepSnow.update(eye,ahead,pace,graphics.plants==='off'?1:0),settled=[attachNear(eye,pace),covered,woods.update(eye,camera,pace)].every(Boolean)
  if(!high){plants.sowNear(eye,pace);drawTrains()}
  if(look.focus)focusOn(camera,walker.active&&mode.open!=='garage'?{pos:walker.pos,angle:walker.facing,box:shotgun.driver?.ride?.box??WALKER}:{pos:v.pos,angle:v.angle,box:v.ride.box},mode.open==='garage'||mode.open==='photo'?mode.open:'road',arrival.landed)
  picture.draw(arrival.landed)
  if(settled)settling=false
  return settled
}
await loaded('adding')
const coaches=[coach(logo,false),coach(logo,true)]
const drivers=traffic(scene,coaches)
const herd=addAnimals(scene,{reindeer:animalPart('reindeer'),moose:animalPart('moose')}),townspeople=addPeople(scene,models['kick-sled'])
// The police, who drive among the traffic.
const police=createPolice(v),drawPolice=await policeModel(scene,police.all,drivers.addBeam),hearPolice=siren()
const eggs=addEggs(scene,models,move)
// The trials' gates and ghost and the speed cameras' flash come after this: they stay lit by day.
fadeAll(scene,burning())
const flashSpeeders=addSpeedCameras(scene,models),hearTrains=trainSound()
const panel=createRunPanel(),hillClimb=climbs(scene,panel,{
  async reach(hill){
    await openFell()
    if(!winter)toWinter()
    if(!v.ride.sled){await ensureRide(garageRides.skidoo);lend('skidoo')}
    const [x,z]=hill.foot
    cut();wooded(x,z)
  },
  giveBack,pose,warmUp,
}),trial=trials(scene,panel,{
  climb:hillClimb,
  begin(x,z,reverse){unhook();move(x,z,reverse)},
  pose,toWinter,
  fetch:name=>ensureRide(garageRides[name]),
  lend,giveBack,
  handled:name=>handled(rides[name]),named:name=>rideName(name),
  look(way){
    const up=upland(way[0][1])
    // The fell is there in winter only.
    if(up&&!winter)return
    if(up!==high)if(up)turnMap(true);else leaveFell()
    const [xs,zs]=[0,1].map(i=>way.map(p=>p[i])),[x,u,z,w]=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)]
    // As wide as what the cards leave free of the map asks for.
    const {x:a,y:b}=middle,wide=(u-x)/(a===.5&&b!==.5?.84:.44),tall=(w-z)/(1.7*Math.min(b,1-b))
    showRound((x+u)/2,(z+w)/2,Math.max(wide,tall*atlas.width/atlas.height))
  },
}),scoreDrift=drifting()
const car=new T.Group()
const bus=playableBus(coaches,brakes,(await loadCar('bus-cab')).clone() as T.Group)
// The rides in the garage. One left standing in the town comes back when the garage gives another.
const garageRides=Object.fromEntries((Object.keys(rides) as RideName[]).filter(name=>document.getElementById(name)).map(name=>[name,name==='tractor'?tractor:name==='lynx'?lynx:parked(name)])) as Record<GarageName,Parked>
const garageNames=Object.keys(garageRides) as GarageName[],owned=(name:RideName):name is GarageName=>name in garageRides
const everything=[...new Set([...vehicles,...Object.values(garageRides)])]
// Vehicles left about, which traffic waits behind.
const strays=()=>everything.filter(p=>p.standing&&!p.home)
// What the player has now, on board or as the one last left. Models are built on first use.
let current=garageRides.bus,model:RideModel=current.model=bus
let repaint:(()=>void)|undefined,paintColor='#4a4e53',pendingRide:GarageName='felicia'
function setPaint(color:string){
  paintColor=color;ui.showPaint(color)
  for(const {model} of Object.values(garageRides))model?.setPaint?.(color)
}
car.add(bus.group)
scene.add(car)
const walker=createWalker(),person=createPerson(),tracks=trails(scene),snowfx=createSnowFx(scene),spray=createSpray(scene),lightning=createLightning(scene,renderer),carried=createWindborne(scene,chimneys),whirl=createWhirl(scene)
scene.add(person.group)
const light=lighting(scene,car,lamps,[floor.asphalt,floor.lawn,floor.land,...paving])
const drawTrailers=createTrailers(scene,models,car,light.red),roof=createRoof(scene)
const mirror=mirrors([floor.asphalt,...paving.slice(0,2)],lamps,buildingLights)
// three.js keys every shader on the exact set of lights, so letting each ride's own lamps appear and
// disappear recompiled every material in town on a ride switch (seconds). The ride lamps stay hidden as
// templates; this fixed pool copies the active ride's lamps every frame.
const pool={spots:[new T.SpotLight(),new T.SpotLight()],points:[new T.PointLight()]}
for(const l of pool.spots)scene.add(l,l.target)
scene.add(...pool.points)
const fallRain=createRain(scene,lamps,pool.points)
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
fadeAll(bus.group)
async function buildCar(name:'r32'|'w124'|'felicia'){
  const built=createCar(name,(await loadCar(name)).clone() as T.Group)
  light.rig(name,built.group)
  return built
}
async function buildSled(name:SledName,paint?:number){
  const [{createSled},group]=await Promise.all([import('./rides/skidoo.js'),loadCar(name)])
  return createSled(name,group.clone() as T.Group,brakes,paint)
}
async function buildParked(name:CarName,paint:number){
  const built=createParkedCar(name,(await loadCar(name)).clone() as T.Group,paint,brakes,(await loadCar('cabin')).clone() as T.Group)
  light.rig(name,built.group)
  return built
}
const builders:Record<GarageName,()=>Promise<RideModel>>={
  coupe:()=>buildCar('r32'),
  w124:()=>buildCar('w124'),
  felicia:()=>buildCar('felicia'),
  trike:async()=>createTrike(),
  bus:async()=>bus,
  heli:async()=>(await import('./rides/heli.js')).createHeli(),
  skidoo:()=>buildSled('skidoo'),
  lynx:()=>buildSled('lynx'),
  potkuri:async()=>createPotkuri(models),
  tractor:async()=>createTractor((await loadCar('tractor')).clone() as T.Group,brakes),
  worksled:()=>buildSled('parked-snowmobile',paljuSled.paint),
}
const rideLoads=new Map<Parked,Promise<void>>(),compiled=new Set<RideName>()
// Objects of the same kind share their pipelines.
const kindOf=(o:T.Object3D,m:T.Material)=>[m.id,+('isInstancedMesh' in o),+o.receiveShadow,+o.castShadow,...Object.entries((o as T.Mesh).geometry.attributes).map(([name,{itemSize}])=>name+itemSize)].join(':')
type Making={createRenderPipeline(object:{scene:T.Object3D},made:Promise<void>[]|null):void}
const backend=renderer.backend as typeof renderer.backend&Making,makeNow=backend.createRenderPipeline.bind(backend)
// The shadows' pipelines are only made by drawing them, one after the other. Told to collect promises, three.js makes them side by side
// and leaves out what isn't ready.
async function drawAhead(progress?:(share:number)=>void){
  const made:Promise<void>[]=[],make=backend.createRenderPipeline
  backend.createRenderPipeline=o=>makeNow(o,made)
  // At night the shadows would be left out.
  sky.sun.shadow.needsUpdate=true
  picture.draw()
  backend.createRenderPipeline=make
  let n=0
  await Promise.all(made.map(each=>each.then(()=>progress?.(++n/made.length))))
}
// Makes the pipelines of a hidden model while the game goes on. It is shown, far underground, only while the renderer looks for what to make:
// an ordinary frame that found it there would make them all at once.
async function warmUp(group:T.Object3D){
  const show=()=>{
    const {position:{y}}=group,culled:T.Object3D[]=[],shown:T.Object3D[]=[],seen=new Set<string>()
    group.position.y=-1000;group.visible=true
    group.traverse(o=>{
      if(o instanceof T.Light)return
      if(!o.visible){shown.push(o);o.visible=true}
      const m=(o as T.Mesh).material as T.Material|undefined
      if(!m||!o.frustumCulled)return
      const key=kindOf(o,m)
      if(seen.has(key))return
      seen.add(key);o.frustumCulled=false;culled.push(o)
    })
    return ()=>{
      for(const o of culled)o.frustumCulled=true
      for(const o of shown)o.visible=false
      group.visible=false;group.position.y=y
    }
  }
  for(const make of [()=>picture.compile(),drawAhead]){const hide=show(),made=make();hide();await made}
}
async function buildRide(p:Parked,warm:boolean){
  const {name,spot}=p,created=await (owned(name)?builders[name]():name==='parked-snowmobile'?buildSled(name,spot!.paint):buildParked(name,spot!.paint))
  registerLamps(created.group)
  fadeAll(created.group)
  created.group.visible=false
  car.add(created.group)
  if(warm&&!compiled.has(name))await warmUp(created.group)
  compiled.add(name)
  created.setPaint?.(paintColor)
  p.model=created
}
function ensureRide(p:Parked,warm=true){
  if(p.model)return Promise.resolve()
  let load=rideLoads.get(p)
  if(!load){
    load=buildRide(p,warm)
    rideLoads.set(p,load)
    // A failed load may be retried.
    load.catch(()=>rideLoads.delete(p))
  }
  return load
}
// Until it is found, the Lynx itself stands in its yard at the end of Kivalontie. It loads when the player comes near.
const yard=new T.Group()
yard.visible=false
scene.add(yard)
whenFound('lynx',()=>{lynx.spot=undefined})
whenPicked(()=>{if(playing==='free'){lynx.spot=undefined;lynx.putBack()}})
let coming:Promise<void>|undefined
function awaitLynx(from:T.Vector3){
  const near=lynx.home&&from.distanceTo(lynx.pos)<300
  yard.visible=near
  if(!near||coming)return
  coming=ensureRide(lynx).then(async()=>{
    const {group}=lynx.model!
    // Its lamps are out, and those materials are new too.
    switchLamps(group,false)
    await warmUp(group)
    if(!lynx.home)return
    yard.position.copy(lynx.pos);yard.rotation.y=-lynx.angle
    yard.add(group);group.visible=true
    lynx.model!.animate({...v,ride:lynx.ride,pos:lynx.pos,angle:lynx.angle,speed:0,steer:0,slip:0,lift:0,lean:0,heft:0,dip:0,vy:0,sink:0,spin:0,airborne:false,loose:undefined,body:undefined},{dt:1,travelled:0,driven:0,input:coast,braking:false,honking:false,mounted:false,rider:false})
  }).catch(error=>{coming=undefined;console.error(error)})
}
// Puts a ride's model under `car`, which carries what the player has, seen or not.
function carry({model,spot}:Parked,shown:boolean){
  if(!model)return
  const {group}=model
  car.add(group)
  group.position.set(0,0,0);group.rotation.set(0,0,0);group.scale.setScalar(spot?.scale??1)
  group.visible=shown
  switchLamps(group,true)
}
// The lamps of a vehicle left behind go out. Its lit lenses and brake lights share their materials with the one that is driven.
const dull=new Map<T.Material,T.Material>()
function switchLamps(group:T.Object3D,on:boolean){
  group.traverse(o=>{
    if(o instanceof T.Sprite)o.visible=on
    if(!(o instanceof T.Mesh))return
    if(on)o.material=o.userData.lit??o.material
    else if(o.material instanceof T.MeshBasicMaterial&&!o.material.map){
      const lit=o.userData.lit=o.material
      if(!dull.has(lit))dull.set(lit,new T.MeshStandardMaterial({color:lit.color.clone().multiplyScalar(.35),roughness:.15}))
      o.material=dull.get(lit)
    }
  })
}
// Pro handling exists for the cars, the bus and the snowmobiles; the other rides always handle the easy way. The snowmobiles have a choice of their own: Easy is `loose` and Pro is `body`.
const handlingKey=({sled}:Ride)=>sled?'yoajo.sledding':'yoajo.handling',wantsPro=(ride:Ride)=>forced??localStorage.getItem(handlingKey(ride))==='pro'
// The way that a race has everybody drive, while the player is in it.
let forced:boolean|undefined
function force(pro?:boolean){if(pro!==forced){forced=pro;setHandling();updateHints()}}
// What the times and ghosts of a ride are kept under besides its name.
const handled=(ride:Ride)=>ride.sled?wantsPro(ride)?'.body':'.pro':ride.pro&&wantsPro(ride)?'.pro':''
function setHandling(){
  const {ride}=v,on=wantsPro(ride),{name}=current
  el('handling').querySelectorAll('input')[on?1:0].checked=true
  v.pro=on?ride.pro:undefined;v.loose=on?undefined:ride.loose;v.body=on?ride.body:undefined
  // Neither way of riding a sled goes on from where the other had got to.
  if(ride.sled){if(v.down)free(v);v.heft=v.nose=v.tip=0;regain();settle()}
  felt.yaw=felt.ax=felt.ay=0;felt.wheel=v.speed
  el<HTMLFieldSetElement>('handling').disabled=forced!==undefined||!ride.pro&&!ride.body
  trial.ride(name+handled(ride),()=>rideName(name)+(v.pro||v.body?' '+t('pro'):''),model.group)
}
const rideName=(name:RideName)=>owned(name)?el(name).textContent!:t(name)
setting('handling',true,easy=>{localStorage.setItem(handlingKey(v.ride),easy?'easy':'pro');setHandling();updateHints()})
// Gives the player a ride whose model is built, where the last one is.
// One that is `lent`, or locked, does not become the player's own.
function applyRide(next:Parked,lent=false){
  audio?.silence()
  const landing=v.ride.flies&&!next.ride.flies,{name}=next,own=owned(name)&&!lent&&!lock(name)
  unhook()
  next.take()
  model.repair?.()
  mount(next.ride)
  current=next;model=next.model!
  carry(next,true)
  for(const id of garageNames)el(id).setAttribute('aria-pressed',String(own&&id===name))
  ui.showRide(name,rideName(name))
  const {options,wide,nos}=v.ride
  if(options.includes('paint'))repaint?.()
  el('nos').toggleAttribute('hidden',!nos)
  el('paint').hidden=!options.includes('paint')
  el('livery').hidden=!options.includes('livery')
  crown()
  drivers.reset()
  setHandling()
  if(own)keep('ride',name)
  const {x,y,z}=v.pos
  if(v.road&&(landing||v.airborne||!next.ride.flies&&waterAt(x,z,y)!==undefined||wide&&(v.road.distance<1||blocked(v.pos.x,v.pos.z,v.angle,v))||!suits(next.ride,v.pos.x,v.pos.z))){
    lastMap=-1
    recover()
  }
  updateHints()
}
// On the fell only what runs on snow or flies leaves the ploughed ground.
const suits=(ride:Ride,x:number,z:number)=>!onFell(x,z)||!!ride.skis||!!ride.flies||cover(x,z)==='road'
// Puts the vehicle back on the road, or on the fell, whose road may be far away, on the nearest gentle ground if it can go on from there.
function recover(){
  const {x,z}=v.pos,reverse=Math.cos(v.angle-v.road!.street.angle)<0
  if(!onFell(x,z)||!v.ride.skis&&!v.ride.flies){place(x,z,reverse);return}
  let to={x,z},angle=v.angle
  for(let n=0;n<9000;n++){
    const r=Math.sqrt(n)*4,a=n*2.4,u=x+r*Math.cos(a),w=z+r*Math.sin(a)
    if(inside(u,w,40)&&fellSlope(u,w)<.35&&!blocked(u,w,angle,v)){to={x:u,z:w};break}
  }
  place(x,z,reverse)
  v.pos.set(to.x,snowTop(to.x,to.z),to.z);v.angle=angle;v.road=nearest(to.x,to.z)
}
// A ride takes the place of what the player has, and of any other left about. One that is `lent` is neither saved nor marked as theirs.
// Its model must be there: `ensureRide` first.
function hand(next:Parked,lent=false){
  for(const p of [current,...Object.values(garageRides)])if(p!==next&&!(p===lynx&&p.home)){p.putBack();carry(p,false)}
  applyRide(next,lent)
}
// A ride out of the garage. Any but one that an errand lends ends the errand.
function fromGarage(name:GarageName,lent=false){
  if(!lent){errand.quit();own=undefined}
  hand(garageRides[name],lent)
}
// What the player came to an errand with, while it lends them another, and the view they had if it changes that.
let own:Parked|undefined,before:number|undefined
function lend(name:GarageName){own??=current;fromGarage(name,true)}
function giveBack(){
  const back=own;own=undefined;view=before??view;before=undefined
  if(!back)return
  hand(back)
  // A lent snowmobile may have got to where the player's own ride would be stuck.
  if(!v.ride.skis&&!v.ride.flies&&v.road&&cover(v.pos.x,v.pos.z)==='snow')recover()
}
/** Puts the ride, repaired, exactly there, with the menu closed. */
function pose([x,z,angle]:readonly [number,number,number]){unhook();move(x,z);v.pos.set(x,snowTop(x,z),z);v.angle=angle;v.road=nearest(x,z)}
const errand=errandRuns(scene,panel,twelvePack(models),errandProps(scene,models),{
  riding:()=>current.name,
  fetch:name=>ensureRide(garageRides[name]),
  lend,giveBack,
  // The setting of the cars, since the one that is lent may not be there yet.
  pro:()=>localStorage.getItem('yoajo.handling')==='pro',
  pose,
  toWinter(night){
    if(!winter)toWinter()
    if(night&&time!=='night'){el('daytime').querySelector('input')!.checked=true;setTime('night');repicture()}
  },
  weather:kind=>setWeather(kind??null,!!kind),
  hitch(){sendHome(hay());hook(hay(),v)},
  police(cars){if(cars)police.start(cars);else police.stop()},
  eggs(){before??=view;view||=1;return model.eggs},
  tail(x,z){
    drivers.toggle(true)
    const {end,...tail}=drivers.tail(x,z)
    return {...tail,end(){end();drivers.toggle(wantsTraffic())}}
  },
})
async function selectRide(name:GarageName){
  pendingRide=name
  if(!garageRides[name].model)el(name).setAttribute('aria-busy','true')
  try{
    await ensureRide(garageRides[name])
    if(pendingRide===name)fromGarage(name)
  }catch(e){console.error(e)}
  el(name).removeAttribute('aria-busy')
}
// Paints that open once a secret has been found or an errand won. garage.ts says what opens the rides.
const paintSecrets:Partial<Record<Key,Opener>>={Iris:'disco',Pacific:'bath',Arctic:'fisher',Cherry:'santa',Citrus:'duck',Lagoon:'monster',Graphite:'ufo',Gold:'gnomes',Lager:'errand7',Canary:'errand8',Tractor:'errand9',Roast:'errand11',Ember:'campers'}
const isErrand=(name:Opener):name is ErrandId=>name.startsWith('errand')
function hint(secret?:Opener){
  const e=el('finding')
  switch(secret){
    case undefined:put(e,'findOut');break
    case 'gnomes':put(e,'find:gnomes',gnomesFound(),GNOMES);break
    case 'campers':put(e,'find:campers',campersFound(),CAMPERS);break
    default:if(isErrand(secret))put(e,'errandHint',t(secret));else put(e,`find:${secret}`)
  }
}
for(const name of garageNames)el(name).onclick=()=>{const secret=lock(name);if(secret)hint(secret);else selectRide(name)}
const showLocks=()=>{for(const name of garageNames)el(name).classList.toggle('locked',!!lock(name))}
onFind(showLocks);whenPicked(showLocks)
// A dot on the garage's button says that there is something new in it.
onFind(()=>document.body.classList.toggle('found',playing==='story'))
function selectLivery(green:boolean){
  bus.livery(green)
  put(el('livery'),green?'green':'cream')
  keep('green',String(green))
}
el('livery').onclick=()=>selectLivery(kept('green')!=='true')
selectLivery(kept('green')==='true')
// What the later errands give for the roof of the player's own cars.
const topKeys:Record<Top,Opener|undefined>={bare:undefined,beacon:'errand10',balloons:'errand12'}
const ownTop=()=>tops.find(top=>top===kept('roof')&&!shut(topKeys[top]))??'bare'
function crown(){
  const top=ownTop(),bears=!!v.ride.nos
  el('roof').hidden=!bears;put(el('roof'),top);roof.put(bears?top:'bare',model.group)
}
el('roof').onclick=()=>{
  const open=tops.filter(top=>!shut(topKeys[top]))
  if(open.length<tops.length)hint(topKeys[tops.find(top=>shut(topKeys[top]))!])
  keep('roof',open[(open.indexOf(ownTop())+1)%open.length]);crown()
}
whenPicked(crown)
function setTraffic(on:boolean){
  drivers.toggle(on)
  localStorage.setItem('yoajo.traffic',String(on))
}
const wantsTraffic=()=>localStorage.getItem('yoajo.traffic')!=='false',withTraffic=wantsTraffic()
setting('traffic',withTraffic,setTraffic)
setTraffic(withTraffic)
const setPolice=(on:boolean)=>{police.on=on;localStorage.setItem('yoajo.police',String(on))},withPolice=localStorage.getItem('yoajo.police')!=='false'
setting('police',withPolice,setPolice)
setPolice(withPolice)
let fineShown=0,policeNews:ReturnType<typeof police.news>
/** Moves the police by a frame, and says how a chase ended. */
function stepPolice(dt:number,crossing:readonly {x:number,z:number}[]){
  const off=walker.active||replaying||!!trial.target()||errand.busy||!!company?.on||onFell(v.pos.x,v.pos.z)
  for(let t=dt;t>0;t-=1/120)police.step(Math.min(t,1/120),{cars:drivers.cars,crossing,hides:drivers.hides,off})
  const {guests}=drivers
  for(const car of police.all){
    const i=guests.indexOf(car),there=car.doing!=='away'
    if(there&&i<0)guests.push(car)
    else if(!there&&i>=0)guests.splice(i,1)
  }
  if(police.chasing.length)lastMap=-1
  policeNews=police.news()
  // An errand's chase is its own.
  const news=errand.busy?undefined:policeNews
  if(news?.end==='away'){win('away');if(news.cars>1)win('both')}
  else if(news?.fine){put(el('fine'),'fined',news.kmh,news.fine);fineShown=5}
  fineShown=Math.max(0,fineShown-dt);el('fine').hidden=!fineShown
}
connect({plants})
const graphicsScreen=createGraphicsScreen(renderer)
el('toGraphics').onclick=()=>mode.show('graphics')
el('tuning').onclick=()=>{if(mode.open){mode.show();turnTuner(true)}else turnTuner()}
function leaveGraphics(){mode.show('map');el('toGraphics').focus()}
el('fromGraphics').onclick=leaveGraphics
// Hides everything but the touch controls, for screenshots and night cruising. On touch screens a tap on the view brings it back.
setting('hudToggle',true,on=>el('hud').classList.toggle('off',!on))
const guided=localStorage.getItem('yoajo.guide')==='true'
el('legend').hidden=!guided
setting('guide',guided,on=>{el('legend').hidden=!on;localStorage.setItem('yoajo.guide',String(on))})
// A dot on the minimap and on What's new in the menu, until the newest update has been looked at.
document.body.classList.toggle('unread',localStorage.getItem('yoajo.news')!==latest)
el('news').ontoggle=()=>{localStorage.setItem('yoajo.news',latest);document.body.classList.remove('unread')}
listAchievements()
// The map shows the time trial's course while its panel is open.
el('dock').addEventListener('click',redrawAtlas)
transfers()
scoring.riding=()=>({ride:current.name,pro:!!(v.pro||v.loose||v.body)})
// A newer build has another name for its script. The button loads it and opens What's new.
const build=document.querySelector('script[type=module]')!.getAttribute('src')!
async function checkUpdate(){
  const page=await fetch(location.pathname,{cache:'no-store'}).then(r=>r.ok?r.text():build,()=>build)
  if(!page.includes(build))el('update').hidden=false
}
setInterval(checkUpdate,3e5)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()})
el('update').onclick=async()=>{
  // Models, pictures and sounds keep their names, and the browser would go on using its copies of them for ten minutes.
  const files=performance.getEntriesByType('resource').filter(r=>r.name.startsWith(location.origin))
  await Promise.allSettled(files.map(r=>fetch(r.name,{cache:'no-cache'}).then(r=>r.blob())))
  location.hash='uutta';location.reload()
}
const volumeSlider=el('volume') as HTMLInputElement
volumeSlider.value=String(getVolume())
volumeSlider.oninput=()=>setVolume(Number(volumeSlider.value))
world.addEventListener('click',()=>{if(mode.open!=='photo'&&el('hud').classList.contains('off')&&matchMedia('(pointer:coarse)').matches)el('hudToggle').click()})
function copyLamp(from:T.PointLight|T.SpotLight|undefined,to:T.PointLight|T.SpotLight){
  to.intensity=(from?.intensity??0)*(to instanceof T.SpotLight?.05+.95*night.value:night.value)*abduction.power
  if(!from)return
  to.color.copy(from.color);to.distance=from.distance;to.decay=from.decay
  from.getWorldPosition(to.position)
  if(from instanceof T.SpotLight&&to instanceof T.SpotLight){
    to.angle=from.angle;to.penumbra=from.penumbra
    from.target.getWorldPosition(to.target.position)
  }
}
function syncLamps(){
  const {spots,points}=rideLamps.get(model.group)!
  pool.spots.forEach((l,i)=>copyLamp(spots[i],l))
  pool.points.forEach((l,i)=>copyLamp(points[i],l))
  // A passenger sees by the headlights of the one who drives.
  const {guest,body}=shotgun.driver??{},head=guest?.head
  if(head&&body)for(const [i,side] of [-1,1].entries()){
    const l=pool.spots[i]
    l.color.set(0xcceaff);l.intensity=155*(.05+.95*night.value);l.distance=56;l.decay=1.32;l.angle=.48;l.penumbra=.8
    body.holder.localToWorld(l.position.set(side*head[0],head[1],-guest!.half))
    body.holder.localToWorld(l.target.position.set(side*1.72,-.44,-17))
  }
}
const softbox=new T.PointLight(0xb9cfff,24,8)
scene.add(softbox)
// A first visit starts at the foot of the big bridge's west ramp, facing across the river towards town.
place(...town.bridge[0] as [number,number])
await loaded('warming')

let audio:Sound|undefined,radio:ReturnType<typeof createRadio>|undefined,radioLoad:Promise<ReturnType<typeof createRadio>>|undefined,music=false,muted=false,view=0,orbit=.46,raise=0,rested=Infinity,zoom=1,zoomTo=1,dragging=false,started=false
let photoMode:ReturnType<typeof createPhoto>|undefined,photoLoad:Promise<ReturnType<typeof createPhoto>>|undefined,trialLocked=false,replaying=false,cleared=false
const photoBtn=el<HTMLButtonElement>('photo')
function ensurePhoto(){
  if(photoMode)return Promise.resolve(photoMode)
  return photoLoad??=import('./ui/photo.js').then(m=>(photoMode=m.createPhoto({
    canvas:world,camera,renderer,hud:el('hud'),groundHeight:snowTop,
    anchor:()=>walker.active?walker.pos:v.pos,
    render(){draw();if(herd.framed(camera))win('moose')},
    close:()=>mode.show(),
  })))
}
let posed={speed:0,slip:0,orbit:0,yaw:0,pitch:0},gliding=false
const mode=createMode({
  screens:{
    garage:{
      enter(){board(true);model.repair?.();ui.showRide(current.name,rideName(current.name));garage.hidden=false;document.body.classList.remove('found');hint();el('finding').hidden=!garageNames.some(lock)&&!Object.values(paintSecrets).some(shut);el('hud').hidden=true;v.lift=0;orbit=.93},
      exit(){garage.hidden=true;el('hud').hidden=false;v.lift=orbit=0},
    },
    map:{
      enter(){
        unhelp()
        dialog.classList.remove('diving');dialog.showModal()
        // The map opens with the player in the middle of what the cards leave free, as wide as the town's picture.
        ui.showRide(current.name,rideName(current.name));fitAtlas();showGoal();middle=ui.lay()
        const p=walker.active?walker.pos:v.pos
        if(onFell(p.x,p.z)!==high)turnMap(!high)
        ui.name(el('reset'),onFell(v.pos.x,v.pos.z)&&(v.ride.skis||v.ride.flies)?'free':'reset')
        showRound(p.x,p.z,bounds.w/Math.max(1,atlas.height/atlas.width))
        radioState()
      },
      exit(){dialog.close();radioState()},
    },
    // The vehicle stands still in a world that goes on, and leaves at the speed it came with.
    graphics:{
      enter(){
        arrival.stop()
        posed={speed:v.speed,slip:v.slip,orbit,yaw:walker.yaw,pitch:walker.pitch}
        v.speed=v.slip=orbit=0;gliding=true
        el('hud').classList.add('posing');graphicsScreen.enter()
      },
      exit(){
        v.speed=posed.speed;v.slip=posed.slip;orbit=posed.orbit;walker.yaw=posed.yaw;walker.pitch=posed.pitch
        el('hud').classList.remove('posing');graphicsScreen.exit()
      },
    },
    photo:{enter:()=>photoMode?.enter(),exit:()=>photoMode?.exit()},
  },
  loadPhoto:ensurePhoto,
  photoBlocked:()=>!!trial.target()||errand.busy||!!company?.contest.racing||arrival.on,
  horn(down){
    if(walker.active||muted)return
    if(down)ensureAudio().then(a=>{if(!muted&&mode.held('KeyH'))a.horn(!!v.ride.bulbHorn,true)})
    else audio?.horn(!!v.ride.bulbHorn,false)
  },
  stopHorn:()=>audio?.stopHorn(),
  leave(){exitPointerLock();audio?.silence();weatherSound?.silence();abduction.stop();radioState();lastMap=-1},
})
photoBtn.onclick=()=>{mode.show();mode.photo()}
// Created on the player's first input: browsers allow no sound before one.
type Sound=ReturnType<typeof createSamples>
let audioLoad:Promise<Sound>|undefined
const ensureAudio=()=>audioLoad??=import('./sound/samples.js').then(m=>audio=m.createSamples())
let lastMap=-1,lockReleasedAt=0,squat=0,towBack=0,tipped=0,lean=0,rocking=0,rush=0,hurry=0

function exitPointerLock(){
  if(document.pointerLockElement===world)document.exitPointerLock()
}
function updateHints(){
  const resume=el('resume').querySelector('span')!
  el('pause').classList.toggle('walking',walker.active&&!shotgun.driver)
  if(shotgun.driver){
    put(resume,'resumeDrive')
    el('prompt').hidden=true
    put(el('controls'),'controlsSeat')
  }else if(walker.active){
    put(resume,'resumeWalk')
    put(el('prompt'),'promptWalk')
    el('prompt').hidden=bath.on
    put(el('controls'),'controlsWalk')
  }else{
    const {words,flies}=v.ride
    el('prompt').hidden=started&&!flies
    put(resume,words.resume)
    put(el('prompt'),v.loose||v.body?'promptSledPro':words.prompt)
    put(el('controls'),v.loose||v.body?'controlsSledPro':words.controls)
  }
}
// Gets into a parked vehicle and leaves the last one standing where it is.
async function takeOver(next:Parked){
  await ensureRide(next)
  if(next===lynx)await coming
  if(reachable(walker,v,everything)!==next)return
  const {pos:{x,y,z},angle,name}=next
  if(name==='tractor'||name==='lynx')find(name)
  if(next.spot===paljuSled)find('worksled')
  errand.quit()
  current.leave(v.pos,v.angle)
  scene.attach(model.group)
  switchLamps(model.group,false)
  if(owned(name))pendingRide=name
  applyRide(next)
  v.pos.set(x,Math.max(y,groundHeight(x,z,y)),z);v.angle=angle;v.road=nearest(x,z)
  board(true)
}
function canLeave(){
  return !replaying&&!company?.contest.rules&&!v.airborne&&!v.down&&!afloat(v)&&canExitCar(v)&&(!v.ride.flies||!v.height&&Math.abs(v.steer)<.05)
}
/** The player who would take the walker along, unless they are nearer to a ride of their own, `to`. */
function lift(to=reachable(walker,v,everything)){
  const driver=walker.active&&!bath.on&&!shotgun.driver?company?.near(walker):undefined
  const far=(of:{pos:T.Vector3,angle:number,ride?:Ride})=>carOffset(walker.pos.x,walker.pos.z,{pos:of.pos,angle:of.angle,ride:of.ride!}).d
  return driver&&(!to||far(driver)<far(to))?driver:undefined
}
/** Whether the player rides along in something that stands still. */
const canAlight=()=>{const seat=shotgun.driver?.body?.v;return !!seat&&canExitCar(seat)&&!seat.airborne&&!seat.height}
/** Whether whoever the player rides with has gone to the fell, or from there, without them. */
const parted=()=>{const at=shotgun.driver?.pos;return !!at&&onFell(at.x,at.z)!==onFell(v.pos.x,v.pos.z)}
function climbIn(driver:Driver){
  const picture=mode.open==='map'?snapshot(driver.pos):undefined
  arrival.stop();panel.quit();bath.leave(walker)
  if(!walker.active){
    if(v.airborne||v.height)recover()
    towing()?.stand(true)
    v.speed=v.slip=v.steer=v.lift=v.spin=v.heft=0
  }
  shotgun.enter(walker,driver)
  walker.pos.copy(driver.pos)
  audio?.silence();exitPointerLock()
  if(!muted&&!driver.ride?.flies)ensureAudio().then(a=>a.wake()).catch(console.error)
  if(mode.open)mode.show();else mode.clean()
  orbit=0;started=true;updateHints()
  if(picture){cut();dive(picture,driver.pos,driver.angle)}
}
/** Gets out beside the other's vehicle, or without room there back into the player's own. */
function alight(){
  company?.ride(0);audio?.silence();mode.clean()
  if(!parted()&&shotgun.leave(walker))updateHints()
  else board(true)
}
function updateActionHint(){
  const seated=!!shotgun.driver,tub=!seated&&walker.active&&(bath.on||bath.near(walker)),to=reachable(walker,v,everything),along=lift(to),ready=seated?canAlight():tub||along||(walker.active?to:canLeave())
  const hint=el('hint'),footBtn=el('foot')
  const show=ready&&!mode.open
  hint.hidden=!show
  if(show){
    const label=seated?'getOut':tub?bath.on?'getUp':'bathe':along?'rideAlong':to?to.ride.words.on:v.ride.words.off
    if(hint.dataset.i18n!==label)put(hint,label)
  }
  footBtn.hidden=!ready
  const foot=walker.active&&!bath.on&&!seated?'in':'out'
  const word=footBtn.querySelector('span')!
  if(word.dataset.i18n!==foot){put(word,foot);ui.icon(footBtn,foot)}
}
function board(force=false){
  if(!enterCar(walker,v,force))return
  towing()?.stand(false)
  bath.leave(walker)
  if(shotgun.driver){shotgun.driver=undefined;company?.ride(0)}
  mode.clean();orbit=0;updateHints()
}
function toggleFoot(){
  if(shotgun.driver){if(canAlight())alight()}
  else if(bath.on){bath.leave(walker);updateHints()}
  else if(walker.active&&bath.near(walker)){mode.clean();bath.enter(walker);updateHints()}
  else if(walker.active){
    const to=reachable(walker,v,everything),along=lift(to)
    if(along)company!.ride(along.id)
    else to&&'take' in to?takeOver(to).catch(console.error):board()
  }
  else if(canLeave()){
    // Whoever is on foot walks round the trailer.
    towing()?.stand(true)
    if(exitCar(walker,v)){mode.clean();started=true;updateHints()}
    else towing()?.stand(false)
  }
}
/** Offers to hook up the trailer at the ball, or to let go of the one that is towed. */
function updateTow(able:boolean){
  const button=el('tow'),label=towing()?'unhitch':'hitch',ready=able&&(towing()?!v.airborne&&Math.abs(v.speed)<.6:offered(v))
  button.hidden=!ready
  if(ready&&button.dataset.i18n!==label)put(button,label)
}
el('tow').onclick=()=>{
  if(el('tow').hidden)return
  const next=offered(v)
  if(towing())unhook();else if(next)hook(next,v)
}
el('foot').onclick=toggleFoot
// One button for both: out of the snow, and else whole again after a crash.
let needs:'unstick'|'mend'|undefined
const mendable=()=>company?.contest.rules?.mend!==false
el('free').onclick=()=>{
  if(!needs)return
  if(needs==='mend'){model.repair?.();return}
  const puff=()=>snowfx.burst(v.pos.x,v.pos.y,v.pos.z,0,1.4,0,30,.8)
  puff();free(v);puff()
}
// Whoever has never played in this mode begins where the first errand does.
const fresh=!kept('ride')&&!kept('place')
const startName=ownRide()
pendingRide=startName
await ensureRide(garageRides[startName],false)
fromGarage(startName)
// Later ones start where the vehicle was left, or on the nearest road if it can't stand there now.
const left=JSON.parse(kept('place')??'null') as {x:number,y:number,z:number,angle:number,fell?:string}|null
// Which fell the saved places on it are of. One without its name is from Pallastunturi, which was there before.
const FELL='stabben'
const moved=!!left&&onFell(left.x,left.z)&&left.fell!==FELL
if(moved)Object.assign(left,fellStart)
if(left&&winter&&onFell(left.x,left.z))await openFell(false).catch(console.error)
if(left&&(fellReady()||!onFell(left.x,left.z))){
  const {x,y,z,angle}=left
  place(x,z,Math.cos(angle-nearest(x,z).street.angle)<0)
  // As high in the snow as it was.
  const top=snowTop(x,z,y),ground=moved?top:Math.min(top,Math.max(y,groundHeight(x,z,y)))
  if(suits(v.ride,x,z)&&!blocked(x,z,angle,v,ground)){v.pos.set(x,ground,z);v.angle=angle;v.road=nearest(x,z)}
}
if(fresh)place(errands[0].start[0],errands[0].start[1])
const keepPlace=()=>keep('place',JSON.stringify({...v.pos,angle:v.angle,fell:onFell(v.pos.x,v.pos.z)?FELL:undefined}))
addEventListener('pagehide',keepPlace)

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
  import.meta.hot.accept('./rides/driving.js',next=>{
    if(!next)return
    Object.assign(next.vehicle,v)
    ;({vehicle:v,coast,rides,network,mainRoad,lanes,paths,place,mount,drive,nearest}=next)
    v.ride=rides[current.name]
    v.road=nearest(v.pos.x,v.pos.z)
    lastMap=-1
  })
}
function radioState(){
  radio?.setPlaying(music&&!muted&&!document.hidden&&!abduction.dead)
  el('radio').setAttribute('aria-pressed',String(music&&!muted))
}
function sound(){
  muted=!muted
  drivers.shout.muted=muted
  hush(muted)
  if(muted)audio?.stopHorn()
  el('sound').setAttribute('aria-pressed',String(!muted))
  el('waves').setAttribute('d',muted?'M16 9.5l5 5m0-5-5 5':'M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11')
  radioState()
}
el('radio').onclick=()=>{
  music=!music
  if(!radio){
    radioLoad??=import('./sound/radio.js').then(m=>{radio=m.createRadio();radioState();return radio})
  }
  if(muted&&music)sound()
  else radioState()
}
el('sound').onclick=sound
/** The model of what the player drives or rides along in, and the view they have of it. */
const ridden=()=>shotgun.driver?.body?.model??model,facing=()=>viewOf(view,ridden())
el('camera').onclick=()=>{
  if(bath.on)return
  zoomTo=1;raise=0
  if(walker.active&&!shotgun.driver){
    walker.view=(walker.view+1)%2
    walker.pitch=T.MathUtils.clamp(walker.pitch,walker.view?-1.2:-.85,walker.view?1.2:.55)
  }else{
    view=(facing()+1)%(viewOf(3,ridden())+1);orbit=0
  }
}

// Fills a row of swatches and picks the one kept under `key`, or else `first`. Returns what picks it again when the key changes.
function palette(id:string,colors:[Key,string][],pick:(color:string)=>void,key:()=>Parameters<typeof keep>[0],first=():string|null=>null){
  for(const [name,value] of colors){
    const swatch=document.createElement('button')
    swatch.style.setProperty('--c',value)
    swatch.dataset.i18nTitle=swatch.dataset.i18nAria=name
    swatch.onclick=()=>{
      const secret=locked(name)
      if(secret){hint(secret);return}
      pick(value)
      for(const b of el(id).children)b.setAttribute('aria-pressed',String(b===swatch))
      keep(key(),name)
    }
    el(id).append(swatch)
  }
  apply(el(id))
  const swatches=[...el(id).children] as HTMLElement[]
  // A ride's own colour, and the one it had when it was picked, are open to it, found or not.
  let came:Key|undefined
  const locked=(name:Key)=>{const secret=id==='paint'&&name!==came&&name!==first()?paintSecrets[name]:undefined;return shut(secret)}
  const lock=()=>swatches.forEach((s,i)=>s.classList.toggle('locked',!!locked(colors[i][0])))
  onFind(lock);whenPicked(lock)
  const restore=()=>{
    const saved=kept(key())??first()
    came=colors.find(([name])=>name===saved)?.[0]
    lock();(swatches.find((s,i)=>colors[i][0]===came)??swatches[0]).click()
  }
  restore()
  return restore
}
// Each ride keeps its own colour. The Felicia starts out red, the others in the colour they once shared.
repaint=palette('paint',[['Gunmetal','#4a4e53'],['Iris','#894aff'],['Pacific','#1478ff'],['Arctic','#e8f4ff'],['Cherry','#cc0a0c'],['Citrus','#ff971a'],['Lagoon','#00b493'],['Graphite','#292738'],['Gold',GOLD],['Lager','#a34a08'],['Canary','#f2c200'],['Tractor','#2e6b22'],['Roast','#2a160c'],['Ember','#e8380a']],setPaint,()=>`paint.${current.name}`,()=>current.name==='felicia'?'Cherry':kept('paint'))
el('tune').onclick=el('swap').onclick=el('done').onclick=()=>mode.toggle('garage')
el('startOver').onclick=startOver

const shownArea={...region},area=shownArea
const atlas=el<HTMLCanvasElement>('atlas')
// The atlas has the screen's own pixels, so its lettering is drawn this many times larger.
const sharp=()=>Math.min(devicePixelRatio,2)
// The middle of what the cards leave free of the map, in shares of its sides.
let middle={x:.5,y:.5}
// Moves the map's corner to (x, z), or as near as keeps the world under the free middle.
function showArea(x:number,z:number){
  const all=high?heights:everywhere,u=middle.x*area.w,w=middle.y*area.h
  area.x=T.MathUtils.clamp(x+u,all.x,all.x+all.w)-u;area.z=T.MathUtils.clamp(z+w,all.z,all.z+all.h)-w
}
// Shows the ground round (x, z), `wide` metres of it from side to side.
function showRound(x:number,z:number,wide:number){
  area.w=wide;area.h=wide*atlas.height/atlas.width
  showArea(x-middle.x*area.w,z-middle.y*area.h);drawMap(atlas,true)
}
// The fell's map: whether it is shown in place of the town's, the land on it and its contours, a line at every 20 m.
let high=false
const heights={x:fell.x-2000,z:fell.z-1200,w:fell.w+4000,h:fell.h+2400}
function turnMap(to:boolean){
  high=to
  el('place').querySelectorAll('input')[+high].checked=true
  if(high)openFell().then(()=>redraw(),console.error)
  repicture()
}
// Gives the map its element's shape, with the same middle and scale as before.
function fitAtlas(){
  const w=Math.round(atlas.clientWidth*sharp()),h=Math.round(atlas.clientHeight*sharp())
  if(!w||!h||w===atlas.width&&h===atlas.height)return
  const {x,z,w:wide,h:high}=area,scale=wide/atlas.width
  atlas.width=w;atlas.height=h
  area.w=w*scale;area.h=h*scale
  showArea(x+(wide-area.w)/2,z+(high-area.h)/2)
  drawMap(atlas,true)
}
new ResizeObserver(fitAtlas).observe(atlas)
const help=el('description')
function unhelp(){help.replaceChildren();delete help.dataset.i18n}
const labels=[['Kurjentie',1260,-820],['Keskustie',1190,-355],['Kirkkokuja',960,80],['Kemijoki',670,-442],['Siltatie',700,354],['Itäpuolentie',1380,-145],['Saareksentie',1225,-970],['Viiantie',1690,-455],['Lehmikummuntie',1640,520],['Nelostie',-830,150],['Itäpuolentie',1560,-1850],['Lehmikummuntie',6000,2150],['Kivalontie',11150,6000],['Nelostie',4600,-5070],['Loue',7950,-6800],['Itäpuolentie',7000,-3560],['Nelostie',11300,-7800],['Ossauksentie',15800,-7960],['Löylyvaarantie',60,-3360],['Varejoki',-520,-4400],['Kivalontie',11750,9900],['Tikantie',12120,11170],['Tikanmonttu',11812,11462]] as const
const land=createLand(arrival.under,photo,stripPhoto,redraw)
// Draws the maps anew with what has loaded since, in the `part` of the land it lies in, once a frame at most.
let due=0,aimed:{x:number,z:number}|undefined
function redraw(part?:typeof area){
  if(!part||radarAt.x>part.x-600&&radarAt.x<part.x+part.w+600&&radarAt.z>part.z-600&&radarAt.z<part.z+part.h+600){radarAt.x=Infinity;lastMap=-1}
  redrawAtlas()
}
function redrawAtlas(){if(mode.open==='map')due||=requestAnimationFrame(()=>{due=0;if(mode.open==='map')drawMap(atlas,true,aimed)})}
// The town's squares stay as long as its season and time of day do, however often one goes to the fell in between.
let pictured=''
const repicture=()=>void arrival.picture(high).then(()=>{
  const look=season+time
  if(!high&&look!==pictured){pictured=look;land.renew()}
  redraw()
})
if(onFell(v.pos.x,v.pos.z))turnMap(true);else repicture()
// The radar's static layer, a metre per pixel and 1200 m across, drawn again when the marker nears its edge. So most
// updates only blit it and draw the marker. The radar shows more ground the faster one goes: `radarScale` pixels a metre.
const NEAR=1.55,FAR=.8,radarBg=document.createElement('canvas'),radarAt={x:Infinity,z:0}
radarBg.width=radarBg.height=1200
let radarScale=NEAR
function getRadarBg({x,z}:{x:number,z:number}){
  if(Math.max(Math.abs(x-radarAt.x),Math.abs(z-radarAt.z))<300)return radarBg
  radarAt.x=x;radarAt.z=z
  const rc=radarBg.getContext('2d')!
  rc.setTransform(1,0,0,1,0,0)
  rc.translate(600-x,600-z)
  land.draw(rc,{x:x-600,z:z-600,w:1200,h:1200},1)
  rc.fillStyle='#080d1fb0';rc.fillRect(x-600,z-600,1200,1200)
  if(onFell(x,z))drawFell(rc,1,'#a8c6ff59')
  rc.lineJoin='round';rc.lineCap='round'
  drawWays(rc,1)
  for(const [path,color] of [[network,'#9babc9'],[mainRoad,'#ffffff']] as const){
    rc.lineWidth=8.5;rc.strokeStyle='#071423';rc.stroke(path)
    rc.lineWidth=5;rc.strokeStyle=color;rc.stroke(path)
  }
  return radarBg
}
// The small ways under the roads, thinner, and the footpaths in dashes, or in winter the snowmobile and ski trails. From far off they would only blur the map.
function drawWays(c:CanvasRenderingContext2D,scale:number){
  if(scale<.09)return
  c.save()
  for(const [path,color,wide,dashed] of [[lanes,'#9babc9',2,false],...winter?[[sledPath,'#ff9a86',1.7,true],[skiPath,'#8fd0ff',1.5,true]] as const:[[paths,'#f0d9a8',1.5,true]] as const] as const){
    c.setLineDash([]);c.lineWidth=(wide+2)/scale;c.strokeStyle='#071423a0';c.stroke(path)
    if(dashed)c.setLineDash([5/scale,4/scale])
    c.lineWidth=wide/scale;c.strokeStyle=color;c.stroke(path)
  }
  c.restore()
}
// The fell's contours, and its trail in dashes.
function drawFell(c:CanvasRenderingContext2D,scale:number,faint:string){
  const {contours,tracks}=fellMap
  if(!contours||!tracks)return
  c.save();c.lineWidth=.9/scale;c.strokeStyle=faint;c.stroke(contours)
  c.lineWidth=3.8/scale;c.strokeStyle='#071423a0';c.stroke(tracks)
  c.setLineDash([7/scale,5/scale]);c.lineWidth=1.8/scale;c.strokeStyle='#8fd0ff';c.stroke(tracks)
  c.restore()
}
function drawMap(canvas:HTMLCanvasElement,full=false,target?:{x:number,z:number},area:Area=shownArea){
  const c=canvas.getContext('2d')!,{width:w,height:h}=canvas
  const p=walker.active?walker.pos:v.pos,heading=walker.active?walker.yaw:v.angle
  if(canvas===atlas)aimed=target
  // Lettering and marks are sized by `scale`, in screen pixels.
  const px=full?sharp()*unit():1,scale=full?w/area.w/px:radarScale
  c.save()
  if(full){
    c.scale(scale*px,scale*px);c.translate(-area.x,-area.z)
    land.draw(c,area,area.w/w)
    // Bright snow would drown the roads, and a summer night's woods are all but black.
    c.fillStyle=time!=='night'||winter?'#080d1f50':'#3a5a8028';c.fillRect(area.x,area.z,area.w,area.h)
    drawClosed(c,area,px)
    if(high)drawFell(c,scale,time==='night'?'#a8c6ff48':'#1d365f4d')
    c.lineJoin='round';c.lineCap='round'
    if(!high)drawWays(c,scale)
    for(const [path,color] of [[network,'#9babc9'],[mainRoad,'#ffffff']] as const){
      c.lineWidth=6/scale;c.strokeStyle='#071423';c.stroke(path)
      c.lineWidth=3/scale;c.strokeStyle=color;c.stroke(path)
    }
  }else{
    c.fillStyle='#080d1f';c.fillRect(0,0,w,h)
    c.translate(w*.5,h*.57);c.rotate(-heading);c.scale(scale,scale)
    c.translate(-p.x,-p.z)
    c.drawImage(getRadarBg(p),radarAt.x-600,radarAt.z-600)
  }
  if(full){
    c.lineWidth=4/scale;c.strokeStyle='#111d25'
    const written:number[][]=[]
    // Writes a name unless it would run into one already there.
    const write=(name:string,size:number,x:number,z:number)=>{
      c.font='800 '+size/scale+'px Nunito'
      const right=x+c.measureText(name).width,top=z-size/scale
      if(written.some(([l,t,r,b])=>x<r&&right>l&&top<b&&z>t))return
      written.push([x,top,right,z]);c.strokeText(name,x,z);c.fillText(name,x,z)
    }
    if(!high){
      c.fillStyle='#ff5191';c.beginPath();c.arc(1150,-393,6/scale,0,Math.PI*2);c.stroke();c.fill()
      c.fillStyle='#ffafcd';write(t('townHall'),14,1150+11/scale,-393+5/scale)
    }
    // The lean-tos: a slanting roof with a fire before it.
    if(!high)for(const {x,z} of camps){
      const at=(a:number,b:number)=>[x+a/scale,z+b/scale] as const
      c.lineCap=c.lineJoin='round'
      for(const [width,color] of [[6.5,'#111d25'],[2.5,'#f3e3c4']] as const){
        c.lineWidth=width/scale;c.strokeStyle=color
        c.beginPath();c.moveTo(...at(-9,1));c.lineTo(...at(4,-8));c.moveTo(...at(-6,-1));c.lineTo(...at(-6,7));c.lineTo(...at(1,7));c.stroke()
      }
      c.fillStyle='#ff9a3c';c.beginPath();c.arc(...at(6.5,4.5),3.2/scale,0,Math.PI*2);c.fill()
    }
    c.lineWidth=4/scale;c.strokeStyle='#111d25';c.fillStyle='#ffd08a'
    if(!high)for(const {id,start:[x,z]} of errand.offered)write(t(id),14,x+13/scale,z+5/scale)
    c.fillStyle='white'
    for(const [name,x,z] of high?fellNames:labels)write(name,16,x,z)
  }
  const race=company?.contest.route,way=trial.path(full&&!el('race').hidden)??race?.path
  if(way){
    c.lineJoin=c.lineCap='round'
    c.lineWidth=(full?8:7)/scale;c.strokeStyle='#071423';c.stroke(way)
    c.lineWidth=(full?4:3)/scale;c.strokeStyle='#56fff0';c.stroke(way)
  }
  // The start and the finish of a race that a player makes up.
  for(const [i,at] of race?.ends.entries()??[])if(at){
    c.beginPath();c.arc(at[0],at[1],9/scale,0,Math.PI*2)
    c.lineWidth=5/scale;c.strokeStyle='#071423';c.stroke();c.fillStyle=i?'#ff438e':'#8be38f';c.fill()
  }
  if(target){
    c.beginPath();c.arc(target.x,target.z,17/scale,0,Math.PI*2)
    c.lineWidth=5/scale;c.strokeStyle='#ffc56e';c.stroke()
    c.beginPath();c.arc(target.x,target.z,6/scale,0,Math.PI*2)
    c.fillStyle='white';c.fill()
  }
  // The edge of the arena of a chase.
  const arena=company?.contest.arena
  if(arena){c.beginPath();c.arc(arena.x,arena.z,arena.r,0,Math.PI*2);c.lineWidth=3/scale;c.strokeStyle='#6fa8ff';c.stroke()}
  // Where the errands start.
  for(const {start:[x,z]} of errand.offered){
    c.beginPath();c.arc(x,z,8/scale,0,Math.PI*2)
    c.lineWidth=4/scale;c.strokeStyle='#171526';c.stroke();c.fillStyle='#ffb547';c.fill()
  }
  // Where the player's vehicle stands.
  for(const {pos,angle} of [...walker.active?[v]:[],...strays().filter(p=>owned(p.name)),...astray().filter(t=>t!==towing())]){
    c.save()
    c.translate(pos.x,pos.z);c.rotate(angle);c.scale(1/scale,1/scale)
    c.fillStyle='#ffc56e';c.strokeStyle='#171526';c.lineWidth=4
    c.fillRect(-7,-13,14,26);c.strokeRect(-7,-13,14,26)
    c.restore()
  }
  for(const {pos,angle,name,color} of company?.places??[]){
    c.save();c.translate(pos.x,pos.z);c.scale(1/scale,1/scale)
    if(full){
      c.font='800 15px Nunito';c.lineWidth=5;c.strokeStyle='#171526';c.fillStyle=color
      c.strokeText(name,20,5);c.fillText(name,20,5)
    }
    c.rotate(angle)
    c.beginPath();c.moveTo(0,-19);c.lineTo(13,13);c.lineTo(0,8);c.lineTo(-13,13);c.closePath()
    c.lineWidth=5;c.strokeStyle='#171526';c.stroke();c.fillStyle=color;c.fill()
    c.restore()
  }
  for(const {v:{pos}} of police.chasing){
    c.beginPath();c.arc(pos.x,pos.z,11/scale,0,Math.PI*2)
    c.lineWidth=5/scale;c.strokeStyle='white';c.stroke();c.fillStyle='#1f5bff';c.fill()
  }
  c.translate(p.x,p.z);c.rotate(heading);c.scale(1/scale,1/scale)
  c.beginPath();c.moveTo(0,-24);c.lineTo(17,17);c.lineTo(0,11);c.lineTo(-17,17);c.closePath()
  c.lineWidth=6;c.strokeStyle='#171526';c.stroke();c.fillStyle='#ff418b';c.fill()
  c.restore()
}
function move(x:number,z:number,reverse=false){
  arrival.stop()
  board(true)
  model.repair?.()
  drivers.reset()
  place(x,z,reverse)
  orbit=0
  mode.show()
}
// Shows `by` times as much, with the ground at (u, w) of the map staying where it is.
function zoomMap(by:number,u:number,w:number){
  const x=area.x+u*area.w,z=area.z+w*area.h
  const wide=T.MathUtils.clamp(area.w*by,225,high?Math.min(heights.w,heights.h*area.w/area.h):Math.max(everywhere.w,everywhere.h*area.w/area.h))
  area.h*=wide/area.w;area.w=wide
  showArea(x-u*area.w,z-w*area.h)
}
// Dragging moves the map and two fingers zoom it. The click that ends either one goes nowhere.
const fingers=new Map<number,{x:number,y:number}>()
let dragged=false,pressed={x:0,y:0}
atlas.onpointerdown=e=>{
  if(!fingers.size){dragged=false;pressed={x:e.clientX,y:e.clientY}}
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  atlas.setPointerCapture(e.pointerId)
}
function mapDrag(e:PointerEvent){
  const from=fingers.get(e.pointerId)
  if(from){
    const r=atlas.getBoundingClientRect(),other=[...fingers].find(([id])=>id!==e.pointerId)?.[1]
    dragged||=!!other||Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>6
    if(dragged){
      if(other){
        const gap=(p:{x:number,y:number})=>Math.max(20,Math.hypot(p.x-other.x,p.y-other.y))
        zoomMap(gap(from)/gap({x:e.clientX,y:e.clientY}),(other.x-r.left)/r.width,(other.y-r.top)/r.height)
      }else showArea(area.x-(e.clientX-from.x)/r.width*area.w,area.z-(e.clientY-from.y)/r.height*area.h)
      from.x=e.clientX;from.y=e.clientY
      unhelp();drawMap(atlas,true)
    }
  }
  atlas.classList.toggle('dragging',dragged&&!!from)
  mapPointer(e)
}
atlas.onlostpointercapture=e=>{fingers.delete(e.pointerId);atlas.classList.remove('dragging')}
// The map as it is now, for the dive to `target`, with as much more round it as the dive shows while it still is a map. Its pixels lie where the map's do.
function snapshot(target:{x:number,z:number}){
  const picture=document.createElement('canvas'),m=area.w/atlas.width,all=reach(area,target)
  const x=area.x-Math.ceil((area.x-all.x)/m)*m,z=area.z-Math.ceil((area.z-all.z)/m)*m
  picture.width=Math.ceil((all.x+all.w-x)/m);picture.height=Math.ceil((all.z+all.h-z)/m)
  drawMap(picture,true,target,{x,z,w:picture.width*m,h:picture.height*m});lay(picture,x,z,m)
  return picture
}
// The dive goes on from the very picture that the map was, so the map is gone at once and only the cards slide away.
function dive(picture:HTMLElement,to:{x:number,z:number}=v.pos,angle=v.angle){
  settling=phone
  arrival.start(to,angle,{picture,area:{...area}})
  dialog.classList.toggle('diving',arrival.on)
}
// Shows a spot on the fell's map, and with `go` lands there, facing down the slope or along the road. One comes on a snowmobile if the ride can't cope with the snow.
let going=false
async function pickFell(x:number,z:number,go:boolean){
  if(fellReady())put(help,'height',Math.round(fellHeight(x,z)+400));else put(help,'fetching')
  drawMap(atlas,true,{x,z})
  if(!go||going)return
  going=true
  try{
    if(!fellLand)put(help,'fetching')
    await openFell()
    if(!suits(v.ride,x,z)){await ensureRide(garageRides.skidoo);fromGarage('skidoo',!!lock('skidoo'))}
    if(mode.open!=='map'||!high)return
    const picture=snapshot({x,z}),road=nearest(x,z)
    panel.quit();cut();wooded(x,z)
    move(x,z)
    v.pos.set(x,snowTop(x,z),z);v.road=road
    if(cover(x,z)!=='road')v.angle=Math.atan2(fellHeight(x-4,z)-fellHeight(x+4,z),fellHeight(x,z+4)-fellHeight(x,z-4))
    makeRoom(v,company?.places??[])
    dive(picture)
  }catch(error){console.error(error);put(help,'closed')}
  finally{going=false}
}
function mapPointer(e:MouseEvent){
  const r=atlas.getBoundingClientRect()
  const u=(e.clientX-r.left)/r.width,w=(e.clientY-r.top)/r.height
  const x=area.x+u*area.w,z=area.z+w*area.h
  if(e.type==='wheel'){e.preventDefault();zoomMap(Math.exp((e as WheelEvent).deltaY*.0015),u,w)}
  if(dragged&&(e.type==='click'||fingers.size))return
  const closed=high?!onFell(x,z,60):!inside(x,z)
  atlas.classList.toggle('closed',closed)
  if(closed){put(help,'closed');drawMap(atlas,true);return}
  // Nobody jumps ahead in a race with rules, and one is made up in the town.
  const contest=company?.contest,asks=contest?.draft.asks
  if(contest?.rules||asks&&high){atlas.classList.add('closed');put(help,contest?.rules?'noTravel':'closed');drawMap(atlas,true);return}
  if(high){pickFell(x,z,e.type==='click');return}
  // Fourteen pixels are close to a road.
  const dest=pull(x,z,14*unit()*area.w/r.width),{street}=dest.road,spot=dest.free?clearing(dest.x,dest.z,street.angle,v):dest
  if(!spot){atlas.classList.add('closed');put(help,'closed');drawMap(atlas,true);return}
  if(asks){
    if(e.type==='click')contest!.draft.pick(spot.x,spot.z)
    put(help,contest!.draft.asks!,street.name||t('serviceRoad'));drawMap(atlas,true,dest)
    return
  }
  // Nobody is taken to the Lynx: one drives or flies there.
  if(lynx.home&&Math.hypot(dest.x-lynx.pos.x,dest.z-lynx.pos.z)<2000){
    atlas.classList.add('closed');put(help,'find:lynx');drawMap(atlas,true);return
  }
  if(e.type==='click'){
    const picture=snapshot(dest)
    panel.quit();cut()
    move(spot.x,spot.z)
    if(dest.free)v.pos.set(spot.x,snowTop(spot.x,spot.z),spot.z)
    makeRoom(v,company?.places??[])
    dive(picture)
    return
  }
  put(help,dest.free?'near':'teleport',street.name||t('serviceRoad'),Math.round(Math.hypot(dest.x-(walker.active?walker.pos.x:v.pos.x),dest.z-(walker.active?walker.pos.z:v.pos.z))))
  drawMap(atlas,true,dest)
}
atlas.onclick=atlas.onwheel=mapPointer
atlas.onpointermove=mapDrag
atlas.onpointerleave=()=>{unhelp();drawMap(atlas,true)}
// The world stands still under the menu, so what is picked there plays as one time-lapse film once it closes.
const film=(seconds:number)=>{if(!matchMedia('(prefers-reduced-motion:reduce)').matches)roll(seconds)}
function setSeason(to:Season){
  const on=to==='winter'
  film(5)
  // The fell is winter's only.
  if(!on){
    const {x,z}=walker.active?walker.pos:v.pos
    for(const p of strays())if(onFell(p.pos.x,p.pos.z)){p.putBack();carry(p,false)}
    if(high)leaveFell()
    if(onFell(x,z)){cut();move(...town.bridge[0] as [number,number])}
  }
  // Summer has no ice, so whoever is out on the river goes back to the road.
  const icy=({x,y,z}:T.Vector3)=>!on&&cover(x,z,y)==='ice',stranded=icy(walker.active?walker.pos:v.pos)
  // The yards' snowmobiles are put away for the summer, and so is all that was left on the ice.
  for(const p of strays())if(!on&&p.spot?.winter||icy(p.pos)){p.putBack();carry(p,false)}
  turnTo(to)
  listWeathers()
  repicture()
  // Nor may anyone stand in a pile of snow that has just come.
  if(stranded||!walker.active&&blocked(v.pos.x,v.pos.z,v.angle,v,v.pos.y))move(v.pos.x,v.pos.z)
}
function toWinter(){el('season').querySelector('input')!.checked=true;setSeason('winter')}
const weather=el<HTMLSelectElement>('weather')
function listWeathers(){
  weather.replaceChildren(...[null,...weatherKinds()].map(kind=>{
    const option=new Option('',kind??'',false,kind===pickedWeather())
    put(option,kind??'changing')
    return option
  }))
  ui.showWeather()
}
listWeathers()
weather.onchange=()=>{film(3.5);pickWeather([null,...weatherKinds()][weather.selectedIndex])}
el('season').querySelectorAll('input').forEach((input,i)=>{input.checked=SEASONS[i]===season;input.onchange=()=>setSeason(SEASONS[i])})
setting('moreSnow',thick>1,on=>{film(3.5);setThick(on)})
function leaveFell(){turnMap(false);showRound(bounds.x+bounds.w/2,bounds.z+bounds.h/2,bounds.w)}
setting('place',!high,tervola=>{
  if(tervola){leaveFell();return}
  if(!winter)toWinter()
  turnMap(true)
  showRound(fell.x+fell.w/2,fell.z+fell.h/2,Math.max(fell.w*1.06,fell.h*1.12*atlas.width/atlas.height))
})
el('daytime').querySelectorAll('input').forEach((input,i)=>{input.checked=i===(cycling?times.length:times.indexOf(time));input.onchange=()=>{if(!times[i]){cycle();return}film(4);setTime(times[i]);repicture()}})
setting('lang',lang==='fi',finnish=>{setLang(finnish?'fi':'en');drawMap(atlas,true)})
// The menu's map shows the town first, so its pictures are made once the player has landed. A phone makes them when the map opens.
function readyMap(){if(arrival.on||mode.open||high)setTimeout(readyMap,1000);else land.gather(bounds).catch(console.error)}
el('reset').onclick=()=>{arrival.stop();board(true);if(mendable())model.repair?.();drivers.reset();recover();orbit=0;mode.show()}
whenPicked(()=>setting('mode',playing==='free',free=>change(free?'free':'story')))
el('reverse').onclick=()=>{board(true);v.speed=v.slip=v.steer=v.lift=0;v.angle+=Math.PI;mode.show()}
el('resume').onclick=el('pause').onclick=el('gps').onclick=()=>mode.toggle('map')
// Escape closes the dialog natively, and not always with a cancel event first.
dialog.onclose=()=>{if(mode.open==='map'&&!dialog.open)mode.show()}

function press(code:string){
  mode.press(code)
  arrival.hurry()
  if(!walker.active){
    if(!muted&&!v.ride.flies)ensureAudio().then(a=>a.wake())
    started=true;el('prompt').hidden=true
  }
}
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement!==world)lockReleasedAt=performance.now()
})
const shortcuts:Record<string,string>={KeyR:'reset',KeyM:'pause',KeyV:'sound',KeyC:'camera',KeyB:'radio',KeyG:'tune',Escape:'pause',KeyP:'pause',KeyO:'photo',KeyT:'retry',KeyX:'quit',KeyU:'hudToggle',KeyK:'guide',KeyJ:'tuning',KeyZ:'free',KeyQ:'tow',KeyY:'offer'}
function tap(code:string){if(code==='KeyF')toggleFoot();else el(shortcuts[code]).click()}
window.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(mode.open==='map'){if(e.code==='KeyM')mode.show();return}
  // The menu that opens must not take the same press for its own.
  if(mode.open==='graphics'){if(e.code==='Escape'){e.preventDefault();leaveGraphics()};return}
  if(mode.open==='garage'){
    if(e.code==='Escape'||e.code==='KeyG')mode.show()
    return
  }
  if(e.code==='Escape'){
    if(document.pointerLockElement===world){document.exitPointerLock();return}
    if(performance.now()-lockReleasedAt<250)return
  }
  if(e.code==='KeyF'||shortcuts[e.code]){
    e.preventDefault();tap(e.code)
  }else if(e.code.startsWith('Shift')||e.code.startsWith('Control')||['KeyW','KeyS','KeyA','KeyD','KeyE','Space','KeyH','KeyL'].includes(e.code)||e.code.startsWith('Arrow')){
    e.preventDefault();press(e.code)
  }
})
window.addEventListener('keyup',e=>mode.release(e.code))
// Outside full screen the browser at least asks before it closes the tab.
window.addEventListener('beforeunload',e=>{if(mode.held('ControlLeft','ControlRight')&&!walker.active)e.preventDefault()})
// A clicked button would keep focus, and Space (the handbrake) would press it again.
document.addEventListener('mousedown',e=>{if(e.target instanceof Element&&e.target.closest('button'))e.preventDefault()})
function turnCamera(dx:number,dy:number,sens:number){
  if(walker.active&&!shotgun.driver){
    walker.yaw+=dx*sens
    walker.pitch=T.MathUtils.clamp(walker.pitch-dy*sens,walker.view?-1.2:-.85,walker.view?1.2:.55)
  }else{orbit+=dx*.006;raise=T.MathUtils.clamp(raise+dy*.004,-.2,1.1);rested=0}
}
const thumbs=coarse?createThumbs({mode,press,vehicle:()=>v,walker,turnCamera}):undefined
// The pad moves the map under the middle of what the cards leave free, and goes there.
const midMap=(type:string)=>{const r=atlas.getBoundingClientRect();return new MouseEvent(type,{clientX:r.left+middle.x*r.width,clientY:r.top+middle.y*r.height})}
const pad=createGamepad({mode,press,tap,vehicle:()=>v,walker,turnCamera,map:{
  move(x,y,by){
    dragged=false;zoomMap(by,middle.x,middle.y);showArea(area.x+x*area.w,area.z+y*area.h)
    const at=midMap('mousemove');mapPointer(at)
    return {x:at.clientX,y:at.clientY}
  },
  go(){dragged=false;mapPointer(midMap('click'))},
}})
world.onpointerdown=e=>{
  if(mode.open==='photo')return
  world.setPointerCapture(e.pointerId);dragging=true;gliding=false
  if(walker.active&&!shotgun.driver&&!mode.open&&e.pointerType==='mouse'&&document.pointerLockElement!==world){
    try{Promise.resolve(world.requestPointerLock()).catch(()=>{})}catch{}
  }
}
// Also with Ctrl, a key of the game, or the browser would zoom the page.
world.addEventListener('wheel',e=>{
  if(mode.open)return
  e.preventDefault();zoomTo=T.MathUtils.clamp(zoomTo*Math.exp(e.deltaY*.0015),.5,3)
},{passive:false})
world.onpointermove=e=>{if(mode.open!=='photo'&&dragging&&document.pointerLockElement!==world)turnCamera(e.movementX,e.movementY,.005)}
window.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===world&&walker.active&&!mode.open)turnCamera(e.movementX,e.movementY,.003)
})
world.onlostpointercapture=()=>dragging=false
// Only a hidden tab opens the menu, not lost focus: embedded browsers (like an editor's preview panel) blur the
// page whenever the host app takes focus.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    keepPlace()
    audio?.silence();weatherSound?.silence()
    if(!mode.open&&(started||music))mode.show('map')
  }
  radioState()
})

// A ride that is got into, not onto, has a roof.
const inCabin=(v:Vehicle)=>facing()>1&&v.ride.words.on==='getIn'
// What samples.ts pans, triggers and skids by.
const rolling=(side:number,v:Vehicle):Wheels=>{
  const w=side*.8*v.ride.box.w,x=v.pos.x+w*Math.cos(v.angle),z=v.pos.z+w*Math.sin(v.angle),ground=footing(x,z,v.pos.y),on=ground==='ice'&&fallen(x,z,v.pos.y)>.1?'snow':ground
  // A verge is mown, but for its ditch.
  const mown=onVerge(x,z)||v.road!.distance<v.road!.street.edge&&!ditch(x,z)
  return {on,tall:on==='grass'&&!mown&&plants.tall(x,z)}
}
const cues=(v:Vehicle,hand:boolean)=>({x:v.pos.x,z:v.pos.z,angle:v.angle,bank:Math.max(v.clip.left,v.clip.right),tyres:!!v.ride.smokes&&!v.airborne&&!v.knocked,wheels:v.airborne||afloat(v)?undefined:[rolling(-1,v),rolling(1,v)] as const,
  worn:!!v.road?.street.worn,wet:wet.value,deck:onDeck(v.pos.x,v.pos.z,v.pos.y),rails:overRails(v.pos.x,v.pos.z),roof:inCabin(v),
  rocked:!!v.shake,thud:v.bursts[0]?.[3],skid:v.skid,hand,deer:herd.deer,plough:drivers.plough()})
const worldWeather=()=>({wind:snow.value*Math.min(1,Math.max(0,(windSpeed.value-.5)/3.7))})
// The summer's weather has recordings of its own that go on around a walker too. They load once
// a key has started the sound.
let weatherSound:ReturnType<typeof createWeatherSound>|undefined
strikes.add(metres=>{if(!muted&&!mode.open)weatherSound?.thunder(metres)})
/** With `v` the player sits in that. */
function soundWeather(v?:Vehicle){
  if(snow.value===1||muted||abduction.dead){weatherSound?.silence();return}
  if(!weatherSound){
    if(!audio)return
    const {audio:context,out}=ear()
    weatherSound=createWeatherSound(context,out)
  }
  const {x,z}=camera.position,at=v?.pos??walker.pos,skims=!!v&&afloat(v)
  weatherSound.update({
    rain:rain.value,wet:skims?1:wet.value,wind:wind.value,x,z,height:v?.height??0,night:night.value,
    roof:!!v&&inCabin(v),
    // Water under a sled hisses as it does under tyres.
    tyres:v&&(skims||!v.airborne&&!v.ride.flies&&!v.ride.skis&&cover(at.x,at.z,at.y)==='road')?Math.abs(v.speed):0,
    paved:skims?1:v?[-1,1].filter(side=>rolling(side,v).on==='asphalt').length/2:0,
  },1-snow.value)
}

const streetName=(p:T.Vector3,road:ReturnType<typeof nearest>)=>{const near=errand.near(p);return near?t(near):onStreet(p,road)}
const onStreet=(p:T.Vector3,road:ReturnType<typeof nearest>)=>
  road.distance>9&&onFell(p.x,p.z)?fellNames.find(([,x,z])=>Math.hypot(p.x-x,p.z-z)<350)?.[0]??t('offRoad'):
  cover(p.x,p.z,p.y)==='ice'?onIceTrack(p.x,p.z)?t('iceTrack'):onStream(p.x,p.z,p.y)?'Jurvanoja':'Kemijoki':
  waterAt(p.x,p.z,p.y)===WATER_Y?'Kemijoki':road.distance>9?t(cover(p.x,p.z,p.y)==='road'?'serviceRoad':'offRoad'):road.street.name||t('serviceRoad')
// Text that is set anew, even to what it was, has the browser style and lay out the page again.
function say(id:string,text:string){const e=el(id);if(e.textContent!==text)e.textContent=text}
/** Draws a gauge's arc up to `share` of it, in steps that are less than a pixel. */
function fillTo(id:string,share:number){const e=el(id),dash=Math.round(share*200)/2+' 100';if(e.getAttribute('stroke-dasharray')!==dash)e.setAttribute('stroke-dasharray',dash)}
function hud(v:Vehicle,{rpm,label}:ReturnType<Ride['engine']>,dt:number){
  const scale=T.MathUtils.damp(radarScale,T.MathUtils.lerp(NEAR,FAR,T.MathUtils.smoothstep(Math.abs(v.speed),8,50)),2.5,dt),zooms=Math.abs(scale-radarScale)>.0005
  radarScale=scale
  if(lastMap<0||zooms||Math.abs(lastMap-v.km)>.0005||v.ride.flies&&Math.abs(v.steer)>.01){drawMap(el<HTMLCanvasElement>('radar'),false,trial.target()??errand.target(v.pos)??company?.contest.target??drop.at);lastMap=v.km}
  say('street',v.height?t('airborne'):streetName(v.pos,v.road!))
  say('odo',decimal(v.km,2)+' km')
  fillTo('rpm',rpm)
  say('gear',label)
  fillTo('nos',v.bottle)
  el('nos').classList.toggle('on',v.boost)
  say('speed',String(Math.round(Math.abs(v.speed)*3.6)))
}
// What was left standing in the snow comes up and sinks with it when the player has more or less of it.
let piled=thick
function heave(){
  const more=thick/piled-1
  if(!more)return
  piled=thick
  for(const p of [...strays(),...walker.active?[{pos:v.pos,model:undefined}]:[]]){
    const {x,y,z}=p.pos,up=y-groundHeight(x,z,y)
    if(cover(x,z,y)==='ice'){
      const top=firmAt(x,z,y)+.6*(fallen(x,z,y)-crust(x,z,y))
      if(p.model)p.model.group.position.y+=top-y
      p.pos.y=top
      continue
    }
    if(onFell(x,z)||up<=0||up>fallen(x,z,y)/(1+more)*1.1)continue
    p.pos.y+=up*more
    if(p.model)p.model.group.position.y+=up*more
  }
}
// What the ride was told in the last frame, which the others online see too.
let doing:Frame={dt:0,travelled:0,driven:0,input:coast,braking:false,honking:false,mounted:true,rider:true}
let dead=false,flash=0
function secrets(dt:number){
  eggs({dt,p:walker.active?walker.pos:v.pos,v,walker,camera,photo:mode.open==='photo',honking:!walker.active&&!muted&&mode.held('KeyH'),racing:!!trial.target()||errand.busy||!!company?.contest.racing})
  if(dead!==abduction.dead){dead=abduction.dead;radioState()}
}
function render(dt:number){
  if(mode.open==='photo'){photoMode?.update(dt);secrets(dt);draw();return}
  const {held}=mode,played=trial.keys()
  const tuning=mode.open==='garage',posing=mode.open==='graphics',still=tuning||posing
  const {hold}=pad
  // What the player rides along in.
  if(shotgun.driver&&(!shotgun.driver.takes||parted()))alight()
  const seat=shotgun.step(walker)
  const {gas,brake,hand:slide,clutch,steer,shift,open,press,weight}:Input=played??{
    gas:held('KeyW','ArrowUp'),brake:held('KeyS','ArrowDown'),hand:held('Space'),clutch:held('ControlLeft','ControlRight','KeyE'),
    steer:hold?.steer??thumbs?.steer??Number(held('KeyD','ArrowRight'))-Number(held('KeyA','ArrowLeft')),shift:held('ShiftLeft','ShiftRight'),
    open:hold?.open,press:hold?.press,weight:hold?.weight,
  }
  const input:Input=walker.active||posing||abduction.dead?coast:{gas,brake,hand:slide,clutch,steer,shift,open,press,weight}
  // A replay has the roads to itself.
  replaying=!!played
  // Nor does a passenger see traffic, since the driver has other cars about them.
  if(cleared!==(replaying||!!seat)){cleared=!cleared;drivers.toggle(!cleared&&wantsTraffic())}
  const mounted=!walker.active
  let travelled=0,driven=0,engine=v.ride.engine(v,input)
  // The town sleeps while one is on the fell.
  const asleep=onFell(v.pos.x,v.pos.z)
  if(!tuning){
    const left=[...strays(),...astray()]
    const halted=[...left,...police.cars.map(c=>c.v)]
    // A train could run into a vehicle left standing on the rails.
    for(const p of posing||asleep?[]:stepTrains(dt,v,seat?{...walker,active:false}:walker,left,drivers.cars)){
      p.leave(p.pos,p.angle)
      p.model?.group.position.copy(p.pos)
    }
    // Traffic stops for whoever is on the road, animals too.
    const out=[...townspeople.crossing,...herd.animals]
    if(posing){
      if(gliding)orbit+=dt*.06
      if(!asleep)for(let t=dt;t>0;t-=1/120){
        const step=Math.min(t,1/120)
        drivers.step(step,v,nearest,walker.active?walker.pos:undefined,out,halted)
      }
    }else if(seat){
      engine=seat.v.ride.engine(seat.v,shotgun.driver!.input);lastMap=-1
      hud(seat.v,engine,dt)
    }else if(walker.active){
      radarScale=NEAR
      const forward=hold?.forward??Number(gas)-Number(brake)
      for(let t=dt;t>0;t-=1/120){
        const step=Math.min(t,1/120)
        if(bath.on)bath.step(walker,step)
        else stepWalk(walker,step,{forward,right:steer,sprint:shift,jump:slide},v)
        if(!asleep)drivers.step(step,v,nearest,walker.pos,out,halted)
      }
      const road=nearest(walker.pos.x,walker.pos.z)
      say('street',streetName(walker.pos,road))
      const mapKey=walker.distance+walker.yaw*4
      if(lastMap<0||Math.abs(lastMap-mapKey)>.12){drawMap(el<HTMLCanvasElement>('radar'),false,drop.at);lastMap=mapKey}
    }else{
      for(let t=dt;t>0;t-=1/120){
        const step=Math.min(t,1/120)
        travelled+=roped(v,step,()=>towed(v,step,()=>drive(step,input)))
        if(asleep)continue
        drivers.step(step,v,nearest,undefined,out,halted)
      }
      driven=v.pro?felt.wheel*dt:travelled
      engine=v.ride.engine(v,input)
      hud(v,engine,dt)
      if(pad.look!==undefined)orbit=T.MathUtils.damp(orbit,pad.look*2.8,8,dt)
      else if(!dragging&&(rested+=dt)>1.5&&Math.abs(v.speed)>.1){
        // Whoever has turned the camera by hand gets a while to look, and it goes back gently.
        const pull=2.5*T.MathUtils.smoothstep(rested,1.5,2.5)*T.MathUtils.smoothstep(Math.abs(v.speed),.1,5)
        orbit=T.MathUtils.damp(wrapAngle(orbit),0,pull,dt);raise=T.MathUtils.damp(raise,0,pull,dt)
      }
    }
    if(!asleep)herd.update(dt,v,walker.active?walker.pos:undefined,drivers.cars,{camera,horn:doing.honking,quiet:!!trial.target()||errand.busy||!!company?.contest.racing||replaying||!!seat})
    if(!asleep)townspeople.update(dt,v,walker.active?walker.pos:v.pos,walker.active&&!seat?walker.pos:undefined,drivers.cars,police.cars.map(c=>c.v))
    if(!posing)stepPolice(dt,out)
  }else if(!dragging)orbit+=dt*.23
  // The garage pauses a replay.
  if(!posing){trial.update(tuning&&played?0:dt,v,input,camera);company?.contest.update(v,camera,dt)}
  const locked=!!trial.target()||errand.busy||!!company?.contest.racing
  if(locked!==trialLocked){trialLocked=locked;photoBtn.disabled=locked}
  const score=still?undefined:scoreDrift(dt,v,!!trial.target()||!!company?.contest.racing||replaying||abduction.dead)
  if(!posing){
    // Only what is drifted on the ice counts for an errand.
    const {x,y,z}=v.pos,{banked,pot}=score&&cover(x,z,y)==='ice'?score:{banked:0,pot:0}
    errand.update(dt,v,camera,input,walker.active,{x,z,height:v.height,speed:v.speed,flash,banked,pot,course:v.angle-v.slip,police:policeNews?.end,gap:Math.min(...police.chasing.map(c=>c.v.pos.distanceTo(v.pos)))})
  }
  // Loaded ahead, so that climbing in takes no wait.
  if(walker.active){
    let next:Parked|undefined,d=12
    for(const p of everything)if(p.standing&&walker.pos.distanceTo(p.pos)<d){next=p;d=walker.pos.distanceTo(p.pos)}
    if(next)ensureRide(next).catch(()=>{})
  }
  updateActionHint()
  const riding=mounted&&!still&&!replaying,now=stuck(v,dt,input,riding)?'unstick':riding&&model.broken?.()&&mendable()?'mend':undefined
  if(now!==needs){needs=now;el('free').hidden=!needs;if(needs)put(el('free'),needs)}
  updateTow(mounted&&!still&&!trial.target()&&!company?.contest.racing&&!replaying)
  const p=v.pos,angle=v.angle
  const dx=Math.sin(angle),dz=-Math.cos(angle)
  const {flies}=v.ride
  const sled=v.ride.sled,[slope,rawBank]=sled?[v.pitch,v.roll]:attitude(p,dx,dz),tilt=sled?0:Math.atan(v.ramp)
  const path=v.airborne?T.MathUtils.clamp(v.vy*Math.sign(v.speed)/Math.max(12,Math.abs(v.speed)),-.24,.24):slope
  // Level the axles with the landing surface before the nose digs in.
  const clearance=v.airborne&&v.vy<0?p.y-firmAt(p.x,p.z,p.y):2
  const pitch=T.MathUtils.lerp(slope,T.MathUtils.damp(car.rotation.x-squat-tipped,path,13,dt),T.MathUtils.smoothstep(clearance,0,2))
  const bank=v.airborne?0:rawBank
  car.position.copy(p);car.position.y+=.028
  car.scale.y=1-v.dip*v.ride.squash
  if(flies)car.rotation.set(0,-angle,0)
  else if(sled){car.rotation.set(v.pitch,-angle,v.roll,'YXZ');poise(car,v)}
  else{
    const roll=bank-(v.pro?0:v.steer*Math.min(.047,Math.abs(v.speed)*.003)),level=car.rotation.z-lean
    // The pro body leans on springs, so its weight rolls over and rocks once when a slide changes sides.
    rocking+=(((v.pro?-.055*Math.tanh(felt.ay/5):0)-lean)*75-rocking*8)*dt
    lean+=rocking*dt
    squat=v.pro&&!v.airborne?felt.ax*.0025:0
    tipped=tilt
    car.rotation.set(pitch+squat+tipped,-angle,T.MathUtils.damp(level,roll,14,dt)+lean,'YXZ')
  }
  const braking=!flies&&mounted&&(input.brake||input.hand)
  brakes.color.set(braking?'#ff6655':'#ff0625')
  doing={dt,travelled,driven,input,braking,mounted,honking:mounted&&held('KeyH'),rider:mounted&&!tuning&&(posing||facing()<2),within:mounted&&!tuning&&!posing&&facing()===2}
  model.passenger?.(mounted&&!!company?.full);model.animate(v,doing)
  car.updateMatrixWorld();drawTrailers(v,walker.active?walker.pos:p,dt);roof.update(dt,v)
  const pulled=towing()
  towBack=T.MathUtils.damp(towBack,pulled?pulled.pole+pulled.ride.box.tail:0,3,dt)
  if(mounted&&!still&&!replaying)pad.feel(v,()=>[-1,1].filter(side=>rolling(side,v).on==='gravel').length/2)
  // The model has read the hit.
  v.crash=undefined
  person.update(walker,dt)
  const filmed=tuning||!seat?v:seat.v,back=!still&&(mounted||!!seat)&&held('KeyL'),shown=posing?0:back?Math.min(2,facing()):facing(),round=back?Math.PI:orbit
  zoom=T.MathUtils.damp(zoom,zoomTo,10,dt)
  indoors.value=+(shown===3&&!tuning&&(!walker.active||!!seat))
  if(walker.active&&!tuning&&!seat){
    updateFootCamera(walker,camera,dt,zoom)
    camera.clearViewOffset()
  }else if(back&&shown===2)astern(camera,ridden(),filmed)
  else if(filmed!==v)seat!.model.camera(camera,filmed,{orbit:round,mode:shown,tuning,guest:true,zoom,raise:back?0:raise,pitch:filmed.pitch,dt})
  else{
    // A sled's camera leans with the hill it is on, not with its nose, and through a jump it follows the arc.
    const rise=!sled?pitch:v.airborne?Math.atan(v.vy/Math.max(12,Math.abs(v.speed))):wrapAngle(v.pitch-v.nose)
    model.camera(camera,v,{orbit:round,mode:shown,tuning,pitch:rise,dt,back:back?0:towBack,zoom:posing?1:zoom,raise:posing||back?0:raise})
  }
  if(!walker.active||tuning||seat){
    // A dolly zoom under nitrous: the view opens while the camera closes in, so the car's tail keeps its size and the road stretches away.
    hurry=T.MathUtils.damp(hurry,Math.abs(filmed.speed),2.5,dt)
    rush=T.MathUtils.clamp(rush+(v.boost&&mounted&&!tuning?dt/.8:-dt/1.5),0,1)
    const lens=(tuning?48:lensOf(shown,camera.aspect,!!filmed.ride.sled))+hurry*.18,half=(deg:number)=>Math.tan(deg*Math.PI/360)
    camera.fov=lens+T.MathUtils.smoothstep(rush,0,1)*(shown===3?12:24)
    const ahead=camera.getWorldDirection(new T.Vector3).setY(0).normalize(),tail=Math.max(0,filmed.pos.clone().sub(camera.position).dot(ahead)-2.2)
    camera.position.addScaledVector(ahead,tail*(1-half(lens)/half(camera.fov)))
    // Upright, the whole vehicle needs a wider picture than the screen, above the card.
    if(tuning&&innerWidth<innerHeight)camera.setViewOffset(innerWidth,innerHeight,-.25*innerWidth,-.04*innerHeight,1.5*innerWidth,1.5*innerHeight)
    else if(tuning)camera.setViewOffset(innerWidth,innerHeight,-innerWidth*.17,0,innerWidth,innerHeight)
    else camera.clearViewOffset()
  }
  // The picture moves over into what the panel leaves free.
  if(posing)camera.setViewOffset(innerWidth,innerHeight,innerWidth<551?0:Math.min(170,innerWidth*.13),innerWidth<551?innerHeight*.2:0,innerWidth,innerHeight)
  const heard=seat?.v??v,{pos:from,ride:{idle}}=heard,inside=mounted||!!seat
  if(!still&&(inside||idle)){
    const volume=(inside?1:idle!)*Math.min(1,4.7*(inside?zoom:1)/camera.position.distanceTo(from))
    audio?.update({rpm:inside?engine.rpm:.15,speed:heard.speed,throttle:engine.throttle,slip:heard.slip,gear:engine.gear,nos:mounted&&v.boost,muted:muted||abduction.dead,vehicle:heard.ride.voice,surface:cover(from.x,from.z,from.y),winter,weather:worldWeather(),sled:{soft:heard.soft,volume},cues:cues(heard,seat?shotgun.driver!.input.hand:trial.keys()?.hand??held('Space'))})
  }
  if(!still)soundWeather(inside?heard:undefined)
  const focus=walker.active?walker.pos:p
  awaitLynx(focus)
  softbox.position.copy(camera.position);softbox.position.y+=2
  // On the road it is but a glimmer, or the ride would drag a pool of light through the black of the night. Whoever is on foot has no other light.
  softbox.intensity=(tuning?135:walker.active&&!seat?24:6)*(1-.8*daylight.value);softbox.distance=8
  const speeding=asleep?undefined:flashSpeeders(dt,v,softbox)
  flash=speeding?Math.round(Math.abs(v.speed)*3.6):0
  sky.sun.target.position.copy(focus)
  sky.sun.position.copy(focus).add(sunward.copy(sky.offset))
  const contacts=model.contacts()
  const skidding=v.ride.smokes&&mounted&&!still&&(slide||Math.abs(v.slip)>.24)&&Math.abs(v.speed)>6
  lightning(dt,camera);const hour=time;sky.update(camera,dt);if(time!==hour)repicture();heave();carried(dt,camera,focus);light.update(v,braking,skidding?contacts[2]:undefined,dt,focus)
  if(asleep&&fellLand)for(const live of fellLife)live(dt,camera.position)
  const cars=[...drivers.cars,...police.cars]
  drawPolice(still?0:dt);if(!still)hearPolice(dt,camera,police.chasing)
  if(!asleep){drivers.draw(v,focus);mirror(camera,focus,cars,v,braking,graphics.weather==='light')}
  if(!still&&!asleep){secrets(dt);hearTrains(dt,camera)}
  const wheels=pulled?wheelsOf(pulled,v):[]
  if(!asleep)groomed.update(focus)
  tracks.update(v,contacts,walker,mounted&&slide,wheels)
  snowfx.update(v,contacts,dt,braking,gas,mounted&&!still)
  whirl(tuning?0:dt,v)
  spray(v,[...contacts,...wheels],cars,camera,(scene.fog as T.FogExp2).color,braking,tuning?0:dt)
  syncLamps();shine(pool.spots)
  // These two follow the camera, which falls from far above on arrival.
  arrival.draw(camera,focus,scene.fog as T.FogExp2,()=>{
    moveMist(dt,camera.position,p.y,pool.spots,cars,graphics.weather==='light')
    fallRain(camera,inside&&!still&&shown===2&&!arrival.on,dt,graphics.weather==='light')
    return draw()
  })
  rearMirror(shown===3&&!tuning&&!arrival.on?{model:ridden(),v:filmed}:undefined)
  if(!still&&!replaying)watch(dt,v,current.name,walker.active,walker.distance,()=>cover(p.x,p.z,p.y)==='ice'&&onIceTrack(p.x,p.z))
  // A replay takes no second picture.
  if(speeding&&!replaying){win('photo');speedPicture.take(speeding,softbox,v,model.phone).then(keepShot,console.error)}
}
// One representative per unique material/instancing/shadow/vertex layout gets every pipeline ready without walking all 1,800 meshes.
// Hidden meshes (the other rides, the walker) are shown for the warm-up too; otherwise their first appearance compiles for seconds.
// Returns what puts all of them back.
function showAll(rest=true){
  const culled:T.Object3D[]=[],seen=new Set<string>(),hidden:T.Object3D[]=[]
  // But for the plants if they are off: their shaders can wait until the player turns them on.
  if(rest)scene.traverse(o=>{if(!o.visible&&!(o instanceof T.Light)&&(o!==plants.group||automatic||graphics.plants!=='off')){hidden.push(o);o.visible=true}})
  scene.traverseVisible(o=>{
    const m=(o as T.Mesh).material as T.Material|undefined
    if(!m||!o.frustumCulled||!o.layers.mask)return
    const key=kindOf(o,m)
    if(seen.has(key))return
    seen.add(key);o.frustumCulled=false;culled.push(o)
  })
  return ()=>{
    for(const o of culled)o.frustumCulled=true
    for(const o of hidden)o.visible=false
  }
}
await within(15000,'trains',trains.then(drawn=>{drawTrains=drawn}).catch(error=>trouble(`trains: ${error}`)))
// A phone's browser takes long over each pipeline, so there the load makes those of what one sees at first, and the rest follow while the game runs.
const putBack=showAll(!phone)
// three.js waits for the next picture after every 8 ms of this, but not on a page that nobody sees. Here only the bar moves, which finds time anyway.
Object.defineProperty(document,'hidden',{value:true,configurable:true})
// What takes longer than this goes on being made while the game runs. Meanwhile an iPhone draws a picture every few seconds, and that without a car or a road, so there it is worth the wait.
const late=!await within(phone?300000:45000,'warming',picture.compile(reached).then(()=>true))
Reflect.deleteProperty(document,'hidden')
const beside=(eye:T.PerspectiveCamera,w:number,h:number)=>{woods.see(eye);return picture.beside(eye,w,h)}
const rearMirror=createRearMirror((eye,w,h)=>{
  // All stands where the frame before has just put it.
  scene.matrixWorldAutoUpdate=false
  const drawn=beside(eye,w,h)
  scene.matrixWorldAutoUpdate=true
  return drawn
},sky.sun),speedPicture=createSpeedPicture(renderer,beside,sky.sun),keepShot=createAlbum()
await loaded('drawing')
// The second drawing has the shadows' pipelines. Each waits for the graphics card, which Safari gives up if it is kept busy for seconds.
await within(5000,'uploads',pipelines.drawn())
await within(15000,'shadows',drawAhead(share=>reached(share*.5)))
await within(5000,'first picture',pipelines.drawn())
await rest()
sky.sun.shadow.needsUpdate=true
picture.draw()
await within(5000,'second picture',pipelines.drawn())
reached(.7)
if(!phone)speedPicture.warm(speedCameras[0],softbox,v)
putBack()
const ready=new Set([picture.samples()])
// The style with all effects draws into another kind of target than the rest, and that takes every pipeline anew. They are made in the
// background as soon as it is chosen, or else each new thing would stop the game on the road.
function keepReady(){
  if(ready.has(picture.samples()))return
  ready.add(picture.samples())
  const putBack=showAll();picture.compile().catch(console.error);putBack()
}
if(phone||late){
  // What comes into sight before its pipeline is there, or casts its first shadow, is left out for a moment, since making it at once would stop the game.
  backend.createRenderPipeline=(o,made)=>makeNow(o,made??(o.scene===scene?[]:null))
}
pipelines.run()
// The online game, in free play only and if the page was built with a server's address, from when that answers.
let company:ReturnType<typeof import('./online/online.js').online>|undefined
const server:string|undefined=import.meta.env.VITE_SERVER
function me(){
  const {ride,speed,steer,lean,rpm,lift,sink,broken}=v,{x,y,z}=car.position,color=bus===model?+(kept('green')==='true'):current.name==='worksled'?paljuSled.paint:current.spot&&!ride.options.includes('paint')?current.spot.paint:parseInt(paintColor.slice(1),16)
  return {ride:current.name,paint:color,x,y,z,angle:Math.atan2(Math.sin(v.angle),Math.cos(v.angle)),pitch:car.rotation.x,roll:car.rotation.z,speed,steer,lean,rpm,lift,sink:v.down?OVER:sink,
    mounted:!walker.active,brake:doing.braking,gas:doing.input.gas,hand:doing.input.hand,shift:doing.input.shift,horn:doing.honking,aloft:v.airborne||v.height>0,broken:!!broken}
}
// A host that sleeps while nobody plays holds the first question until it is up, or turns it away.
async function meet(server:string,tries:number){
  if(await fetch(server+'/health',{signal:AbortSignal.timeout(6e4)}).then(({ok})=>ok,()=>false))company=(await import('./online/online.js')).online(server,{car,scene,panel,climb:hillClimb,vehicle:()=>v,pose,toWinter,garage:garageNames,named:rideName,fetch:name=>ensureRide(garageRides[name]),lend,giveBack,force,redraw:redrawAtlas,close:()=>{if(mode.open)mode.show()},camera,coaches,guests:drivers.guests,addBeam:drivers.addBeam,warmUp,me,blows:()=>model.blows?.()??[],ways:tracks.ways,
    solid:()=>mode.open||walker.active||trial.target()||errand.busy||replaying||arrival.on||abduction.dead||company?.contest.through?undefined:v,playing:()=>!mode.open,setSeason,repicture,film,climbIn,
    goBack(){board(true);mode.show()}})
  else if(tries>1)setTimeout(()=>meet(server,tries-1).catch(console.error),5e3)
}
if(server){
  leaderboards(rideName)
  // The host's log of who asked is all that tells how many play, so the story asks too, and needs no answer.
  whenPicked(()=>{if(playing==='free')meet(server,5).catch(console.error);else fetch(server+'/health').catch(()=>{})})
}
let last=performance.now(),next=0
function frame(now:number){
  // An iPad's screen may ask for 120 pictures a second, which only make it hot.
  if(phone&&now<next){requestAnimationFrame(frame);return}
  next=Math.max(next,now-12)+1000/60
  const start=performance.now(),gap=now-last,dt=Math.max(0,Math.min(.1,gap/1000));last=now
  thumbs?.update();pad.update(dt)
  // The maps show the others move while the player stands.
  if(company?.frame(dt,now)){lastMap=-1;redrawAtlas()}
  if(mode.open!=='map'){render(dt);keepReady();graphicsScreen.frame(now,gap,performance.now()-start,!mode.open&&!arrival.on&&!filming()&&pipelines.made===pipelines.asked)}
  requestAnimationFrame(frame)
}
// A first visit may still be waiting for the fall's pictures. Without them the map only fades.
await within(10000,'space',arrival.picture(onFell(v.pos.x,v.pos.z)).catch(error=>trouble(`space: ${error}`)))
// A phone has no dive during which the land round the vehicle could come, so it comes here, a little at a time.
await within(10000,'land',(async()=>{while(settling){render(0);await rest()}})())
settling=false
const asking=setInterval(()=>pad.update(.03),30)
await picked()
clearInterval(asking)
if(fresh&&playing==='story'&&!has('errand1'))errand.start(errands[0],true)
arrival.start(v.pos,v.angle,takeOff(),()=>{finish(`${pipelines.made} pipelines`);if(!phone)readyMap()})
// What driving throws away adds up too, and new shaders most of all.
if(phone){let asked=0,n=0;setInterval(()=>{if(asked<pipelines.asked||++n%6===0)void rest();asked=pipelines.asked},5000)}
last=performance.now()
frame(last)
// A phone that ran out of memory does so within seconds of the first pictures too.
setTimeout(()=>survived(phone),15e3)
if(location.hash==='#uutta'){
  history.replaceState(null,'',location.pathname+location.search)
  mode.show('map');ui.openPanel('info');(el('news') as HTMLDetailsElement).open=true
}
