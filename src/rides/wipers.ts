import * as T from 'three/webgpu'
import {acos,atan,cos,float,floor,fract,fwidth,length,mix,normalGeometry,normalLocal,positionGeometry,positionLocal,positionWorld,sin,smoothstep,step,time,uniform,vec2,vec3} from 'three/tsl'
import {airlight} from '../render/lights.js'
import {indoors,noiseAt,rain,snowing} from '../weather/weather.js'

// Windscreen wipers, and the drops and snow on the glass that they clear. A smooth surface is fitted to each screen of a
// vehicle, and every blade is laid on it anew as it turns, so that it follows the curve of the glass all through its stroke.

/** A blade: its spindle, how far out the arm holds its middle, its length, and the degrees it goes between, 0 towards +x and
 * 90 up the glass. `out` is how much further the arm reaches halfway to each side. */
type Blade={at:readonly [x:number,y:number],arm:number,long:number,from:number,to:number,out?:number}
/** A screen by the height and half the width of its lower and upper edge. A flat one states where those stand instead of being
 * measured. `thick` scales its wipers. */
type Screen={foot:readonly [y:number,half:number],head:readonly [y:number,half:number],flat?:readonly [z:number,z:number],rear?:true,thick?:number,blades:readonly Blade[]}

// Two that lie towards the passenger's side of a car whose screen is `w` wide to each side.
const pair=(foot:Screen['foot'],head:Screen['head']):Screen=>{
  const [y,w]=foot
  return {foot,head,blades:[{at:[-.72*w,y-.01],arm:.62*w,long:.84*w,from:1,to:88},{at:[.08*w,y-.01],arm:.52*w,long:.7*w,from:1,to:92}]}
}
const cab=(foot:Screen['foot'],head:Screen['head']):Screen=>({foot,head,thick:1.5,blades:[-.92,-.28,.36].map(x=>({at:[x,foot[0]+.02],arm:.38,long:.54,from:2,to:92}))})
export const screens={
  r32:[
    {foot:[.91,.68],head:[1.28,.52],blades:[{at:[-.09,.922],arm:.33,long:.46,from:183,to:92},{at:[.47,.912],arm:.42,long:.52,from:178,to:88}]},
    {foot:[.97,.62],head:[1.29,.49],rear:true,blades:[{at:[0,.985],arm:.25,long:.42,from:176,to:20}]},
  ],
  // The single wiper, whose gears push it out into both upper corners.
  w124:[{foot:[.938,.68],head:[1.29,.54],blades:[{at:[.06,.945],arm:.375,long:.55,from:180,to:4,out:.085}]},{foot:[1,.66],head:[1.29,.52],rear:true,blades:[]}],
  felicia:[
    {foot:[.912,.67],head:[1.318,.52],blades:[{at:[-.06,.93],arm:.33,long:.5,from:181,to:92},{at:[.43,.918],arm:.36,long:.48,from:178,to:88}]},
    {foot:[.99,.61],head:[1.318,.49],rear:true,blades:[{at:[0,1],arm:.25,long:.36,from:172,to:30}]},
  ],
  tractor:[{foot:[1.9,.6],head:[2.66,.54],flat:[-.56,-.42],thick:1.3,blades:[{at:[.05,1.93],arm:.33,long:.5,from:178,to:4}]}],
  bus:[{foot:[2.06,1.19],head:[3.14,1.19],flat:[-6.002,-6.002],thick:1.7,blades:[{at:[.72,2.1],arm:.4,long:.66,from:179,to:88},{at:[-.41,2.1],arm:.4,long:.66,from:179,to:88}]}],
  'parked-car':[pair([.995,.645],[1.36,.535])],
  'car-estate':[pair([1.01,.685],[1.36,.575])],
  'car-saloon':[pair([.955,.66],[1.3,.545])],
  'car-suv':[pair([1.19,.72],[1.545,.61])],
  'car-van':[pair([1.195,.8],[1.735,.72])],
  'car-pickup':[pair([1.28,.715],[1.665,.605])],
  'car-model3':[pair([.985,.71],[1.33,.57])],
  'car-jimny':[pair([1.126,.577],[1.557,.538])],
  'car-bora':[pair([.991,.675],[1.339,.545])],
  snowplough:[cab([1.87,1.12],[2.59,1.075])],
  'timber-lorry':[cab([1.93,1.14],[2.8,1.1])],
} satisfies Record<string,readonly Screen[]>

