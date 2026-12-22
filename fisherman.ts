import * as T from 'three/webgpu'
import {smoothstep,uv,vec3} from 'three/tsl'
import {ear} from './eggSounds.js'
import type {Egg,Models} from './eggs.js'
import {someone} from './peopleModel.js'
import {WATER_Y} from './pier.js'
import {createFisher,seat} from './river.js'
import {only,winter} from './season.js'
import {find,say} from './secrets.js'

// Draws whoever fishes through the ice; river.ts says where they sit and what they do. Positions are in their own frame: they
// sit at the origin and look towards -Z, with the hole 0.85 m ahead.
const {clamp,damp,lerp,smoothstep:ease}=T.MathUtils

function splash(level:number){
  const {audio,out}=ear(),noise=audio.createBuffer(1,audio.sampleRate*.7,audio.sampleRate),data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/audio.sampleRate*7)*(.6+.4*Math.sin(i/audio.sampleRate*90))
  const source=audio.createBufferSource(),dull=audio.createBiquadFilter(),gain=audio.createGain()
  source.buffer=noise;dull.frequency.value=1500;gain.gain.value=level
  source.connect(dull).connect(gain).connect(out);source.start()
}

export function addFisherman(scene:T.Scene,models:Models):Egg{
  const group=new T.Group(),body=someone({coat:0x3d4a2c,trousers:0x23262b,hat:0xa4551f,beard:true})
  group.position.set(seat.x,WATER_Y+.06,seat.z);group.rotation.y=-seat.yaw
  // Snow settles on the models' own material, but not on a fresh fish.
  const wet=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.3})
  const stand=(name:'pilkki'|'hauki')=>{
    const part=new T.Group()
    for(const {geometry,material} of models[name]){
      const mesh=new T.Mesh(geometry,name==='hauki'?wet:material)
      mesh.castShadow=mesh.receiveShadow=true
      part.add(mesh)
    }
    group.add(part)
    return part
  }
  stand('pilkki')
  const pike=stand('hauki'),dark=new T.MeshStandardMaterial({color:0x17181b,roughness:.5}),thread=new T.MeshBasicMaterial({color:0x9fb0bd})
  const stick=(r:number,m:T.Material)=>{const mesh=new T.Mesh(new T.CylinderGeometry(r*.5,r,1,6),m);group.add(mesh);return mesh}
  const rod=stick(.011,dark),line=stick(.0022,thread),up=new T.Vector3(0,1,0),along=new T.Vector3()
  function join(mesh:T.Mesh,a:T.Vector3,b:T.Vector3){
    along.subVectors(b,a)
    mesh.position.lerpVectors(a,b,.5);mesh.scale.y=Math.max(.001,along.length())
    mesh.quaternion.setFromUnitVectors(up,along.normalize())
  }
  // The lantern's light, on the ice but under the hole and the boots.
  const glow=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  glow.colorNode=vec3(.5,.27,.09).mul(smoothstep(0,.5,uv().sub(.5).length()).oneMinus().pow(2))
  const pool=new T.Mesh(new T.PlaneGeometry(6,6).rotateX(-Math.PI/2),glow)
  pool.position.set(-.34,-.03,-.75)
  group.add(pool,body.group)
  only(group,true)
  scene.add(group)

  const laid=pike.clone()
  laid.position.set(-.45,.09,-1.8);laid.rotation.set(-Math.PI/2,Math.PI/2,.15);laid.visible=pike.visible=false
  group.add(laid)
  const fisher=createFisher(),hole=new T.Vector3(0,.01,-.85),hand=new T.Vector3(),from=new T.Vector3(),to=new T.Vector3(),jaw=new T.Vector3(),turn=new T.Euler()
  let now=0,look=0,out=false
  return ({dt,p,v,walker,honking})=>{
    const dx=p.x-seat.x,dz=p.z-seat.z,away=Math.hypot(dx,dz)
    if(!winter||away>260)return
    now+=dt
    const starts=fisher.step(dt,{away,speed:Math.abs(walker.active?walker.speed:v.speed),honking})
    if(starts==='fist')say('fisherAngry')
    if(starts==='pull')out=false
    if(starts==='show'){find('fisher');say('fisherPike')}
    line.visible=true
    const {does,t}=fisher
    // From sitting to standing with the pike, and back.
    const rise=does==='pull'?ease(t,1.7,3):does==='show'?1-ease(t,4.8,6):0
    const haul=does==='pull'?ease(t,0,.5)*(1-ease(t,1.7,2.6)):0,tug=Math.sin(t*7.5)*haul
    const fist=does==='fist'?ease(t,0,.3)*(1-ease(t,2.6,3)):0
    const bob=(does==='jig'||does==='rest')?Math.max(0,Math.sin(now*1.3))*Math.sin(now*8.5):0
    // They look at whoever comes close, but at the fish when there is one.
    const bearing=Math.atan2(dx,-dz)-seat.yaw,side=Math.atan2(Math.sin(bearing),Math.cos(bearing))
    look=damp(look,does==='fist'||does==='jig'&&away<12&&fisher.quiet<4?clamp(side,-1.2,1.2):0,5,dt)
    const tilt=lerp(-.05-.2*haul+.12*tug,0,rise),armR=lerp(.42+.2*haul+.35*tug+.05*bob,2,rise),elbowR=lerp(.85+.25*haul+.12*bob,.05,rise)
    // Leaning turns them about their feet; the seat stays where it is.
    const x=-.2*rise,y=lerp(-.38,0,rise),z=lerp(-.9*Math.sin(tilt),-.35,rise)
    body.pose(x,y,z,{
      legL:lerp(1.4,.04,rise),legR:lerp(1.48,-.04,rise),kneeL:lerp(-1.3,0,rise),kneeR:lerp(-1.5,0,rise),
      armR,elbowR,armL:lerp(lerp(.5+.2*haul-.35*tug,1.6+.12*Math.sin(t*16),fist),.5,rise),elbowL:lerp(lerp(1+.25*haul,1.3+.4*Math.sin(t*16),fist),.9,rise),
      tilt,head:-look,girth:1.12,spread:.04,lit:.55,
    })
    const down=1.4-.27*Math.cos(armR)-.31*Math.cos(armR+elbowR),ahead=-.27*Math.sin(armR)-.31*Math.sin(armR+elbowR)
    hand.set(x+.215,y+down*Math.cos(tilt)-ahead*Math.sin(tilt),z+down*Math.sin(tilt)+ahead*Math.cos(tilt))
    const hauling=does==='pull'||does==='show'
    if(hauling)join(rod,from.set(.42,.03,-.1),to.set(.4,.03,-.6))
    else{
      to.set(.02,hand.y+.03+.05*bob,-.84);join(rod,hand,to)
      join(line,to,hole)
    }
    pike.visible=hauling
    if(!hauling)return
    // It comes up on the line, thrashes in the hand and is laid on the ice.
    const lay=does==='show'?ease(t,4.8,5.7):0,flail=does==='show'?Math.exp(-t*.55)*(1-lay):ease(t,1.7,2.4)
    jaw.set(hand.x*rise,hand.y-lerp(1.5,.04,does==='show'?1:ease(t,.6,2.9)),lerp(hole.z,hand.z,rise))
    join(line,hand,jaw)
    line.visible=!lay
    pike.position.lerpVectors(jaw,laid.position,lay)
    pike.quaternion.setFromEuler(turn.set(.3*Math.sin(t*13)*flail,.7*Math.sin(t*4),.3*Math.sin(t*17)*flail)).slerp(laid.quaternion,lay)
    if(does==='show'&&t>5.7)laid.visible=true
    if(does==='pull'&&t>1.9&&!out){out=true;splash(.5)}
  }
}
