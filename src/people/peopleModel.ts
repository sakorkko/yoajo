import * as T from 'three/webgpu'
import {Fn,attribute,cameraPosition,cos,dot,float,instancedDynamicBufferAttribute,mix,normalGeometry,normalLocal,normalize,positionGeometry,sin,smoothstep,step,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {carries,createPeople,type Passing,type Person} from './people.js'
import {autumn,snow,winter} from '../weather/season.js'
import {rain,wind} from '../weather/weather.js'
import {driverPart} from '../render/models.js'
import type {Vehicle} from '../rides/driving.js'
import {lampAt,lampDir} from '../render/lights.js'

// The townspeople's bodies: one jointed figure and one dog, each a single instanced mesh posed in the vertex stage.
// A figure carries every garment there is; a bit per garment says which of them someone wears, and the rest shrink to nothing.
export enum Limb {body,legL,legR,armL,armR,head}
export enum Dye {plain,coat,trousers,hat,skin,hair,reflector}
export enum Kit {always,winter,summer,pompom,longHair,backpack,vest,shorts,longs,bag,leash,fur,beard,hood,umbrella}

// `axis` is a line, from one point to another, that the part folds in on as an umbrella does.
type Part={limb?:Limb,dye?:Dye,kit?:Kit,color?:number,axis?:[T.Vector3,T.Vector3]}
// Joints in the figure's own space: how far out the limb hangs, the heights it turns and bends at, and how far back it hangs.
type Joint=[x:number,top:number,bend:number,z:number]
const person:Joint[]=[[0,.95,-9,0],[-.092,.9,.48,0],[.092,.9,.48,0],[-.19,1.4,1.13,0],[.19,1.4,1.13,0],[0,1.5,-9,0]]
const dog:Joint[]=[[0,.4,-9,0],[-.075,.36,.19,-.2],[.075,.36,.19,-.2],[-.075,.36,.19,.2],[.075,.36,.19,.2],[0,.46,-9,-.24]]

// Leaves out what is worn in the `other` season.
function builder(joints:Joint[],...other:Kit[]){
  const parts:T.BufferGeometry[]=[]
  return {
    add(g:T.BufferGeometry,{limb=Limb.body,dye=Dye.plain,kit=Kit.always,color=0xffffff,axis}:Part){
      if(other.includes(kit))return
      const n=g.attributes.position.count,c=new T.Color(color)
      g.deleteAttribute('uv')
      const fill=(name:string,values:number[])=>g.setAttribute(name,new T.Float32BufferAttribute(Array.from({length:n*values.length},(_,i)=>values[i%values.length]),values.length))
      if(!g.attributes.tone)fill('tone',[c.r,c.g,c.b,dye])
      fill('joint',joints[limb]);fill('rig',[limb,2**kit])
      if(axis){
        const line=new T.Line3(...axis),at=new T.Vector3()
        for(let i=0;i<n;i++){
          line.closestPointToPoint(at.fromBufferAttribute(g.attributes.position,i),false,at)
          g.attributes.joint.setXYZW(i,at.x,at.y,-9,at.z)
        }
      }
      parts.push(g)
    },
    geometry:()=>mergeGeometries(parts),
  }
}
const ball=(r:number,x:number,y:number,z:number,sx=1,sy=1,sz=1,detail=10)=>new T.SphereGeometry(r,detail,Math.ceil(detail*.7)).scale(sx,sy,sz).translate(x,y,z)
const box=(w:number,h:number,d:number,x:number,y:number,z:number)=>new T.BoxGeometry(w,h,d).translate(x,y,z)
// A part of models/driver.mjs, whose colours tint the dye, but not the eyes.
function sculpted(name:'head'|'crop'|'chin'|'tee'|'parka'|'palm',dye:Dye,left=false){
  const g=driverPart(name,left),{color,pbr}=g.attributes,tan=new T.Color(0xdcab8b),tone=new Float32Array(color.count*4)
  for(let i=0;i<color.count;i++){
    const eye=pbr.getX(i)<.4
    tone.set(eye?[color.getX(i),color.getY(i),color.getZ(i),Dye.plain]:[color.getX(i)/tan.r,color.getY(i)/tan.g,color.getZ(i)/tan.b,dye],i*4)
  }
  g.deleteAttribute('color').deleteAttribute('pbr').deleteAttribute('glow').setAttribute('tone',new T.BufferAttribute(tone,4))
  return g
}
// A turned shape from [radius, height] pairs, bottom up.
const turned=(profile:[number,number][],x=0,z=0,depth=1,sides=12)=>new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),sides).scale(1,1,depth).translate(x,0,z)

