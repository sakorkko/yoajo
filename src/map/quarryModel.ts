import * as T from 'three/webgpu'
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js'
import {Fn,If,attribute,cameraPosition,exp,float,max,mix,mx_noise_float,mx_worley_noise_vec2,normalWorldGeometry,positionLocal,positionWorld,sin,smoothstep,texture,time,transformNormalToView,vec2,vec3} from 'three/tsl'
import {altitude} from './elevation.js'
import {shoreOf} from './shore.js'
import {drop} from './levels.js'
import {WATERLINE,boulders,heaps,shoreline} from './quarry.js'
import {fromBeach,quarry} from './strips.js'
import {merged} from '../render/merge.js'
import {later} from '../render/nearby.js'
import {flat,mirrored,sheen} from '../render/mirror.js'
import {frost,lying,snow,turning,white} from '../weather/season.js'
import {gust,noiseAt,rain,wind} from '../weather/weather.js'

// Draws the quarry of Tikanmonttu: its rock, block by block, the slabs on the bed of its pond and the clear water over them.
// Whatever lies under water has the water's colour for its depth, and the surface only mirrors.

type Colour=T.Node<'vec3'>
/** A colour as one sees it through the water over it: green a few metres down, and blue and dark below. */
const sunken=(c:Colour)=>{
  const deep=float(WATERLINE).sub(positionWorld.y).max(0),far=deep.mul(positionWorld.sub(cameraPosition).normalize().y.abs().max(.35).reciprocal().add(1)).toVar()
  return mix(c.mul(exp(far.mul(vec3(-.5,-.13,-.2)))),vec3(.004,.022,.017),exp(far.mul(-.24)).oneMinus())
}
const beach=quarry.beach![0]
// Where the ground is white with crushed quartzite, a metre to a pixel.
const WEST=11780,NORTH=11440,WIDE=300,LONG=280,crushed=(()=>{
  const data=new Uint8Array(WIDE*LONG)
  for(const heap of heaps){
    const within=shoreOf(heap),[xs,zs]=[0,1].map(k=>heap.map(p=>p[k]))
    for(let z=Math.floor(Math.min(...zs))-3;z<Math.max(...zs)+3;z++)for(let x=Math.floor(Math.min(...xs))-3;x<Math.max(...xs)+3;x++){
      const k=(z-NORTH)*WIDE+x-WEST
      data[k]=Math.max(data[k],255*Math.min(1,Math.max(0,(within(x+.5,z+.5)+2.2)/3)))
    }
  }
  const map=new T.DataTexture(data,WIDE,LONG,T.RedFormat)
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true
  return map
})()
/** The quarry's own ground laid on a land's: crushed quartzite where the photo is pale, sand on the beach and under its water, and silt and stones farther out. */
export const quarried=(land:Colour)=>Fn(()=>{
  const p=positionWorld.xz,out=land.toVar()
  If(p.x.greaterThan(WEST).and(p.x.lessThan(WEST+WIDE)).and(p.y.greaterThan(NORTH)).and(p.y.lessThan(NORTH+LONG)),()=>{
    const from=p.sub(vec2(beach[0]+4,beach[1]+4)).mul(vec2(.8,1)).length(),grain=noiseAt(p.mul(5.3)).mul(.5).add(noiseAt(p.mul(19)).mul(.5)).toVar()
    const sand=vec3(.37,.285,.195).mul(grain.mul(.7).add(.62)),deep=positionWorld.y.lessThan(WATERLINE+.02)
    const stones=mix(vec3(.17,.16,.1),vec3(.33,.29,.2),smoothstep(.45,.62,noiseAt(p.mul(1.7)).mul(.6).add(grain.mul(.4))))
    const bare=smoothstep(10,5.5,from.add(noiseAt(p.mul(.7)).sub(.5).mul(5))).max(smoothstep(6.5,3.5,p.sub(vec2(11924,11498.6)).length().add(noiseAt(p.mul(.7)).mul(2)))).mul(lying.oneMinus())
    // The floor of the wood: moss, litter and bare rock.
    const litter=mix(vec3(.075,.095,.025),mix(vec3(.17,.125,.075),vec3(.33,.28,.235),smoothstep(.62,.72,noiseAt(p.mul(.55).add(9)))),smoothstep(.35,.65,noiseAt(p.mul(.31)).mul(.6).add(grain.mul(.4)))).mul(grain.mul(.6).add(.7))
    out.assign(mix(out,litter,float(.6).mul(lying.oneMinus())))
    // What is steep is rock.
    out.assign(mix(out,vec3(.3,.2,.165).mul(grain.mul(.8).add(.5)),smoothstep(.8,.6,normalWorldGeometry.y)))
    // Stones of all sizes, and grass in the gaps.
    const white=texture(crushed,p.sub(vec2(WEST,NORTH)).div(vec2(WIDE,LONG))).level(float(0)).r,heaped=smoothstep(.3,.62,white.add(noiseAt(p.mul(.9)).sub(.5).mul(.55)).add(grain.sub(.5).mul(.3))).mul(lying.oneMinus())
    out.assign(mix(out,vec3(.6,.55,.48).mul(grain.mul(.75).add(.55)).mul(smoothstep(.15,.4,noiseAt(p.mul(2.9))).mul(.35).add(.65)),heaped))
    out.assign(deep.select(sunken(mix(stones,sand,smoothstep(16,5,from))),mix(out,sand,bare)))
  })
  return out
})()

