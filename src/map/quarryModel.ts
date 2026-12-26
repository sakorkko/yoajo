import * as T from 'three/webgpu'
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js'
import {Fn,If,attribute,cameraPosition,exp,float,max,mix,mx_noise_float,mx_noise_vec3,mx_worley_noise_vec2,normalWorldGeometry,positionLocal,positionWorld,sin,smoothstep,texture,time,transformNormalToView,vec2,vec3} from 'three/tsl'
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
  return mix(c.mul(exp(far.mul(vec3(-.5,-.13,-.2)))),vec3(.007,.033,.006),exp(far.mul(-.24)).oneMinus())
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
const pink=new T.Color('#a57d79'),red=new T.Color('#805550'),grey=new T.Color('#857b7d'),pale=new T.Color('#c6b3ae')
function shade(r:Random,light=0){
  const c=pink.clone().lerp(r()<.4?red:grey,r()*.8)
  return c.lerp(pale,light*r()).multiplyScalar(.85+.3*r())
}

type Point=readonly [along:number,high:number]
// A crack across a face: what lies on either side of the line through `at` that runs along `way`.
const cleft=(face:Point[],at:Point,way:Point)=>{
  const side=([s,h]:Point)=>(s-at[0])*way[1]-(h-at[1])*way[0]
  return [1,-1].map(sign=>face.flatMap((a,i)=>{
    const b=face[(i+1)%face.length],u=sign*side(a),v=sign*side(b),t=u/(u-v)
    return [...u>=0?[a]:[],...u*v<0?[[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t] as Point]:[]]
  }))
}
const extent=(face:Point[],k:0|1)=>{const v=face.map(p=>p[k]);return Math.max(...v)-Math.min(...v)}
const centre=(face:Point[])=>[0,1].map(k=>face.reduce((sum,p)=>sum+p[k],0)/face.length)

