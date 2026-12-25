import * as T from 'three/webgpu'
import {attribute,cos,float,mix,modelPosition,positionGeometry,positionLocal,sin,smoothstep,step,time,transformNormalToView,varying,vec3} from 'three/tsl'
import {altitude} from '../map/elevation.js'
import {modelAt,type LandmarkModel} from '../town/landmarks.js'
import type {models as loaded} from '../render/models.js'
import {PIER_YAW} from '../map/pier.js'
import town from '../map/town.js'
import {blown,gust,wind} from './weather.js'

// What the wind moves about the town besides the plants: flags, shop banners, overhead wires and moored boats. All of it
// moves in the vertex stage.

// The flagpoles of modelled buildings, in the model's Sculta frame: x, y and the height of the top.
const poles:Partial<Record<LandmarkModel,[x:number,y:number,top:number][]>>={
  townhall:[[17.8,32,11.95],[21.4,32,11.95],[25,32,11.95]],
  toimintakeskus:[[38.7,-9.7,10.7]],
  kivikoulu:[[-3,-6.5,8.85]],
  'kaisajoen-koulu':[[-6.3,15.8,8.55]],
}
// Shop banners, which are part of their building's model: the poles they hang on, the lowest and highest point of the cloth,
// how far it reaches out from the pole, and whether an arm holds its upper edge.
type Banner={poles:[x:number,y:number][],from:number,to:number,reach:number,arm:boolean}
const banners:Partial<Record<LandmarkModel,Banner>>={
  kmarket:{poles:[[-2.58,4.35],[-2.58,.63],[-2.58,-3.09]],from:5.5,to:9.4,reach:1.25,arm:false},
  sale:{poles:[[61,-12],[61,-9],[61,-6]],from:5.7,to:9.02,reach:1.05,arm:true},
  'louen-sale':{poles:[[27.2,10.5],[27.2,13],[27.2,15.5]],from:5.5,to:8.5,reach:1,arm:false},
}

// The Finnish flag, 11 by 18 with a blue cross. `u` runs from the pole to the free end and `v` from the lower edge up.
function finnish(){
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.85}),u=positionGeometry.x,v=positionGeometry.y,size=attribute<'float'>('size','float')
  const long=size.mul(18/11),g=gust(modelPosition),air=wind.mul(g.mul(.45).add(.75))
  // It hangs in folds by the pole in calm air and lifts with the wind. Waves run along it, wider towards the free end.
  const lift=smoothstep(.1,.72,air),fall=mix(1.42,.1,lift),reach=cos(fall).max(.16),run=blown.mul(.95).add(time.mul(.7)),far=u.mul(u.mul(-.35).add(1.35))
  const a=u.mul(mix(5,8.5,lift)).sub(run).add(v.mul(1.1)),b=u.mul(15).sub(run.mul(1.7)).sub(v.mul(2)),wide=mix(.055,.1,lift),fine=lift.mul(.022).add(.006)
  const side=sin(a).mul(wide).add(sin(b).mul(fine)).mul(far).mul(long)
  const sag=sin(fall).mul(u).mul(long).add(sin(run.mul(.8).sub(u.mul(6))).mul(far).mul(lift).mul(.05).mul(size))
  // Hanging, the cloth gathers: its lower corner stays by the pole.
  material.positionNode=vec3(u.mul(reach).mul(long).mul(v.mul(.3).mul(lift.oneMinus()).add(1)),v.sub(1).mul(size).sub(sag.mul(mix(.62,1,lift))),side)
  const slope=cos(a).mul(wide).mul(8).add(cos(b).mul(fine).mul(15)).mul(far).div(reach.max(.4))
  material.normalNode=transformNormalToView(vec3(slope.negate(),sin(a).mul(.12),1).normalize())
  const band=(at:T.Node<'float'>,from:number,to:number)=>step(from,at).mul(step(at,float(to)))
  const x=varying(u).mul(18),y=varying(v).mul(11)
  material.colorNode=mix(vec3(.86,.87,.88),vec3(.0,.055,.27),band(x,5,8).max(band(y,4,7)))
  return material
}