const random=(seed:number)=>()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
type Random=ReturnType<typeof random>
// A block of rock as it breaks: a box, askew, some of whose corners are off. `size` is half of it each way.
function block(r:Random,[a,b,c]:readonly [number,number,number],broken=.4){
  const points:T.Vector3[]=[],lean=[r()-.5,r()-.5].map(v=>v*.22)
  for(const i of [-1,1])for(const j of [-1,1])for(const k of [-1,1]){
    const at=new T.Vector3(i*a*(.86+.14*r())+j*b*lean[0],j*b*(.9+.1*r()),k*c*(.84+.16*r())+j*b*lean[1])
    if(r()>broken){points.push(at);continue}
    for(const [n,half] of [a,b,c].entries())points.push(at.clone().setComponent(n,at.getComponent(n)-[i,j,k][n]*half*(.15+.6*r())))
  }
  return new ConvexGeometry(points)
}
const pink=new T.Color('#a67876'),red=new T.Color('#7e4b48'),grey=new T.Color('#87797a'),pale=new T.Color('#cdbab5')
function shade(r:Random,light=0){
  const c=pink.clone().lerp(r()<.45?red:grey,r()*.85)
  return c.lerp(pale,light*r()).multiplyScalar(.7+.5*r())
}

function* rock(from:number,to:number,rest:boolean):Generator<void,T.Mesh[]>{
  const parts:{geometry:T.BufferGeometry,matrix:T.Matrix4,color:number}[]=[],r=random(from+7),up=new T.Vector3(0,1,0)
  // Set at a place with its middle at height y, its front turned to (nx, nz).
  const put=(geometry:T.BufferGeometry,x:number,y:number,z:number,nx:number,nz:number,color:T.Color,askew=.12)=>{
    const turn=new T.Quaternion().setFromAxisAngle(up,Math.atan2(nx,nz)+(r()-.5)*askew*2).multiply(new T.Quaternion().setFromEuler(new T.Euler((r()-.5)*askew,0,(r()-.5)*askew)))
    parts.push({geometry,matrix:new T.Matrix4().compose(new T.Vector3(x,y,z),turn,new T.Vector3(1,1,1)),color:color.getHex()})
  }
  const line=shoreline(.25)
  // Along the waterline, in columns between the cracks: a broad foot that goes on down under the water, and on it, farther back, the tall blocks up to the land.
  for(let i=Math.floor(from*line.length),run=0,gully=0,ledge=.6,crest=0;i<to*line.length;i+=run){
    yield
    const wide=.42+1.05*r()**1.6
    run=Math.max(2,Math.round(wide/.25))
    const {x,z,nx,nz}=line[Math.min(line.length-1,i+(run>>1))],near=fromBeach(x,z)
    if(near<4)continue
    const land=Math.min(...[1.2,2.4].map(d=>altitude(x-nx*d,z-nz*d)))-drop.land-WATERLINE,rise=Math.max(.25,land)*Math.min(1,(near-3)/5)
    gully=gully>0?gully-1:r()<.07?2+Math.floor(r()*4):0
    ledge+=(.35+1.1*r()-ledge)*.35
    // Here and there the rock stands up in a crag above the land, and between those it has broken down.
    crest+=((r()<.3?1.5*r():-.25)-crest)*.4
    const out=.55+ledge,low=rise<1.2,foot=Math.min(rise,gully?.3:low?9:.35+.45*r()*Math.max(1,rise*.55))
    // The foot, in one or two broad blocks.
    if(r()<.72||gully||low){const half=(wide+.35)*(.55+.55*r());put(block(r,[half,(foot+2.6)/2,1.5],.25),x+nx*(out-1.5),(foot-2.6)/2,z+nz*(out-1.5),nx,nz,shade(r),.08)}
    if(gully){
      for(let k=0;k<6;k++){const s=.16+.34*r(),b=r()*1.9-.7;put(block(r,[s*(1+r()*.6),s*.8,s],.5),x+nx*(b+.1)+nz*(r()-.5)*wide,foot+(rise-foot)*Math.max(0,.75-(b+.7)/1.9)+s*.2,z+nz*(b+.1)-nx*(r()-.5)*wide,r()-.5,r()-.5,shade(r,.5),.6)}
      continue
    }
    // The upper blocks, one or two on each other, leaning a little.
    let y=foot-.25
    const top=rise+Math.min(crest,Math.max(0,.6*(rise-1.1)))+(r()-.65)*Math.min(.5,.2*rise),layers=low?0:top-foot>1.5&&r()<.55?2:1
    for(let k=0;k<layers;k++){
      const tall=(top-y)/(layers-k)*(k<layers-1?.8+.5*r():1),front=.45+.6*r()+(k?-.2:.1)
      put(block(r,[wide*.56,tall/2+.06,1.2],.45),x+nx*(front-1.2),y+tall/2,z+nz*(front-1.2),nx,nz,shade(r,k===layers-1?.35:.1))
      y+=tall
    }
    // What has fallen lies on the ledge.
    for(let k=0;k<3*r();k++){const s=.1+.2*r();put(block(r,[s*1.4,s*.8,s],.6),x+nx*(out-.35*r()-.1)+nz*(r()-.5)*wide,foot+s*.4,z+nz*(out-.35*r()-.1)-nx*(r()-.5)*wide,r()-.5,r()-.5,shade(r,.6),.7)}
  }
  if(rest){
    for(const {x,z,r:size,pale} of boulders){yield;put(block(r,[size*(.8+.3*r()),size*.7,size*(.7+.3*r())],.6),x,altitude(x,z)-drop.land-WATERLINE+size*.22,z,r()-.5,r()-.5,shade(r,pale?1:.55),.5)}
    // Slabs and stones on the bed, where the water is shallow enough to show them.
    for(let k=0;k<260;k++){
      const x=11912-26*r()**.8,z=11494+22*r(),big=k<44,off=quarry.depth(x,z),y=altitude(x,z)-drop.land-WATERLINE
      if(off<1||y>(big?-.75:-.15))continue
      yield
      const s=big?.55+.95*r():.1+.22*r()
      put(block(r,big?[s*(.9+.7*r()),.13+.12*r(),s]:[s*(1+r()),s*.6,s],big?.3:.5),x,y+(big?.1:s*.3),z,r()-.5,r()-.5,shade(r,.7),big?.16:.5)
    }
  }
  if(!parts.length)return []
  const mesh=new T.Mesh(merged(parts,['position','normal','color']),stone)
  mesh.position.y=WATERLINE;mesh.updateMatrix()
  mesh.castShadow=mesh.receiveShadow=true
  return [mesh]
}

