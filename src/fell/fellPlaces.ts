import * as T from 'three/webgpu'
import {positionLocal,positionWorld,sin,smoothstep,time,vec3} from 'three/tsl'
import {contact,type Solid} from '../map/collide.js'
import data from './fellPlaces.json' with {type:'json'}
import {buildingLights} from '../render/lights.js'
import type {load} from '../render/models.js'
import {addSmoke} from '../town/nightlife.js'
import {paint} from '../render/stage.js'

// What people have built on Stabben. The farms of Leirdalen stand where OpenStreetMap has their houses, whose looks are made up. The
// rest is made for the game: the camp at the foot of the first line, a hut on the way up, the trail with its marks, kickers and cairns.
// fellPlaces.json holds the lines: `trail`, from the valley's road to the camp and on to the top, `gaps`, the ways through the woods, each
// point with half its width, and `houses`. Nothing here loads before one goes there but the plain data, which needs no scene.

type Point=[x:number,z:number]
type Height=(x:number,z:number)=>number
/** The trail that a machine packs: how wide, and along which line. Its snow is thin and hard. */
export const fellTracks=(data.trail as Point[][]).map((line):[width:number,line:Point[]]=>[5,line])
/** The outlines of groomed pistes, of which there are none here. */
export const fellPistes:Point[][]=[]
/** Yards trodden and shovelled by the houses: the middle, how far, and how much snow is left, in metres. */
export const fellYardsTrodden:[x:number,z:number,r:number,left:number][]=[[7082,20875,16,.15],[5553,20418,8,.2],[8971.9,19843.2,9,.2],[9344.4,18131.1,13,.2],[9470,19385,14,.2],[9376,18510,18,.2]]
/**
 * Snow to play on, which is made up: a `kicker` rises along `angle` (from +x towards +z) over `long` metres to a lip `high` above
 * the snow at (x, z), `wide` across, and drops off behind it; a `bowl` is a round hollow `high` deep and `wide` across, with a rim of a quarter of that.
 */
