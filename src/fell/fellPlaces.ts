import * as T from 'three/webgpu'
import {positionLocal,positionWorld,sin,smoothstep,time,vec3} from 'three/tsl'
import {contact,type Solid} from '../map/collide.js'
import data from './fellPlaces.json' with {type:'json'}
import {buildingLights} from '../render/lights.js'
import type {load} from '../render/models.js'
import {addSmoke} from '../town/nightlife.js'
import {paint} from '../render/stage.js'

// What people have built on Pallastunturi, where OpenStreetMap has it: the hotel, the Gate to the national park, the huts, both drag
// lifts, fences, power poles, ski trails with their marks, and signposts. Everything is still but for the lifts, smoke and fire.
// fellPlaces.json holds the lines: the lifts by their pylons, `fences` beside the pistes, the `corral` of the reindeer, power
// `wires`, `tracks` and `groomed`. Nothing here loads before one goes to the fell but the plain data, which needs no scene.

type Point=[x:number,z:number]
type Height=(x:number,z:number)=>number
type Lines=[number,number][][]
const lifts=data.lifts as Lines,fences=data.fences as Lines,corral=data.corral as Lines,wires=data.wires as Lines
/** The ski trails that a machine grooms: how wide, and along which line. Their snow is thin and hard. */
export const fellTracks=data.tracks as [width:number,line:Point[]][]
/** The outlines of the groomed pistes, hard and even too. */
export const fellPistes=data.groomed as Lines
/** Yards trodden and shovelled by the houses: the middle, how far, and how much snow is left, in metres. */
export const fellYardsTrodden:[x:number,z:number,r:number,left:number][]=[[7435,21470,26,.15],[7345,21462,16,.2],[7250,21525,7,.25],[7233,20092,11,.2],[8158,21992,17,.25],[7447,20578,5,.3],[7249,21490,12,.15],[6538,20420,9,.15],[6298,19712,9,.1],[7565,21520,20,.15]]
/**
 * Snow to play on, which is made up: a `kicker` rises along `angle` (from +x towards +z) over `long` metres to a lip `high` above
 * the snow at (x, z), `wide` across, and drops off behind it; a `bowl` is a round hollow `high` deep and `wide` across, with a rim of a quarter of that.
 */
export const fellPlay:{kind:'kicker'|'bowl',x:number,z:number,angle:number,long:number,wide:number,high:number}[]=[
  {kind:'kicker',x:7105,z:20560,angle:1.9,long:13,wide:9,high:2.1},
  {kind:'kicker',x:7180,z:20840,angle:1.65,long:10,wide:8,high:1.5},
  {kind:'kicker',x:7420,z:19560,angle:1.5,long:16,wide:11,high:2.6},
  {kind:'bowl',x:7492,z:20816,angle:0,long:34,wide:34,high:3},
]