/** The figure standing at the origin, facing -z, without what is worn in the `other` season. */
export function figure(other:Kit){
  // Umbrellas are for the summer's rain.
  const {add,geometry}=builder(person,other,...other===Kit.summer?[Kit.umbrella]:[])
  // Trunk: a parka to mid-thigh, or a T-shirt over the hips. The hips of the sculpted parts are .95 m up.
  add(sculpted('parka',Dye.coat).translate(0,.95,0),{kit:Kit.winter})
  add(turned([[.19,.735],[.205,.74],[.2,.86],[.19,.98]],0,0,.76),{dye:Dye.coat,kit:Kit.winter})
  add(turned([[.238,.73],[.24,.75],[.237,.77]],0,0,.76),{dye:Dye.reflector,kit:Kit.winter})
  add(box(.022,.7,.014,0,1.1,-.152),{kit:Kit.winter,color:0x15171a})
  for(const s of [-1,1])add(box(.1,.018,.012,s*.105,.93,-.137),{kit:Kit.winter,color:0x15171a})
  add(new T.TorusGeometry(.115,.032,6,14).rotateX(1.25).scale(1,1,.95).translate(0,1.475,.025),{kit:Kit.fur,color:0xb39c7c})
  add(new T.TorusGeometry(.082,.036,6,12).rotateX(Math.PI/2).translate(0,1.475,-.008),{dye:Dye.hat,kit:Kit.winter})
  add(sculpted('tee',Dye.coat).translate(0,.95,0),{kit:Kit.summer})
  add(turned([[.03,.8],[.145,.83],[.153,.9],[.14,.97]],0,0,.64),{dye:Dye.trousers})
  add(turned([[.219,.95],[.216,1.02],[.21,1.2],[.204,1.34],[.155,1.44]],0,0,.79),{kit:Kit.vest,color:0xd9f000})
  for(const y of [1.03,1.17])add(turned([[.221,y],[.219,y+.045]],0,0,.79),{dye:Dye.reflector,kit:Kit.vest})
  add(box(.27,.36,.13,0,1.2,.2),{kit:Kit.backpack,color:0x2d4a63});add(box(.21,.16,.05,0,1.12,.285),{kit:Kit.backpack,color:0x23394d})
  add(box(.1,.03,.01,0,1.27,.267),{dye:Dye.reflector,kit:Kit.backpack})
  // The tag every Finn hangs from a pocket for the dark.
  add(new T.CylinderGeometry(.032,.032,.008,8).rotateZ(Math.PI/2).translate(.248,.8,-.02),{dye:Dye.reflector,kit:Kit.winter})
  // Head, with hair that shows below a beanie.
  const head=Limb.head
  add(sculpted('head',Dye.skin).scale(1.12,1.08,1.1).translate(0,1.63,.004),{limb:head})
  add(sculpted('chin',Dye.hair).scale(1.12,1.08,1.1).translate(0,1.63,.004),{limb:head,kit:Kit.beard})
  for(const s of [-1,1])add(box(.026,.006,.008,s*.034,1.66,-.081),{limb:head,dye:Dye.hair})
  add(sculpted('crop',Dye.hair).scale(1.12,1.08,1.1).translate(0,1.63,.004),{limb:head,kit:Kit.summer})
  add(ball(.105,0,1.56,.045,1,1.35,.62),{limb:head,dye:Dye.hair,kit:Kit.longHair})
  add(turned([[.112,1.665],[.119,1.672],[.119,1.715],[.112,1.722]],0,.004,1.06),{limb:head,dye:Dye.hat,kit:Kit.winter,color:0xb8b8b8})
  add(turned([[.112,1.72],[.108,1.752],[.09,1.785],[.056,1.812],[0,1.822]],0,.004,1.06),{limb:head,dye:Dye.hat,kit:Kit.winter})
  add(turned([[.1125,1.728],[.1115,1.742]],0,.004,1.06),{limb:head,kit:Kit.pompom,color:0xf2efe6})
  add(ball(.038,0,1.848,.004,1,1,1,8),{limb:head,kit:Kit.pompom,color:0xf2efe6})
  for(const s of [-1,1]){
    const leg=s<0?Limb.legL:Limb.legR,arm=s<0?Limb.armL:Limb.armR,lx=s*.092,ax=s*.19
    const shape=(k:number,to:number,from=.1)=>([[.05,.1],[.054,.2],[.062,.34],[.06,.43],[.062,.48],[.067,.53],[.078,.7],[.082,.82],[.07,.9]] as [number,number][]).filter(([,y])=>y>=from&&y<=to).map(([r,y]):[number,number]=>[r*k,y])
    add(turned(shape(1.06,1),lx,0,1,9),{limb:leg,dye:Dye.trousers,kit:Kit.longs})
    add(turned([[.074,.5],...shape(1.2,1,.53)],lx,0,1,9),{limb:leg,dye:Dye.trousers,kit:Kit.shorts})
    add(turned(shape(.86,.6),lx,0,1,9),{limb:leg,dye:Dye.skin,kit:Kit.shorts})
    // Winter boots with a thick sole and a felt cuff; trainers in summer.
    add(turned([[.062,.06],[.066,.2],[.072,.235],[.066,.25]],lx,.005,1.08,9),{limb:leg,kit:Kit.winter,color:0x2b2521})
    add(ball(.062,lx,.06,-.045,.92,.95,1.95),{limb:leg,kit:Kit.winter,color:0x2b2521})
    add(box(.105,.03,.27,lx,.015,-.035),{limb:leg,kit:Kit.winter,color:0x121212})
    add(ball(.053,lx,.055,-.045,.86,.9,2),{limb:leg,kit:Kit.summer,color:0x3a4450})
    add(box(.088,.024,.24,lx,.012,-.04),{limb:leg,kit:Kit.summer,color:0xe8e8e4})
    add(turned([[.068,.29],[.069,.325]],lx,0,1,9),{limb:leg,dye:Dye.reflector,kit:Kit.winter})
    add(turned([[0,1.47],[.05,1.45],[.069,1.4],[.066,1.28],[.062,1.17],[.06,1.13],[.058,1.09],[.054,.98],[.054,.9]].reverse() as [number,number][],ax,0,1,9),{limb:arm,dye:Dye.coat,kit:Kit.winter})
    add(turned([[.06,.96],[.061,.99]],ax,0,1,9),{limb:arm,dye:Dye.reflector,kit:Kit.winter})
    add(turned([[.046,.8],[.052,.86],[.047,.915]],ax,-.006,1.15,8),{limb:arm,kit:Kit.winter,color:0x26282c})
    add(ball(.047,ax,.825,-.012,.8,1.35,1.1,8),{limb:arm,kit:Kit.winter,color:0x26282c})
    add(ball(.021,ax-s*.02,.86,-.055,.9,1.7,.9,6),{limb:arm,kit:Kit.winter,color:0x26282c})
    add(turned([[.058,1.2],[.056,1.3],[.052,1.4],[.036,1.436],[0,1.45]],ax,0,1,9),{limb:arm,dye:Dye.coat,kit:Kit.summer})
    add(turned([[.026,.87],[.034,.98],[.038,1.08],[.037,1.13],[.041,1.2],[.044,1.3]],ax,0,1,8),{limb:arm,dye:Dye.skin,kit:Kit.summer})
    add(sculpted('palm',Dye.skin,s<0).translate(ax,1.355,-.002),{limb:arm,kit:Kit.summer})
  }
  add(box(.09,.3,.26,-.225,.62,-.01),{limb:Limb.armL,kit:Kit.bag,color:0xe8b414});add(box(.012,.12,.1,-.225,.8,-.01),{limb:Limb.armL,kit:Kit.bag,color:0xe8b414})
  // A hood over hair or hat. In summer it comes with a light raincoat that covers the arms.
  add(new T.SphereGeometry(.138,14,9,0,6.29,0,1.95).scale(.96,1.2,1.06).rotateX(.62).translate(0,1.64,.016),{limb:head,dye:Dye.coat,kit:Kit.hood})
  if(other===Kit.winter){
    add(turned([[.215,.68],[.217,.7],[.19,1],[.165,1.04]],0,0,.76),{dye:Dye.coat,kit:Kit.hood})
    add(sculpted('parka',Dye.coat).translate(0,.95,0),{kit:Kit.hood})
    for(const s of [-1,1])add(turned([[.044,.86],[.047,.98],[.05,1.08],[.05,1.13],[.056,1.2],[.066,1.34],[.069,1.4],[.05,1.45],[0,1.47]],s*.19,0,1,9),{limb:s<0?Limb.armL:Limb.armR,dye:Dye.coat,kit:Kit.hood})
    // The umbrella rests back over the shoulder from the right hand.
    const held=(g:T.BufferGeometry)=>g.rotateX(.2).rotateZ(.15).translate(.2,1.24,-.33),[foot,tip]=[0,1].map(y=>new T.Vector3(0,y,0).applyEuler(new T.Euler(.2,0,0)).applyAxisAngle(new T.Vector3(0,0,1),.15).add(new T.Vector3(.2,1.24,-.33)))
    const ribs=[[.53,.65],[.46,.755],[.33,.85],[.17,.905],[0,.925]] as [number,number][]
    add(held(new T.LatheGeometry([...ribs.map(([r,y])=>new T.Vector2(r,y-.012)).reverse(),...ribs.map(([r,y])=>new T.Vector2(r,y))],8)),{dye:Dye.hat,kit:Kit.umbrella,axis:[foot,tip]})
    add(held(new T.CylinderGeometry(.006,.006,1.02,5).translate(0,.45,0)),{kit:Kit.umbrella,color:0x3c4044})
    add(held(new T.CylinderGeometry(.013,.013,.13,6).translate(0,-.01,0)),{kit:Kit.umbrella,color:0x1b1c1e})
  }
  return geometry()
}

