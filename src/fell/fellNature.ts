import * as T from 'three/webgpu'
import {attribute,cameraPosition,cameraViewMatrix,cos,distance,exp,float,fract,mix,normalLocal,positionGeometry,positionLocal,positionWorld,screenCoordinate,sin,smoothstep,texture,uniform,uv,varying,vec2,vec3,vec4,renderGroup} from 'three/tsl'
import type {Solid} from '../map/collide.js'
import {makeShapes,numbers,speck,TALL,type Pair} from './fellTrees.js'
import {graphics} from '../render/graphics.js'
import {airlight} from '../render/lights.js'
import type {models as Models} from '../render/models.js'
import {puffs} from '../render/puffs.js'
import {white} from '../weather/season.js'
import {cutout,paint} from '../render/stage.js'
import {noiseAt} from '../weather/weather.js'

// The winter nature of Stabben: every tree of the laser survey where it stands, nearly all of them mountain birches, stones, cliffs,
// drifts that the wind has carved, the frozen rivers and a few reindeer. `fell-nature.bin` holds where they are, in metres from the corner of
// the fell. The trees round the camera are drawn in full, those beyond it roughly and the rest as specks, one of which stands
// for more trees the farther off it is. No pictures of a whole tree are used, so all of them take the light of the hour.

/** The fell's square and its height over the sea at y 0. */
const X=4440,Z=17440,SIZE=5120,SEA=400
/** Trees are read in squares of `CELL` metres, `ROW` to a side, and the specks are drawn in blocks of four by four of them. */
const CELL=128,ROW=SIZE/CELL,BLOCK=4,STONES=160
type Height=(x:number,z:number)=>number
const {hypot,floor,abs,max,min,atan2,PI}=Math,{smoothstep:step,clamp,lerp}=T.MathUtils
/** A number from 0 to 1 that belongs to a place. */
const own=(x:number,z:number,n=0)=>{const s=Math.sin(x*12.9898+z*78.233+n*37.719)*43758.5453;return s-floor(s)}

/** Snow that the wind has packed: a ramp `long` metres up to its lip at (x, z), `wide` across it, which looks the way `angle` turns +x towards +z. */
export type Drift={x:number,z:number,angle:number,long:number,wide:number,high:number}
/** The land it grows on: how high the bare ground is, how deep the loose snow, and whether nobody has built, ploughed or groomed there. */
type Ground={height:Height,snow:Height,free:(x:number,z:number)=>boolean}
type Land=Ground&{stone:Uint8Array,cornices:Map<number,Drift[]>,sastrugi:Map<number,Drift|undefined>}
let land:Land|undefined
const FIELD=13,EDGES=32
const key=(i:number,j:number)=>i*8192+j
// The ends of a lip are swept back, like a crescent's.
const swept=(long:number,wide:number,b:number)=>long*.45*(2*b/wide)**2
// How high a drift stands at `a` metres past its lip and `b` along it.
function shaped({long,wide,high}:Drift,a:number,b:number){
  a+=swept(long,wide,b)
  const across=1-step(abs(b)/wide*2,.1,1),lee=min(2.2,high*1.1)
  return a>lee||a<-long?0:high*across*(a>0?1-step(a/lee,0,1):((a+long)/long)**1.7)
}
const stoneAt=({stone}:Land,x:number,z:number)=>stone[floor((z-Z)/SIZE*STONES)*STONES+floor((x-X)/SIZE*STONES)]/255||0
/** How bare of trees and open to the wind a place is, 0 to 1. */
const windy=(y:number)=>step(y+SEA,620,740)
function sastruga(l:Land,i:number,j:number){
  const k=key(i,j)
  if(l.sastrugi.has(k))return l.sastrugi.get(k)
  const x=(i+own(i,j))*FIELD,z=(j+own(i,j,1))*FIELD,y=l.height(x,z)
  // They come in fields.
  const field=.5+.5*Math.sin(x*.011+Math.sin(z*.017)*2)*Math.sin(z*.013+1),steep=hypot(l.height(x+4,z)-y,l.height(x,z+4)-y)/4
  const one=own(i,j,2)<windy(y)*field*1.25&&steep<.42&&stoneAt(l,x,z)<.75&&l.free(x,z)?{x,z,angle:(own(i,j,3)-.5)*.6,long:lerp(3.5,8,own(i,j,4)),wide:lerp(1.6,4.2,own(i,j,5)),high:lerp(.16,.62,own(i,j,6)**2)}:undefined
  l.sastrugi.set(k,one)
  return one
}
/** How far the wind has raised the snow's top at a place, in metres: what is drawn of the drifts, for whoever rides over them. 0 until the fell is there. */
export function driftAt(x:number,z:number){
  if(!land||x<X||z<Z||x>=X+SIZE||z>=Z+SIZE)return 0
  let most=0
  const over=(d:Drift)=>{const dx=x-d.x,dz=z-d.z,c=Math.cos(d.angle),s=Math.sin(d.angle);most=max(most,shaped(d,dx*c+dz*s,dz*c-dx*s))}
  land.cornices.get(key(floor(x/EDGES),floor(z/EDGES)))?.forEach(over)
  const i=floor(x/FIELD),j=floor(z/FIELD)
  for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++){const d=sastruga(land,u,v);if(d)over(d)}
  return most
}