type Surface=(x:number,y:number)=>number
const terms=(x:number,y:number)=>{const q=x*x;return [1,y,q,y*y,q*y,q*q,q*q*y,q*y*y]}
// Places all over a triangle, as shares of its corners.
const spread=Array.from({length:11},(_,i)=>Array.from({length:11-i},(_,j)=>[i/10,j/10,(10-i-j)/10])).flat()
// The depth of a screen at (x, y): the polynomial nearest to what of the glass's triangles lies in it.
function measure(glass:T.BufferGeometry,{foot,head,flat,rear}:Screen):Surface{
  if(flat)return (_,y)=>T.MathUtils.mapLinear(y,foot[0],head[0],...flat)
  const {position:p,normal:n}=glass.attributes,rows=terms(0,0).map(()=>new Float64Array(9)),middle=(foot[0]+head[0])/2
  for(let k=0,all=glass.index?.count??p.count;k<all;k+=3){
    const corners=[k,k+1,k+2].map(k=>glass.index?.getX(k)??k)
    // The panes have an inner face and a rim too, which look down and sideways.
    if(corners.some(i=>n.getZ(i)*(rear?1:-1)<.3||n.getY(i)<.02))continue
    for(const shares of spread){
      const [x,y,z]=[0,1,2].map(axis=>corners.reduce((sum,i,j)=>sum+p.getComponent(i,axis)*shares[j],0))
      if(y<foot[0]-.02||y>head[0]+.02||Math.abs(x)>T.MathUtils.mapLinear(y,foot[0],head[0],foot[1],head[1]))continue
      const t=[...terms(x,y-middle),z]
      rows.forEach((row,j)=>t.forEach((v,k)=>row[k]+=v*t[j]))
    }
  }
  rows.forEach((row,i)=>{
    const by=row[i]
    row.forEach((v,k)=>row[k]=v/by)
    rows.forEach((other,j)=>{const f=other[i];if(j!==i)other.forEach((v,k)=>other[k]=v-f*row[k])})
  })
  // Written out, since every corner of every blade asks for it each frame.
  const [a,b,c,d,e,f,g,h]=rows.map(row=>row[8])
  return (x,y)=>{const q=x*x,v=y-middle;return a+v*(b+v*d)+q*(c+v*(e+v*h)+q*(f+v*g))}
}

/** Seconds a stroke there and back takes, and the rest after it, when it rains or snows as hard as `need`, 0 to 1. */
export const strokeFor=(need:number)=>({stroke:T.MathUtils.lerp(1.7,.85,T.MathUtils.smoothstep(need,.5,1)),rest:Math.max(0,.5-need)*9})
/** Tells when the blades go. A stroke once begun is finished, and only then does the next one or the rest begin. */
export class Beat{
  /** Seconds since the last stroke began, how long it takes, and how old the one before it was by then. */
  age=1e3;stroke=1;before=1e3
  /** Whether the blades moved. */
  tick(dt:number,need:number){
    const moved=this.age<this.stroke,next=strokeFor(need)
    this.age+=dt
    if(need>.03&&this.age>=this.stroke+next.rest){
      this.before=this.age;this.stroke=next.stroke;this.age=0
      return true
    }
    return moved
  }
  /** How far across the glass the blades are, from 0 at rest to 1. */
  get across(){return (1-Math.cos(2*Math.PI*Math.min(1,this.age/this.stroke)))/2}
}
/** How hard it rains or snows, for the wipers. */
export const need=()=>Math.max(rain.value,snowing.value)