// A box of a model in its own frame: its middle, how far it is turned from +X towards +Y in degrees, its size, and how high its eaves and its ridge along its length are.
type Box=[x:number,y:number,turn:number,long:number,wide:number,eaves:number,ridge?:number]
const DEG=Math.PI/180
const turned=(turn:number,dx:number,dy:number,boxes:Box[]):Box[]=>{
  const c=Math.cos(turn*DEG),s=Math.sin(turn*DEG)
  return boxes.map(([x,y,t,...size])=>[dx+x*c-y*s,dy+x*s+y*c,t+turn,...size])
}
/** A building: where the origin of its model is, how far its front is turned, and what of it is solid. `y` is its floor's height, or else it is `up` metres over the ground. `size` widens and heightens the model. */
type Place={model:FellModel,x:number,z:number,turn?:number,y?:number,up?:number,size?:[wide:number,tall:number],boxes?:Box[],lights?:[x:number,y:number,z:number,color:number,intensity:number,distance:number][],flues?:[x:number,y:number,z:number][]}
const WARM=0xffc27a
const places:Place[]=[
  {
    model:'fell-hotel',x:7470,z:21500,y:53.4,
    boxes:[
      ...turned(43,-46.1,-1.6,[[27.15,-25.05,0,32.3,12.1,6.3,8.9],[11.5,-15.9,90,31.8,23,3.3,6.3],[12.3,-33,0,8.2,3.8,4.2],[4,-34.1,0,8,4.6,.86],[10,-24,0,1.9,1.9,10.6],[4.65,.5,0,2.6,1.3,8.1]]),
      ...turned(-3.31,11.8,17.6,[[11.85,-8.5,0,22.3,17,6.6,8.6],[-5.9,-7.2,0,13.2,14.4,6.1,7.9],[27,-7,0,8,13.9,5.7,7.6],[-6.75,14.7,90,31.4,12.9,4.1,6],[-10.2,38,90,24,12.4,3.5,5.2]]),
      [24.3,-32.9,0,.2,.2,9],
    ],
    lights:[[-13,-32,3,WARM,26,15],[14,-3,3.4,WARM,16,15],[-44,-18,2.4,WARM,16,13],[2,46,2.6,WARM,10,10]],
    flues:[[-22.5,-12.4,10.5]],
  },
  {
    model:'fell-gate',x:7556.5,z:21516.7,y:58,turn:-38,
    boxes:[[11.6,-9.1,0,22.9,17.4,4.6],[32.4,-9.4,0,6.9,17,3.4]],
    lights:[[12,1.5,3,WARM,30,17],[26,-6,2.4,WARM,12,11]],
  },
  {model:'fell-kota',x:8171.7,z:21988.9,up:.75,turn:-60,boxes:[[0,0,0,7,7,2.1,4.7]],lights:[[0,-5,1.6,WARM,9,9]],flues:[[0,0,5.6]]},
  {model:'fell-kota',x:8155.4,z:22005.4,up:.75,turn:100,size:[.66,.88],boxes:[[0,0,0,4.6,4.6,1.9,4.1]],flues:[[0,0,5.6]]},
  {model:'fell-woodshed',x:8136.1,z:21983.4,up:.55,turn:73,boxes:[[0,0,0,7.4,4.9,2.7]]},
  {model:'fell-camp',x:8155,z:21970,y:68.3,boxes:[[-13.7,-2.4,74.5,4.9,4,2.7,3.6],[15.7,2.9,-79.2,10.2,6.4,5.2,6.7]]},
  {model:'fell-loghut',x:7442.3,z:20573.2,up:.35,turn:-65.8,boxes:[[2.3,3.15,90,6.3,4.6,2.4,3.6]],flues:[[3,3.95,4.2]]},
  {model:'fell-laavu',x:7249.5,z:21521.6,up:.4,turn:-58.4,boxes:[[0,1.5,0,5,.3,1.5],[-2.2,0,0,.3,3,2.2],[2.2,0,0,.3,3,2.2],[0,-3.6,0,1.6,1.6,.45]],lights:[[0,-3.6,1,0xff7a2a,14,11]]},
  {model:'fell-cafe',x:7232.9,z:20086.2,y:128.1,turn:-26.2,boxes:[[0,0,0,7.6,4.4,2.7,3.6],[0,-4.1,0,9.2,3.8,.95]],lights:[[0,-3.4,2,WARM,14,12]],flues:[[1.4,.6,4.2]]},
  {
    model:'fell-yard',x:7300,z:21450,y:44,
    boxes:([[21.1,-4.9,-32,26.1,8.4,.3,2.9,4.6],[32.2,17.1,-26,8.7,8,1,2.5,4],[68.9,11.1,44.7,15.6,7.8,2,2.8,4.5],[-22.8,-6.1,55.3,10.5,6.3,-5,2.5,3.9],[-41.8,.9,58.5,15.1,9.4,-2.5,2.8,4.6],[-6,-90.4,-88.5,3.7,2.9,-10.2,2.1,2.9],[-38.5,-62.2,29.2,5.9,4.1,-6.1,2.2,3.2],[103.6,-109.9,-20.6,5,2.7,3.6,2.1,2.8]] as const).map(([x,y,t,l,w,floor,e,r]):Box=>[x,y,t,l,w,floor+e+.4,floor+r+.4]),
    lights:[[18,-11,2.6,WARM,9,10]],flues:[[33,17,5.2]],
  },
  {model:'fell-terrace',x:7616.9,z:21894.3,y:40.6,turn:-79,boxes:[[-8.1,-1.1,0,15,9,3.2,5.2],[7.5,1.1,0,16.2,9,3.2,5.2]],lights:[[0,-6,2.2,WARM,9,11]]},
  {model:'fell-terrace',x:7621.5,z:21937.3,y:39.4,turn:-79,boxes:[[-8.1,-1.1,0,15,9,3.2,5.2],[7.5,1.1,0,16.2,9,3.2,5.2]],lights:[[0,-6,2.2,WARM,9,11]]},
  {model:'fell-weather',x:6355.5,z:19607.4,up:.1,turn:-85,boxes:[[0,0,0,4.9,3.6,2.8]]},
  {model:'fell-mast',x:6383,z:19574,up:0,boxes:[[0,0,0,.3,.3,10]]},
  {model:'fell-flame',x:7266,z:18312,up:.1,boxes:[[0,.2,0,1.9,.9,1.2]]},
  ...([[7476.7,21560.4],[7455.6,21547.3],[7412.1,21488.8]] as const).map(([x,z]):Place=>({model:'fell-lamp',x,z,up:0,boxes:[[0,0,0,.12,.12,5]],lights:[[0,0,4.7,0xffd9a0,45,24]]})),
]