function* rock(from:number,to:number,rest:boolean):Generator<void,T.Mesh[]>{
  const parts:{geometry:T.BufferGeometry,matrix:T.Matrix4,color:number}[]=[],grass:number[]=[],r=random(from+7),up=new T.Vector3(0,1,0)
  // Set at a place with its middle at height y, its front turned to (nx, nz).
  const put=(geometry:T.BufferGeometry,x:number,y:number,z:number,nx:number,nz:number,color:T.Color,askew=.12)=>{
    const turn=new T.Quaternion().setFromAxisAngle(up,Math.atan2(nx,nz)+(r()-.5)*askew*2).multiply(new T.Quaternion().setFromEuler(new T.Euler((r()-.5)*askew,0,(r()-.5)*askew)))
    parts.push({geometry:geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(geometry.attributes.position.array.length).fill(1),3)),matrix:new T.Matrix4().compose(new T.Vector3(x,y,z),turn,new T.Vector3(1,1,1)),color:color.getHex()})
  }
  const line=shoreline(.25),n=line.length
  // The waterline at `s` metres along it, turned evenly round the corners, and how high the rock stands there.
  const shore=(s:number)=>{
    const i=Math.floor(s*4),f=s*4-i,a=line[(i+n)%n],b=line[(i+1+n)%n]
    let nx=0,nz=0
    for(let k=-3;k<5;k++){const c=line[(i+k+n)%n];nx+=c.nx;nz+=c.nz}
    const l=Math.hypot(nx,nz),x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f
    nx/=l;nz/=l
    return {x,z,nx,nz,rise:Math.max(.3,altitude(x-1.6*nx,z-1.6*nz)-drop.land-WATERLINE)*Math.min(1,Math.max(0,fromBeach(x,z)-3)/5)}
  }
  // The wall is one sheet, cut by cracks again and again into faces that share their edges. Each half of a cut stands out by some of its own, so that
  // what belongs together stays together, and each leans and turns a little.
  for(let a=from*n/4,end=to*n/4;a<end-.1;){
    yield
    const b=end-a<7?end:a+3.5+3*r(),mid=shore((a+b)/2),tall=mid.rise,start=a,rough=(r()-.45)*Math.min(.9,.35*tall)
    a=b
    if(fromBeach(mid.x,mid.z)<4)continue
    const spot=(s:number,h:number,out:number)=>{const {x,z,nx,nz,rise}=shore(s);return new T.Vector3(x+nx*out,h>0?h*rise/tall:h,z+nz*out)}
    const face=(poly:Point[],out:number)=>{
      const [cs,ch]=centre(poly),size=Math.min(1,.7*Math.min(extent(poly,0),extent(poly,1))),turn=(r()-.5)*.5,lean=.16+(r()-.5)*.36,crest=rough+(r()-.5)*Math.min(.45,.2*tall),dark=new Set<string>(),points:T.Vector3[]=[]
      const add=(p:T.Vector3,deep=false)=>{points.push(p);if(deep)dark.add(p.toArray().map(Math.fround).join())}
      for(const [s,h] of poly){
        const top=h>tall-.01,high=top?h+crest+(r()-.5)*.4*size:h,d=Math.hypot(s-cs,high-ch),t=Math.min(.4,(.03+.13*r()*size)/d),depth=(u:number,v:number)=>out+turn*(u-cs)-lean*(v-ch)
        const u=s+(cs-s)*t,v=high+(ch-high)*t
        add(spot(u,v,depth(u,v)+(r()-.5)*.14*size))
        add(spot(s,high,depth(s,high)-(.07+.3*r())*size),!top)
        add(spot(s,top?Math.min(high,tall)-.28:h,-1.7),true)
      }
      if(size>.6)add(spot(cs+(r()-.5)*size*.6,ch+(r()-.5)*size*.6,out+.12*r()))
      const geometry=new ConvexGeometry(points),{array}=geometry.attributes.position,shades=new Float32Array(array.length)
      for(let k=0;k<array.length;k+=3)shades.fill(dark.has([array[k],array[k+1],array[k+2]].join())?.2:1,k,k+3)
      geometry.setAttribute('color',new T.BufferAttribute(shades,3))
      parts.push({geometry,matrix:new T.Matrix4(),color:shade(r,.6).getHex()})
    }
    const split=(poly:Point[],out:number,least:number)=>{
      const w=extent(poly,0),h=extent(poly,1),wet=poly.every(p=>p[1]<.02)
      if(w*h<(wet?3:least)||Math.min(w,h)<.3)return face(poly,out)
      const [cs,ch]=centre(poly),upright=w>h*(.25+.75*r()**2),at:Point=[cs+(r()-.5)*w*.55,ch+(r()-.5)*h*.55]
      for(const half of cleft(poly,at,upright?[slant+(r()-.5)*.6,1]:[1,(r()<.5?1:-1)*(.15+.65*r())]))if(half.length>2)split(half,out+(r()-.5)*.75*Math.min(1.2,Math.hypot(w,h)*.4),r()<.35?.15+3.2*r()**2:least)
    }
    const sheet:Point[]=[[start,-2.4],[b,-2.4],[b,tall],[start,tall]],ledge=tall>1.3&&r()<.7?.3+.3*tall*r():0,least=(tall<1.3?1.3:.3)+2.5*r()**1.5,slant=(r()-.5)*.6
    if(!ledge)split(sheet,.82,least)
    else{
      const [over,under]=cleft(sheet,[(start+b)/2,ledge],[1,(r()-.5)*.3]).sort((p,q)=>centre(q)[1]-centre(p)[1]),broad=.35+.45*r()
      split(over,.62,least);split(under,.55+broad,1.5+2*r())
      // Grass has taken hold on the ledge.
      for(let k=0;k<3;k++){const {x,y,z}=spot(start+(b-start)*r(),ledge,.65+.4*broad);if(r()<.6)tuft(grass,r,x,y,z,16,.32)}
    }
    // It laps over the edge of the land too.
    for(let s=start;s<b;s+=.35){const {x,z,nx,nz,rise}=shore(s+.3*r()),back=.2+1.2*r();if(r()<.6)tuft(grass,r,x-nx*back,rise-.05,z-nz*back,24,.24)}
    // Some of what has fallen leans on the foot, half in the water.
    for(let k=r()<.45?1+Math.floor(2.5*r()):0;k>0;k--){const {x,z,nx,nz}=shore(start+(b-start)*r()),big=.22+.38*r(),off=.95+.35*r();put(block(r,[big*1.3,big*.9,big],.6),x+nx*off,(r()-.6)*big,z+nz*off,nx,nz,shade(r,.6),.7)}
  }
  if(rest){
    for(const {x,z,r:size,pale} of boulders){yield;put(block(r,[size*(.8+.3*r()),size*.7,size*(.7+.3*r())],.6),x,altitude(x,z)-drop.land-WATERLINE+size*.22,z,r()-.5,r()-.5,shade(r,pale?1:.55),.5)}
    // Slabs and stones on the bed, where the water is shallow enough to show them.
    for(let k=0;k<260;k++){
      const x=11912-26*r()**.8,z=11494+22*r(),big=k<34,off=quarry.depth(x,z),y=altitude(x,z)-drop.land-WATERLINE
      if(off<(big?3:1)||y>(big?-.75:-.15)||y<-3)continue
      yield
      const s=big?.8+1.1*r():.1+.22*r()
      put(block(r,big?[s*(.9+.7*r()),.3+.15*r(),s]:[s*(1+r()),s*.6,s],big?.3:.5),x,y+(big?0:s*.3),z,r()-.5,r()-.5,shade(r,.7),big?.08:.5)
    }
  }
  if(!parts.length)return []
  const mesh=new T.Mesh(merged(parts,['position','normal','color']),stone)
  mesh.position.y=WATERLINE;mesh.updateMatrix()
  mesh.castShadow=mesh.receiveShadow=true
  const green=blades(grass)
  green.position.y=WATERLINE;green.updateMatrix()
  return [mesh,green]
}