export const fellPlay:{kind:'kicker'|'bowl',x:number,z:number,angle:number,long:number,wide:number,high:number}[]=[
  {kind:'kicker',x:5891,z:19535,angle:5.65,long:15,wide:10,high:2.4},
  {kind:'kicker',x:6788,z:19326,angle:5.86,long:17,wide:11,high:2.8},
  {kind:'kicker',x:5400,z:20325,angle:3.26,long:12,wide:9,high:1.9},
  {kind:'kicker',x:5766,z:22261,angle:2.12,long:11,wide:8,high:1.6},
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
/** What one hits of a farm's house, and the light from its windows. */
const farms:Record<string,Pick<Place,'model'|'boxes'|'lights'|'flues'>>={
  house:{model:'fell-house',boxes:[[0,0,0,12,8,3.4,6.1]],lights:[[-2,-5.2,1.8,WARM,9,11]],flues:[[1.95,0,7.4]]},
  barn:{model:'fell-barn',boxes:[[0,0,0,14,10,4,7.2]]},
  shed:{model:'fell-shed',boxes:[[0,0,0,6,4,2.4,3.5]]},
}
const places:Place[]=[
  {model:'fell-kota',x:7078,z:20879,up:.8,turn:150,boxes:[[0,0,0,7,7,2.1,4.7]],lights:[[0,-5,1.6,WARM,9,9]],flues:[[0,0,5.6]]},
  {model:'fell-laavu',x:7092,z:20878,up:.3,turn:190,boxes:[[0,1.5,0,5,.3,1.5],[-2.2,0,0,.3,3,2.2],[2.2,0,0,.3,3,2.2],[0,-3.6,0,1.6,1.6,.45]],lights:[[0,-3.6,1,0xff7a2a,14,11]]},
  {model:'fell-woodshed',x:7067,z:20884,up:.6,turn:165,boxes:[[0,0,0,7.4,4.9,2.7]]},
  {model:'fell-loghut',x:5550,z:20420,up:.35,turn:-65,boxes:[[2.3,3.15,90,6.3,4.6,2.4,3.6]],lights:[[5.4,3,1.6,WARM,7,8]],flues:[[3,3.95,4.2]]},
  // Where the first line ends, and the top.
  ...([[6711,19764],[6178,19793]] as const).map(([x,z]):Place=>({model:'fell-cairn',x,z,up:0,boxes:[[0,0,0,1.7,1.7,1.6]]})),
  ...(data.houses as [string,number,number,number,number][]).map(([kind,x,z,turn,size]):Place=>({...farms[kind],x,z,turn,up:.35,size:[size,Math.sqrt(size)]})),
]

// A board points towards the place after its words, and its distance is measured along the trail.
const guides:[x:number,z:number,boards:[string,Point][]][]=[
  [7071,20863,[['Indre Stabben 5,1 km',[6994,20866]],['Leirdalen 2,6 km',[7112,20859]]]],
  [5561,20430,[['Indre Stabben 2,3 km',[5700,20200]],['Leirdalen 5,4 km',[5650,20600]]]],
  [6716,19758,[['Indre Stabben 0,5 km',[6184,19800]]]],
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
// The squares of 2 m in the gaps through the woods.
const cell=(x:number,z:number)=>Math.floor(x/2)*16384+Math.floor(z/2),gaps=new Set<number>()
for(const line of data.gaps as [x:number,z:number,half:number][][])for(let n=1;n<line.length;n++){
  const [[x,z,r],[u,w,q]]=[line[n-1],line[n]],steps=Math.ceil(Math.hypot(u-x,w-z)/2)
  for(let i=0;i<steps;i++){
    const t=i/steps,a=x+(u-x)*t,b=z+(w-z)*t,half=r+(q-r)*t
    for(let dx=-half-1;dx<=half+1;dx+=2)for(let dz=-half-1;dz<=half+1;dz+=2)if(Math.hypot(dx,dz)<=half+1)gaps.add(cell(a+dx,b+dz))
  }
}
// The red crosses beside the trail but for the lines' run-ups, and on both sides of where the first line ends.
const crosses:{x:number,z:number,u:number,w:number}[]=[{x:6741,z:19776,u:-.28,w:-.96},{x:6723,z:19786,u:-.28,w:-.96}]
for(const [width,line] of fellTracks)for(const p of along(line,55,40)){
  const x=p.x-p.w*(width/2+.8),z=p.z+p.u*(width/2+.8)
  if(!gaps.has(cell(x,z)))crosses.push({x,z,u:p.u,w:p.w})
}

/** Says of a place whether nature has it to itself, given how far it is from the packed and the ploughed ground: no building, trail, jump or gap in the woods is in its way. Ask once the solids stand. */
export const fellFree=(packed:Height,road:Height)=>(x:number,z:number)=>packed(x,z)>1.5&&road(x,z)>1.5&&!gaps.has(cell(x,z))&&!contact(x,z,1.3)
  &&!fellPlay.some(p=>Math.hypot(p.x-x,p.z-z)<p.long+p.wide/2)
/** All that a sled would hit, given the ground's height: roofs in strips that rise to the ridge, so that one can land on them. */
export function fellSolids(height:Height):Solid[]{
  const solids:Solid[]=[]
  for(const {x,z,turn=0,y,up=0,size:[broad,tall]=[1,1],boxes=[]} of places){
    const floor=y??height(x,z)+up,c=Math.cos(turn*DEG),s=Math.sin(turn*DEG)
    for(const box of boxes){
      const [a,b,t,long,wide,eaves,ridge=eaves]=box.map((v=0,i)=>v*(i===2?1:i<5?broad:tall))
      const strips=ridge>eaves?6:1,angle=-(turn+t)*DEG,cos=Math.cos(angle),sin=Math.sin(angle),depth=wide/strips
      for(let i=0;i<strips;i++){
        const o=(i+.5)*depth-wide/2,u=x+a*c-b*s-o*sin,w=z-a*s-b*c+o*cos
        // collide.ts measures from the highest corner.
        const pole=long===wide&&long<=.5,foot=pole?height(u,w):Math.max(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([j,k])=>height(u+(j*long*cos-k*depth*sin)/2,w+(j*long*sin+k*depth*cos)/2)))
        solids.push([u,w,long,depth,Math.max(.1,floor+eaves+(ridge-eaves)*(1-Math.abs(o)/wide*2)-foot),angle])
      }
    }
  }
  for(const {x,z} of crosses)solids.push([x,z,.1,.1,2.2])
  for(const [x,z] of guides)solids.push([x,z,.12,.12,2.2])
  return solids
}

export const fellModels=['fell-kota','fell-woodshed','fell-loghut','fell-laavu','fell-house','fell-barn','fell-shed','fell-cairn','fell-post','fell-cross'] as const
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

/** Draws it all, on the ground's `height` and under its `snow`. Call what it returns every frame that the fell is drawn: it hides what is too far off to see. */
export function addFellPlaces(scene:T.Object3D,models:Models,height:Height,snow:Height){
  const group=new T.Group(),far:{mesh:T.Object3D,x:number,z:number,r:number,reach:number}[]=[]
  group.name='Stabben, built';scene.add(group)
  const up=new T.Vector3(0,1,0),turnTo=(x:number,y:number,z:number,yaw:number)=>new T.Matrix4().makeRotationAxis(up,yaw).setPosition(x,y,z)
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
  }),2500)
  const smoke=addSmoke(scene,flues)

  // Poles stand as high over deep snow as over thin.
  const facing=({x,z,u,w}:{x:number,z:number,u:number,w:number})=>turnTo(x,height(x,z)+Math.max(0,snow(x,z)-.4),z,Math.atan2(u,w))
  stand('fell-post',[...guides.map(([x,z])=>({x,z,u:0,w:1})),...stakes].map(facing),600,false)
  stand('fell-cross',crosses.map(facing),900,false)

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
    const l=Math.hypot(tx-x,tz-z),u=(tx-x)/l,w=(tz-z)/l,size=long[row]/ROW*TALL,y=height(x,z)+Math.max(0,snow(x,z)-.4)+2.02-i*(TALL+.03)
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

  return (_dt:number,eye:T.Vector3)=>{
    for(const {mesh,x,z,r,reach} of far)mesh.visible=Math.hypot(eye.x-x,eye.z-z)-r<reach
    if(smoke)smoke.visible=eye.x>4000&&eye.z>17000
  }
}