// A pointed spitz with a curled tail. The leash runs back to the hand of its owner, who walks behind to its left.
function spitz(){
  const {add,geometry}=builder(dog),dye=Dye.coat,pale=0xffffff
  add(ball(.13,0,.4,.02,.85,.95,1.95,12),{dye});add(ball(.125,0,.42,-.15,.95,1.1,1.05,12),{dye})
  add(ball(.07,0,.34,-.19,1,1.2,.8),{color:0xe9dcc6})
  add(new T.TorusGeometry(.075,.042,7,12,4.4).rotateY(Math.PI/2).translate(0,.55,.24),{dye})
  const limb=Limb.head
  add(ball(.085,0,.57,-.3,.95,.95,1),{limb,dye,color:pale});add(ball(.075,0,.5,-.24,1,1.3,1),{limb,dye})
  add(ball(.042,0,.55,-.385,.85,.8,1.5,8),{limb,color:0xe9dcc6});add(ball(.016,0,.562,-.445,1,1,1,6),{limb,color:0x111111})
  for(const s of [-1,1]){
    add(new T.ConeGeometry(.034,.085,5).translate(s*.048,.67,-.28),{limb,dye})
    add(ball(.011,s*.038,.59,-.373,1,1,1,6),{limb,color:0x111111})
  }
  add(new T.TorusGeometry(.085,.013,5,12).rotateX(.9).translate(0,.5,-.235),{dye:Dye.reflector})
  for(const [i,l] of [Limb.legL,Limb.legR,Limb.armL,Limb.armR].entries()){
    const [x,,,z]=dog[l]
    add(turned([[.02,.03],[.021,.16],[.027,.22],[.045,.36],[.02,.42]],x,z,1.15,7),{limb:l,dye});add(ball(.028,x,.024,z-.012,1,.85,1.4,6),{limb:l,color:i<2?0xe9dcc6:0xffffff,dye:i<2?Dye.plain:dye})
  }
  const from=new T.Vector3(0,.55,-.2),to=new T.Vector3(-.33,.83,.78),d=to.clone().sub(from)
  add(new T.CylinderGeometry(.006,.006,d.length(),4).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize())).translate(...from.add(to).multiplyScalar(.5).toArray()),{kit:Kit.leash,color:0xb01f2a})
  return geometry()
}