// Signposts stand where OpenStreetMap has them. A board points towards the place after its words; its distance is the one of the route in OpenStreetMap, or measured along the paths there.
const guides:[x:number,z:number,boards:[string,Point][]][]=[
  [7566.4,21477.7,[['Hetta 55 km',[7446,21303]],['Taivaskeron kierros 8,2 km',[7446,21303]],['Palkaskeron kierros 6,1 km',[7714,21407]],['Vatikurun luontopolku 3,2 km',[7446,21303]]]],
  [7711,21701.1,[['Ylläs 69 km',[8156,21877]],['Pallaskota 0,6 km',[8156,21877]],['Hotelli Pallas',[7514,21508]]]],
  [8156,21877.4,[['Pallaskota 0,1 km',[8150,22000]],['Palkaskeron kierros',[8250,21616]],['Hotelli Pallas 0,8 km',[7711,21701]]]],
  [8144.5,22017.7,[['Ylläs',[8172,22323]],['Hotelli Pallas 0,9 km',[8156,21881]]]],
  [7492.9,20687.2,[['Hetta',[7453,20579]],['Taivaskeron kierros',[7453,20579]],['Hotelli Pallas 0,9 km',[7445,21301]]]],
  [7453,20579.1,[['Hetta',[7352,20216]],['Palkaskeron kierros',[8094,20488]],['Hotelli Pallas 1,0 km',[7491,20690]]]],
  [7815.9,18512.6,[['Hetta',[7700,17600]],['Taivaskeron kierros',[7266,18312]],['Hotelli Pallas',[7800,19000]]]],
]

function grouped<V,K>(list:V[],by:(v:V)=>K){
  const groups=new Map<K,V[]>()
  for(const v of list){const k=by(v),group=groups.get(k);if(group)group.push(v);else groups.set(k,[v])}
  return groups
}
// Every `step` metres along a line: the point, and the way (u, w) there.
function* along(line:Point[],step:number,from=0){
  let next=from,done=0
  for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z,length=Math.hypot(dx,dz)
    for(;next<=done+length;next+=step){const t=(next-done)/length;yield {x:x+dx*t,z:z+dz*t,u:dx/length,w:dz/length}}
    done+=length
  }
}
// The boards of the piste fences in lengths of 3 m, the posts of the corral, and the red crosses beside the trails, on alternate sides and never two trails' at one place.
const rails=fences.flatMap(line=>[...along(line,3)].slice(0,-1)),posts=corral.flatMap(line=>[...along(line,5)])
const crosses:{x:number,z:number,u:number,w:number}[]=[]
for(const [width,line] of fellTracks)if(width>2)for(const p of along(line,55,40)){
  const x=p.x-p.w*(width/2+.8),z=p.z+p.u*(width/2+.8)
  if(!crosses.some(c=>Math.hypot(c.x-x,c.z-z)<30))crosses.push({x,z,u:p.u,w:p.w})
}
const poles=wires.flat(),LIFT=7.6

