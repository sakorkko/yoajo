import * as T from 'three/webgpu'
import {Fn,attribute,cameraPosition,cos,dot,exp,instancedDynamicBufferAttribute,length,mix,mx_noise_float,normalGeometry,normalLocal,normalView,normalize,positionGeometry,positionViewDirection,sin,smoothstep,step,uv,vec3} from 'three/tsl'
import {createAnimals,type Animal,type Comer,type Kind} from './animals.js'
import {night} from '../weather/daytime.js'
import {lampAt,lampDir} from '../render/lights.js'
import type {Vehicle} from '../rides/driving.js'
import {snow,winter} from '../weather/season.js'
import {depthAt,press,wading} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'

// Draws the animals of the roads: one instanced mesh a kind, posed in the vertex stage, and one of the light in their eyes. A hoof
// that is on the ground stays where it came down, and the legs are bent to reach it, so that no foot slides, however they turn.

type Spot={x:number,z:number}
type Body={mesh:{position:Spot},angle:number,half:number,width:number}
/** What of the traffic concerns them. */
type Rolling=Body&{speed:number,trailer?:Body}
type At=readonly [y:number,z:number]
// Where the bodies of models/animals.mjs turn, facing -z: a foreleg's and a hind leg's distance from the middle, hip, knee and
// fetlock; where the neck begins and the head sits on it; how far the neck takes to bend; an eye; and how long a slow step is.
type Leg={x:number,hip:At,knee:At,foot:At}
export const frames:Record<Kind,{legs:[Leg,Leg],belly:number,neck:At,poll:At,bends:number,eye:readonly [x:number,y:number,z:number],stride:number,most:number,pale:number}>={
  reindeer:{legs:[{x:.125,hip:[.97,-.36],knee:[.45,-.384],foot:[.13,-.367]},{x:.125,hip:[1,.42],knee:[.47,.56],foot:[.13,.497]}],belly:.74,neck:[1.04,-.42],poll:[1.3,-.85],bends:.34,eye:[.072,1.327,-.95],stride:1,most:10,pale:.55},
  moose:{legs:[{x:.19,hip:[1.42,-.48],knee:[.7,-.5],foot:[.185,-.48]},{x:.19,hip:[1.48,.56],knee:[.72,.76],foot:[.185,.672]}],belly:1.14,neck:[1.58,-.62],poll:[1.79,-1.12],bends:.4,eye:[.1,1.8,-1.295],stride:1.55,most:4,pale:.12},
}
const {atan2,acos,hypot,PI,max,min,abs}=Math,{smoothstep:ease,lerp,clamp,damp}=T.MathUtils

// What bends each vertex: which leg it is on (left and right fore, left and right hind), and how much it goes with the thigh,
// the shank and the hoof; and how much with the neck and with the head.
function rigged(kind:Kind,geometry:T.BufferGeometry){
  const {position:p,color}=geometry.attributes,{legs,belly,neck,poll,bends}=frames[kind],n=p.count,rig=new Float32Array(n*4),bend=new Float32Array(n*2)
  const long=hypot(poll[0]-neck[0],poll[1]-neck[1]),up=(poll[0]-neck[0])/long,on=(neck[1]-poll[1])/long
  for(let i=0;i<n;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),w=color.getW(i),{x:out,hip,knee,foot}=legs[+(z>0)]
    const line=y>knee[0]?lerp(knee[1],hip[1],min(1,(y-knee[0])/(hip[0]-knee[0]))):lerp(foot[1],knee[1],max(0,(y-foot[0])/(knee[0]-foot[0])))
    const part=y<belly?1:ease(abs(x),.1*out,.75*out)*(1-ease(abs(z-line),1.2*out,2.4*out))
    const thigh=part*(1-ease(y,belly,hip[0]+.08))
    rig.set([+(x>0)+(z>0?2:0),thigh,1-ease(y,knee[0]-.06*hip[0],knee[0]+.06*hip[0]),1-ease(y,foot[0]-.03,foot[0]+.03)],i*4)
    const t=(y-neck[0])*up+(neck[1]-z)*on,horn=w>.4&&w<.65||w<.15
    bend.set(horn?[1,1]:[ease(t,0,bends)*(y>belly?1:0),ease(t,long-.09,long+.04)],i*2)
  }
  return geometry.setAttribute('rig',new T.BufferAttribute(rig,4)).setAttribute('bend',new T.BufferAttribute(bend,2))
}

