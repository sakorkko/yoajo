import * as T from 'three/webgpu'
import {need,Beat,createWipers,glassOf,screens} from '../rides/wipers.js'
import {ear} from '../sound/eggSounds.js'
import {batchTree,clear,loadCar} from '../render/models.js'
import type {Patrol} from './police.js'
import {turnWheels} from '../rides/rideModel.js'
import {paint} from '../render/stage.js'
import {firmAt} from '../snow/snowpack.js'

// The police's two patrol cars: one model made at loading and copied, with its blue lamps, their light on the road and the siren.
// Nothing here is a light of the scene.
const model=loadCar('police-car')
const BLUE=0x1a4dff

/** Adds the cars, whose `mesh` police.ts moves. `addBeam` lays the headlights' light on the road. Returns what draws them each frame. */
export async function policeModel(scene:T.Scene,cars:readonly Patrol[],addBeam:(to:T.Object3D,half:number)=>void){
  const body=await model,corners=['fl','fr','rl','rr'].map(at=>`wheel_${at}`)
  const lens=()=>new T.MeshBasicMaterial({color:BLUE,toneMapped:false}),lamps=[lens(),lens()] as const
  const head=new T.MeshBasicMaterial({color:0xe6faff}),lit=new T.MeshBasicMaterial({color:0xf01025}),braking=new T.MeshBasicMaterial({color:0xff7350})
  body.getObjectByName('wipers')!.removeFromParent()
  const wheels=corners.map(name=>body.getObjectByName(name)!)
  batchTree(body,{headglow:head,tailglow:lit,glass:clear,blue_l:lamps[0],blue_r:lamps[1]},new Set(wheels))
  for(const wheel of wheels){batchTree(wheel,{});wheel.rotation.order='YXZ'}
  const wiper=createWipers(screens['car-estate'],glassOf(body.children as T.Mesh[],clear.name)),beat=new Beat()
  body.add(wiper.mesh)
  addBeam(body,2.36)

  const spot=paint(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'#fff');g.addColorStop(.12,'#8fb0ff');g.addColorStop(.4,'#2347d055');g.addColorStop(1,'#1030a000')
    c.fillStyle=g;c.fillRect(0,0,64,64)
  })
  const glow={map:spot,transparent:true,depthWrite:false,blending:T.AdditiveBlending}
  // They flash by day too, only fainter on the ground.
  const flares=lamps.map(()=>new T.SpriteMaterial({...glow,userData:{fades:true}})),pool=new T.MeshBasicMaterial({...glow,color:0x5577ff})
  const lights=new T.Group(),ground=new T.Mesh(new T.PlaneGeometry(15,15).rotateX(-Math.PI/2),pool)
  ground.position.y=.09;lights.name='lights';lights.add(ground)
  for(const [i,material] of flares.entries()){
    const flare=new T.Sprite(material)
    flare.position.set(i?.365:-.365,1.56,.1);flare.scale.setScalar(2.6);lights.add(flare)
  }
  body.add(lights)

  const made=cars.map(({mesh,n},i)=>{
    const group=i?body.clone():body
    // Invented, and with an Ö, as the player's own.
    const plate=new T.MeshBasicMaterial({map:paint(256,61,(c,w,h)=>{
      c.fillStyle='#e8ecf0';c.fillRect(0,0,w,h);c.fillStyle='#12409a';c.fillRect(0,0,28,h)
      c.fillStyle='#091021';c.font='bold 49px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(`PÖL-${112+n}`,142,33,208)
    })})
    for(const [y,z] of [[.412,-2.379],[.8,2.351]]){
      const sign=new T.Mesh(new T.PlaneGeometry(.46,.11),plate)
      sign.position.set(0,y,z);if(z<0)sign.rotation.y=Math.PI
      group.add(sign)
    }
    mesh.add(group);mesh.visible=false;mesh.rotation.order='YXZ'
    scene.add(mesh)
    return {wheels:corners.map(name=>group.getObjectByName(name)!),rear:group.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&o.material===lit),lights:group.getObjectByName('lights')!}
  })
  let time=0
  return (dt:number)=>{
    time+=dt
    // Two quick flashes on one side, then two on the other.
    const phase=time*2.1%1,flash=(side:number)=>+(phase*2>side&&phase*2<side+1&&phase*8%2<1.25)
    for(const [i,lamp] of lamps.entries()){
      const on=cars.some(c=>c.doing==='chase')?flash(i):0
      lamp.color.set(BLUE).multiplyScalar(on?1.6:.22);flares[i].opacity=on
    }
    pool.opacity=.55*Math.max(flash(0),flash(1))
    if(cars.some(c=>c.mesh.visible)&&beat.tick(dt,need()))wiper.lay(beat.across)
    for(const [i,car] of cars.entries()){
      const {mesh,v,doing}=car,{wheels,rear,lights}=made[i],way=v.speed*dt
      mesh.visible=doing!=='away'
      if(!mesh.visible)continue
      const {x,y,z}=v.pos,s=Math.sin(v.angle),c=Math.cos(v.angle)
      const slope=(a:number,b:number)=>firmAt(x+a,z+b,y+.4)-firmAt(x-a,z-b,y+.4)
      mesh.rotation.set(Math.atan(slope(s*1.4,-c*1.4)/2.8),-v.angle,-Math.atan(slope(c*.8,s*.8)/1.6))
      mesh.position.y=y
      turnWheels(wheels,v,{travelled:way,driven:way},wheels[0].position.y)
      for(const lamp of rear)lamp.material=car.brake>0?braking:lit
      lights.visible=doing==='chase'
    }
  }
}

