import * as T from 'three/webgpu'
import {abs,cameraPosition,color,dot,exp,float,fract,length,mix,normalView,normalize,positionLocal,positionView,positionWorld,sin,smoothstep,time,uniform,uv,vec2} from 'three/tsl'
import {daylight} from '../weather/daytime.js'
import {ear} from '../sound/eggSounds.js'
import type {Egg,Models} from './eggs.js'
import {body as felt} from '../rides/pro.js'
import {find} from './secrets.js'
import {groundHeight} from '../map/surfaces.js'

// A light that hovers at night over the open middle of the sawmill's log yard. Whoever gets under it has their engine
// die, and wakes up somewhere else.
export const spot={x:2048,z:-20}
const HOVER=20,BEAM=6.2
/** Where one may wake up: on roads, far from the sawmill. */
export const wakings:[x:number,z:number][]=[[1445,-734],[1212,-972],[247,80],[-922,63],[1857,-1553],[1989,-1908],[1319,107],[1840,694]]

/** What the light does to the vehicle: `dead` cuts its engine, controls and sound, and its lamps shine at `power`. `stop` ends it, whatever it was up to. */
export const abduction={dead:false,power:1,stop(){}}
// Seconds after the engine dies: all is white, and the player is gone.
const WHITE=3.1,GONE=3.5,CLEAR=5.4

export function addUfo(scene:T.Scene,models:Models,move:(x:number,z:number)=>void):Egg{
  const group=new T.Group(),saucer=new T.Group(),floor=groundHeight(spot.x,spot.z),swell=uniform(1)
  group.position.set(spot.x,floor,spot.z);saucer.position.y=HOVER
  group.add(saucer)
  // Clones, because snow settles on the shared material.
  for(const {geometry,material} of models.ufo)saucer.add(new T.Mesh(geometry,material.clone()))
  const glow={transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,side:T.DoubleSide} as const,mint=color(0x9dffe2)
  // Thins out in the distance as the fog would have it.
  const near=exp(length(positionView).mul(.0052).pow2().negate())
  const cone=new T.CylinderGeometry(1.9,BEAM,HOVER,64,1,true).translate(0,HOVER/2,0),beam=new T.MeshBasicNodeMaterial(glow)
  // Brightest where one looks through the most of it, with slow rings running down.
  const through=abs(dot(normalize(normalView),normalize(positionView))),high=positionLocal.y.div(HOVER)
  const rings=smoothstep(.0,.5,abs(fract(high.mul(5).add(time.mul(.35))).sub(.5))).mul(.35).add(.8)
  beam.colorNode=mint.mul(through.pow(1.6)).mul(high.mul(high).mul(.5).add(.1)).mul(smoothstep(0,.06,high)).mul(rings).mul(sin(time.mul(2.1)).mul(.08).add(1)).mul(swell).mul(near)
  group.add(new T.Mesh(cone,beam))
  // The lit patch lies on the yard as it slopes.
  const disc=new T.RingGeometry(.01,BEAM*1.5,48,12).rotateX(-Math.PI/2),at=disc.attributes.position
  for(let i=0;i<at.count;i++)at.setY(i,groundHeight(spot.x+at.getX(i),spot.z+at.getZ(i))-floor+.06)
  const patch=new T.MeshBasicNodeMaterial({...glow,polygonOffset:true,polygonOffsetFactor:-2})
  const out=length(positionLocal.xz)
  patch.colorNode=mint.mul(smoothstep(BEAM*1.5,BEAM*.75,out).mul(.3).add(exp(out.mul(-.45)).mul(.12))).mul(swell).mul(near)
  group.add(new T.Mesh(disc,patch))
  // A haze round the saucer, which shows from the road.
  const haze=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})
  haze.colorNode=mix(mint,color(0xffb060),.25).mul(exp(length(uv().sub(.5)).mul(-9)).sub(.011).max(0)).mul(.3).mul(swell)
  haze.scaleNode=vec2(34,20)
  const halo=new T.Sprite(haze)
  halo.position.y=HOVER+1
  group.add(halo)
  scene.add(group)

  const flash=document.createElement('div')
  flash.id='flash'
  document.body.append(flash)
  let sounds:ReturnType<typeof voices>|undefined
  // `t` counts from the moment the engine dies; `gone` is how long the light stays away.
  let t=-1,gone=0,now=0
  abduction.stop=()=>{
    t=-1;swell.value=1
    abduction.dead=false;abduction.power=1
    flash.style.opacity='0'
    sounds?.set(0,false)
  }
  return ({dt,p,v,racing})=>{
    now+=dt
    if(gone>0)gone-=dt
    const here=group.visible=gone<=0&&daylight.value<.5,d=Math.hypot(p.x-spot.x,p.z-spot.z)
    if(t>=GONE){
      t+=dt
      if(t>=CLEAR)abduction.stop();else flash.style.opacity=String(1-T.MathUtils.smoothstep(t,GONE+.5,CLEAR))
      return
    }
    if(!here||racing||t>=0&&d>45){if(t>=0||sounds)abduction.stop();return}
    saucer.rotation.set(Math.sin(now*.7)*.06,now*.35,Math.cos(now*.53)*.06)
    saucer.position.y=HOVER+Math.sin(now*.9)*.35
    if(t<0&&d<BEAM&&p.y<floor+HOVER)t=0
    const loud=Math.max(0,1-d/150)**2
    if(loud)sounds??=voices()
    sounds?.set(loud,t>=0)
    if(t<0)return
    t+=dt
    abduction.dead=true
    // The lamps falter and go out.
    abduction.power=Math.max(0,1-t/1.8)*(.55+.45*Math.sin(now*31)*Math.sin(now*13))
    v.speed=T.MathUtils.damp(v.speed,0,2.6,dt)
    if(v.pro)felt.wheel=v.speed
    swell.value=1+3*T.MathUtils.smoothstep(t,.4,WHITE)
    flash.style.opacity=String(T.MathUtils.smoothstep(t,1.9,WHITE))
    if(t<GONE)return
    // The teleport ends every mode, this one too.
    move(...wakings[Math.floor(Math.random()*wakings.length)])
    abduction.stop()
    flash.style.opacity='1'
    t=GONE;gone=180
    find('ufo')
  }
}