const width=32
/** An instanced body. Each instance is eight vec4s: place and heading; pitch, roll, size and kit; the neck's and the head's pitch and turn; hip, spread, knee and hoof of each leg; and its dye. */
function herd(kind:Kind,geometry:T.BufferGeometry,most:number){
  const {legs,neck,poll,pale}=frames[kind],data=new Float32Array(most*width),buffer=new T.InstancedInterleavedBuffer(data,width)
  buffer.setUsage(T.DynamicDrawUsage)
  const vec=(i:number)=>instancedDynamicBufferAttribute<'vec4'>(buffer,'vec4',width,i*4),place=vec(0),lie=vec(1),nod=vec(2),limbs=[vec(3),vec(4),vec(5),vec(6)],dye=vec(7)
  const rig=attribute<'vec4'>('rig','vec4'),bend=attribute<'vec2'>('bend','vec2'),tone=attribute<'vec4'>('color','vec4')
  const is=(n:number)=>step(rig.x.sub(n).abs(),.5),hind=step(1.5,rig.x),side=rig.x.mod(2).mul(2).sub(1)
  const leg=limbs.reduce<T.Node<'vec4'>>((sum,limb,i)=>sum.add(limb.mul(is(i))),limbs[0].mul(0))
  const rx=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x,v.y.mul(cos(a)).sub(v.z.mul(sin(a))),v.y.mul(sin(a)).add(v.z.mul(cos(a))))
  const ry=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x.mul(cos(a)).add(v.z.mul(sin(a))),v.y,v.z.mul(cos(a)).sub(v.x.mul(sin(a))))
  const rz=(v:T.Node<'vec3'>,a:T.Node<'float'>)=>vec3(v.x.mul(cos(a)).sub(v.y.mul(sin(a))),v.x.mul(sin(a)).add(v.y.mul(cos(a))),v.z)
  const joint=(name:'hip'|'knee'|'foot')=>mix(vec3(0,...legs[0][name]),vec3(0,...legs[1][name]),hind).add(vec3(side.mul(legs[0].x),0,0))
  const hoof=leg.w.mul(rig.w),knee=leg.z.mul(rig.z).mul(step(.001,rig.y)),thigh=leg.x.mul(rig.y),out=leg.y.mul(rig.y)
  const nods=nod.x.mul(bend.x),turns=nod.y.mul(bend.x),dips=nod.z.mul(bend.y),looks=nod.w.mul(bend.y)
  // The antlers and the collar shrink into the neck of who has none.
  const horn=step(.4,tone.w).mul(step(tone.w,.65)),band=step(.15,tone.w).mul(step(tone.w,.4))
  const shown=mix(1,step(1,lie.w.mod(2)),horn).mul(mix(1,step(2,lie.w),band))
  const material=new T.MeshStandardNodeMaterial({roughness:.92})
  material.positionNode=Fn(()=>{
    const [a,b,c]=[joint('hip'),joint('knee'),joint('foot')],root=vec3(0,...neck),top=vec3(0,...poll)
    let p:T.Node<'vec3'>=mix(top,positionGeometry,shown)
    p=rx(p.sub(c),hoof).add(c)
    p=rx(p.sub(b),knee).add(b)
    p=rz(rx(p.sub(a),thigh),out).add(a)
    p=ry(rx(p.sub(top),dips),looks).add(top)
    p=ry(rx(p.sub(root),nods),turns).add(root)
    p=ry(rz(rx(p,lie.x),lie.y).mul(lie.z),place.w.negate()).add(place.xyz)
    normalLocal.assign(ry(rz(rx(ry(rx(ry(rx(rz(rx(normalGeometry,hoof.add(knee).add(thigh)),out),dips),looks),nods),turns),lie.x),lie.y),place.w.negate()))
    return p
  })()
  const coat=step(.8,tone.w),winter=mix(tone.rgb,vec3(.2,.183,.163),snow.mul(pale))
  const color=mix(tone.rgb,winter.mul(dye.rgb),coat).toVarying()
  // A collar throws the headlights straight back.
  const chest=place.xyz.add(vec3(0,1,0)),ray=chest.sub(lampAt),far=ray.length()
  const glint=band.mul(smoothstep(.86,.97,dot(ray.div(far),lampDir))).mul(smoothstep(110,25,far)).mul(smoothstep(.88,.99,dot(normalize(chest.sub(cameraPosition)),ray.div(far))))
  // Fur: fine strands along the body, paler where they stand up at its edge.
  const strands=mx_noise_float(positionGeometry.mul(vec3(85,60,22))).mul(.22).add(mx_noise_float(positionGeometry.mul(vec3(14,17,7))).mul(.12)).add(1),rim=normalView.dot(positionViewDirection).saturate().oneMinus().pow(2.5)
  material.colorNode=color.mul(mix(1,strands.mul(rim.mul(.4).add(1)),coat.toVarying()))
  material.emissiveNode=color.mul(.025).add(vec3(1.6,.75,.2).mul(glint)).toVarying()
  const instanced=new T.InstancedBufferGeometry()
  instanced.attributes=geometry.attributes;instanced.index=geometry.index;instanced.instanceCount=1
  data[1]=-1e4
  const mesh=new T.Mesh(instanced,material)
  mesh.name=kind
  mesh.frustumCulled=mesh.matrixAutoUpdate=mesh.visible=false;mesh.castShadow=mesh.receiveShadow=true
  return {
    mesh,
    begin(){instanced.instanceCount=0},
    push(values:ArrayLike<number>){data.set(values,width*instanced.instanceCount++)},
    end(){mesh.visible=instanced.instanceCount>0;if(mesh.visible)buffer.needsUpdate=true},
  }
}

