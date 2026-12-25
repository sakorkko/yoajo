import * as T from 'three/webgpu'
import type {Egg,Models} from '../secrets/eggs.js'
import {rideMaterial} from '../render/models.js'
import {someone} from '../people/peopleModel.js'
import {chase,followWheels,type RideModel} from './rideModel.js'
import {KICK} from './rides.js'
import {find,has} from '../secrets/secrets.js'
import {groundHeight} from '../map/surfaces.js'
import {SKI,type Contact} from '../snow/trails.js'

const {lerp,smoothstep,clamp}=T.MathUtils

// The kick-sled that stands forgotten in the hay barn on Kaasilantie, facing its door. Whoever walks up to it has it in the garage for good.
export const sledAt={x:2042.11,z:-1925.87,yaw:.5}

function sled(models:Models){
  const group=new T.Group()
  for(const {geometry} of models['kick-sled']){
    const mesh=new T.Mesh(geometry,rideMaterial)
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  return group
}

export function hideSled(scene:T.Scene,models:Models):Egg{
  if(has('sled'))return ()=>{}
  const group=sled(models),{x,z,yaw}=sledAt
  group.position.set(x,groundHeight(x,z)+.075,z);group.rotation.y=yaw
  scene.add(group)
  return ({p,walker})=>{
    if(!group.visible||!walker.active||Math.hypot(p.x-x,p.z-z)>1.6)return
    group.visible=false
    find('sled')
  }
}

/** The kick-sled as a ride. The rider stands on the left runner and kicks with the right foot, as far into a kick as `v.rpm` says. */
export function createPotkuri(models:Models):RideModel{
  const group=sled(models),rider=someone({coat:0x23636b,trousers:0x232a36,hat:0xb3262e})
  const torch=new T.SpotLight(0xe4f6ff,70,34,.5,.75,1.4)
  torch.position.set(-.1,1.6,-.2);torch.target.position.set(0,0,-8)
  group.add(rider.group,torch,torch.target)
  const contacts=[-.2,.2].map((x):Contact=>[x,-.45,.05,SKI])
  return {
    group,contacts:()=>contacts,
    animate(v,{rider:shown,dt}){
      rider.group.visible=shown
      group.rotation.z=T.MathUtils.damp(group.rotation.z,-v.steer*Math.min(.13,Math.abs(v.speed)*.03),8,dt)
      const f=v.rpm,moving=smoothstep(Math.abs(v.speed),.1,.6)
      // The free leg swings back along the ground, comes forward bent, and hangs behind while gliding.
      const back=f<KICK?smoothstep(f,0,KICK):1-smoothstep(f,KICK,1),dip=Math.sin(Math.PI*clamp(f/KICK,0,1))
      const legL=.12+.2*dip,kneeL=-.18-.42*dip
      const legR=lerp(.3,-.85,back)*moving,kneeR=(f<KICK?-.12:-.12-1.05*Math.sin(Math.PI*(f-KICK)/(1-KICK)))*moving
      // The left foot stays on its peg.
      rider.pose(-.105,.05+.42*Math.cos(legL)+.48*Math.cos(legL+kneeL)-.9,.53,{legL,kneeL,legR,kneeR,armL:.6+.1*dip,armR:.6+.1*dip,elbowL:.12+.2*dip,elbowR:.12+.2*dip,tilt:-.25-.06*dip,head:-v.steer*.35,spread:0,lit:.35})
    },
    camera(camera,v,view){
      const {tuning,mode}=view,first=!tuning&&mode===2
      chase(camera,v,view,followWheels(v,view),first?-.05:tuning?3.2:mode?6:4.45,first?1.66:tuning?1.22:mode?3.1:1.98,tuning?0:5.5,tuning?.78:first?.95:.94)
    },
  }
}