const width=24
/** An instanced jointed body. Each instance is six vec4s: place and heading; the legs' swing and bend; the arms'; tilt, head turn, girth and arm spread; dyes; hair, garments (with how far an umbrella is open as the fraction), lamplight and size. */
function crowd(geometry:T.BufferGeometry,max:number){
  const data=new Float32Array(max*width),buffer=new T.InstancedInterleavedBuffer(data,width)
  buffer.setUsage(T.DynamicDrawUsage)
  const vec=(i:number)=>instancedDynamicBufferAttribute<'vec4'>(buffer,'vec4',width,i*4)
  const place=vec(0),legs=vec(1),arms=vec(2),pose=vec(3),dyes=vec(4),look=vec(5)
  const joint=attribute<'vec4'>('joint','vec4'),rig=attribute<'vec2'>('rig','vec2'),tone=attribute<'vec4'>('tone','vec4')
  const is=(at:T.Node<'float'>,n:number)=>step(at.sub(n).abs(),.5)
  const limb=(n:Limb)=>is(rig.x,n)
  const swing=legs.x.mul(limb(1)).add(legs.y.mul(limb(2))).add(arms.x.mul(limb(3))).add(arms.y.mul(limb(4)))
  const bend=legs.z.mul(limb(1)).add(legs.w.mul(limb(2))).add(arms.z.mul(limb(3))).add(arms.w.mul(limb(4)))
  const rx=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x,v.y.mul(cos(a)).sub(v.z.mul(sin(a))),v.y.mul(sin(a)).add(v.z.mul(cos(a))))
  const ry=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x.mul(cos(a)).add(v.z.mul(sin(a))),v.y,v.z.mul(cos(a)).sub(v.x.mul(sin(a))))
  const rz=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x.mul(cos(a)).sub(v.y.mul(sin(a))),v.x.mul(sin(a)).add(v.y.mul(cos(a))),v.z)
  const spread=pose.w.mul(limb(4).sub(limb(3))),turn=pose.y.mul(limb(5))
  // Knees and elbows bend over a few centimetres, so the cloth stays whole.
  const bent=bend.mul(smoothstep(joint.z.add(.05),joint.z.sub(.05),positionGeometry.y))
  const worn=step(1,look.y.div(rig.y).mod(2)),folds=step(2**Kit.umbrella-.5,rig.y).mul(look.y.fract().mul(-.9).add(.9))
  const material=new T.MeshStandardNodeMaterial({roughness:.86})
  material.positionNode=Fn(()=>{
    const top=vec3(joint.x,joint.y,joint.w),knee=vec3(joint.x,joint.z,joint.w)
    const small=float(1).sub(look.w).max(0)
    let p:T.Node<'vec3'>=rx(positionGeometry.sub(knee),bent).add(knee).sub(top)
    p=ry(rz(rx(p,swing),spread),turn).mul(small.mul(limb(5)).mul(1.1).add(1)).mul(folds.oneMinus()).add(top)
    p=vec3(p.x.mul(pose.z),p.y,p.z.mul(pose.z)).mul(look.w).mul(worn)
    p=ry(rx(p,pose.x),place.w.negate()).add(place.xyz)
    normalLocal.assign(ry(rx(ry(rz(rx(normalGeometry,bent.add(swing)),spread),turn),pose.x),place.w.negate()))
    return p
  })()
  const unpack=(hex:T.Node<'float'>)=>vec3(hex.div(65536).floor(),hex.div(256).floor().mod(256),hex.mod(256)).div(255).pow(2.2)
  const dye=mix(mix(mix(mix(mix(vec3(1),unpack(dyes.x),is(tone.w,1)),unpack(dyes.y),is(tone.w,2)),unpack(dyes.z),is(tone.w,3)),unpack(dyes.w),is(tone.w,4)),unpack(look.x),is(tone.w,5))
  const color=tone.rgb.mul(mix(dye,vec3(.5),is(tone.w,6))).toVarying()
  // Reflectors throw the headlights straight back, so they glare at a camera near the car.
  const chest=place.xyz.add(vec3(0,1,0)),ray=chest.sub(lampAt),far=ray.length()
  const glint=is(tone.w,6).mul(smoothstep(.86,.97,dot(ray.div(far),lampDir))).mul(smoothstep(75,20,far)).mul(smoothstep(.88,.99,dot(normalize(chest.sub(cameraPosition)),ray.div(far))))
  material.colorNode=color
  // main.ts fades this by day.
  material.emissiveNode=color.mul(vec3(1,.72,.42).mul(look.z).mul(.3).add(.03)).add(vec3(1.5,1.6,1.6).mul(glint)).toVarying()
  const instanced=new T.InstancedBufferGeometry()
  instanced.attributes=geometry.attributes;instanced.index=geometry.index;instanced.instanceCount=0
  const mesh=new T.Mesh(instanced,material)
  mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
  return {
    mesh,
    begin(){instanced.instanceCount=0},
    push(...values:number[]){data.set(values,width*instanced.instanceCount++)},
    end(){mesh.visible=instanced.instanceCount>0;buffer.needsUpdate=true},
  }
}