const rubber=new T.MeshStandardNodeMaterial({color:0x24272b,roughness:.5,flatShading:true})
const BLADE=9,ARM=5,RINGS=BLADE+ARM
/** The wipers of `list`'s screens on `glass`, as one mesh that `lay` puts at `across`, 0 to 1. Its geometry may be shared. */
export function createWipers(list:readonly Screen[],glass=new T.BufferGeometry()){
  const all=list.flatMap(screen=>{
    const z=measure(glass,screen),middle=(screen.foot[0]+screen.head[0])/2,slope=(z(0,middle+.02)-z(0,middle-.02))/.04
    return screen.blades.map(blade=>({...blade,z,thick:screen.thick??1,way:screen.rear?1:-1,rise:1/Math.hypot(1,slope)}))
  })
  const place=new T.BufferAttribute(new Float32Array(all.length*RINGS*12),3).setUsage(T.DynamicDrawUsage),index:number[]=[]
  for(let ring=0;ring<all.length*RINGS;ring++){
    const at=ring%RINGS,a=ring*4
    if(at===0||at===BLADE)index.push(a,a+1,a+2,a,a+2,a+3)
    if(at===BLADE-1||at===RINGS-1)index.push(a,a+2,a+1,a,a+3,a+2)
    else for(let k=0;k<4;k++){const b=a+(k+1)%4;index.push(a+k,a+k+4,b,b,a+k+4,b+4)}
  }
  const geometry=new T.BufferGeometry().setIndex(index).setAttribute('position',place)
  let laid=NaN
  function lay(across:number){
    if(across===laid)return
    laid=across
    let i=0
    for(const {at,arm,long,from,to,out=0,z,thick,way,rise} of all){
      const turn=T.MathUtils.degToRad(from+(to-from)*across),cos=Math.cos(turn),sin=Math.sin(turn),middle=arm+out*Math.sin(2*Math.PI*across)**2
      // Four corners `r` out along the blade, `half` to either side of it and from `low` to `high` off the glass.
      const ring=(r:number,half:number,low:number,high:number)=>{
        const u=at[0]+r*cos,v=at[1]+r*sin*rise,depth=z(u,v),p=(z(u+.01,v)-depth)*100,q=(z(u,v+.01)-depth)*100,k=thick/Math.hypot(p,q,1)
        for(const [side,up] of [[half,low],[-half,low],[-half,high],[half,high]]){
          const x=u+way*side*thick*sin,y=v-way*side*thick*cos*rise,off=way*up*k
          place.setXYZ(i++,x-p*off,y-q*off,z(x,y)+off)
        }
      }
      for(let n=0;n<BLADE;n++)ring(middle+long*(n/(BLADE-1)-.5),.006,.004,.021)
      for(let n=0;n<ARM;n++){const k=n/(ARM-1);ring(middle*k-.02*(1-k),.013-.006*k,n?.024:0,n?.04-.008*k:.034)}
    }
    place.needsUpdate=true
  }
  lay(0)
  geometry.computeBoundingSphere()
  geometry.boundingSphere!.radius+=1.2
  const mesh=new T.Mesh(geometry,rubber)
  mesh.receiveShadow=true
  return {mesh,lay,all}
}

/** The windows of a vehicle put together by models.ts: those of its material `name`, or else the smooth parts baked in with the rest. */
export function glassOf(parts:readonly Partial<{geometry:T.BufferGeometry,material:T.Material|T.Material[]}>[],name='clear'){
  const panes=parts.find(({material})=>material&&'name' in material&&material.name===name)?.geometry
  if(panes)return panes
  const geometry=parts.find(({geometry})=>geometry?.attributes.pbr)!.geometry!,{pbr,position,normal}=geometry.attributes,index:number[]=[]
  for(let i=0,n=geometry.index?.count??position.count;i<n;i++){
    const at=geometry.index?.getX(i)??i
    if(pbr.getX(at)<.1)index.push(at)
  }
  return new T.BufferGeometry().setAttribute('position',position).setAttribute('normal',normal).setIndex(index)
}

type Float=T.Node<'float'>
type Vec2=T.Node<'vec2'>
const random=(cell:Vec2,n:number)=>fract(sin(cell.x.mul(127.1).add(cell.y.mul(311.7)).add(n*74.7)).mul(43758.55))
// Drops in cells of `size` metres, more of them the wetter the glass: how much of one there is, and how far up in it.
function drops(p:Vec2,size:number,wet:Float){
  // Every column of cells is shifted by its own amount, or the drops would stand in rows.
  const grid=p.div(size),at=grid.add(vec2(0,random(vec2(floor(grid.x),0),5))),cell=floor(at),r=random(cell,1).mul(.16).add(.1),q=fract(at).sub(.5).sub(vec2(random(cell,2),random(cell,3)).sub(.5).mul(r.mul(-2).add(1)))
  const seen=smoothstep(.75,.25,fwidth(grid.x).max(fwidth(grid.y)))
  return {some:mix(wet.mul(.2),smoothstep(r,r.mul(.7),length(q)).mul(step(random(cell,4),wet)),seen),up:q.y.div(r).mul(seen)}
}