/** Says of a place whether nature has it to itself, given how far it is from the groomed and the ploughed ground: no building, lift, trail or jump is in its way. Ask once the solids stand. */
export const fellFree=(packed:Height,road:Height)=>{
  // The squares of 3 m under a lift's ropes and next to them.
  const cell=(x:number,z:number)=>Math.floor(x/3)*8192+Math.floor(z/3),ropes=new Set(lifts.flatMap(line=>[...along(line,2)]).flatMap(p=>[-3,0,3].flatMap(a=>[-3,0,3].map(b=>cell(p.x+a,p.z+b)))))
  return (x:number,z:number)=>packed(x,z)>1.5&&road(x,z)>1.5&&!ropes.has(cell(x,z))&&!contact(x,z,1.3)
    &&!fellPlay.some(p=>Math.hypot(p.x-x,p.z-z)<p.long+p.wide/2)
}
/** All that a sled would hit, given the ground's height: roofs in strips that rise to the ridge, so that one can land on them. */
export function fellSolids(height:Height):Solid[]{
  const solids:Solid[]=[]
  for(const {x,z,turn=0,y,up=0,boxes=[]} of places){
    const floor=y??height(x,z)+up,c=Math.cos(turn*DEG),s=Math.sin(turn*DEG)
    for(const [a,b,t,long,wide,eaves,ridge=eaves] of boxes){
      const strips=ridge>eaves?6:1,angle=-(turn+t)*DEG,cos=Math.cos(angle),sin=Math.sin(angle),depth=wide/strips
      for(let i=0;i<strips;i++){
        const o=(i+.5)*depth-wide/2,u=x+a*c-b*s-o*sin,w=z-a*s-b*c+o*cos
        // collide.ts measures from the highest corner.
        const pole=long===wide&&long<=.5,foot=pole?height(u,w):Math.max(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([j,k])=>height(u+(j*long*cos-k*depth*sin)/2,w+(j*long*sin+k*depth*cos)/2)))
        solids.push([u,w,long,depth,Math.max(.1,floor+eaves+(ridge-eaves)*(1-Math.abs(o)/wide*2)-foot),angle])
      }
    }
  }
  for(const line of lifts)for(const [i,[x,z]] of line.entries())solids.push([x,z,.42,.42,i&&i<line.length-1?7.8:8.2])
  for(const [x,z] of poles)solids.push([x,z,.3,.3,8.4])
  for(const {x,z,u,w} of rails)solids.push([x+u*1.5,z+w*1.5,3,.2,1.9,Math.atan2(w,u)])
  for(const {x,z} of [...posts,...crosses])solids.push([x,z,.1,.1,2.2])
  for(const [x,z] of guides)solids.push([x,z,.12,.12,2.2])
  return solids
}

export const fellModels=['fell-hotel','fell-gate','fell-kota','fell-woodshed','fell-camp','fell-loghut','fell-laavu','fell-cafe','fell-yard','fell-terrace','fell-weather','fell-mast','fell-flame','fell-lamp','fell-pylon','fell-station','fell-tbar','fell-fence','fell-post','fell-cross','fell-powerpole'] as const
type FellModel=typeof fellModels[number]
type Models=Record<FellModel,Awaited<ReturnType<typeof load>>>
/** Fetches the models of these places, which nothing does before one goes to the fell. */
export async function loadFellPlaces(){
  const {load}=await import('../render/models.js')
  return Object.fromEntries(await Promise.all(fellModels.map(async name=>[name,await load(name)]))) as Models
}

