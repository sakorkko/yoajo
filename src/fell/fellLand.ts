import * as T from 'three/webgpu'
import {Fn,If,attribute,cameraPosition,cameraViewMatrix,float,floor,fract,int,ivec2,log2,mix,positionGeometry,positionWorld,renderGroup,smoothstep,texture,textureLoad,uniform,varying,vec2,vec3,vec4} from 'three/tsl'
import {CELL,CLIFF,EVEN,FAR,PACKED,PLOUGHED,RIM,SHELTER,WIDE,fell,fellHeight,type Land} from './fell.js'
import {graphics} from '../render/graphics.js'
import {release} from '../page/phone.js'
import {white} from '../weather/season.js'
import type {addSnow} from '../snow/snowfield.js'
import {noiseAt} from '../weather/weather.js'

// The fell's ground and all the land one sees from its tops, 41 km across, as one instanced square of SIDE by SIDE cells. Each frame it is
// laid out anew: the smallest squares, with cells of 1 m, lie round the camera and each next size is twice as large, twice as far.
// The corners read their height from the land's splines, and on its way outwards a square's grid melts into the next size's, so
// nothing pops or cracks. No mesh is ever built.
const SIDE=32,SMALL=32,ROOT=8192,MOST=1400
// The heights between which all of the land lies, from the sea to the highest top round it.
const LOW=-402,HIGH=1236