const stone=new T.MeshStandardNodeMaterial({vertexColors:false,roughness:.92,name:'quarry'})
{
  const p=positionWorld,own=attribute<'vec3'>('color','vec3'),high=p.y.sub(WATERLINE)
  const lump=mx_noise_float(p.mul(1.9)),fine=mx_noise_float(p.mul(vec3(11,5,11))),vein=mx_noise_float(p.mul(vec3(3.1,.7,3.1)).add(9))
  const top=smoothstep(.35,.85,normalWorldGeometry.y)
  // Cracks, most of them upright, straight from one to the next.
  const cells=mx_worley_noise_vec2(p.mul(vec3(1.5,.38,1.5)).add(lump.mul(.05))),crack=smoothstep(.004,.03,cells.y.sub(cells.x)).max(smoothstep(-.05,.2,vein)).mul(.5).add(.5)
  // Weather has bleached what lies open, water darkens the foot, and moss and lichen take the tops farther from it.
  const bleached=mix(own.mul(lump.mul(.22).add(fine.mul(.2)).add(vein.mul(.25)).add(1)),vec3(.5,.425,.4).mul(fine.mul(.2).add(1)),top.mul(.45))
  const grown=mix(bleached.mul(crack),vec3(.13,.15,.05).mul(lump.mul(.5).add(1)),top.mul(smoothstep(0,.3,lump.add(fine.mul(.4)))).mul(smoothstep(.7,1.5,high)).mul(.7))
  const wetted=grown.mul(mix(vec3(1),vec3(.42,.38,.36),smoothstep(.16,.07,high.add(lump.mul(.05))).max(rain.mul(.45))))
  stone.colorNode=high.lessThan(0).select(sunken(mix(own,vec3(.4,.36,.2),.6).mul(lump.mul(.25).add(1))),wetted)
  // Under the ice nothing shows, and a wall keeps no snow.
  frost(stone,smoothstep(.45,.75,normalWorldGeometry.y.add(lump.mul(.12))))
}