const flame=new T.MeshBasicNodeMaterial({name:'flames',fog:false})
const lick=sin(time.mul(9).add(positionWorld.x.mul(7)).add(positionLocal.y.mul(6))),tip=smoothstep(.25,.9,positionLocal.y)
flame.positionNode=positionLocal.add(vec3(lick.mul(.07),sin(time.mul(13).add(positionWorld.z.mul(9))).mul(.12),sin(time.mul(11)).mul(.05)).mul(tip))
flame.colorNode=vec3(2.6,.95,.16).mul(lick.mul(.12).add(.95)).mul(tip.mul(-.45).add(1))

// The posts beside the kickers' lips, by which one finds them.
const stakes=fellPlay.filter(p=>p.kind==='kicker').flatMap(({x,z,angle,wide})=>[-1,1].map(side=>{const u=Math.cos(angle),w=Math.sin(angle),off=side*(wide/2+2);return {x:x-w*off,z:z+u*off,u,w}}))

/** The lifts, for the map. */
export const fellLifts=lifts
/** Draws it all. Call what it returns every frame that the fell is drawn: it hides what is too far off to see and moves the lifts. */
export function addFellPlaces(scene:T.Object3D,models:Models,height:Height){
  const group=new T.Group(),far:{mesh:T.Object3D,x:number,z:number,r:number,reach:number}[]=[]
  group.name='Pallastunturi, built';scene.add(group)
  const matrix=new T.Matrix4(),up=new T.Vector3(0,1,0),turnTo=(x:number,y:number,z:number,yaw:number)=>new T.Matrix4().makeRotationAxis(up,yaw).setPosition(x,y,z)
  // Copies of a model, in squares of 700 m that the camera can cull. Small things cast no shadow.
  function stand(name:FellModel,spots:T.Matrix4[],reach:number,shadow=true){
    const squares=grouped(spots,m=>Math.floor(m.elements[12]/700)+','+Math.floor(m.elements[14]/700))
    for(const list of squares.values())for(const {geometry,material} of models[name]){
      const mesh=new T.InstancedMesh(geometry,material.name==='flames'?flame:material,list.length)
      list.forEach((m,i)=>mesh.setMatrixAt(i,m))
      mesh.castShadow=shadow&&material.name!=='flames';mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
      mesh.computeBoundingSphere()
      const {center,radius}=mesh.boundingSphere!
      far.push({mesh,x:center.x,z:center.z,r:radius,reach})
      group.add(mesh)
    }
  }
  const flues:[number,number,number][]=[]
  const houses=grouped(places,p=>p.model)
  for(const [name,list] of houses)stand(name,list.map(({x,z,turn=0,y,up:raised=0,size:[wide,tall]=[1,1],lights=[],flues:smoking=[]})=>{
    const m=turnTo(x,y??height(x,z)+raised,z,turn*DEG).scale(new T.Vector3(wide,tall,wide)),at=(a:number,b:number,c:number)=>new T.Vector3(a,c,-b).applyMatrix4(m)
    for(const [a,b,c,color,intensity,distance] of lights){
      const light=new T.PointLight(color,intensity,distance,1.8)
      light.position.copy(at(a,b,c));buildingLights.push(light)
    }
    for(const [a,b,c] of smoking){const p=at(a,b,c);flues.push([p.x,p.y,p.z])}
    return m
  }),name==='fell-hotel'||name==='fell-gate'||name==='fell-terrace'?6000:2500)
  const smoke=addSmoke(scene,flues)

  // Lengths of board shear with the slope, so that their posts stay upright.
  stand('fell-fence',rails.map(({x,z,u,w})=>{const y=height(x,z);return matrix.clone().set(u,0,-w,x,(height(x+u*3,z+w*3)-y)/3,1,0,y,w,0,u,z,0,0,0,1)}),1300)
  const facing=({x,z,u,w}:{x:number,z:number,u:number,w:number})=>turnTo(x,height(x,z),z,Math.atan2(u,w))
  stand('fell-post',[...posts,...guides.map(([x,z])=>({x,z,u:0,w:1})),...stakes].map(facing),600,false)
  stand('fell-cross',crosses.map(facing),900,false)
  stand('fell-powerpole',wires.flatMap(line=>line.map(([x,z],i)=>{const [a,b]=line[Math.max(0,i-1)],[c,d]=line[Math.min(line.length-1,i+1)];return turnTo(x,height(x,z),z,Math.atan2(c-a,d-b))})),2000)
  stand('fell-pylon',lifts.flatMap(line=>line.slice(1,-1).map(([x,z],i)=>{const [a,b]=line[i],[c,d]=line[i+2];return turnTo(x,height(x,z),z,Math.atan2(c-a,d-b))})),4000)
  stand('fell-station',lifts.flatMap(line=>[[line[0],line[1]],[line.at(-1)!,line.at(-2)!]].map(([[x,z],[a,b]])=>turnTo(x,height(x,z),z,Math.atan2(x-a,z-b)))),3000)

  // Ropes and wires are square rods between points, so thin that only the near ones show.
  const rod={at:[] as number[],normal:[] as number[],index:[] as number[]}
  function string(points:T.Vector3[],r:number){
    const first=rod.at.length/3
    points.forEach((p,i)=>{
      const way=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize(),side=new T.Vector3(way.z,0,-way.x).normalize(),over=way.clone().cross(side)
      for(let k=0;k<4;k++){
        const n=side.clone().multiplyScalar([1,0,-1,0][k]).addScaledVector(over,[0,1,0,-1][k])
        rod.at.push(p.x+n.x*r,p.y+n.y*r,p.z+n.z*r);rod.normal.push(n.x,n.y,n.z)
        if(i){const a=first+(i-1)*4+k,b=first+(i-1)*4+(k+1)%4;rod.index.push(a,a+4,b,b,a+4,b+4)}
      }
    })
  }
  // Points along a rope that hangs between supports, each lowest halfway by `slack` of the span.
  const hanging=(tops:T.Vector3[],slack:number)=>tops.flatMap((p,i)=>{
    const q=tops[i+1]
    return q?Array.from({length:8},(_,k)=>{const t=k/8;return p.clone().lerp(q,t).add(new T.Vector3(0,-4*t*(1-t)*slack*p.distanceTo(q),0))}):[p]
  })
  const offset=(line:Point[],o:number,y:number)=>line.map(([x,z],i)=>{
    const [a,b]=line[Math.max(0,i-1)],[c,d]=line[Math.min(line.length-1,i+1)],l=Math.hypot(c-a,d-b)
    return new T.Vector3(x-(d-b)/l*o,height(x,z)+y,z+(c-a)/l*o)
  })
  for(const line of wires)for(const o of [-.8,0,.8])string(hanging(offset(line,o,8.35),.015),.012)
  for(const line of corral){
    const feet=[...along(line,5)].map(({x,z})=>new T.Vector3(x,height(x,z),z))
    for(const y of [.8,1.25,1.7,2.05])string(feet.map(p=>p.clone().setY(p.y+y)),.01)
  }
  const loops=lifts.map(line=>{
    const loop=[...hanging(offset(line,1.5,LIFT),.012),...hanging(offset(line,-1.5,LIFT),.012).reverse()]
    loop.push(loop[0].clone());string(loop,.02)
    const lengths=[0];for(let i=1;i<loop.length;i++)lengths.push(lengths[i-1]+loop[i].distanceTo(loop[i-1]))
    const [ax,az]=line[0],[bx,bz]=line.at(-1)!,yaw=Math.atan2(bx-ax,bz-az),count=Math.floor(lengths.at(-1)!/17)
    const bars=models['fell-tbar'].map(({geometry,material})=>{
      const mesh=new T.InstancedMesh(geometry,material,count)
      for(let i=0;i<count;i++)mesh.setMatrixAt(i,matrix.makeRotationY(yaw))
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.boundingSphere=new T.Box3().setFromPoints(loop).getBoundingSphere(new T.Sphere());mesh.boundingSphere.radius+=6
      mesh.matrixAutoUpdate=false;group.add(mesh)
      return mesh
    })
    return {line,loop,lengths,count,bars}
  })
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(rod.at,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(rod.normal,3));geometry.setIndex(rod.index)
  const ropes=new T.Mesh(geometry,new T.MeshStandardMaterial({color:0x15171a,roughness:.7}))
  ropes.matrixAutoUpdate=false;group.add(ropes)

  // The signs' boards: one row of the picture each, seen from both sides, with a point at the end they show the way to.
  const words=guides.flatMap(([,,boards])=>boards.map(([text])=>text)),ROW=64,WIDE=1024,TALL=.17
  const measure=document.createElement('canvas').getContext('2d')!;measure.font='600 38px Barlow, sans-serif'
  const long=words.map(text=>measure.measureText(text).width+36)
  const map=paint(WIDE,ROW*words.length,c=>{
    c.fillStyle='#4a2f1d';c.fillRect(0,0,WIDE,ROW*words.length)
    c.fillStyle='#f1e8d2';c.font='600 38px Barlow, sans-serif';c.textBaseline='middle'
    words.forEach((text,i)=>c.fillText(text,18,(i+.53)*ROW))
  })
  const board={at:[] as number[],normal:[] as number[],uv:[] as number[],index:[] as number[]}
  let row=0
  for(const [x,z,boards] of guides)boards.forEach(([,[tx,tz]],i)=>{
    const l=Math.hypot(tx-x,tz-z),u=(tx-x)/l,w=(tz-z)/l,size=long[row]/ROW*TALL,y=height(x,z)+2.02-i*(TALL+.03)
    for(const side of [1,-1]){
      // Seen from its own side a board points right or left, and its words read from the left in both.
      const first=board.at.length/3
      for(const [a,b] of [[0,0],[size,0],[size+.09,.5],[size,1],[0,1]]){
        board.at.push(x+u*(a-.12)-w*side*.062,y+b*TALL,z+w*(a-.12)+u*side*.062);board.normal.push(-w*side,0,u*side)
        board.uv.push((side>0?a/size:1-a/size)*long[row]/WIDE,1-(row+1-b*.98-.01)/words.length)
      }
      for(const [a,b,c] of [[0,1,2],[0,2,3],[0,3,4]])board.index.push(first+a,first+(side>0?b:c),first+(side>0?c:b))
    }
    row++
  })
  const signs=new T.BufferGeometry()
  signs.setAttribute('position',new T.Float32BufferAttribute(board.at,3));signs.setAttribute('normal',new T.Float32BufferAttribute(board.normal,3));signs.setAttribute('uv',new T.Float32BufferAttribute(board.uv,2));signs.setIndex(board.index)
  const plates=new T.Mesh(signs,new T.MeshStandardMaterial({map,roughness:.85}))
  plates.matrixAutoUpdate=false;group.add(plates)

  let run=0
  return (dt:number,eye:T.Vector3)=>{
    for(const {mesh,x,z,r,reach} of far)mesh.visible=Math.hypot(eye.x-x,eye.z-z)-r<reach
    if(smoke)smoke.visible=eye.x>4000&&eye.z>17000
    run+=dt*2.4
    for(const {line,loop,lengths,count,bars} of loops){
      const [ax,az]=line[0],[bx,bz]=line.at(-1)!,dx=bx-ax,dz=bz-az,t=T.MathUtils.clamp(((eye.x-ax)*dx+(eye.z-az)*dz)/(dx*dx+dz*dz),0,1)
      const near=Math.hypot(eye.x-ax-dx*t,eye.z-az-dz*t)<900
      for(const mesh of bars)mesh.visible=near
      if(!near)continue
      const total=lengths.at(-1)!,gap=total/count,start=run%gap
      for(let i=0,k=1;i<count;i++){
        const s=start+i*gap
        while(lengths[k]<s)k++
        const p=loop[k-1],q=loop[k],f=(s-lengths[k-1])/(lengths[k]-lengths[k-1])
        for(const {instanceMatrix:{array}} of bars){array[i*16+12]=p.x+(q.x-p.x)*f;array[i*16+13]=p.y+(q.y-p.y)*f;array[i*16+14]=p.z+(q.z-p.z)*f}
      }
      for(const mesh of bars)mesh.instanceMatrix.needsUpdate=true
    }
  }
}