// The light that eyes throw back, gold in summer and blue in winter, as a reindeer's really turn with the light of the seasons.
function shine(most:number){
  const at=new T.InstancedBufferAttribute(new Float32Array(most*4),4),glow=new T.InstancedBufferAttribute(new Float32Array(most),1)
  const material=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}),place=instancedDynamicBufferAttribute<'vec4'>(at,'vec4'),off=length(uv().sub(.5)).mul(2)
  material.positionNode=place.xyz;material.scaleNode=place.w
  material.colorNode=mix(vec3(1,.68,.24),vec3(.36,.72,1),snow.mul(.8)).mul(exp(off.mul(off).mul(-9)).mul(1.35).add(exp(off.mul(-4)).mul(.18)).mul(off.oneMinus().max(0))).mul(instancedDynamicBufferAttribute<'float'>(glow,'float')).mul(night)
  material.userData.fades=true
  const sprite=new T.Sprite(material)
  let n=0
  sprite.frustumCulled=sprite.visible=false;sprite.count=1;at.setXYZW(0,0,-1e4,0,0)
  return {
    sprite,
    begin(){n=0},
    push(p:T.Vector3,size:number,bright:number){at.setXYZW(n,p.x,p.y,p.z,size);glow.setX(n++,bright)},
    end(){sprite.visible=n>0;sprite.count=max(1,n);if(n)at.needsUpdate=glow.needsUpdate=true},
  }
}

type Foot={x:number,y:number,z:number,fx:number,fz:number,fy:number,t:number}
/** How an animal moves its limbs, which only the drawing knows. */
export type Gait={feet:Foot[],phase:number,y:number,run:number,pitch:number,roll:number,yaw:number,neck:number,dip:number,turn:number,near:boolean}
// Where in the beat each hoof (left and right fore, left and right hind) leaves the ground, at a walk and at a trot.
const WALK=[.25,.75,0,.5],TROT=[0,.5,.5,0]
const wrap=(a:number)=>atan2(Math.sin(a),Math.cos(a))
// The angle by which a line that hangs straight down is swung forward to point to (y, z).
const hang=(y:number,z:number)=>atan2(-z,-y)

