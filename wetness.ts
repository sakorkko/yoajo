import * as T from 'three/webgpu'
import {Fn,If,Loop,atan,cameraPosition,cameraViewMatrix,clamp,diffuseColor,dot,float,floor,fract,length,materialColor,materialRoughness,max,mix,normalView,normalWorld,positionView,positionWorld,reflect,renderGroup,roughness,sin,smoothstep,texture,time,uniform,uniformArray,vec2,vec3,vec4} from 'three/tsl'
import {daylight,skylight} from './daytime.js'
import {snow,upturned,winter} from './season.js'
import {rain,wet} from './weather.js'
import type {Vehicle} from './driving.js'
import {flat,glossy,mirrored,mirroring,sheen} from './mirror.js'

// Water on the ground. `soak` darkens a road's material, makes it shine and fills its hollows with puddles as `wet` rises, and
// `mirrors` draws the long smears of the lamps on it. Tyres ask `puddle` whether they run through one.

// How low the ground lies, 0 to 1 and all values equally common, in a tile that shaders and scripts read alike.
const SIZE=128,low=(()=>{
  const cell=(i:number,j:number,n:number)=>{const s=Math.sin((i%n)*127.1+(j%n)*311.7+n*74.7)*43758.5453;return s-Math.floor(s)}
  const ease=(t:number)=>t*t*(3-2*t)
  const value=Float32Array.from({length:SIZE*SIZE},(_,k)=>[[8,.6],[16,.28],[32,.12]].reduce((sum,[n,share])=>{
    const x=k%SIZE*n/SIZE,y=Math.floor(k/SIZE)*n/SIZE,i=Math.floor(x),j=Math.floor(y),u=ease(x-i),v=ease(y-j)
    return sum+share*((cell(i,j,n)*(1-u)+cell(i+1,j,n)*u)*(1-v)+(cell(i,j+1,n)*(1-u)+cell(i+1,j+1,n)*u)*v)
  },0))
  const order=[...value.keys()].sort((a,b)=>value[a]-value[b]),out=new Uint8Array(SIZE*SIZE)
  order.forEach((k,i)=>out[k]=i*256/order.length)
  return out
})()
/** The same tile as a texture, for whatever else needs blotches: 0 to 1, all values equally common. */
export const relief=new T.DataTexture(low,SIZE,SIZE,T.RedFormat)
relief.wrapS=relief.wrapT=T.RepeatWrapping
relief.magFilter=T.LinearFilter;relief.minFilter=T.LinearMipmapLinearFilter
relief.generateMipmaps=true;relief.anisotropy=8;relief.needsUpdate=true
const WIDE=43,FINE=11,SHARE=.68
const lowness=(p:T.Node<'vec2'>)=>texture(relief,p.div(WIDE)).r.mul(SHARE).add(texture(relief,vec2(p.y,p.x.negate()).div(FINE)).r.mul(1-SHARE))
function lownessAt(x:number,z:number){
  const read=(u:number,v:number)=>{
    const a=(u-Math.floor(u))*SIZE-.5,b=(v-Math.floor(v))*SIZE-.5,i=Math.floor(a),j=Math.floor(b),s=a-i,t=b-j
    const at=(i:number,j:number)=>low[(j&SIZE-1)*SIZE+(i&SIZE-1)]/255
    return (at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t
  }
  return read(x/WIDE,z/WIDE)*SHARE+read(z/FINE,-x/FINE)*(1-SHARE)
}
// How low ground must lie to stand under water, and how much lower a wheel rut is than the road around it.
const BRIM=.84,DRAIN=.45
export const RUT=.14
/** How deep in a puddle a wheel on a road is, 0 to 1. It does not know whether the wheel runs in a rut, and takes it halfway. */
export const puddle=(x:number,z:number)=>winter?0:T.MathUtils.smoothstep(lownessAt(x,z)+RUT/2-BRIM-DRAIN*(1-wet.value),0,.11)

/** How wet the summer's ground is, 0 in winter. */
export const damp=wet.mul(snow.oneMinus())
/** What rain does to the colour of grass and bare land. */
export const dim=mix(1,.74,damp)

/** Wets what rain falls on but does not stand on in puddles: paint, stone and concrete, down to the roughness `shine`. */
export function rinse(m:T.MeshStandardNodeMaterial,shine=.4){
  m.colorNode=materialColor.mul(vec4(vec3(mix(1,dim,upturned)),1));m.roughnessNode=mix(materialRoughness,materialRoughness.min(shine),damp.mul(upturned))
  return m
}

// The slopes of rings that drops send out over still water: in every cell a drop falls at its own time, somewhere else each time.
const rings=Fn(([p]:[T.Node<'vec2'>])=>{
  const slope=vec2(0).toVar()
  for(const [cell,shift] of [[.27,0],[.19,7.3]]){
    const at=p.div(cell).add(shift),id=floor(at).mod(289),dice=(k:number,round:T.Node<'float'>)=>fract(sin(dot(vec3(id,round),vec3(12.99,78.23,37.72+k))).mul(4375.85))
    const beat=time.mul(1.5).add(dice(0,float(0)).mul(9)),round=floor(beat).mod(97),age=fract(beat)
    const off=fract(at).sub(vec2(dice(1,round),dice(2,round)).mul(.4).add(.3)),r=length(off).max(.001),front=r.sub(age.mul(.3))
    slope.addAssign(off.div(r).mul(sin(front.mul(75))).mul(smoothstep(0,.09,front.abs()).oneMinus()).mul(age.oneMinus()).mul(dice(3,round).lessThan(rain.mul(1.2)).select(1,0)))
  }
  return slope
})

// How much of the sky a reflection sees over trees and houses, which stand as a jagged line around the horizon.
const skyline=Fn(()=>{
  const seen=float(1).toVar()
  If(damp.greaterThan(0),()=>{
    const way=reflect(positionWorld.sub(cameraPosition).normalize(),normalWorld),turn=atan(way.z,way.x).div(Math.PI*2)
    const top=texture(relief,vec2(turn.mul(2),.31)).r.mul(.13).add(texture(relief,vec2(turn.mul(9),.77)).r.mul(.05))
    seen.assign(smoothstep(-.05,.05,way.y.sub(top)).mul(.5).add(.5))
  })
  return seen
})

const images=new Map<T.Material,{image:T.Node<'vec4'>,kept:T.Node<'vec3'>}>()
/** Wets a road's material. `hollow` is how much lower the ground lies in its ruts and along its kerbs, `muddy` how brown its puddles are. */
export function soak(m:T.MeshStandardNodeMaterial,color:T.Node<'vec3'>,rough:T.Node<'float'>,normal:T.Node<'vec3'>,hollow:T.Node<'float'>,muddy=0){
  // The film of water, the puddles on it, and the slopes of the rings.
  const water=Fn(()=>{
    const out=vec4(0).toVar()
    If(damp.greaterThan(0),()=>{
      const p=positionWorld.xz,ground=lowness(p).toVar(),film=smoothstep(0,.4,damp.mul(1.6).sub(ground.oneMinus().mul(.8)))
      const pool=smoothstep(0,.11,ground.add(hollow).sub(BRIM).sub(damp.oneMinus().mul(DRAIN))),near=smoothstep(3,15,positionView.z.negate()).oneMinus()
      out.xy.assign(vec2(film,pool))
      If(rain.greaterThan(0).and(near.greaterThan(0)),()=>{out.zw.assign(rings(p).mul(near))})
    })
    return out
  })().toVar()
  const pool=water.y,mud=vec3(.052,.041,.029)
  // PROTOTYPE: soaked asphalt. Water fills its pores all over, so it is all but black, and lies thicker in some spots than others,
  // which shine there, while the tips of its stones stand out as a finer grain.
  const film=mirroring&&!muddy?mix(water.x,water.x.max(smoothstep(0,.5,damp)),glossy):water.x
  const spots=texture(relief,vec2(positionWorld.x.add(positionWorld.z.mul(.6)),positionWorld.z.sub(positionWorld.x.mul(.6))).div(17)).r.mul(.55).add(texture(relief,vec2(positionWorld.x.sub(positionWorld.z.mul(.35)),positionWorld.z.add(positionWorld.x.mul(.35))).div(6.3)).r.mul(.3)).add(texture(relief,positionWorld.zx.div(1.9)).r.mul(.15))
  const deep=mirroring&&!muddy?mix(float(.34),spots.mul(-.07).add(.25),glossy):float(muddy?.5:.34),slick=mirroring&&!muddy?mix(float(.36),mix(.31,.19,smoothstep(.25,.75,spots)),glossy):float(muddy?.6:.36)
  m.colorNode=mix(color.mul(mix(1,deep,film)),muddy?mud:color.mul(.3),pool.mul(muddy?.8:1))
  m.roughnessNode=mix(mix(rough,slick,film),.07,pool)
  const still=cameraViewMatrix.mul(vec4(water.z.mul(.45),0,water.w.mul(.45),0)).xyz
  m.normalNode=mix(normal,normalView.add(still),film.mul(muddy?.25:mirroring?mix(float(.6),float(.8),glossy):.6).max(pool)).normalize()
  const open=mix(1,skyline(),film.mul(.5).max(pool))
  m.aoNode=open
  if(mirroring){
    const image=mirrored(pool,film)
    const hides=image.a.mul(mix(.6,.95,pool))
    m.aoNode=open.mul(hides.oneMinus())
    // Occlusion takes the sky's diffuse light too, which the ground under the water still gets.
    images.set(m,{image,kept:skylight.rgb.mul(hides).mul(.7)});flat.add(m)
  }
}

// Every lamp near enough: where it is, and its light in candela.
// One set for the whole frame, not one for every mesh.
const MOST=32,places=Array.from({length:MOST},()=>new T.Vector4),glows=Array.from({length:MOST},()=>new T.Vector4)
const place=uniformArray<'vec4'>(places,'vec4').setGroup(renderGroup),glow=uniformArray<'vec4'>(glows,'vec4').setGroup(renderGroup),lit=uniform(0,'int').setGroup(renderGroup)
// The highlight of each lamp, as three.js shades a light's, but for lamps that light nothing else. Seen at a flat angle it
// stretches towards the viewer, which is the smear on a wet road at night.
const smears=Fn(()=>{
  const sum=vec3(0).toVar()
  If(damp.greaterThan(0).and(lit.greaterThan(0)),()=>{
    const eye=cameraPosition.sub(positionWorld).normalize().toVar(),n=normalWorld.toVar(),nv=max(dot(n,eye),.02).toVar(),a=max(roughness.mul(roughness),.012).toVar(),a2=a.mul(a).toVar()
    Loop({start:0,end:lit,type:'int',condition:'<'},({i})=>{
      const way=place.element(i).xyz.sub(positionWorld).toVar(),far=dot(way,way).toVar(),l=way.div(far.sqrt()).toVar(),h=l.add(eye).normalize().toVar()
      const nl=clamp(dot(n,l),0,1).toVar(),nh=clamp(dot(n,h),0,1).toVar(),k=nh.mul(nh).mul(a2.sub(1)).add(1).toVar()
      const spread=a2.div(k.mul(k).mul(Math.PI)),masked=float(.5).div(mix(nl.mul(nv).mul(2),nl.add(nv),a).max(1e-4))
      const slant=clamp(dot(h,eye),0,1).oneMinus().toVar(),slant2=slant.mul(slant).toVar(),fresnel=slant2.mul(slant2).mul(slant).mul(.98).add(.02)
      sum.addAssign(glow.element(i).rgb.mul(spread.mul(masked).mul(fresnel).mul(nl).div(far.max(1))))
    })
    sum.mulAssign(damp)
  })
  return sum
})
type Traffic={mesh:{position:T.Vector3},half:number,width:number,angle:number,speed:number,brake:number}
const REACH=150
/** Adds the lamps' smears to the paving. Call it after `lighting`, and what it returns every frame; `spare` leaves them out. */
export function mirrors(paving:T.MeshStandardNodeMaterial[],lamps:T.Vector3[],signs:T.PointLight[]){
  for(const m of paving){
    m.emissiveNode=vec3(m.emissiveNode as T.Node<'vec3'>).add(smears())
    const wetted=images.get(m)
    if(wetted)m.emissiveNode=vec3(m.emissiveNode as T.Node<'vec3'>).add(wetted.image.rgb.mul(sheen(roughness))).add(diffuseColor.rgb.mul(wetted.kept))
  }
  const sodium=new T.Color(0xffc285),white=new T.Color(0xcceaff),red=new T.Color(0xff0a24),ahead=new T.Vector3
  let n=0
  return (camera:T.Camera,focus:T.Vector3,cars:readonly Traffic[],v:Vehicle,braking:boolean,spare:boolean)=>{
    n=0
    if(!winter&&!spare&&wet.value>0){
      const {x,y,z}=camera.position,dark=1-daylight.value
      camera.getWorldDirection(ahead)
      const add=(px:number,py:number,pz:number,color:T.Color,candela:number)=>{
        const dx=px-x,dy=py-y,dz=pz-z,d=Math.hypot(dx,dy,dz)
        if(n===MOST||d>REACH||dx*ahead.x+dy*ahead.y+dz*ahead.z<-4)return
        const k=candela*(1-T.MathUtils.smoothstep(d,REACH*.75,REACH))
        places[n].set(px,py,pz,0);glows[n++].set(color.r*k,color.g*k,color.b*k,0)
      }
      // The two lamps on the side of a vehicle that is seen from here.
      const pair=(p:T.Vector3,angle:number,wide:number,height:number,front:number,back:number,brakes:boolean)=>{
        const s=Math.sin(angle),c=Math.cos(angle),dx=x-p.x,dz=z-p.z,facing=(dx*s-dz*c)/Math.max(1,Math.hypot(dx,dz)),nose=facing>0,along=nose?front:-back
        for(const side of [-wide,wide])add(p.x+s*along+c*side,p.y+height,p.z-c*along+s*side,nose?white:red,Math.abs(facing)**(nose?3:.5)*(nose?90:brakes?20:6)*(.05+.95*dark))
      }
      const {spray,box,flies}=v.ride
      if(spray&&!flies)pair(v.pos,v.angle,box.w*.7,spray.tail[0],box.nose,spray.tail[1],braking)
      for(const {mesh,half,width,angle,speed,brake} of cars)pair(mesh.position,angle,width*.78,.8,half,half,brake>0)
      if(dark){
        // The three nearest street lamps are lights of the scene and shine on the road by themselves.
        for(const p of lamps)add(p.x,p.y,p.z,sodium,155*dark*T.MathUtils.smoothstep(p.distanceTo(focus),16,29))
        for(const {position:p,color,intensity} of signs)add(p.x,p.y,p.z,color,intensity*dark)
      }
    }
    lit.value=n
  }
}
