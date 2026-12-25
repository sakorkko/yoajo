import * as T from 'three/webgpu'
import {ear} from '../sound/eggSounds.js'
import type {Egg,Models} from './eggs.js'
import {rideMaterial} from '../render/models.js'
import {WATER_Y} from '../map/pier.js'
import {duckAt} from './river.js'
import {only,snow} from '../weather/season.js'
import {find} from './secrets.js'

// Draws the giant rubber duck on the Kemijoki, in reach of everyone who comes down to the shore. It turns to look at them and squeaks
// back at a horn. In winter it sits frozen in the ice with a hat on.

// Air pressed out through a small hole, and let back in.
function squeak(level:number){
  const {audio,out}=ear(),from=audio.currentTime
  for(const [at,long,low,high] of [[0,.16,620,1180],[.21,.24,1050,540]]){
    const tone=audio.createOscillator(),reed=audio.createOscillator(),rough=audio.createGain(),band=audio.createBiquadFilter(),gain=audio.createGain(),t=from+at
    tone.type='sawtooth';tone.frequency.setValueAtTime(low,t);tone.frequency.exponentialRampToValueAtTime(high,t+long*.6)
    reed.frequency.value=74;rough.gain.value=90;reed.connect(rough).connect(tone.frequency)
    band.type='bandpass';band.frequency.value=1700;band.Q.value=1.4
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level,t+.015);gain.gain.setValueAtTime(level,t+long*.6);gain.gain.linearRampToValueAtTime(0,t+long)
    tone.connect(band).connect(gain).connect(out)
    for(const o of [tone,reed]){o.start(t);o.stop(t+long)}
  }
}

export function addDuck(scene:T.Scene,models:Models):Egg{
  const group=new T.Group(),hat=new T.Group()
  for(const [name,to] of [['ankka',group],['pipo',hat]] as const)for(const {geometry} of models[name]){
    const mesh=new T.Mesh(geometry,rideMaterial)
    mesh.castShadow=mesh.receiveShadow=true
    to.add(mesh)
  }
  hat.position.set(0,3.72,-1.02);hat.rotation.set(.16,0,.14)
  group.add(hat);only(hat,true)
  group.position.set(duckAt.x,WATER_Y,duckAt.z);group.rotation.y=-duckAt.yaw
  scene.add(group)
  let now=0,yaw=duckAt.yaw,wait=0,hop=1,met=false
  return ({dt,p,honking})=>{
    const dx=p.x-duckAt.x,dz=p.z-duckAt.z,away=Math.hypot(dx,dz)
    if(away>900)return
    now+=dt;wait-=dt;hop=Math.min(1,hop+dt/.7)
    const afloat=1-snow.value,to=away<90?Math.atan2(dx,-dz):duckAt.yaw+.5*Math.sin(now*.07),want=duckAt.yaw+Math.atan2(Math.sin(to-duckAt.yaw),Math.cos(to-duckAt.yaw))*afloat
    yaw=T.MathUtils.damp(yaw,want,.7,dt)
    group.position.y=WATER_Y+afloat*(.08*Math.sin(now*1.1)+1.8*hop*(1-hop))
    group.rotation.set(afloat*.035*Math.sin(now*.9),-yaw,afloat*.045*Math.sin(now*1.3),'YXZ')
    // It greets whoever comes, and answers every horn.
    if(away>70)met=false
    const near=away<duckAt.near&&!met
    if(wait>0||!near&&!(honking&&away<160))return
    squeak(.22*Math.max(.15,1-away/170))
    wait=1.2;hop=0
    if(near){met=true;find('duck')}
  }
}