async function read(){
  const answer=await fetch('./fell-nature.bin')
  if(!answer.ok)throw Error('fell-nature.bin: '+answer.status)
  const all=await new Response(answer.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  let at=0
  const words=(n:number)=>{const part=new Uint16Array(all,at,n);at+=2*n;return part},bytes=(n:number)=>{const part=new Uint8Array(all,at,n);at+=n;return part}
  const [edges,brooks]=words(2),lengths=words(brooks),counts=words(ROW*ROW),cornices:Drift[]=[],lips=words(edges*4)
  for(let i=0;i<edges;i++){
    const [x,z,angle,sharp]=lips.subarray(i*4,i*4+4),size=clamp((sharp/1000-.24)/.25,0,1)
    cornices.push({x:X+x/8,z:Z+z/8,angle:angle/1000-PI,long:lerp(8,15,size),wide:lerp(15,26,size),high:lerp(.8,1.9,size)})
  }
  const streams=[...lengths].map(n=>{const p=words(n*2);return Array.from({length:n},(_,i)=>({x:X+p[i*2]/8,z:Z+p[i*2+1]/8}))}),stone=bytes(STONES*STONES)
  const n=counts.reduce((sum,c)=>sum+c,0)
  return {cornices,streams,stone,counts,x:bytes(n),z:bytes(n),what:bytes(n),more:bytes(n)}
}

/** What an instance of any shape is: where its foot stands and how it is turned, and its size across and up, its snow and a number of its own. */
const root=attribute<'vec4'>('root','vec4'),size=attribute<'vec4'>('size','vec4')
const turned=(p:T.Node<'vec3'>)=>{const c=cos(root.w),s=sin(root.w);return vec3(p.x.mul(c).add(p.z.mul(s)),p.y,p.z.mul(c).sub(p.x.mul(s)))}
/** Round where, and how near, what stands is drawn in full, and thus not roughly too. */
const full=uniform(new T.Vector3()).setGroup(renderGroup)
/** How far from the camera branches dissolve, so that they don't hide the rider from a camera that hangs behind. */
const parted=uniform(0).setGroup(renderGroup)
function stand(m:T.NodeMaterial,rough:boolean){
  // The grain is even noise by pixel.
  if(!rough)m.maskNode=distance(positionWorld,cameraPosition).div(parted.max(.01)).sub(.85).mul(6.7).greaterThan(fract(fract(screenCoordinate.xy.dot(vec2(.06711056,.00583715))).mul(52.9829189)))
  const here=turned(positionLocal.mul(size.xyx))
  m.positionNode=(rough?here.mul(distance(root.xz,full.xy).lessThan(full.z).select(float(0),float(1))):here).add(root.xyz)
  return varying(turned(normalLocal.div(size.xyx)).normalize())
}
/** One draw of as many copies of a shape as `fill` is given, eight numbers each. */
class Copies{
  mesh:T.Mesh
  geometry=new T.InstancedBufferGeometry()
  root:T.InstancedBufferAttribute
  size:T.InstancedBufferAttribute
  n=0
  constructor(shape:T.BufferGeometry,material:T.Material,readonly most:number,shadow:boolean){
    this.geometry.attributes={...shape.attributes};this.geometry.index=shape.index
    this.root=new T.InstancedBufferAttribute(new Float32Array(most*4),4);this.size=new T.InstancedBufferAttribute(new Float32Array(most*4),4)
    for(const a of [this.root,this.size])a.setUsage(T.DynamicDrawUsage)
    this.geometry.setAttribute('root',this.root);this.geometry.setAttribute('size',this.size)
    this.geometry.instanceCount=0
    this.mesh=new T.Mesh(this.geometry,material)
    this.mesh.frustumCulled=false;this.mesh.matrixAutoUpdate=false
    this.mesh.castShadow=shadow;this.mesh.receiveShadow=true
  }
  add(x:number,y:number,z:number,yaw:number,wide:number,high:number,snow:number,seed:number){
    if(this.n===this.most)return
    const i=this.n++*4,r=this.root.array,s=this.size.array
    r[i]=x;r[i+1]=y;r[i+2]=z;r[i+3]=yaw;s[i]=wide;s[i+1]=high;s[i+2]=snow;s[i+3]=seed
  }
  flush(){
    for(const a of [this.root,this.size]){a.clearUpdateRanges();a.addUpdateRange(0,this.n*4);a.needsUpdate=this.n>0}
    this.geometry.instanceCount=this.n;this.mesh.visible=this.n>0
    this.n=0
  }
}

function materials(needles:T.Texture){
  const lit=(normal:T.Node<'vec3'>)=>cameraViewMatrix.mul(vec4(normal,0)).xyz.normalize()
  // How much the snow has filled in: all of the shape where it holds, in clumps where it only half does.
  const coat=attribute<'vec2'>('coat','vec2'),under=attribute<'vec3'>('color','vec3')
  // What `yields` makes room for what is drawn in full.
  const solid=(near:boolean,yields=!near)=>{
    const m=new T.MeshStandardNodeMaterial({roughness:1}),normal=stand(m,yields),p=positionWorld,own=size.w.mul(40)
    // Near by, the noise lies flat on each side of the shape; far off one slanting picture of it will do.
    const side=normal.abs().div(normal.x.abs().add(normal.y.abs()).add(normal.z.abs()))
    const lumps=(k:number)=>near?noiseAt(p.xz.mul(k).add(own)).mul(side.y).add(noiseAt(p.xy.mul(k).add(own)).mul(side.z)).add(noiseAt(p.zy.mul(k).add(own)).mul(side.x)):noiseAt(vec2(p.x.add(p.y.mul(.7)),p.z.sub(p.y.mul(.8))).mul(k).add(own))
    const coarse=lumps(2.3),fine=near?lumps(9):float(.5)
    const snow=varying(size.z),load=coat.x.mul(snow.mul(.75).add(.5)).add(coarse.sub(.5).mul(.75)).add(fine.sub(.5).mul(.45)).add(normal.y.mul(.22))
    const cover=smoothstep(.42,.6,load)
    // Rime greys what is bare.
    const bare=mix(under.mul(fine.mul(1.3).add(.35)),vec3(.42,.46,.52),snow.mul(.3).add(fine.sub(.5).mul(.25)).clamp())
    const open=coat.y.mul(.6).add(.4)
    m.colorNode=mix(bare,white,cover).mul(near?coarse.mul(.16).add(fine.mul(.12)).add(.84):1).mul(open)
    const rough=near?vec3(coarse.add(fine.mul(.6)).sub(.8),coarse.sub(fine).mul(.7),lumps(4.1).add(fine.oneMinus().mul(.6)).sub(.8)).mul(1.25).mul(cover.mul(.6).add(.35)):vec3(0)
    m.normalNode=lit(normal.add(rough))
    return m
  }
  const spray=(map:T.Texture,color:T.Node<'vec3'>,rimed:number,rough=false)=>{
    const m=new T.MeshStandardNodeMaterial({roughness:1,side:T.DoubleSide,alphaTest:.42,...cutout}),normal=stand(m,rough)
    const q=texture(map,uv()),light=attribute<'float'>('light','float'),p=positionWorld
    const rime=smoothstep(.35,.75,noiseAt(vec2(p.x.add(p.y),p.z.sub(p.y)).mul(4.1)).mul(.6).add(varying(size.z).mul(.5)).add(uv().y.mul(rimed)))
    m.colorNode=vec4(mix(q.rgb.mul(color),white.mul(.8),rime.mul(.85)).mul(light.min(1)),q.a)
    // Both faces take the light of the sky.
    m.normalNode=lit(vec3(normal.x,normal.y.abs().add(.5),normal.z))
    return m
  }
  const twigs=paint(512,512,(c,w,h)=>{
    const random=numbers(5)
    c.strokeStyle='#a39c96';c.lineCap='round'
    const grow=(x:number,y:number,way:number,long:number,thick:number)=>{
      for(let i=0;i<5;i++){
        const u=x+Math.cos(way)*long/5,v=y+Math.sin(way)*long/5
        c.lineWidth=max(3.2,thick*(1-i/7));c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
        x=u;y=v;way+=(random()-.5)*.45
        if(long>90)grow(x,y,way+(random()<.5?-1:1)*(.45+random()*.5),long*(.4+random()*.2),thick*.55)
      }
    }
    for(const [x,a] of [[.5,0],[.47,-.3],[.53,.3],[.44,-.62],[.56,.62]])grow(w*x,h,-PI/2+a,h*(.95-abs(a)*.35),7)
  })
  twigs.generateMipmaps=true
  return {
    fine:solid(true),rough:solid(false),heath:solid(false,false),needles:spray(needles,vec3(.62,.8,.72),.25),twigs:spray(twigs,vec3(1.2),.55),roughTwigs:spray(twigs,vec3(1.2),.55,true),
  }
}

/** Kinds of trees, as the file has them. */
const SPRUCE=0,PINE=1,BIRCH=2
/** What is drawn how far, by the setting for plants: in full, roughly, and what share of the trees the farthest specks stand for. */
const RANGE={full:{near:80,far:330,share:.5},near:{near:55,far:220,share:.36},off:{near:34,far:130,share:.22}}

/**
 * Grows the fell's nature on `ground` and fetches what it needs. Everything is in
 * `group`. Call `update` before each frame, with whoever rides there, and stamp the solids that `solids` returns: those round
 * a place that it has not given before.
 */
export async function addFellNature(scene:T.Object3D,models:typeof Models,ground:Ground){
  const {height,snow,free}=ground
  const [data,needles]=await Promise.all([read(),new T.TextureLoader().loadAsync('./pine.avif')])
  needles.colorSpace=T.SRGBColorSpace;needles.wrapS=needles.wrapT=T.RepeatWrapping
  const pause=()=>new Promise<void>(resolve=>setTimeout(resolve)),group=new T.Group(),look=materials(needles)
  group.name='Stabben';group.matrixAutoUpdate=false
  const here:Land=land={...ground,stone:data.stone,cornices:new Map(),sastrugi:new Map()}
  data.cornices=data.cornices.filter(d=>free(d.x,d.z))
  for(const d of data.cornices)for(let i=floor((d.x-20)/EDGES);i<=(d.x+20)/EDGES;i++)for(let j=floor((d.z-20)/EDGES);j<=(d.z+20)/EDGES;j++){
    const list=here.cornices.get(key(i,j))
    if(list)list.push(d)
    else here.cornices.set(key(i,j),[d])
  }

  // Every tree: where it stands, how tall it is, what kind and how laden with snow. In each cell those of the file come first, up to
  // `lone`, and then the smaller ones close by them that share their specks.
  const count=data.x.length+data.more.reduce((n,m)=>n+ +!!(m&15)+ +!!(m>>4),0),floats=()=>new Float32Array(count)
  const x=floats(),y=floats(),z=floats(),tall=floats(),load=floats(),girth=floats(),turn=floats(),mark=floats(),kinds=new Uint8Array(count),from=new Uint32Array(ROW*ROW+1),lone=new Uint32Array(ROW*ROW)
  let trees=0
  const plant=(u:number,w:number,h:number,kind:number)=>{
    if(!free(u,w))return
    const i=trees++
    x[i]=u;z[i]=w;tall[i]=h;kinds[i]=kind;y[i]=height(u,w);turn[i]=own(u,w,6);mark[i]=own(u,w,8)
    load[i]=clamp(step(y[i]+SEA,180,520)*.5+.42+(own(u,w,4)-.5)*.3,0,1)
    // Its width at half its height grows slower than it does.
    girth[i]=(h/TALL)**.72*(.85+.35*own(u,w,5))*lerp(1.05,.92,load[i])
  }
  for(let cell=0,k=0;cell<ROW*ROW;cell++){
    const first=k,end=k+data.counts[cell],at=(k:number)=>[X+cell%ROW*CELL+data.x[k]/2,Z+floor(cell/ROW)*CELL+data.z[k]/2]
    for(;k<end;k++){const [u,w]=at(k);plant(u+own(u,w)*.45,w+own(w,u)*.45,(data.what[k]&63)/2+own(u,w,3)*.5-.25,data.what[k]>>6)}
    lone[cell]=trees
    for(k=first;k<end;k++)for(const way of [data.more[k]&15,data.more[k]>>4])if(way){
      const [u,w]=at(k),a=way/15*2*PI,d=way%2?1.9:2.9
      plant(u+Math.cos(a)*d,w+Math.sin(a)*d,(data.what[k]&63)/2*lerp(.45,.9,own(u,w,way)),data.what[k]>>6)
    }
    from[cell+1]=trees
    if(cell%50===49)await pause()
  }

  // Specks, a mesh for each block of cells, in a random order, so that any first part of them is spread evenly.
  const shapes=makeShapes(),middle=uniform(new T.Vector3()).setGroup(renderGroup),spare=uniform(1).setGroup(renderGroup)
  const far=new T.MeshStandardNodeMaterial({roughness:1}),blocks:{mesh:T.Mesh,geometry:T.InstancedBufferGeometry,x:number,z:number,n:number}[]=[]
  {
    // The width carries the kind too: a pine or a birch has 8 or 16 more. Those near the camera are drawn otherwise.
    const kind=size.x.div(8).floor(),wide=size.x.mod(8),away=distance(root.xz,middle.xy),shown=away.greaterThan(middle.z).select(float(1),float(0))
    const base=kind.equal(1).select(float(.34),float(.02)),p=positionGeometry,birchy=kind.equal(2).select(float(1),float(0))
    // A birch is widest near its top.
    const across=wide.mul(mix(float(1),p.y.mul(1.4).add(.4),birchy)),stretched=vec3(p.x.mul(across),mix(base,float(1),p.y).mul(size.y),p.z.mul(across))
    far.positionNode=turned(stretched.mul(vec3(spare.mul(away.div(2600).min(1)).add(1),1,spare.mul(away.div(2600).min(1)).add(1)))).mul(shown).add(root.xyz)
    const snowy=size.z.mul(.62).add(.2).sub(birchy.mul(.22)).add(p.y.mul(.18)).add(size.w.sub(.5).mul(.22)).clamp()
    far.colorNode=varying(mix(mix(vec3(.05,.066,.05),vec3(.3,.3,.32),birchy),white,snowy).mul(p.y.mul(.42).add(.58)))
    far.normalNode=cameraViewMatrix.mul(vec4(varying(turned(normalLocal.mul(vec3(1,.6,1)))),0)).xyz.normalize()
  }
  const dot=speck()
  for(let bi=0;bi<ROW/BLOCK;bi++)for(let bj=0;bj<ROW/BLOCK;bj++){
    const list:number[]=[]
    for(let i=0;i<BLOCK;i++)for(let j=0;j<BLOCK;j++){const cell=(bj*BLOCK+j)*ROW+bi*BLOCK+i;for(let k=from[cell];k<lone[cell];k++)list.push(k)}
    if(!list.length)continue
    list.sort((a,b)=>mark[a]-mark[b])
    const roots=new Float32Array(list.length*4),sizes=new Float32Array(list.length*4),box=new T.Box3()
    list.forEach((k,i)=>{
      const kind=kinds[k],wide=girth[k]*[1.35,1.6,1.5][kind]
      roots.set([x[k],y[k],z[k],turn[k]*44],i*4);sizes.set([wide+8*kind,tall[k]*(kind===BIRCH?.85:1),load[k],mark[k]],i*4)
      box.expandByPoint(new T.Vector3(x[k],y[k],z[k]))
    })
    const geometry=new T.InstancedBufferGeometry()
    geometry.attributes={...dot.attributes,root:new T.InstancedBufferAttribute(roots,4),size:new T.InstancedBufferAttribute(sizes,4)}
    geometry.index=dot.index;geometry.instanceCount=list.length
    box.expandByScalar(20);geometry.boundingBox=box;geometry.boundingSphere=box.getBoundingSphere(new T.Sphere())
    const mesh=new T.Mesh(geometry,far);mesh.matrixAutoUpdate=false
    group.add(mesh);blocks.push({mesh,geometry,x:geometry.boundingSphere.center.x,z:geometry.boundingSphere.center.z,n:list.length})
    await pause()
  }

  // The nearer ones, each shape in full and roughly.
  const drawn=(pairs:Pair[],most:number,sprays:T.Material)=>pairs.map(({fine,rough})=>{
    const fineOnes=[new Copies(fine.solid,look.fine,most,true)],roughOnes=[new Copies(rough.solid,look.rough,most*10,false)]
    if(fine.sprays)fineOnes.push(new Copies(fine.sprays,sprays,most,true))
    if(rough.sprays)roughOnes.push(new Copies(rough.sprays,look.roughTwigs,most*10,false))
    group.add(...fineOnes.map(c=>c.mesh),...roughOnes.map(c=>c.mesh))
    return {fine:fineOnes,rough:roughOnes}
  })
  type Drawn=ReturnType<typeof drawn>[number]
  const laden=drawn(shapes.laden,260,look.needles),spruces=drawn(shapes.spruce,260,look.needles),pines=drawn(shapes.pine,300,look.needles),birches=drawn(shapes.birch,420,look.twigs),bowed=drawn(shapes.bowed,420,look.twigs),rocks=drawn(shapes.rock,260,look.needles),crags=drawn(shapes.crag,120,look.needles)
  const everything=[laden,spruces,pines,birches,bowed,rocks,crags].flat()
  const pick=(list:Drawn[],u:number)=>list[min(list.length-1,floor(u*list.length))]
  const shapeOf=(kind:number,snow:number,u:number)=>kind===BIRCH?u*3%1<snow*.55?pick(bowed,u*7%1):pick(birches,u):kind===PINE?pick(pines,clamp(u*.6+snow*.45,0,.99)):snow>.45+.3*u?pick(laden,u*7%1):pick(spruces,u*5%1)

  const wide=(d:number)=>new T.PlaneGeometry(1,1,10,6).rotateX(-PI/2).translate(-.5+d,0,0)
  const carved=new T.MeshStandardNodeMaterial({roughness:1}),packed=attribute<'float'>('shade','float')
  {
    // Near by they are part of the loose snow, by `driftAt`, and these lie under it. Fine grooves along the wind.
    carved.positionNode=positionLocal.sub(vec3(0,smoothstep(62,48,distance(positionLocal.xz,full.xy)).mul(3),0))
    const p=positionWorld,groove=noiseAt(vec2(p.x.mul(.7).add(p.y.mul(2)),p.z.mul(5.5)))
    carved.colorNode=white.mul(groove.mul(.1).add(.93)).mul(packed)
  }
  // The drifts round the camera are one mesh that is laid anew, and the cornices one that stays.
  const lay=(drifts:Drift[],nu:number,nv:number)=>{
    const at:number[]=[],shade:number[]=[],index:number[]=[]
    for(const d of drifts){
      const c=Math.cos(d.angle),s=Math.sin(d.angle),first=at.length/3,lee=min(2.2,d.high*1.1)
      for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
        // Points gather at the lip.
        const u=i/nu,b=(j/nv-.5)*d.wide,e=u<.7?-d.long*(1-u/.7)**1.5:lee*((u-.7)/.3),a=e-swept(d.long,d.wide,b),px=d.x+a*c-b*s,pz=d.z+a*s+b*c,up=shaped(d,a,b)
        // The lip hangs over a little.
        const lip=e>=0&&e<lee*.5?up*.3:0
        at.push(px+lip*c,height(px,pz)+snow(px,pz)+up+(up>.01?.03:-.12),pz+lip*s);shade.push(e>.01?.82:1)
        if(i<nu&&j<nv){const k=first+j*(nu+1)+i;index.push(k,k+nu+1,k+1,k+1,k+nu+1,k+nu+2)}
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('shade',new T.Float32BufferAttribute(shade,1));g.setIndex(index);g.computeVertexNormals()
    return g
  }
  const cornices=new T.Mesh(lay(data.cornices,14,12),carved),sastrugi=new T.Mesh(new T.BufferGeometry(),carved)
  for(const m of [cornices,sastrugi]){m.matrixAutoUpdate=false;m.receiveShadow=true;m.frustumCulled=false;group.add(m)}
  sastrugi.castShadow=true

  // The rivers under their ice: open to see in some places, snowed over in others.
  const ice=new T.MeshStandardNodeMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
  {
    const at:number[]=[],uvs:number[]=[],index:number[]=[]
    for(const line of data.streams)line.forEach((p,i)=>{
      const q=line[min(i+1,line.length-1)],o=line[max(0,i-1)],dx=q.x-o.x,dz=q.z-o.z,l=hypot(dx,dz)||1,w=2.4+1.8*own(p.x,p.z)
      for(let k=-2;k<=2;k++){const u=p.x-dz/l*w*k/2,v=p.z+dx/l*w*k/2;at.push(u,height(u,v)+snow(u,v)+.05,v);uvs.push(k/2,i*6)}
      if(i<line.length-1)for(let k=0;k<4;k++){const a=at.length/3-5+k;index.push(a,a+1,a+5,a+1,a+6,a+5)}
    })
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.setIndex(index);g.computeVertexNormals()
    const p=positionWorld.xz,patch=noiseAt(p.mul(.13)).mul(.7).add(noiseAt(p.mul(.6)).mul(.3)),bulge=noiseAt(vec2(uv().x.mul(2),uv().y.mul(.9)))
    ice.colorNode=mix(vec3(.26,.36,.4),vec3(.62,.7,.75),bulge);ice.roughnessNode=bulge.mul(.3).add(.42);ice.metalnessNode=float(0)
    ice.opacityNode=smoothstep(.52,.66,patch).mul(smoothstep(1,.55,uv().x.abs().add(noiseAt(p.mul(1.7)).sub(.5).mul(.6)))).mul(.75)
    const brook=new T.Mesh(g,ice);brook.matrixAutoUpdate=false;brook.receiveShadow=true;group.add(brook)
  }

  const heath=new Copies(shapes.tuft,look.heath,900,false)
  group.add(heath.mesh)

  // The stones of a cell of STEP metres: x, z, how large, how it is turned, and whether it is a crag, of which the cliffs' bands are made.
  const STEP=8,stones=new Map<number,{x:number,y:number,z:number,r:number,u:number,crag:boolean}[]>()
  function stonesIn(i:number,j:number){
    const k=key(i,j),known=stones.get(k)
    if(known)return known
    const list:{x:number,y:number,z:number,r:number,u:number,crag:boolean}[]=[],cx=(i+.5)*STEP,cz=(j+.5)*STEP
    if(cx>X+9&&cz>Z+9&&cx<X+SIZE-9&&cz<Z+SIZE-9){
      const y=height(cx,cz),steep=hypot(height(cx+4,cz)-height(cx-4,cz),height(cx,cz+4)-height(cx,cz-4))/8,share=stoneAt(here,cx,cz)
      if(steep>1.15&&own(i,j)<.5&&free(cx,cz))list.push({x:cx,y,z:cz,r:lerp(1.7,4,own(i,j,1)),u:atan2(height(cx,cz+4)-height(cx,cz-4),height(cx+4,cz)-height(cx-4,cz))+PI/2+(own(i,j,2)-.5)*.7,crag:true})
      else for(let n=0;n<3;n++)if(own(i,j,n)<share*.62+.004){
        const x=(i+own(i,j,n+5))*STEP,z=(j+own(i,j,n+9))*STEP
        if(free(x,z))list.push({x,y:height(x,z),z,r:lerp(.7,2.7,own(i,j,n+13)**3)*(share<.1?1.4:1),u:own(i,j,n+17)*6.28,crag:false})
      }
    }
    stones.set(k,list)
    return list
  }
  function* cellsNear(px:number,pz:number,r:number,wide:number){
    for(let i=floor((px-r)/wide);i<=(px+r)/wide;i++)for(let j=floor((pz-r)/wide);j<=(pz+r)/wide;j++)yield [i,j] as const
  }
  function* treesNear(px:number,pz:number,r:number){
    for(const [i,j] of cellsNear(px-X,pz-Z,r,CELL))if(i>=0&&j>=0&&i<ROW&&j<ROW)for(let k=from[j*ROW+i];k<from[j*ROW+i+1];k++)if(hypot(x[k]-px,z[k]-pz)<r)yield k
  }

  /** What each tree has left of its snow once it was shaken. */
  const shaken=new Map<number,number>(),at=new T.Vector2(1e9,1e9),nearAt=new T.Vector2(1e9,1e9)
  let range:typeof RANGE[keyof typeof RANGE]|undefined
  /** How far to draw so that no more than `most` trees are within: less far in the thickest woods than `r`. */
  const reach=(px:number,pz:number,r:number,most:number)=>{let n=0;for(const _ of treesNear(px,pz,r))n++;return r*min(1,Math.sqrt(most/max(1,n)))}
  const put=(shape:Drawn,full:boolean,...copy:Parameters<Copies['add']>)=>{for(const c of full?shape.fine:shape.rough)c.add(...copy)}
  const show=(which:'fine'|'rough')=>{for(const s of everything)for(const c of s[which])c.flush()}
  /** Copies everything within `r` of a point. It pauses now and then, so that it can be spread over frames. */
  function* gather(px:number,pz:number,r:number,whole:boolean){
    let n=0
    for(const k of treesNear(px,pz,r)){
      if(++n%256===0)yield
      const u=turn[k],held=load[k]*(shaken.get(k)??1),kind=kinds[k],s=tall[k]/TALL
      put(shapeOf(kind,load[k],u),whole,x[k],y[k],z[k],u*44,girth[k],s,held,mark[k])
      // Bushes and young ones round it, of which the snow leaves only the tops.
      if(mark[k]<(kind===BIRCH?.15:.4)&&hypot(x[k]-px,z[k]-pz)<170)for(let n=0;n<2;n++){
        const a=own(x[k],z[k],11+n)*6.28,d=1.3+1.7*own(x[k],z[k],13+n),cx=x[k]+Math.cos(a)*d,cz=z[k]+Math.sin(a)*d,h=(snow(cx,cz)+lerp(.4,1.7,own(x[k],z[k],15+n)**1.6))/TALL
        if(!whole||hypot(cx-px,cz-pz)<r)put(shapeOf(kind===PINE?SPRUCE:kind,load[k]+.25,own(cx,cz)),whole,cx,height(cx,cz),cz,a*7,min(h*1.5,.5),h,min(1,load[k]+.25),own(cx,cz,2))
      }
    }
    for(const [i,j] of cellsNear(px,pz,min(r,300),STEP)){
      if(++n%256===0)yield
      for(const o of stonesIn(i,j))if(hypot(o.x-px,o.z-pz)<r){
        const s=o.crag?o.r*1.5:o.r
        put(pick(o.crag?crags:rocks,own(o.x,o.z)),whole,o.x,o.y+(snow(o.x,o.z)*(o.crag?.8:1)+o.r*(o.crag?.12:-.12)),o.z,-o.u,s,s*(o.crag?.62:.8),o.crag?.3:.7,own(o.x,o.z,1))
      }
    }
  }
  // What is drawn in full, and the heath.
  function refill(px:number,pz:number,range:{near:number}){
    const near=reach(px,pz,range.near,900)
    nearAt.set(px,pz);full.value.set(px,pz,near)
    for(const _ of gather(px,pz,near,true));
    show('fine')
    for(const [i,j] of cellsNear(px,pz,46,2.3)){
      const u=(i+own(i,j))*2.3,w=(j+own(i,j,1))*2.3
      if(own(i,j,2)>.34||u<X+2||w<Z+2||u>X+SIZE-2||w>Z+SIZE-2)continue
      const g=height(u,w)
      if(own(i,j,3)>windy(g)*.8||driftAt(u,w)>.05||!free(u,w))continue
      const h=lerp(.14,.34,own(i,j,4))
      heath.add(u,g+snow(u,w)-.04,w,own(i,j,5)*6,h*.9,h,.1,own(i,j,6))
    }
    heath.flush()
  }
  // What is drawn roughly, and the drifts. The old stays until all of the new is there.
  function* renew(px:number,pz:number,range:{far:number}){
    at.set(px,pz)
    const far=reach(px,pz,range.far,9000)
    yield* gather(px,pz,far,false)
    show('rough');middle.value.set(px,pz,far)
    yield
    const drifts:Drift[]=[]
    for(const [i,j] of cellsNear(px,pz,min(range.far,190),FIELD)){const d=i*FIELD>X+20&&j*FIELD>Z+20&&i*FIELD<X+SIZE-30&&j*FIELD<Z+SIZE-30&&sastruga(here,i,j);if(d)drifts.push(d)}
    sastrugi.geometry.dispose()
    sastrugi.visible=drifts.length>0
    if(drifts.length)sastrugi.geometry=lay(drifts,8,4)
  }

  const powder=puffs(group as unknown as T.Scene,420,({spawn,velocity,meta,age,t})=>{
    // Lumps drop at once, and the dust of them hangs behind.
    const drag=exp(age.mul(-2.2)).oneMinus().div(2.2),heavy=meta.w,p=spawn.add(vec3(velocity.x.mul(drag),velocity.y.mul(drag).sub(age.mul(age).mul(mix(float(.55),float(4.4),heavy))),velocity.z.mul(drag)))
    const q=uv().sub(.5),wisp=noiseAt(q.mul(4).add(meta.y.mul(200)))
    return {position:p,scale:meta.x.mul(mix(t.mul(2.4).add(.7),float(.5),heavy)),color:varying(airlight(p).mul(.65)),
      opacity:smoothstep(.5,mix(float(.02),float(.36),heavy),q.length()).mul(mix(wisp.mul(.7).add(.4),float(1),heavy)).mul(varying(smoothstep(0,.08,t).mul(smoothstep(1,.35,t)).mul(smoothstep(.7,2.6,distance(p,cameraPosition))))).mul(meta.z)}
  })
  function shake(k:number,hard:number,vx:number,vz:number){
    const left=shaken.get(k)??1,snow=load[k]*left
    if(left<.3)return false
    shaken.set(k,left*(1-.75*hard))
    const r=girth[k]*1.2,n=Math.round(lerp(8,34,hard*max(.25,snow)))
    for(let i=0;i<n;i++){
      const a=Math.random()*6.28,up=Math.random(),l=r*(1-up*.6)*(.5+Math.random()*.6),heavy=+(Math.random()<.4)
      powder.emit(x[k]+Math.cos(a)*l,y[k]+tall[k]*(.25+.7*up),z[k]+Math.sin(a)*l,vx*.12+Math.cos(a)*.7,-.3,vz*.12+Math.sin(a)*.7,heavy?1.1+up*.6:1.8+Math.random()*1.6,heavy?.05+Math.random()*.11:.7+Math.random()*.9,heavy?.95:.36,heavy)
    }
    return true
  }

  const herd=addHerd(group,models,ground)
  let blockShare=-1,renewing:ReturnType<typeof renew>|undefined,pace=1
  const seenAt=new T.Vector2(1e9,1e9)
  scene.add(group)
  const given=new Set<number>()
  return {
    group,
    /** The solids round a place that were not given before: trunks and the stones that are too large to ride over. */
    solids(px:number,pz:number,r=90){
      const out:Solid[]=[]
      for(const [i,j] of cellsNear(px,pz,r,32)){
        if(given.has(key(i,j)))continue
        given.add(key(i,j))
        const inCell=(u:number,w:number)=>floor(u/32)===i&&floor(w/32)===j
        for(const k of treesNear(i*32+16,j*32+16,23))if(inCell(x[k],z[k])&&tall[k]>max(2.4,snow(x[k],z[k])+.6)){const w=clamp(tall[k]*.028,.14,.44);out.push([x[k],z[k],w,w,tall[k]*.9])}
        for(const [u,v] of cellsNear(i*32+16,j*32+16,23,STEP))for(const o of stonesIn(u,v))if(inCell(o.x,o.z)&&(o.crag||o.r>1.5))
          out.push(o.crag?[o.x,o.z,o.r*1.5,o.r*1.15,snow(o.x,o.z)*.8+o.r*.75,o.u]:[o.x,o.z,o.r*.8,o.r*.62,snow(o.x,o.z)+o.r*.38,o.u])
      }
      return out
    },
    /** `rider` is who shakes the trees, if any, and how fast they go. */
    update(dt:number,camera:T.Camera,rider?:{pos:{x:number,y:number,z:number},speed:number,angle:number}){
      const {x:px,z:pz}=camera.position,wanted=RANGE[graphics.plants]
      let fresh=false
      const behind=rider?hypot(rider.pos.x-px,rider.pos.y+1-camera.position.y,rider.pos.z-pz):0
      parted.value=behind<14?max(0,behind-.8):0
      powder.tick(dt)
      if(rider&&abs(rider.speed)>1.5){
        const {pos,speed,angle}=rider,vx=Math.sin(angle)*speed,vz=-Math.cos(angle)*speed
        for(const k of treesNear(pos.x,pos.z,3.4))if(pos.y<y[k]+tall[k]&&hypot(x[k]-pos.x,z[k]-pos.z)<girth[k]*.95+.55)fresh=shake(k,clamp(abs(speed)/14,.2,1),vx,vz)||fresh
      }
      powder.flush()
      const far=hypot(px-at.x,pz-at.y),other=wanted!==range,elsewhere=other||far>90
      range=wanted
      if(elsewhere||fresh||hypot(px-nearAt.x,pz-nearAt.y)>9)refill(px,pz,range)
      if(elsewhere){for(const s of everything)for(const c of s.rough)c.n=0;renewing=undefined}
      if(far>24||other)renewing??=renew(px,pz,range)
      // It is spread over frames: a little as one rides, more in another place, where specks stand in meanwhile, and all at once for another setting.
      if(renewing)pace=other?Infinity:elsewhere?5:pace
      for(const t=performance.now();renewing&&performance.now()-t<pace;)if(renewing.next().done){renewing=undefined;pace=1}
      if(range.share!==blockShare||hypot(px-seenAt.x,pz-seenAt.y)>24){
        seenAt.set(px,pz)
        blockShare=range.share
        // The specks that are left grow wider, so that a wood stays as thick.
        spare.value=(1/Math.sqrt(range.share)-1)*.8
        for(const b of blocks)b.geometry.instanceCount=Math.ceil(b.n*lerp(1,range.share,step(hypot(b.x-px,b.z-pz),300,2600)))
      }
      herd(dt,camera.position,rider?.pos)
    },
  }
}

/** A few reindeer that dig for lichen on the open fell and walk out of the way of whoever comes near. Returns what moves them. */
function addHerd(group:T.Group,models:typeof Models,{height,snow}:Ground){
  const [{geometry,material}]=models.reindeer,mesh=new T.InstancedMesh(geometry,material,6),spot=new T.Object3D()
  const herd=Array.from({length:6},(_,i)=>({x:HERD.x+(i%3-1)*5+own(i,1)*3,z:HERD.z+(i>>1)*4+own(i,2)*3,yaw:own(i,3)*6.28,to:own(i,3)*6.28,pace:0,due:own(i,4)*6,size:lerp(.88,1.06,own(i,5)),step:0}))
  mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;mesh.frustumCulled=false
  group.add(mesh)
  return (dt:number,eye:T.Vector3,who?:{x:number,z:number})=>{
    mesh.visible=hypot(eye.x-HERD.x,eye.z-HERD.z)<700
    if(!mesh.visible)return
    for(const [i,d] of herd.entries()){
      const dx=who?d.x-who.x:99,dz=who?d.z-who.z:0,near=hypot(dx,dz),back=hypot(d.x-HERD.x,d.z-HERD.z)
      let pace=0
      if(near<26){d.to=atan2(-dx,-dz)+(own(i,6)-.5)*.9;pace=near<13?6.5:3.2;d.due=2+own(i,7)*3}
      else if((d.due-=dt)<0){
        // It wanders a few steps, homewards if it is far away.
        pace=.6
        if(d.due<-4){d.due=4+Math.random()*8;d.to=back>22?atan2(d.x-HERD.x,d.z-HERD.z):Math.random()*6.28}
      }
      d.pace+=(pace-d.pace)*min(1,dt*3)
      const turn=atan2(Math.sin(d.to-d.yaw),Math.cos(d.to-d.yaw))
      if(d.pace>.1)d.yaw+=clamp(turn,-dt*3,dt*3)
      d.x-=Math.sin(d.yaw)*d.pace*dt;d.z-=Math.cos(d.yaw)*d.pace*dt;d.step+=d.pace*dt*3
      const run=min(1,d.pace/5)
      spot.position.set(d.x,height(d.x,d.z)+snow(d.x,d.z)*.55+abs(Math.sin(d.step))*(.05+.16*run)*min(1,d.pace),d.z)
      spot.rotation.set(Math.sin(d.step)*.09*run,d.yaw,0,'YXZ');spot.scale.setScalar(d.size);spot.updateMatrix()
      mesh.setMatrixAt(i,spot.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
}
/** The open ridge above the first line where the reindeer are. */
const HERD={x:6700,z:19372}