const coats=[0x27384f,0x7d2430,0x2f4a3a,0x1d1f24,0x8a6a2c,0x4c3a5e,0x9aa3ab,0xb5532a,0x23636b,0x5b4636,0xc9c2b2,0x35506e]
const shirts=[0xd8dcd8,0x34699a,0xb8433a,0x2b2e33,0x6c9a57,0xe0b84a,0xd88a94,0x4f5f70]
const trousers=[0x232a36,0x2d3f5c,0x1b1b1e,0x4a4238,0x3a3d42,0x51603f]
const hats=[0xb3262e,0x24488a,0xe3dcc8,0x2c2d31,0x4d7a5a,0xc98f2b,0x6e3d68]
const skins=[0xe3b596,0xd9a585,0xeac3a6,0xe3b596,0xd9a585,0xeac3a6,0xe0ad8c,0xc48f6d,0x8a5a3e],hairs=[0xc9a869,0x8a6236,0x4d3522,0x2a2019,0x9b9a98,0xa4552c]
const furs=[0xc0702c,0x1d1b1b,0x8d8a86]
// What people wear and carry in the rain.
const raincoats=[0x2f4256,0xc9a227,0x3f5a48,0x5d6a75,0x7c3f3a,0x24282e],umbrellas=[0x1f242b,0x26374d,0x5c2a30,0x2f4a40,0x54606b]
const some=<V>(list:V[],seed:number,salt:number)=>list[Math.floor((seed*salt)%1*list.length)]