const stone=new T.MeshStandardNodeMaterial({vertexColors:false,roughness:.92,name:'quarry'})
{
  const p=positionWorld,own=attribute<'vec3'>('color','vec3'),high=p.y.sub(WATERLINE)
  const lump=mx_noise_float(p.mul(1.9)),fine=mx_noise_float(p.mul(vec3(11,5,11))),vein=mx_noise_float(p.mul(vec3(3.1,.6,3.1)).add(9)),patch=mx_noise_float(p.mul(vec3(.9,.6,.9)).add(4))
  const top=smoothstep(.35,.85,normalWorldGeometry.y)
  // Fine cracks, most of them upright, straight from one to the next, and hidden in places.
  const cells=mx_worley_noise_vec2(p.mul(vec3(1.7,.45,1.7)).add(lump.mul(.06))),crack=smoothstep(.004,.035,cells.y.sub(cells.x)).max(smoothstep(-.1,.2,vein)).mul(.6).add(.4)
  // Streaks of cream, rose and grey run through each face. Weather has greyed what lies open, and moss and soil take the tops farther from the water.
  const streaked=mix(mix(own,own.mul(vec3(1.12,.86,.82)),smoothstep(0,.5,patch)),own.r.mul(vec3(1.18,1.08,1)),smoothstep(.05,.5,vein.add(fine.mul(.35))).mul(.75)).mul(lump.mul(.3).add(fine.mul(.28)).add(1))
  const worn=mix(streaked,vec3(.27,.245,.23).mul(fine.mul(.5).add(lump.mul(.3)).add(1)),top.mul(.65))
  const grown=mix(worn.mul(crack),mix(vec3(.1,.13,.035),vec3(.2,.16,.1),smoothstep(-.1,.3,patch)).mul(fine.mul(.6).add(1)),top.mul(smoothstep(-.3,.15,lump.add(fine.mul(.5)))).mul(smoothstep(.3,.55,high)).mul(.9))
  const wetted=grown.mul(mix(vec3(1),vec3(.36,.33,.31),smoothstep(.22,.1,high.add(lump.mul(.06))).max(rain.mul(.45))))
  // The low winter sun would turn it orange.
  const seen=mix(wetted,vec3(.78,.86,1).mul(wetted.dot(vec3(.3,.5,.2))),lying.mul(.75))
  stone.colorNode=high.lessThan(0).select(sunken(mix(own,vec3(.3,.29,.15),.6).mul(lump.mul(.25).add(1))),seen)
  stone.normalNode=transformNormalToView(normalWorldGeometry.add(mx_noise_vec3(p.mul(2.7)).mul(.22)).add(mx_noise_vec3(p.mul(10)).mul(.2)).normalize())
  // Under the ice nothing shows, and a wall keeps no snow.
  frost(stone,smoothstep(.2,.45,normalWorldGeometry.y.add(lump.mul(.2))))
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
  const rough=float(.06),image=mirrored(float(1),float(0)),skin=sheen(rough).mul(.55).toVar()
  m.colorNode=white.mul(lying);m.roughnessNode=mix(rough,float(1),lying)
  m.aoNode=image.a.mul(.95).oneMinus()
  m.emissiveNode=image.rgb.mul(skin).mul(lying.oneMinus())
  m.opacityNode=max(skin,lying)
  const mesh=new T.Mesh(new T.ShapeGeometry(new T.Shape(quarry.coords.map(([x,z])=>new T.Vector2(x,-z)))),m)
  mesh.rotation.x=-Math.PI/2;mesh.position.y=WATERLINE;mesh.receiveShadow=true;mesh.name='pond'
  m.userData.fades=true;flat.add(m)
  return mesh
}