/** Bends a leg so that its fetlock is at (y, z) from the hip: the angles of hip and knee from how the model stands. */
export function reach({hip,knee,foot}:Leg,y:number,z:number):[hip:number,knee:number]{
  const ay=knee[0]-hip[0],az=knee[1]-hip[1],by=foot[0]-knee[0],bz=foot[1]-knee[1],a=hypot(ay,az),b=hypot(by,bz)
  const d=clamp(hypot(y,z),abs(a-b)+.02,(a+b)*.9995),to=hang(y,z),thigh=hang(ay,az)
  const bent=to+Math.sign(thigh-hang(ay+by,az+bz))*acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1))
  const ky=-a*Math.cos(bent),kz=-a*Math.sin(bent),shank=hang(-d*Math.cos(to)-ky,-d*Math.sin(to)-kz)
  return [bent-thigh,wrap(shank-hang(by,bz)-bent+thigh)]
}

const out=new Float32Array(width)
/** Moves an animal's limbs on by `dt` and returns its instance's numbers. `ground` is where a hoof stands at a place. */
export function pose(a:Animal,dt:number,now:number,ground:(x:number,z:number)=>number,landed?:(x:number,z:number)=>void){
  const frame=frames[a.kind],{size,speed,yaw}=a,sin=Math.sin(yaw),cos=Math.cos(yaw)
  // A place beside (right) and behind the middle, turned as the animal is; its front looks along (sin, -cos).
  const home=(i:number):[number,number]=>{const {x,foot}=frame.legs[i>>1],r=(i&1?x:-x)*size,b=foot[1]*size;return [a.x+cos*r-sin*b,a.z+sin*r+cos*b]}
  const g=a.gait??=(()=>{
    const feet=Array.from({length:4},(_,i):Foot=>{const [x,z]=home(i),y=ground(x,z);return {x,y,z,fx:x,fy:y,fz:z,t:-1}})
    return {feet,phase:a.seed,y:feet.reduce((sum,f)=>sum+f.y/4,0),run:0,pitch:0,roll:0,yaw,neck:0,dip:0,turn:0,near:false}
  })()
  const {feet}=g,big=frame.stride*size
  // Hooves on far ground know nothing of the snow there.
  if(g.near!==a.near){g.near=a.near;for(const f of feet)f.y=f.fy=ground(f.x,f.z)}
  g.run=damp(g.run,ease(speed/big,1.6,3),5,dt)
  // A longer stride the faster it goes. A hoof stays down for no more of it than its leg can reach.
  const stride=big*(.75+.42*speed/big),down=clamp(.78*big/stride,.2,.66),beat=speed/stride,before=g.phase
  g.phase=(g.phase+beat*dt)%1
  const vx=sin*speed,vz=-cos*speed,moves=speed>.12,flight=a.air>0
  for(const [i,f] of feet.entries()){
    const [hx,hz]=home(i),off=lerp(WALK[i],TROT[i],g.run),was=(before+off)%1,t=(g.phase+off)%1
    if(flight){f.t=0;continue}
    if(f.t<0){
      // It leaves the ground on its beat, or in a standing animal when it is out of its place, one hoof at a time.
      const astray=hypot(hx-f.x,hz-f.z)
      if(moves?t<1-down&&(was>t||was>=1-down||astray>.62*big):astray>.09*big&&!feet.some(o=>o.t>=0)){f.fx=f.x;f.fy=f.y;f.fz=f.z;f.t=0}
      else continue
    }
    const swing=moves?(1-down)/beat:.42*big,left=max(0,(1-f.t)*swing),ahead=moves?left+down/beat/2:0
    f.t+=dt/swing
    const x=hx+vx*ahead,z=hz+vz*ahead
    if(f.t>=1){f.t=-1;f.x=x;f.z=z;f.y=ground(x,z);if(a.near)landed?.(x,z);continue}
    const s=ease(f.t,0,1)
    f.x=lerp(f.fx,x,s);f.z=lerp(f.fz,z,s);f.y=f.fy+Math.sin(PI*f.t)*(.1+.13*g.run)*big
  }
  const fore=(feet[0].fy+feet[1].fy)/2,rear=(feet[2].fy+feet[3].fy)/2
  // `fy` is the ground under a hoof, also while that is in the air.
  for(const f of feet)if(f.t<0)f.fy=f.y
  const bob=g.run*.035*big*Math.sin(g.phase*4*PI+.6)-g.run*.05*big+(moves?.008*big*Math.sin(g.phase*4*PI):.004*Math.sin(now*1.6+a.seed*9))
  g.y=damp(g.y,(fore+rear)/2,flight?3:9,dt)
  const graze=a.does==='graze'?1:0,leapt=a.air?Math.cos(PI*a.leap)*.32:0
  g.pitch=damp(g.pitch,Math.atan2(fore-rear,.85*big)*.8-(a.kind==='reindeer'?.15*graze:0)+leapt,flight?14:5,dt)
  g.roll=damp(g.roll,clamp(wrap(yaw-g.yaw)/max(dt,.001)*speed*.02,-.16,.16),5,dt);g.yaw=yaw
  const y=g.y+bob*size-(a.kind==='reindeer'?.03*graze:0)+a.air

  // The head: down to the ground, up, or turned to what it looks at, half by the neck and half by itself.
  const nibble=graze*.05*Math.sin(now*2.3+a.seed*20),step=moves?.035*Math.sin(g.phase*4*PI):0
  let turn=graze?.35*Math.sin(now*.23+a.seed*30):.12*Math.sin(now*.4+a.seed*30)*(1-g.run)
  if(a.look)turn=clamp(wrap(atan2(a.look.x-a.x,a.z-a.look.z)-yaw),-2.1,2.1)
  g.neck=damp(g.neck,a.kind==='reindeer'?lerp(a.look?.17:.02+.1*g.run,-1.6,graze):lerp(a.look?.12:0,-.62,graze),3.2,dt)
  g.dip=damp(g.dip,a.kind==='reindeer'?lerp(a.look?-.06:0,.3,graze):lerp(a.look?-.05:0,-.12,graze),3.2,dt)
  g.turn=damp(g.turn,turn,a.look?5:2,dt)

  out.set([a.x,y,a.z,yaw,g.pitch,-g.roll,size,a.kit,g.neck+nibble+step,-g.turn*.55,g.dip-nibble,-g.turn*.45])
  for(const [i,f] of feet.entries()){
    const l=frame.legs[i>>1],right=i&1?l.x:-l.x
    // The fetlock from the hip in the body's own frame.
    let dx=(f.x-a.x)/size,dy=(f.y-y)/size,dz=(f.z-a.z)/size
    let r=dx*cos+dz*sin,b=dz*cos-dx*sin,u=dy
    if(flight){r=right;b=l.foot[1]+(i<2?-1:1)*lerp(-.12,.42,a.leap)*frame.stride;u=.34*frame.stride*(i<2?1-.75*a.leap:.35+.4*a.leap)*Math.sin(PI*min(1,a.leap*1.15))}
    const c=Math.cos(g.pitch),s=Math.sin(g.pitch)
    u+=l.foot[0]
    if(!flight)[u,b]=[u*c+b*s,b*c-u*s]
    u-=l.hip[0];b-=l.hip[1]
    const side=clamp(atan2(r-right,-u),-.5,.5),[thigh,knee]=reach(l,-hypot(u,r-right),b)
    // In the air a hoof hangs back.
    const curl=flight?-.7:f.t>=0?-.85*Math.sin(PI*f.t)*(.5+.5*g.run):0
    out.set([thigh,side,knee,curl-thigh-knee-g.pitch],12+i*4)
  }
  out.set(a.dye,28)
  return out
}