type Pose={yaw?:number,legL?:number,legR?:number,kneeL?:number,kneeR?:number,armL?:number,armR?:number,elbowL?:number,elbowR?:number,tilt?:number,head?:number,girth?:number,spread?:number,lit?:number}
/** Someone's colours, what they wear besides (a sum of 2**Kit) and their share of a grown-up's size. */
export type Look={coat:number,trousers:number,hat:number,skin?:number,hair?:number,beard?:boolean,wears?:number,size?:number}
/** Up to `max` people to pose by hand, dressed for the season: call `begin`, then `add` each of them, then `end`. `group` goes in the scene or on a vehicle. Positive angles swing a limb forward, and a negative knee bends it. Hips are .9 m up. */
export function troupe(max:number){
  const group=new T.Group(),looks=[crowd(figure(Kit.winter),max),crowd(figure(Kit.summer),max)]
  group.add(...looks.map(l=>l.mesh))
  return {
    group,
    begin(){for(const look of looks)look.begin()},
    end(){for(const look of looks)look.end()},
    add({coat,trousers,hat,skin=0xe3b596,hair=0x6b4a2c,beard=false,wears=0,size=1}:Look,x:number,y:number,z:number,{yaw=0,legL=0,legR=0,kneeL=0,kneeR=0,armL=0,armR=0,elbowL=0,elbowR=0,tilt=0,head=0,girth=1,spread=.07,lit=0}:Pose){
      const kit=1+2**(winter?Kit.winter:Kit.summer)+2**Kit.longs+(beard?2**Kit.beard:0)+wears
      looks[+winter].push(x,y,z,yaw,legL,legR,kneeL,kneeR,armL,armR,elbowL,elbowR,tilt,head,girth,spread,coat,trousers,hat,skin,hair,kit,lit,size)
    },
  }
}
/** One person to pose by hand, as in a `troupe`. */
export function someone(look:Look){
  const {group,begin,add,end}=troupe(1)
  return {group,pose(x:number,y:number,z:number,pose:Pose){begin();add(look,x,y,z,pose);end()}}
}

