import * as T from 'three/webgpu'
import {attribute,cameraPosition,cos,float,hash,mix,normalize,positionViewDirection,sin,smoothstep,transformNormalToView,varying,vec2,vec3} from 'three/tsl'
import {contact} from './collide.js'
import {altitude,shore} from './elevation.js'
import {nearDitch} from './ditches.js'
import {drop} from './levels.js'
import {outlines} from './sideroads.js'
import {leafColor} from './ruska.js'
import {autumn,frosted,patchy,snow,turning} from './season.js'
import {EDGE,TOP,across,legAt,photoAt} from './strips.js'
import {groundHeight} from './surfaces.js'
import {bounds,ring,type ground} from './stage.js'
import {lean} from './weather.js'

// The short grass as blades that stand up out of the ground near the camera: even on kept lawns, and elsewhere as uneven
// as nobody minds it. A square of land is a mesh whose instances are half-metre patches of BLADES blades. The blades of a
// patch thin out with the distance, each narrowing to nothing at its own, until the ground's texture is left; the draw range
// leaves out those that are gone. Roots have the colour of the ground, so no edge shows.
const side=12,PATCH=.5,cells=side/PATCH,BLADES=120,CARE=1.5
/** How far the turf stands at most. */
export const REACH=56
const key=(i:number,j:number)=>i*65536+j
// How many blades of a patch are left at a distance: the nth is gone at reach*(LAST/(n+LAST))**FALL.
const LAST=10,FALL=.95,left=(d:number,reach:number)=>Math.min(BLADES,Math.max(0,Math.ceil(LAST*((reach/d)**(1/FALL)-1))))
/** How well a kind of land is kept, 1 being mown every week. What is not listed has no turf, and on what is `bare` it stands only where the photo is green. */
const care:Record<string,number>={bare:.3,kept:1,lawn:.5,yard:.35,verge:.5,rough:0,meadow:0,wet:0,scrub:0}
type Land={grows:(x:number,z:number)=>boolean,onVerge:(x:number,z:number)=>boolean,kindAt:(x:number,z:number)=>string,noise:(x:number,z:number,n:number)=>number}