/** Raises the Finnish flag on the flagpoles, and cuts the shops' banners out of their models so that they can move. */
export function addFlags(scene:T.Scene,models:typeof loaded){
  const flag=finnish(),shape=new Map<number,T.BufferGeometry>()
  function sheet(size:number){
    const geo=new T.PlaneGeometry(1,1,18,6).translate(.5,.5,0)
    geo.setAttribute('size',new T.Float32BufferAttribute(Array<number>(geo.attributes.position.count).fill(size),1))
    geo.boundingSphere=new T.Sphere(new T.Vector3(0,-size,0),size*3)
    shape.set(size,geo)
    return geo
  }
  for(const [,name,[[x,z],[u,v]]] of town.buildings){
    const model=modelAt.get(name)
    if(!model)continue
    const yaw=Math.atan2(x-u,z-v),y=altitude(x,z)-.66
    for(const [a,b,top] of poles[model]??[]){
      const size=Math.round(top/.6)/10,mesh=new T.Mesh(shape.get(size)??sheet(size),flag)
      mesh.position.set(a,top-.1,-b).applyAxisAngle(new T.Vector3(0,1,0),yaw).add(new T.Vector3(x,y,z))
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
    }
    const banner=banners[model]
    if(banner)for(const part of [...models[model].parts,{geometry:models[model].solid.now(),material:models[model].solid.material}]){
      const cloth=cut(part.geometry,banner,yaw)
      if(!cloth)continue
      const mesh=new T.Mesh(cloth,waving(part.material))
      mesh.position.set(x,y,z);mesh.rotation.y=yaw
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
    }
  }
}
// Takes the triangles of the banners out of a model and returns them by themselves. `free` tells the shader which way the
// wind pushes each point, and how far that point can go.
function cut(geometry:T.BufferGeometry,{poles,from,to,reach,arm}:Banner,yaw:number){
  const at=geometry.attributes.position,index=geometry.index?.array??Array.from({length:at.count},(_,i)=>i),free=new Float32Array(at.count*4)
  const loose=(i:number)=>{
    const x=at.getX(i),y=at.getY(i),z=at.getZ(i)
    if(y<from||y>to)return false
    const [a,b]=poles.reduce((p,q)=>Math.hypot(x-p[0],z+p[1])<Math.hypot(x-q[0],z+q[1])?p:q),dx=x-a,dz=z+b,d=Math.hypot(dx,dz)
    if(d>reach)return false
    // Across the cloth, on the side that the wind along the map's +x blows it to.
    const across=[-dz/(d||1),dx/(d||1)],push=across[0]*Math.cos(yaw)+across[1]*Math.sin(yaw),side=push<0?-1:1
    const give=(d/reach)**1.4*(arm?(to-y)/(to-from):1)
    free.set([across[0]*side,across[1]*side,give,Math.abs(push)],i*4)
    return true
  }
  const kept:number[]=[],taken:number[]=[]
  for(let i=0;i<index.length;i+=3){
    const corners=[index[i],index[i+1],index[i+2]]
    ;(corners.every(loose)?taken:kept).push(...corners)
  }
  if(!taken.length)return
  const cloth=new T.BufferGeometry()
  cloth.attributes={...geometry.attributes,free:new T.BufferAttribute(free,4)}
  cloth.setIndex(taken)
  // Only what the banners themselves cover, or their mesh would be as large as the building.
  cloth.boundingSphere=new T.Box3().setFromPoints(taken.map(i=>new T.Vector3().fromBufferAttribute(at,i))).getBoundingSphere(new T.Sphere())
  geometry.setIndex(kept)
  return cloth
}
function waving(material:T.Material){
  const cloth=material.clone() as T.MeshStandardNodeMaterial,free=attribute<'vec4'>('free','vec4'),p=positionGeometry
  const hard=wind.mul(wind).mul(gust(modelPosition).mul(.7).add(.3))
  const flap=sin(blown.mul(.9).add(time.mul(.6)).sub(free.z.mul(3.5)).add(p.y.mul(1.1)).add(p.x.add(p.z).mul(.4)))
  const push=hard.mul(free.w).mul(.4).add(flap.mul(hard.mul(.17).add(wind.mul(.03)))).mul(free.z)
  cloth.positionNode=positionLocal.add(vec3(free.x,0,free.y).mul(push))
  return cloth
}

/** Overhead wires swinging sideways about the line between their ends. `slack` holds which way is across, how far a point hangs below that line, and a phase. */
export function swinging(){
  const slack=attribute<'vec4'>('slack','vec4'),g=gust(positionLocal)
  const angle=slack.x.mul(wind).mul(wind).mul(g.mul(.6).add(.2)).add(sin(time.mul(1.9).add(slack.w)).mul(wind).mul(wind).mul(.16))
  return positionLocal.add(vec3(slack.x.mul(angle),angle.mul(angle).mul(.5),slack.y.mul(angle)).mul(slack.z))
}

/** The look of the marina's boats, each of which rocks at its mooring by itself. */
export function afloat(material:T.Material){
  const boat=material.clone() as T.MeshStandardNodeMaterial,p=positionGeometry
  // The boats lie 2.82 m apart along the jetty, their middles 3.8 m out from it.
  const berth=p.x.add(6.71).div(2.82).round(),x=p.x.sub(berth.mul(2.82).sub(6.71)),z=p.z.sub(3.8),t=time.add(berth.mul(2.7)),sea=wind.mul(wind).mul(.9).add(.06)
  const roll=sin(t.mul(1.7)).add(sin(t.mul(1.13)).mul(.6)).mul(sea).mul(.055),pitch=sin(t.mul(1.35).add(1)).mul(sea).mul(.022)
  const heave=sin(t.mul(1.05).add(2)).mul(sea).mul(.05),dx=p.y.mul(roll).negate()
  boat.positionNode=positionLocal.add(vec3(dx.mul(Math.cos(PIER_YAW)),heave.add(x.mul(roll)).add(z.mul(pitch)),dx.mul(-Math.sin(PIER_YAW))))
  return boat
}