// A low, beating hum and the crackle of a radio that has lost its station.
function voices(){
  const {audio,out}=ear(),gain=(to:AudioNode)=>{const g=audio.createGain();g.gain.value=0;g.connect(to);return g}
  const hum=gain(out),soft=audio.createBiquadFilter()
  soft.frequency.value=420;soft.connect(hum)
  for(const pitch of [55,55.7,82.6,165.9]){
    const tone=audio.createOscillator()
    tone.type='sawtooth';tone.frequency.value=pitch
    tone.connect(soft);tone.start()
  }
  const sway=audio.createOscillator(),depth=audio.createGain()
  sway.frequency.value=.4;depth.gain.value=170
  sway.connect(depth).connect(soft.frequency);sway.start()
  const noise=audio.createBufferSource(),buffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate),band=audio.createBiquadFilter(),crackle=gain(out)
  const pcm=buffer.getChannelData(0)
  for(let i=0;i<pcm.length;i++)pcm[i]=Math.random()*2-1
  noise.buffer=buffer;noise.loop=true
  band.type='bandpass';band.frequency.value=1900;band.Q.value=.8
  noise.connect(band).connect(crackle);noise.start()
  return {set(near:number,lost:boolean){
    hum.gain.setTargetAtTime(near*(lost?.16:.07),audio.currentTime,.15)
    crackle.gain.setTargetAtTime(lost?Math.random()<.35?.05+.16*Math.random():.012:0,audio.currentTime,.012)
  }}
}