/** Adds the townspeople to the scene; `sled` is the kick-sled's model. */
export function addPeople(scene:T.Scene,sled:{geometry:T.BufferGeometry,material:T.Material}[]){
  const town=createPeople(),{people,near}=town
  const inWinter=crowd(figure(Kit.summer),people.length),inSummer=crowd(figure(Kit.winter),people.length),dogs=crowd(spitz(),people.filter(p=>p.with==='dog').length)
  const sleds=sled.map(({geometry,material})=>new T.InstancedMesh(geometry,material,people.filter(p=>p.with==='sled').length))
  for(const mesh of sleds){mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true}
  scene.add(inWinter.mesh,inSummer.mesh,dogs.mesh,...sleds)
  const frame=new T.Object3D()
  frame.rotation.order='YXZ'
  let now=0
  function draw(p:Person,dt:number){
    // They change their clothes one after another while the season turns.
    const {seed,size,speed,does,t}=p,winter=snow.value>.2+.6*(seed*83%1),sledding=p.with==='sled'&&winter,warm=winter||seed*71%1<.5&&autumn.value>.2+.6*(seed*83%1),upright=does!=='fall'&&does!=='rise'
    // A step of the legs covers the ground it seems to.
    const stride=.46*Math.min(1,speed/1.1),idle=Math.sin(now*.9+seed*40)
    p.phase+=dt*speed*Math.PI/(1.7*size*Math.sin(.46))
    const s=Math.sin(p.phase),c=Math.cos(p.phase)
    let legL=stride*s,legR=-stride*s,kneeL=-stride*(.25+1.7*Math.max(0,c)),kneeR=-stride*(.25+1.7*Math.max(0,-c))
    let armL=-stride*.95*s+.04,armR=stride*.95*s+.04,elbowL=.2+stride*.5,elbowR=elbowL,spread=.07,tilt=-.05*stride/.46,head=0
    if(does==='pause'&&!p.astray){head=idle*.5;if(seed>.4){armR=.55;elbowR=1.75;head=.1;spread=.02}}
    else if(does==='look')head=Math.sin(t*2.6)*1.1
    else if(does==='chat'){
      const talk=Math.max(0,Math.sin(now*.37+seed*50)),beat=Math.sin(now*3.1+seed*9)
      head=idle*.16;elbowL=.35+talk*(1+.25*beat);elbowR=.3+talk*(.9-.3*beat);armR=.1+talk*.25;armL=.05+talk*.2
      legL=.05;legR=-.05;tilt=.02*idle
    }else if(does==='leap'){
      const f=Math.sin(Math.min(1,t/p.wait)*Math.PI)
      legL=.75*f;legR=-.55*f;kneeL=-.8*f;kneeR=-.7*f;armL=armR=.5+1.3*f;elbowL=elbowR=.7;spread=.6*f;tilt=-.22*f
    }else if(does==='fall'){
      const f=T.MathUtils.smoothstep(t,0,.45),kick=Math.exp(-t*1.6)*Math.sin(t*9)
      tilt=1.45*f;legL=.6*f+.4*kick;legR=.35*f-.4*kick;kneeL=-.7*f;kneeR=-.45*f;armL=1.1*f+kick*.5;armR=.9*f-kick*.5;spread=.7*f
    }else if(does==='rise'){
      const f=1-T.MathUtils.smoothstep(t,0,p.wait)
      tilt=1.45*f*f;legL=1.5*Math.sin(f*Math.PI)+.6*f;legR=1.1*Math.sin(f*Math.PI)+.35*f;kneeL=-2*Math.sin(f*Math.PI)-.7*f;kneeR=-1.7*Math.sin(f*Math.PI)-.45*f;armL=armR=-.6*Math.sin(f*Math.PI)+f;spread=.5*f
    }else if(does==='brush'){
      const pat=Math.sin(t*13)
      tilt=-.3;legL=legR=.3;armL=.5+.25*pat;armR=.5-.25*pat;elbowL=elbowR=.5;head=pat*.1
    }else if(does==='fist'){armR=1.55+.12*Math.sin(t*16);elbowR=1.35+.4*Math.sin(t*16);spread=.12;tilt=-.06}
    if(p.with==='dog'&&upright&&does!=='fist'){armR=.35;elbowR=.45}
    if(sledding&&(does==='walk'||does==='pause'||does==='look')){armL=armR=.6;elbowL=elbowR=.05;spread=0;tilt=-.12}
    // An umbrella opens in half a second and closes for a tumble or a storm, when it would turn inside out.
    const umbrella=!warm&&carries(p),held=upright&&!p.astray&&(does==='walk'||does==='pause'||does==='look'||does==='chat')
    p.cover=Math.max(0,Math.min(1,p.cover+(umbrella&&held&&rain.value>.06&&wind.value<.78?2:-3)*dt))
    if(p.cover>0&&held){armR=.5+.03*stride*s;elbowR=1.62;spread=.03}
    // Leaning into the wind, which blows towards +x.
    if(does==='walk')tilt+=.2*wind.value**3*Math.min(0,Math.sin(p.yaw))-.05*rain.value
    // Whoever stands has the lower foot on the ground.
    const foot=(a:number,k:number)=>.42*Math.cos(a)+.48*Math.cos(a+k)
    const y=p.y+p.air+(upright?(Math.max(foot(legL,kneeL),foot(legR,kneeR))-.9)*size:.13*Math.sin(Math.min(1.5,tilt)))
    const kids=size<.85,long=seed*7%1<.45
    let kit=1+2**(warm?Kit.winter:Kit.summer)
    const wear=(k:Kit,on:boolean)=>{if(on)kit+=2**k}
    const shorts=!warm&&autumn.value<.5&&seed*17%1<.45
    wear(Kit.shorts,shorts);wear(Kit.longs,!shorts)
    wear(Kit.pompom,winter&&!p.hooded&&seed*11%1<.55);wear(Kit.longHair,long);wear(Kit.fur,winter&&!p.hooded&&seed*23%1<.4)
    wear(Kit.beard,!long&&!kids&&seed*29%1<.35)
    wear(Kit.backpack,kids&&seed*19%1<.7);wear(Kit.vest,seed*31%1<(winter?.16:.05));wear(Kit.bag,!kids&&!p.with&&does!=='chat'&&seed*37%1<.25)
    wear(Kit.hood,p.hooded)
    if(p.cover>0&&held)kit+=2**Kit.umbrella+Math.min(.98,p.cover)
    ;(warm?inWinter:inSummer).push(p.x,y,p.z,p.yaw,legL,legR,kneeL,kneeR,armL,armR,elbowL,elbowR,tilt,head,(kids?1.06:.94)+seed*13%1*.16,spread,
      some(warm?coats:p.hooded?raincoats:shirts,seed,41),some(trousers,seed,43),some(warm?hats:umbrellas,seed,47),some(skins,seed,53),some(hairs,seed,59),kit,p.lit,size)
    const dx=Math.sin(p.yaw),dz=-Math.cos(p.yaw)
    if(p.with==='dog'){
      const trot=p.phase*1.7,a=.55*Math.min(1,speed/1.1),x=p.x+dx*1.12+Math.cos(p.yaw)*.56,z=p.z+dz*1.12+Math.sin(p.yaw)*.56
      dogs.push(x,p.y+Math.abs(Math.sin(trot))*.02*a,z,p.yaw,a*Math.sin(trot),-a*Math.sin(trot),-a*Math.max(0,Math.cos(trot)),-a*Math.max(0,-Math.cos(trot)),
        -a*Math.sin(trot),a*Math.sin(trot),a*.6,a*.6,0,idle*.5*(1-a),1,0,some(furs,seed,61),0,0,0,0,1+(upright&&size>.9?2**Kit.leash:0),p.lit,.95)
    }
    if(sledding){
      frame.position.set(p.x+dx*.4,p.y+.01,p.z+dz*.4);frame.rotation.y=-p.yaw
      frame.updateMatrix()
      for(const mesh of sleds)mesh.setMatrixAt(mesh.count,frame.matrix),mesh.count++
    }
  }
  return {
    crossing:town.crossing,
    update(dt:number,v:Vehicle,focus:T.Vector3,foot:T.Vector3|undefined,cars:readonly Passing[],police:readonly Vehicle[]=[]){
      now+=dt
      town.step(dt,v,focus,foot,cars,police)
      lampDir.value.set(Math.sin(v.angle),0,-Math.cos(v.angle))
      lampAt.value.copy(v.pos).addScaledVector(lampDir.value,1.5).setY(v.pos.y+.8)
      const crowds=[inWinter,inSummer,dogs]
      for(const c of crowds)c.begin()
      for(const mesh of sleds)mesh.count=0
      for(const p of near)draw(p,dt)
      for(const c of crowds)c.end()
      for(const mesh of sleds){mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true}
    },
  }
}