/** Gives a ride the wipers of `list`, and to its `glass` the rain or snow that they clear, or to each of its `panes` if they can break. The rear ones move with `gate`. Call what it returns every frame with whether someone is on board. */
export function fitWipers(group:T.Object3D,list:readonly Screen[],glass:T.BufferGeometry,panes?:T.Mesh[],gate=group){
  const made=(gate===group?[list]:[list.filter(({rear})=>!rear),list.filter(({rear})=>rear)]).map(screens=>createWipers(screens,glass)),all=made.flatMap(({all})=>all),beat=new Beat(),age=uniform(1e3),stroke=uniform(1),before=uniform(1e3),film=uniform(0),white=uniform(0)
  const material=new T.MeshBasicNodeMaterial({name:'wet glass',transparent:true,depthWrite:false}),p=positionGeometry
  // How wet each place is by now: 1 where no blade comes.
  const wet=all.reduce<Float>((sum,{at,arm,long,from,to,out=0,way,rise})=>{
    const middle=T.MathUtils.degToRad((from+to)/2),span=T.MathUtils.degToRad(to-from),q=vec2(p.x.sub(at[0]),p.y.sub(at[1]).div(rise)),c=Math.cos(middle),s=Math.sin(middle)
    const across=atan(q.y.mul(c).sub(q.x.mul(s)),q.x.mul(c).add(q.y.mul(s))).div(span).add(.5),k=across.clamp(0,1),far=length(q).sub(arm).sub(sin(k.mul(2*Math.PI)).pow(2).mul(out)).abs()
    const inside=smoothstep(long/2+.004,long/2-.008,far).mul(smoothstep(-.012,.004,across)).mul(smoothstep(1.012,.996,across)).mul(step(0,p.z.mul(way))).mul(step(normalGeometry.x.abs(),.75))
    const there=acos(k.mul(-2).add(1)).div(2*Math.PI).mul(stroke),back=stroke.sub(there)
    const since=age.greaterThan(back).select(age.sub(back),age.greaterThan(there).select(age.sub(there),age.add(before).sub(back)))
    return sum.min(mix(1,since.mul(mix(.12,.45,film)).clamp(0,1),inside))
  },float(1)).toVar()
  // Along the glass: across the car, or lengthways on its sides, and down.
  const side=step(.75,normalGeometry.x.abs()),flat=vec2(mix(p.x,p.z,side),mix(length(p.yz.sub(vec2(.9,0))),p.y,side))
  // The small drops lie askew to the large ones, so that no rows of them show.
  const turned=vec2(flat.x.mul(.8).add(flat.y.mul(.6)),flat.y.mul(.8).sub(flat.x.mul(.6)))
  const big=drops(flat,.034,wet.mul(film).mul(.5)),small=drops(turned.add(7),.014,wet.mul(film).mul(.75)),run=noiseAt(vec2(flat.x.mul(38).add(noiseAt(turned.mul(6)).mul(3)),flat.y.mul(5).add(time.mul(.6)))).mul(noiseAt(turned.mul(13)))
  const water=big.some.max(small.some.mul(.7)).mul(.45).add(run.mul(wet).mul(film).mul(.18)),bright=mix(1.05,.35,smoothstep(-.7,.6,big.up.add(small.up)))
  // Snow gathers where the blades leave it, most along the edges below, and melts elsewhere into flecks.
  const lump=noiseAt(turned.mul(19)).mul(.6).add(noiseAt(flat.mul(47)).mul(.4)),cake=smoothstep(.85,.15,lump.add(wet.mul(film).mul(-.55)).add(.2)).mul(wet).mul(.66)
  const light=airlight(positionWorld)
  material.positionNode=positionLocal.add(normalLocal.mul(.003))
  material.colorNode=light.mul(mix(bright,1,white))
  material.opacityNode=mix(water,cake,white).mul(smoothstep(0,.15,film)).mul(step(-.02,normalGeometry.y).max(indoors))
  const sheets=(panes??[new T.Mesh(glass)]).map(({geometry})=>new T.Mesh(geometry,material))
  sheets.forEach((sheet,i)=>{sheet.visible=false;(panes?.[i]??group).add(sheet)})
  made.forEach(({mesh},i)=>(i?gate:group).add(mesh))
  return (dt:number,on:boolean)=>{
    const hard=need()
    if(beat.tick(dt,on?hard:0))for(const {lay} of made)lay(beat.across)
    age.value=beat.age;stroke.value=beat.stroke;before.value=beat.before
    film.value=T.MathUtils.damp(film.value,Math.min(1,hard*1.4),hard>film.value?.5:.12,dt)
    if(hard>.03)white.value=+(snowing.value>rain.value)
    for(const sheet of sheets)sheet.visible=film.value>.01
  }
}