/** Sounds the siren of the nearest car that gives chase, heard from the camera. Left uncalled, it falls silent. */
export function siren(){
  let made:{audio:AudioContext,tone:OscillatorNode,sweep:OscillatorNode,filter:BiquadFilterNode,gain:GainNode,pan:StereoPannerNode}|undefined,before=0
  function voice(){
    const {audio,out}=ear(),tone=audio.createOscillator(),sweep=audio.createOscillator(),depth=audio.createGain(),filter=audio.createBiquadFilter(),gain=audio.createGain(),pan=audio.createStereoPanner()
    tone.type='sawtooth';sweep.type='triangle';depth.gain.value=330;filter.type='lowpass';gain.gain.value=0
    sweep.connect(depth).connect(tone.frequency);tone.connect(filter).connect(gain).connect(pan).connect(out)
    tone.start();sweep.start()
    return {audio,tone,sweep,filter,gain,pan}
  }
  const right=new T.Vector3()
  return (dt:number,camera:T.Camera,chasing:readonly Patrol[])=>{
    if(!chasing.length||!navigator.userActivation.hasBeenActive)return
    const {audio,tone,sweep,filter,gain,pan}=made??=voice(),t=audio.currentTime,ears=camera.position
    const [car,d]=chasing.map(c=>[c,c.v.pos.distanceTo(ears)] as const).sort((a,b)=>a[1]-b[1])[0]
    // Higher as it comes and lower as it goes.
    const shift=343/(343-T.MathUtils.clamp((before-d)/Math.max(dt,.004),-50,50))
    before=d
    tone.frequency.setTargetAtTime(930*shift,t,.08)
    // A long wail, and a quick one every few seconds.
    sweep.frequency.setTargetAtTime(t%9<6?.3:3.1,t,.1)
    filter.frequency.setTargetAtTime(700+2600/(1+d/60),t,.1)
    right.setFromMatrixColumn(camera.matrixWorld,0)
    const {x,z}=car.v.pos
    pan.pan.setTargetAtTime(T.MathUtils.clamp(((x-ears.x)*right.x+(z-ears.z)*right.z)/(d+6),-1,1)*.8,t,.05)
    // It fades out by itself unless the next frame sets it again.
    gain.gain.cancelScheduledValues(t);gain.gain.setTargetAtTime(.1/(1+(d/45)**1.5),t,.08);gain.gain.setTargetAtTime(0,t+.35,.15)
  }
}