const turnX=(v:T.Vector3,[y,z]:At,a:number)=>{const c=Math.cos(a),s=Math.sin(a),u=v.y-y,w=v.z-z;v.y=u*c-w*s+y;v.z=u*s+w*c+z}
const turnY=(v:T.Vector3,z:number,a:number)=>{const c=Math.cos(a),s=Math.sin(a),w=v.z-z;v.set(v.x*c+w*s,v.y,w*c-v.x*s+z)}
/** Where a point of the head is in the world. */
function onHead(kind:Kind,v:T.Vector3,[x,y,z,yaw,pitch,,size,,nod,turn,dip,look]:ArrayLike<number>&Iterable<number>){
  const {neck,poll}=frames[kind]
  turnX(v,poll,dip);turnY(v,poll[1],look);turnX(v,neck,nod);turnY(v,neck[1],turn);turnX(v,[0,0],pitch)
  v.multiplyScalar(size);turnY(v,0,-yaw)
  return v.add({x,y,z})
}

/** Adds the animals to the scene. `parts` are those of animals.glb. */
export function addAnimals(scene:T.Scene,parts:Record<Kind,T.BufferGeometry>){
  const herds=createAnimals(),{animals}=herds
  const looks={reindeer:herd('reindeer',rigged('reindeer',parts.reindeer),frames.reindeer.most),moose:herd('moose',rigged('moose',parts.moose),frames.moose.most)},all=Object.values(looks),eyes=shine(28)
  scene.add(...all.map(l=>l.mesh),eyes.sprite)
  const eye=new T.Vector3(),brow=new T.Vector3(),way=new T.Vector3(),ray=new T.Vector3()
  const print=(size:number)=>(x:number,z:number)=>{if(depthAt(x,z)>.04)press(x,z,x+.01,z,.16*size,wading(x,z)-groundHeight(x,z))}
  let now=0
  function draw(dt:number,camera:T.Camera){
    now+=dt
    for(const l of all)l.begin()
    eyes.begin()
    for(const a of animals){
      const values=pose(a,dt,now,a.near?wading:groundHeight,print(a.size)),{eye:[x,y,z]}=frames[a.kind]
      looks[a.kind].push(values)
      // They shine at whoever sits behind the headlights that they look into.
      way.set(a.x,values[1]+1,a.z).sub(lampAt.value)
      const far=way.length(),lit=ease(way.dot(lampDir.value)/far,.9,.985)*Math.exp(-far/110)
      if(lit<.02)continue
      for(const side of [-1,1]){
        onHead(a.kind,eye.set(side*x,y,z),values);onHead(a.kind,brow.set(side*(x+.75),y+.05,z-.65),values).sub(eye).normalize()
        way.copy(camera.position).sub(eye)
        const d=way.length(),seen=ease(way.dot(brow)/d,.05,.5)*ease(way.dot(ray.copy(lampAt.value).sub(eye).normalize())/d,.8,.97)
        if(seen)eyes.push(eye.addScaledVector(way,.09/d),max(.07*a.size,d*.0075),lit*seen*2.2)
      }
    }
    for(const l of all)l.end()
    eyes.end()
  }
  const comers:Comer[]=[]
  return {
    /** All that are there now, for whoever brakes for them, and to call a herd up from the page. */
    animals,gather:herds.gather,
    /** The reindeer, which one can hear. */
    get deer(){return animals.filter(a=>a.kind==='reindeer')},
    /** Whether a moose is in the picture. */
    framed:(camera:T.Camera)=>animals.some(a=>a.kind==='moose'&&camera.position.distanceTo(eye.set(a.x,a.gait?.y??0,a.z))<80&&(eye.y+=1.3,eye.project(camera),abs(eye.x)<.95&&abs(eye.y)<.95&&eye.z>0&&eye.z<1)),
    /** `v` is the player's vehicle and `foot` where they walk, if they do. `quiet` keeps the roads clear of animals. */
    update(dt:number,v:Vehicle,foot:Spot|undefined,cars:readonly Rolling[],{camera,horn,quiet}:{camera:T.Camera,horn:boolean,quiet:boolean}){
      comers.length=0
      if(animals.length){
        const {pos:{x,z},angle,ride:{box:{w,nose,tail}}}=v
        if(v.height<2.5)comers.push({x:x-Math.sin(angle)*(tail-nose)/2,z:z+Math.cos(angle)*(tail-nose)/2,angle,speed:v.speed,half:(nose+tail)/2,width:w,horn})
        for(const car of cars)for(const {mesh:{position:p},angle,half,width} of car.trailer?[car,car.trailer]:[car])
          if(hypot(p.x-animals[0].x,p.z-animals[0].z)<220)comers.push({x:p.x,z:p.z,angle,half,width,speed:car.speed})
      }
      const p=foot??v.pos
      herds.step(dt,{p,way:v.speed<0?v.angle+PI:v.angle,far:foot||v.ride.flies?0:abs(v.speed)*dt,comers,quiet,dark:night.value,winter})
      draw(dt,camera)
    },
  }
}