/** Adds the turf to `group`. `under` is the ground's colour in summer and `reach` how far the turf stands now. The function it returns keeps it sown round the camera, for `ms` a frame. */
export function addTurf(group:T.Group,{grows,onVerge,kindAt,noise}:Land,under:Awaited<ReturnType<typeof ground>>['under'],reach:T.UniformNode<'float',number>){
  // The roads' verges, which lie a little higher than the land.
  const verges=new Map<number,[x:number,z:number,nx:number,nz:number,from:number,wide:number,walk:number][]>()
  for(const {line:{profile:{shoulder,verge,walk=0}},rows} of outlines)if(verge)for(const {x,z,nx,nz,w} of rows){
    const r=w+shoulder+walk+verge+2,row:[number,number,number,number,number,number,number]=[x,z,nx,nz,w+shoulder,verge,walk]
    for(let i=Math.floor((x-r)/side);i<=(x+r)/side;i++)for(let j=Math.floor((z-r)/side);j<=(z+r)/side;j++){
      const k=key(i,j),list=verges.get(k)
      if(list)list.push(row);else verges.set(k,[row])
    }
  }
  // The ground as stage.ts draws it: a 5 m grid of triangles, or 1.25 m by ditches and shores.
  const surface=(cache:Map<number,number>)=>(x:number,z:number)=>{
    if(x>EDGE||z<TOP)return altitude(x,z)
    const cx=Math.floor((x-bounds.x)/5)*5+bounds.x,cz=Math.floor((z-bounds.z)/5)*5+bounds.z,cell=(cx-bounds.x)*4e3+cz-bounds.z
    let step=cache.get(-1-cell)
    if(!step)cache.set(-1-cell,step=shore(cx+2.5,cz+2.5)>-6||nearDitch(cx+2.5,cz+2.5)?1.25:5)
    const i=Math.floor((x-cx)/step),j=Math.floor((z-cz)/step),u=(x-cx)/step-i,v=(z-cz)/step-j
    const h=(i:number,j:number)=>{
      const px=cx+i*step,pz=cz+j*step,k=Math.round((px-bounds.x)*4)*2e4+Math.round((pz-bounds.z)*4)
      let y=cache.get(k)
      if(y===undefined)cache.set(k,y=altitude(px,pz))
      return y
    }
    return u+v<1?h(i,j)*(1-u-v)+h(i+1,j)*u+h(i,j+1)*v:h(i+1,j+1)*(u+v-1)+h(i+1,j)*(1-v)+h(i,j+1)*(1-u)
  }
  function* sow(i:number,j:number){
    const out:number[]=[],x0=i*side,z0=j*side,n=side/CARE+1,kinds:number[]=[],empty:number[]=[],heights:number[]=[],near=verges.get(key(i,j)),floor=surface(new Map())
    // How the land is kept, at posts that the patches lie between, so that one kind passes into the next.
    for(let a=0;a<n;a++)for(let b=0;b<n;b++){const kind=kindAt(x0+a*CARE,z0+b*CARE);kinds.push(care[kind]??-1);empty.push(+(kind==='bare'))}
    yield
    for(let a=0;a<=cells;a++){for(let b=0;b<=cells;b++)heights.push(floor(x0+a*PATCH,z0+b*PATCH));if(a%4===3)yield}
    // What is grass, 1, or the main street's verge, 2, with a rim round the square.
    const rim=cells+2,open:number[]=[]
    for(let a=0;a<rim;a++){for(let b=0;b<rim;b++){const x=x0+(a-.5)*PATCH,z=z0+(b-.5)*PATCH;open.push(onVerge(x,z)?2:+grows(x,z))};if(a%4===3)yield}
    for(let a=0;a<cells;a++){
      if(a%2)yield
      for(let b=0;b<cells;b++){
        const x=x0+(a+.5)*PATCH,z=z0+(b+.5)*PATCH,o=(a+1)*rim+b+1,onMain=open[o]===2
        if(!open[o])continue
        // Beside a kerb or a path the patch draws in, clear of the stones.
        const inX=+!open[o-rim]-+!open[o+rim],inZ=+!open[o-1]-+!open[o+1],drawn=+!(open[o-rim]&&open[o+rim]&&open[o-1]&&open[o+1])
        const u=(x-x0)/CARE,v=(z-z0)/CARE,p=Math.floor(u),q=Math.floor(v),s=u-p,t=v-q
        let there=0,kept=0,bare=0
        for(const [k,f] of [[p*n+q,(1-s)*(1-t)],[p*n+q+1,(1-s)*t],[(p+1)*n+q,s*(1-t)],[(p+1)*n+q+1,s*t]])if(kinds[k]>=0){there+=f;kept+=f*kinds[k];bare+=f*empty[k]}
        const luck=Math.random()
        if(onMain)kept=care.verge
        else if(there<.2+.6*luck)continue
        else kept/=there
        const wild=1-kept,roll=noise(x*.17,z*.17,11),small=noise(x*.62,z*.62,12),worn=kept<1?T.MathUtils.smoothstep(noise(x*.23,z*.23,13),.8,.93):0
        const wall=contact(x,z,1),beside=wall?wall.depth**2:0
        const height=(.075+.02*small+wild*(.03+.36*roll**2+.08*small+.22*beside))*(1-.6*worn*wild)*(1-.4*bare)
        const [h00,h01,h10,h11]=[a*(cells+1)+b,a*(cells+1)+b+1,(a+1)*(cells+1)+b,(a+1)*(cells+1)+b+1].map(k=>heights[k]),level=(h00+h01+h10+h11)/4
        let lift=-drop.land,verge=-bare
        if(onMain){lift=altitude(x,z)-level-drop.kerb;verge=2}
        else if(near){
          let least=Infinity,off=0,wide=1
          for(const [ax,az,nx,nz,from,w,walk] of near){
            const dx=x-ax,dz=z-az,d=dx*dx+dz*dz
            if(d<least){const o=dx*nx+dz*nz;least=d;off=(o>0&&walk?o-.2-walk:Math.abs(o))-from-.3;wide=w}
          }
          if(least<(wide+20)**2&&off<wide){
            const f=off/wide
            verge=1-T.MathUtils.smoothstep(f<.55?f*.4/.55:.4+(f-.55)*.6/.45,-.4,.95)
            lift=Math.max(lift,altitude(x,z)-level+(f<.55?-.73-.02*Math.max(0,f)/.55:-.75-.08*(f-.55)/.45))
          }
        }
        // The roundabout: its mound, and the slopes round it.
        const r=Math.hypot(x-ring.x,z-ring.z)
        if(r<23){verge=2;lift=r<12?groundHeight(x,z)-level:altitude(x,z)-level-drop.street+.13-.07*(r-19.3)}
        const leg=legAt(x,z),[pu,pv]=leg.turned?photoAt(leg,z,x-across(leg,z)):photoAt(leg,x,z-across(leg,x))
        const dry=wild*(.08+.62*T.MathUtils.smoothstep(noise(x*.13,z*.13,14)*.75+noise(x*.5,z*.5,17)*.25,.35,.8)+.5*worn+.2*bare),flower=luck*7%1<wild*.55*T.MathUtils.smoothstep(noise(x*.09,z*.09,15),.5,.8)?1:luck*13%1<wild*.3*T.MathUtils.smoothstep(noise(x*.12,z*.12,16),.55,.85)?2:0
        const sx=(h10+h11-h00-h01)/2/PATCH,sz=(h01+h11-h00-h10)/2/PATCH
        out.push(x+.06*inX,level+lift-.01+.06*(inX*sx+inZ*sz),z+.06*inZ,height, sx,sz,dry,luck+drawn, pu,pv,verge,flower)
      }
    }
    return new Float32Array(out)
  }

  // A blade is two joints and a tip. Before them come the fallen leaves, which are left out but in autumn, and the head of a flower, which few patches have.
  const joint:number[]=[],index:number[]=[],LEAVES=9
  for(let n=-LEAVES-1;n<0;n++){
    const v=joint.length/3
    for(let k=0;k<6;k++)joint.push(Math.cos(k*Math.PI/3),Math.sin(k*Math.PI/3),n)
    for(let k=1;k<5;k++)index.push(v,v+k,v+k+1)
  }
  const FLOWER=index.length,LITTER=FLOWER-12
  for(let n=0;n<BLADES;n++){
    const v=joint.length/3
    joint.push(-1,0,n,1,0,n,-.8,.5,n,.8,.5,n,0,1,n)
    index.push(v,v+1,v+2,v+1,v+3,v+2,v+2,v+3,v+4)
  }
  const joints=new T.Float32BufferAttribute(joint,3),order=new T.Uint16BufferAttribute(index,1)

  const spot=attribute<'vec4'>('spot','vec4'),look=attribute<'vec4'>('look','vec4'),land=attribute<'vec4'>('land','vec4'),{x:edge,y:up,z:n}=attribute<'vec3'>('position','vec3')
  const {w:luck}=look,dry=look.z.add(turning.mul(.3)),r=(m:number)=>hash(luck.mul(90000).add(n.mul(7)).add(m*1013)),bloom=n.lessThan(0),leaf=n.lessThan(-1.5)
  const at=vec2(r(1),r(2)).sub(.5).mul(luck.greaterThan(1).select(float(PATCH*.68),float(PATCH*1.1))),root=vec3(spot.x.add(at.x),spot.y.add(at.x.mul(look.x)).add(at.y.mul(look.y)),spot.z.add(at.y))
  const off=root.sub(cameraPosition),far=off.xz.length()
  const end=float(LAST).div(n.max(0).add(LAST)).pow(FALL).mul(reach).mul(r(3).mul(.25).add(.75))
  // Some blades are straw, and a few of those stand above the rest.
  const straw=r(4).lessThan(dry.mul(.55)),stalk=r(5).lessThan(dry.mul(.16))
  const height=spot.w.mul(patchy(spot.xz).oneMinus()).mul(r(6).mul(.75).add(.5)).mul(stalk.select(float(1.5),float(1))).mul(bloom.select(float(1.1),float(1)))
  const {color:ground,green}=under(root,land.xy,land.z)
  const wide=far.mul(.00085).add(.0042).add(spot.w.mul(.008)).mul(stalk.select(float(.6),float(1))).mul(smoothstep(end,end.mul(.7),far)).mul(mix(float(1),green,land.z.negate().clamp()))
  // Turned mostly towards the camera, since a blade seen from its edge is lost.
  const facing=off.z.atan(off.x).add(Math.PI/2).add(r(7).sub(.5).mul(1.9)),bow=r(8).mul(6.283),bend=height.mul(r(9).mul(.5).add(.12)).mul(up.mul(up))
  const sway=lean(root,up.mul(height),up.mul(up).mul(height).mul(.6),2.6)
  const blade=root.add(vec3(cos(facing).mul(edge).mul(wide).add(cos(bow).mul(bend)),up.mul(height),sin(facing).mul(edge).mul(wide).add(sin(bow).mul(bend)))).add(sway)
  const aside=normalize(vec3(off.z.negate(),0,off.x)),size=land.w.greaterThan(0).select(far.mul(.0004).add(.011),float(0)).mul(smoothstep(45,25,far)).mul(turning.oneMinus())
  const head=root.add(vec3(0,height,0)).add(aside.mul(edge.mul(size))).add(vec3(0,up.mul(size).mul(.8),0))
  // A leaf lies on the blades, somewhat askew.
  const c=cos(bow),s=sin(bow),long=r(11).mul(.014).add(.026).mul(autumn).mul(smoothstep(40,22,far)).mul(r(12).lessThan(luck.fract().mul(1.1)).select(float(1),float(0)))
  const fallen=root.add(vec3(c.mul(edge).sub(s.mul(up).mul(.62)).mul(long),height.mul(.6).add(.012).add(edge.mul(r(9).sub(.5)).add(up.mul(r(6).sub(.5))).mul(long)),s.mul(edge).add(c.mul(up).mul(.62)).mul(long)))
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:1})
  material.positionNode=leaf.select(fallen,bloom.select(head,blade))
  const bright=ground.dot(vec3(.3,.6,.1))
  const hay=vec3(1.75,1.5,.72).mul(bright),fresh=mix(mix(ground,vec3(.6,1.02,.2).mul(bright).mul(1.35),.65),hay,dry.mul(.5)).mul(mix(.75,1.25,r(10))).mul(spot.w.mul(-1.1).add(1.13))
  const close=smoothstep(reach.mul(.75),8,far),tip=straw.or(stalk).select(hay,fresh)
  material.colorNode=varying(leaf.select(leafColor(r(13)).mul(r(14).mul(.5).add(.75)),bloom.select(land.w.greaterThan(1.5).select(vec3(.75,.5,.02),vec3(.62,.58,.55)),frosted(ground.mul(mix(1,mix(.5,1.6,up),close)).mul(mix(vec3(1),tip.div(ground.max(.002)),up.mul(close))),up.mul(.7).add(.3)))))
  material.normalNode=transformNormalToView(vec3(0,1,0)).add(positionViewDirection.mul(.55)).normalize()

  const steps=Array.from({length:2*Math.ceil(REACH/side)+3},(_,k)=>k-Math.ceil(REACH/side)-1)
  const around=steps.flatMap(a=>steps.map(b=>({a,b,gap:Math.hypot(Math.max(0,Math.abs(a)-.5),Math.max(0,Math.abs(b)-.5))*side}))).filter(s=>s.gap<REACH+side).sort((s,t)=>s.gap-t.gap)
  const squares=new Map<number,T.Mesh<T.InstancedBufferGeometry>|undefined>()
  // Squares left behind are used again, since a disposed one would take the shared joints with it.
  const spare:T.Mesh<T.InstancedBufferGeometry>[]=[]
  function blank(){
    const geometry=new T.InstancedBufferGeometry(),buffer=new T.InstancedInterleavedBuffer(new Float32Array(cells*cells*12),12)
    geometry.setAttribute('position',joints);geometry.setIndex(order)
    for(const [k,name] of ['spot','look','land'].entries())geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,4,k*4))
    geometry.boundingSphere=new T.Sphere();geometry.instanceCount=0
    const m=new T.Mesh(geometry,material)
    m.matrixAutoUpdate=false;m.receiveShadow=true
    group.add(m)
    return m
  }
  function mesh(data:Float32Array,i:number,j:number){
    if(!data.length)return
    const m=spare.pop()??blank(),{geometry}=m,{data:buffer}=geometry.attributes.spot as T.InterleavedBufferAttribute
    buffer.array.set(data);buffer.clearUpdateRanges();buffer.addUpdateRange(0,data.length);buffer.needsUpdate=true
    geometry.instanceCount=data.length/12
    let low=Infinity,high=-Infinity
    for(let k=1;k<data.length;k+=12){low=Math.min(low,data[k]);high=Math.max(high,data[k])}
    geometry.boundingSphere!.set(new T.Vector3((i+.5)*side,(low+high)/2,(j+.5)*side),Math.hypot(side*.72,(high-low)/2+.5))
    return m
  }
  // The first one stands in the scene from the start, so that its shaders are made with all others.
  spare.push(blank())
  let work:{gap:number,k:number,i:number,j:number,steps:ReturnType<typeof sow>}|undefined
  return (eye:T.Vector3,ms:number)=>{
    const ci=Math.floor(eye.x/side),cj=Math.floor(eye.z/side)
    for(const [k,m] of squares){
      const i=Math.round(k/65536),j=k-i*65536,d=Math.hypot(Math.max(0,Math.abs(eye.x-(i+.5)*side)-side/2),Math.max(0,Math.abs(eye.z-(j+.5)*side)-side/2))
      if(d>REACH+2.5*side){if(m){m.visible=false;spare.push(m)};squares.delete(k);continue}
      if(m){m.visible=snow.value<1&&d<reach.value;const from=autumn.value?0:LITTER;m.geometry.setDrawRange(from,FLOWER-from+9*left(Math.max(1,d),reach.value))}
    }
    for(const t=performance.now();performance.now()-t<(work&&work.gap<20?3*ms:ms);){
      if(!work){
        const next=around.find(({a,b})=>!squares.has(key(ci+a,cj+b)))
        if(!next||next.gap>reach.value+side)return
        const i=ci+next.a,j=cj+next.b
        work={gap:next.gap,k:key(i,j),i,j,steps:sow(i,j)}
      }
      const step=work.steps.next()
      if(step.done){squares.set(work.k,mesh(step.value,work.i,work.j));work=undefined}
    }
  }
}