export type FellLand=ReturnType<typeof addFellLand>
/** Adds the land, which lies under `snow` as the town's does. `update` lays it out for a camera; call it before each drawing on the fell. */
export function addFellLand(scene:T.Object3D,land:Land,snow:Pick<ReturnType<typeof addSnow>,'sunk'|'marked'|'slope'|'clad'>){
  const {cell,side}=land
  const heights=(data:Float32Array,n:number)=>{const map=new T.DataTexture(data,n,n,T.RedFormat,T.FloatType);map.needsUpdate=true;return map}
  const looks=(data:Uint16Array,n:number)=>{
    const map=new T.DataTexture(data,n,n,T.RGBAFormat,T.HalfFloatType)
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=8;map.needsUpdate=true;map.onUpdate=()=>release(data)
    return map
  }
  const near=heights(land.near,side),wide=heights(land.wide,WIDE),nearLook=looks(land.nearLook,side),wideLook=looks(land.wideLook,WIDE)
  const edges=(data:Uint8Array,{w,h}:typeof PACKED)=>{const map=new T.DataTexture(data as Uint8Array<ArrayBuffer>,w,h,T.RedFormat);map.magFilter=map.minFilter=T.LinearFilter;map.unpackAlignment=1;map.needsUpdate=true;return map}
  const ploughed=edges(land.roads,PLOUGHED),packed=edges(land.packed,PACKED)
  /** Where a place lies among the posts of the near and the far land. */
  const closeBy=(p:T.Node<'vec2'>)=>p.sub(vec2(fell.x-CELL*RIM,fell.z-CELL*RIM)).div(cell),farOff=(p:T.Node<'vec2'>)=>p.sub(vec2(FAR.x,FAR.z)).div(10*CELL)
  const within=(at:T.Node<'vec2'>)=>at.x.greaterThan(2).and(at.y.greaterThan(2)).and(at.x.lessThan(side-3)).and(at.y.lessThan(side-3))
  // As fellHeight in fell.ts.
  const spline=(map:T.Texture,n:number,at:T.Node<'vec2'>)=>{
    const u=at.clamp(1,n-3).toVar(),i=ivec2(floor(u)).toVar(),s=fract(u).toVar(),r=s.oneMinus().toVar()
    const a=r.mul(r).mul(r).div(6).toVar(),d=s.mul(s).mul(s).div(6).toVar(),b=float(2/3).sub(s.mul(s).mul(s.negate().add(2)).div(2)).toVar(),c=a.add(b).add(d).oneMinus().toVar()
    const row=(j:number)=>([a.x,b.x,c.x,d.x] as const).map((w,k)=>textureLoad(map,i.add(ivec2(k-1,j-1)),int(0)).r.mul(w)).reduce((sum,v)=>sum.add(v))
    return ([a.y,b.y,c.y,d.y] as const).map((w,j)=>row(j).mul(w)).reduce((sum,v)=>sum.add(v))
  }
  const shaped=Fn(([p]:[T.Node<'vec2'>])=>{
    const y=float(0).toVar()
    for(const {kind,x,z,angle,long,wide,high} of land.play){
      const q=p.sub(vec2(x,z)),t=q.length().mul(2/wide)
      if(kind==='bowl')y.addAssign(smoothstep(.6,1,t).mul(smoothstep(1.4,1,t)).mul(.25).sub(t.mul(t).oneMinus().max(0).pow(2)).mul(high))
      else{
        const u=q.dot(vec2(Math.cos(angle),Math.sin(angle))),v=q.dot(vec2(-Math.sin(angle),Math.cos(angle))).abs()
        y.addAssign(u.div(long).add(1).clamp().pow(1.7).mul(smoothstep(1,0,u)).mul(smoothstep(wide/2+1.6,wide/2-.4,v)).mul(high))
      }
    }
    return y
  })
  const height=Fn(([p]:[T.Node<'vec2'>])=>{
    const y=float(0).toVar(),at=closeBy(p)
    If(within(at),()=>{y.assign(spline(near,side,at))}).Else(()=>{y.assign(spline(wide,WIDE,farOff(p)))})
    return y.add(shaped(p))
  })
  /** The land's slope to the east and the south, its wind and its woods at a place. */
  const lookAt=(p:T.Node<'vec2'>)=>{
    const at=closeBy(p)
    return within(at).select(texture(nearLook,at.add(.5).div(side)),texture(wideLook,farOff(p).add(.5).div(WIDE)))
  }
  // Its slope over some 2 * EVEN metres from the textures' smaller copies, `away` metres off: how steep the snow lies, which buries what is smaller, as in fellSnow.
  const broad=(p:T.Node<'vec2'>,away:T.Node<'float'>)=>{
    const at=closeBy(p),level=(cell:number)=>log2(away.mul(.0015/cell).max(1e-3)).max(Math.log2(1.5*EVEN/cell)).max(0)
    return within(at).select(texture(nearLook,at.add(.5).div(side)).level(level(cell)),texture(wideLook,farOff(p).add(.5).div(WIDE)).level(level(10*CELL))).xy
  }
  // Metres from an edge, as `metres` in fell.ts.
  const metres=(map:T.Texture,{x,z,w,h}:typeof PACKED,step:number)=>(p:T.Node<'vec2'>)=>{
    const at=p.sub(vec2(x,z)).div(step).add(.5).div(vec2(w,h))
    return at.x.greaterThan(0).and(at.y.greaterThan(0)).and(at.x.lessThan(1)).and(at.y.lessThan(1)).select(texture(map,at).level(float(0)).r.mul(255).sub(128).div(16),float(8))
  }
  /** Metres from the edge of the ploughed ground and of the groomed snow. */
  const roadAt=metres(ploughed,PLOUGHED,1),packedAt=metres(packed,PACKED,2)

  // The squares: corner and size.
  const grid=new T.PlaneGeometry(1,1,SIDE,SIDE).rotateX(-Math.PI/2).translate(.5,0,.5),geometry=new T.InstancedBufferGeometry()
  geometry.setIndex(grid.index);geometry.setAttribute('position',grid.attributes.position);geometry.setAttribute('normal',grid.attributes.normal)
  const squares=new T.InstancedBufferAttribute(new Float32Array(3*MOST),3);squares.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('square',squares);geometry.instanceCount=1
  // How far a square reaches before the next size takes over, for each metre of its size, and how high the camera is over the ground.
  const reach=uniform(2.6).setGroup(renderGroup),aloft=uniform(0).setGroup(renderGroup)
  const material=new T.MeshStandardNodeMaterial({roughness:1})
  material.positionNode=Fn(()=>{
    const square=attribute<'vec3'>('square','vec3'),post=positionGeometry.xz.mul(SIDE).round().toVar(),p=square.xy.add(post.mul(square.z.div(SIDE))).toVar()
    const away=vec3(p.x.sub(cameraPosition.x),aloft,p.y.sub(cameraPosition.z)).length(),melt=smoothstep(.72,.96,away.div(square.z.mul(reach)))
    p.subAssign(fract(post.mul(.5)).mul(2).mul(melt).mul(square.z.div(SIDE)))
    return vec3(p.x,height(p).sub(snow.sunk(p)),p.y)
  })()

  // What one sees of the ground, for the land and for the deep snow near the camera alike: its color and its slope, which is `top` near by if that is given.
  function surface(top?:T.Node<'vec2'>){
    const p=positionWorld.xz,look=lookAt(p).toVar(),away=positionWorld.sub(cameraPosition).length(),woods=look.w
    const lies=broad(p,away).toVar(),steep=lies.length(),wind=look.z.mul(smoothstep(SHELTER[0],SHELTER[1],steep).mul(SHELTER[2]).oneMinus())
    // Wind-packed snow lies in ripples and ridges along the wind, and soft snow in low, round heaps.
    const crest=(q:T.Node<'vec2'>)=>noiseAt(q).mul(2).sub(1).abs().oneMinus().pow(2)
    const ridges=(q:T.Node<'vec2'>)=>crest(q.mul(vec2(.17,.8))).mul(noiseAt(q.mul(.06)).mul(.11).add(.02)).add(crest(q.mul(vec2(.9,3.4)).add(9)).mul(.035)),heaps=(q:T.Node<'vec2'>)=>noiseAt(q.mul(.16)).mul(.34)
    const relief=(q:T.Node<'vec2'>)=>mix(heaps(q),ridges(q),wind),gap=.12
    const here=relief(p),bump=vec2(relief(p.add(vec2(gap,0))).sub(here),relief(p.add(vec2(0,gap))).sub(here)).div(gap).mul(smoothstep(160,20,away))
    const road=varying(roadAt(p)),paved=smoothstep(.3,-.3,road)
    // Groomed and trodden snow is even, and lies where the wind would have left none.
    const even=smoothstep(.5,-.3,packedAt(p)).toVar(),lumps=varying(vec2(shaped(p.add(vec2(.7,0))).sub(shaped(p.sub(vec2(.7,0)))),shaped(p.add(vec2(0,.7))).sub(shaped(p.sub(vec2(0,.7))))).div(1.4))
    // Rock shows on cliffs, and stones and heath where the wind keeps the tops clean.
    // Its layers are turned and bent, or one would see the squares that the noise is made of.
    const turned=(a:number)=>vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))),p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a)))),bend=vec2(noiseAt(turned(.4).mul(1.3)),noiseAt(turned(1.9).mul(1.3).add(31))).sub(.5)
    const rough=noiseAt(turned(.7).mul(.09)).mul(.5).add(noiseAt(turned(1.2).add(bend).mul(.43)).mul(.3)).add(noiseAt(turned(2.2).add(bend.mul(.9)).mul(2.1)).mul(.2)).add(noiseAt(turned(.3).add(bend.mul(.5)).mul(7.3)).sub(.5).mul(smoothstep(60,8,away)).mul(.2)).toVar()
    // The ground shows in the troughs between the ridges first.
    const rock=smoothstep(...CLIFF,steep.add(rough.sub(.5).mul(.55))),bare=smoothstep(.86,.97,rough.sub(.5).mul(.5).add(wind).sub(here.sub(.06).mul(smoothstep(160,20,away)).mul(1.1))).mul(.9)
    const lie=mix(lies,look.xy,rock.max(.3)).add(lumps),slope=(top?mix(top,lie,smoothstep(40,90,away)):lie).add(bump.mul(paved.oneMinus()).mul(even.mul(-.85).add(1))).toVar()
    const stone=mix(vec3(.105,.1,.098),vec3(.21,.2,.19),noiseAt(p.mul(1.7)).mul(.6).add(noiseAt(p.mul(11)).mul(.4))),heath=mix(vec3(.12,.095,.065),stone,noiseAt(p.mul(.7)))
    // Far away the woods are a colour of the ground, and hardly any where the trees themselves stand.
    const speck=mix(noiseAt(p.mul(.19)),float(.5),smoothstep(300,1500,away)),forest=woods.sub(.13).max(0).mul(within(closeBy(p)).select(float(.4),float(1.8))).mul(smoothstep(120,900,away)).mul(speck.mul(.9).add(.55)).clamp(0,.86)
    const snowy=mix(white.mul(mix(1,.95,wind)),stone,rock)
    const lane=white.mul(mix(.62,.8,noiseAt(p.mul(vec2(1.7,.6)))))
    const color=mix(mix(mix(mix(snowy,heath,bare),vec3(.075,.095,.1),forest),white.mul(vec3(.87,.89,.93)),even),lane,paved)
    // Lines of dye across the kickers' lips and round the bowl, as one has them to see the snow's shape by.
    const dye=land.play.map(({kind,x,z,angle,wide})=>{
      const q=p.sub(vec2(x,z)),u=q.dot(vec2(Math.cos(angle),Math.sin(angle))),v=q.dot(vec2(-Math.sin(angle),Math.cos(angle))).abs()
      return smoothstep(.22,.1,kind==='bowl'?q.length().sub(wide/2).abs():u.add(.3).abs().max(v.sub(wide/2-.5)))
    }).reduce((all,one)=>all.add(one))
    return {color:mix(color,vec3(.06,.2,.62),dye.mul(noiseAt(p.mul(3)).mul(.35).add(.5))),slope,fresh:rock.max(bare).max(paved).max(even.mul(.8)).max(dye.min(1)).oneMinus()}
  }
  const {color,slope}=surface()
  material.normalNode=cameraViewMatrix.mul(vec4(vec3(slope.x.negate(),1,slope.y.negate()).normalize(),0)).xyz.normalize()
  material.colorNode=color.mul(snow.marked())
  const deep=surface(snow.slope)
  const mesh=new T.Mesh(geometry,material)
  // It leaves out what is out of view by itself.
  mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
  scene.add(mesh)

  const view=new T.Frustum(),into=new T.Matrix4(),box=new T.Box3()
  let count=0
  function lay(x:number,z:number,size:number,eye:T.Vector3){
    box.min.set(x,LOW,z);box.max.set(x+size,HIGH,z+size)
    if(!view.intersectsBox(box))return
    const dx=Math.max(0,x-eye.x,eye.x-x-size),dz=Math.max(0,z-eye.z,eye.z-z-size),half=size/2
    if(size>SMALL&&Math.hypot(dx,dz,aloft.value)<half*reach.value)for(const [a,b] of [[0,0],[half,0],[0,half],[half,half]])lay(x+a,z+b,half,eye)
    else if(count<MOST){squares.setXYZ(count++,x,z,size)}
  }
  return {
    mesh,
    /** What the snow's squares wear here. */
    snow:snow.clad(deep.color,deep.slope,deep.fresh),
    height,lookAt,roadAt,packedAt,
    update(camera:T.PerspectiveCamera){
      const {position:eye}=camera
      reach.value={near:1.3,short:1.7,full:2.6}[graphics.view]
      aloft.value=Math.max(0,eye.y-fellHeight(eye.x,eye.z))
      camera.updateMatrixWorld()
      view.setFromProjectionMatrix(into.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),T.WebGPUCoordinateSystem,camera.reversedDepth)
      count=0
      for(let i=0;i<5;i++)for(let j=0;j<5;j++)lay(fell.x+fell.w/2+(i-2.5)*ROOT,fell.z+fell.h/2+(j-2.5)*ROOT,ROOT,eye)
      geometry.instanceCount=count
      squares.clearUpdateRanges();squares.addUpdateRange(0,3*count);squares.needsUpdate=true
      return count
    },
  }
}