// Grass and reeds, blade by blade: three corners each into `at`.
function blade(at:number[],r:Random,x:number,y:number,z:number,tall:number,w=.011,lean=.3){
  const a=r()*6.283,off=lean*tall*(r()-.5)
  at.push(x-w*Math.cos(a),y,z-w*Math.sin(a),x+w*Math.cos(a),y,z+w*Math.sin(a),x+off,y+tall,z+off)
}
function tuft(at:number[],r:Random,x:number,y:number,z:number,count:number,tall:number){for(;count>0;count--)blade(at,r,x+.22*(r()-.5),y,z+.22*(r()-.5),tall*(.5+r()),.006,1.4)}
const reed=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.8,name:'reeds'})
{
  const high=positionWorld.y.sub(WATERLINE),tip=attribute<'float'>('tip','float')
  reed.colorNode=mix(vec3(.13,.22,.05),vec3(.27,.36,.12),tip.mul(high.clamp(.3,1))).mul(turning.oneMinus()).add(vec3(.36,.27,.12).mul(turning)).mul(snow.oneMinus()).add(vec3(.34,.27,.15).mul(snow))
  reed.normalNode=transformNormalToView(vec3(0,1,0))
  reed.positionNode=positionLocal.add(vec3(sin(time.mul(1.7).add(positionLocal.x.mul(1.3)).add(positionLocal.z)).mul(tip).mul(gust(positionLocal).mul(wind).mul(.12).add(.015)),0,0))
}
const blades=(at:number[])=>new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(at,3))
  .setAttribute('normal',new T.Float32BufferAttribute(at.map((_,i)=>+(i%3===1)),3)).setAttribute('tip',new T.Float32BufferAttribute(at.filter((_,i)=>i%3===0).map((_,i)=>+(i%3===2)),1)),reed)
// The reeds in the shallows on both sides of the beach.
function reeds(){
  const at:number[]=[],r=random(3)
  for(let k=0;k<900;k++){
    const [x,z]=r()<.6?[11911.5+1.8*r(),11493.5+5*r()]:[11908+3*r(),11511.5+3.5*r()],off=quarry.depth(x,z)
    if(off<-.3||off>2.2||r()<off/3)continue
    const y=Math.max(WATERLINE-.35,altitude(x,z)-drop.land)
    blade(at,r,x,y,z,WATERLINE+.45+.75*r()-y)
  }
  return blades(at)
}

export function addQuarry(scene:T.Scene){
  scene.add(water(),reeds())
  const [x,z,parent]=[11866,11512,scene]
  later([{x,z,r:75,parent,build:()=>rock(.3,.36,false)},{x,z,r:75,parent,build:()=>rock(0,.3,false)},{x,z,r:75,parent,build:()=>rock(.36,.7,false)},{x,z,r:75,parent,build:()=>rock(.7,1,true)}])
}
/** Whether someone is near enough to the pond to see what it mirrors. */
export const byPond=(x:number,z:number)=>Math.abs(x-11866)<130&&Math.abs(z-11512)<105