function water(){
  const p=positionWorld.xz,far=positionWorld.distance(cameraPosition),t=time
  // Hardly a wave: the rock keeps the wind off, and the slopes fade with the distance.
  const blow=wind.mul(gust(positionWorld)).mul(.05).add(rain.mul(.02)).add(.006),wave=(size:number,quick:number)=>{
    const q=p.div(size).add(vec2(t.mul(quick),t.mul(quick*.6))),here=noiseAt(q)
    return vec2(here.sub(noiseAt(q.add(vec2(.35,0)))),here.sub(noiseAt(q.add(vec2(0,.35)))))
  }
  const slope=wave(.9,.35).add(wave(2.6,-.16).mul(1.6)).mul(blow).mul(smoothstep(140,20,far).mul(.8).add(.2)).mul(snow.oneMinus())
  const m=new T.MeshStandardNodeMaterial({transparent:true,fog:false,name:'pond',blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor})
  // The mesh lies on its back.
  m.normalNode=transformNormalToView(vec3(slope.x,slope.y.negate(),1).normalize())
  const rough=float(.06),image=mirrored(float(1),float(0)),skin=sheen(rough).toVar()
  m.colorNode=white.mul(lying);m.roughnessNode=mix(rough,float(1),lying)
  m.aoNode=image.a.mul(.95).oneMinus()
  m.emissiveNode=image.rgb.mul(skin).mul(lying.oneMinus())
  m.opacityNode=max(skin,lying)
  const mesh=new T.Mesh(new T.ShapeGeometry(new T.Shape(quarry.coords.map(([x,z])=>new T.Vector2(x,-z)))),m)
  mesh.rotation.x=-Math.PI/2;mesh.position.y=WATERLINE;mesh.receiveShadow=true;mesh.name='pond'
  m.userData.fades=true;flat.add(m)
  return mesh
}

// The reeds in the shallows on both sides of the beach, blade by blade.
function reeds(){
  const at:number[]=[],r=random(3)
  for(let k=0;k<900;k++){
    const [x0,z0]=r()<.6?[11911.5+1.8*r(),11493.5+5*r()]:[11908+3*r(),11511.5+3.5*r()],off=quarry.depth(x0,z0)
    if(off<-.3||off>2.2||r()<off/3)continue
    const tall=.45+.75*r(),a=r()*6.283,w=.011,lean=.3*tall*(r()-.5),y=Math.max(WATERLINE-.35,altitude(x0,z0)-drop.land)
    at.push(x0-w*Math.cos(a),y,z0-w*Math.sin(a),x0+w*Math.cos(a),y,z0+w*Math.sin(a),x0+lean,WATERLINE+tall,z0+lean)
  }
  const m=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.8,name:'reeds'}),high=positionWorld.y.sub(WATERLINE)
  m.colorNode=mix(vec3(.13,.22,.05),vec3(.27,.36,.12),high.clamp()).mul(turning.oneMinus()).add(vec3(.36,.27,.12).mul(turning)).mul(snow.oneMinus()).add(vec3(.34,.27,.15).mul(snow))
  m.normalNode=transformNormalToView(vec3(0,1,0))
  m.positionNode=positionLocal.add(vec3(sin(time.mul(1.7).add(positionLocal.x.mul(1.3)).add(positionLocal.z)).mul(high.max(0).pow(2)).mul(gust(positionLocal).mul(wind).mul(.12).add(.015)),0,0))
  return new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('normal',new T.Float32BufferAttribute(at.map((_,i)=>+(i%3===1)),3)),m)
}

export function addQuarry(scene:T.Scene){
  scene.add(water(),reeds())
  const [x,z,parent]=[11866,11512,scene]
  later([{x,z,r:75,parent,build:()=>rock(.3,.36,false)},{x,z,r:75,parent,build:()=>rock(0,.3,false)},{x,z,r:75,parent,build:()=>rock(.36,.7,false)},{x,z,r:75,parent,build:()=>rock(.7,1,true)}])
}
/** Whether someone is near enough to the pond to see what it mirrors. */
export const byPond=(x:number,z:number)=>Math.abs(x-11866)<130&&Math.abs(z-11512)<105
