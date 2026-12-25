import * as T from 'three/webgpu'
import {attribute,cameraPosition,float,instancedBufferAttribute,max,mx_noise_float,positionLocal,positionWorld,smoothstep,uv,vec3,vec4} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {contact,type Solid} from '../map/collide.js'
import {altitude} from '../map/elevation.js'
import {drop} from '../map/levels.js'
import {frost,only,snow,upturned} from '../weather/season.js'
import {cover} from '../map/surfaces.js'

// The churchyard round the big church. Its outline, walks, row direction and the war graves' rows are read off the NLS
// orthophoto, and the kinds of stone off photographs taken from the road. Which stone stands where is made up, and none
// carries an inscription.
type Kind='slab'|'tall'|'pillar'|'cross'|'block'
export type Grave={kind:Kind,x:number,z:number,angle:number,width:number,height:number,color:number,lantern:boolean}

const outline=[[779,66.5],[835,56.5],[841,56],[900,70],[903,88],[899,106],[851,179],[822,226],[768,221.5],[731,221.5],[729.5,186],[721.5,163],[712.5,146],[708,134.5],[766,134.5],[768,108],[772,84]]
// Trodden walks between the rows, besides the footways of town.json.
export const walks=[
  [[768.8,107.3],[780,105],[793.5,103.8],[804,104.3]],[[811.5,111.8],[807.8,132],[801.8,150],[796.5,165.8],[790.5,188.3]],
  [[856.5,105],[853.5,120],[853.5,144],[855,162]],[[775.5,138],[770.3,157.5]],[[821,135],[819.5,171]],[[771.8,192],[767.7,214.5],[766.2,225]],
  [[738.8,143],[740.9,150]], // from the tower's door
]
/** The war graves: flat blocks set close in six rows north of the big church. */
export const warRows=[
  [753.5,82.3,752,91],[757.2,82.5,755.7,91.5],[760.1,83.5,756.4,105.7],[763.5,84,759.9,106.2],[750.9,96,749.6,104.7],[754.6,96.5,753.2,105.4],
]
const inside=(x:number,z:number)=>outline.reduce((odd,[a,b],i)=>{
  const [c,d]=outline.at(i-1)!
  return b>z!==d>z&&x<a+(z-b)*(c-a)/(d-b)?!odd:odd
},false)
const ground=(x:number,z:number)=>altitude(x,z)-drop.land
const around=(x:number,z:number,r:number)=>[[0,0],[r,0],[-r,0],[0,r],[0,-r],[r*.7,r*.7],[-r*.7,r*.7],[r*.7,-r*.7],[-r*.7,-r*.7]].map(([u,v])=>[x+u,z+v] as const)
const onWalk=(x:number,z:number)=>walks.some(line=>line.slice(1).some(([c,d],i)=>{
  const [a,b]=line[i],dx=c-a,dz=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)))
  return Math.hypot(x-a-t*dx,z-b-t*dz)<1.5
}))
/** Level lawn with nothing solid within a metre and no road or wall within 1.4. */
const free=(x:number,z:number)=>inside(x,z)&&!onWalk(x,z)&&!contact(x,z,1)&&around(x,z,1.4).every(([a,b])=>cover(a,b)==='grass'||cover(a,b)==='snow')
  &&around(x,z,1).every(([a,b])=>Math.abs(ground(a,b)-ground(x,z))<.22)

const greys=[0x34353a,0x4a4a4c,0x5f5d59,0x77736b,0x8b877d,0x5b423b]
const lean=.2688 // the rows' turn from north to south, the same as the walks'
const row={x:-Math.sin(lean),z:Math.cos(lean)}

export function placeGraves(){
  let seed=1864
  const random=()=>(seed=seed*48271%2147483647)/2147483647
  const graves:Grave[]=[]
  // Rows lie 3 m apart. The oldest stones stand by the river and the churches, the low slabs of today to the east.
  for(let across=-45;across<190;across+=3)for(let along=-60;along<190;along+=1.6+random()*1.1){
    const x=750+across*row.z+along*row.x+random()*.3,z=60-across*row.x+along*row.z
    const old=x<782?1:x<815?.5:.15,pick=random(),kind=pick<.07*old?'pillar':pick<.09*old?'cross':pick<.12+.36*old?'tall':'slab'
    const turn=random()*.08-.04,width=.8+random()*(kind==='slab'?.65:.35),height=.82+random()*.36,color=greys[Math.floor(random()*greys.length)],lantern=random()<.07
    // The south end by Siltatie is the sparsest.
    if(random()<(z>195?.45:.18)||!free(x,z))continue
    graves.push({kind,x,z,angle:Math.PI/2+lean+turn+(across/3&1?Math.PI:0),width,height,color,lantern})
  }
  for(const [a,b,c,d] of warRows){
    const n=Math.round(Math.hypot(c-a,d-b)/.75)
    for(let i=0;i<=n;i++)graves.push({kind:'block',x:a+(c-a)*i/n,z:b+(d-b)*i/n,angle:Math.atan2(d-b,c-a),width:1,height:1,color:0x8d8a82,lantern:i%6===2})
  }
  // The memorial stone on the lawn between the churchyard and Siltatie.
  graves.push({kind:'tall',x:791.5,z:239.6,angle:.3,width:1.5,height:1.65,color:0x77695a,lantern:false})
  return graves
}
const sizes={slab:[1.02,.34,.69],tall:[.76,.34,1.21],pillar:[.5,.5,1.66],cross:[.5,.4,1.3]}
/** What a car hits: each stone, and each row of war graves as one low kerb. */
export const graveSolids=(graves:Grave[]):Solid[]=>[
  ...graves.flatMap(({kind,x,z,angle,width,height}):Solid[]=>kind==='block'?[]:[[x,z,sizes[kind][0]*width,sizes[kind][1],sizes[kind][2]*height,angle]]),
  ...warRows.map(([a,b,c,d]):Solid=>[(a+c)/2,(b+d)/2,Math.hypot(c-a,d-b)+.6,.46,.25,Math.atan2(d-b,c-a)]),
]

// A part of a stone. `cap` marks the snow lying on it and how far that sinks into the stone in summer, and `glow` a candle's light.
function part(geometry:T.BufferGeometry,cap=0,glow=0){
  const flat=geometry.index?geometry.toNonIndexed():geometry,n=flat.attributes.position.count
  flat.deleteAttribute('uv')
  flat.setAttribute('cap',new T.BufferAttribute(new Float32Array(n).fill(cap),1))
  flat.setAttribute('glow',new T.BufferAttribute(new Float32Array(n).fill(glow),1))
  return flat
}
const box=(w:number,h:number,d:number,y:number,cap=0,glow=0,x=0)=>part(new T.BoxGeometry(w,h,d).translate(x,y+h/2,0),cap,glow)
// An upright slab under a curved or gabled top, which its snow follows.
function slab(w:number,d:number,from:number,top:number[][]){
  const prism=(points:number[][],depth:number)=>new T.ExtrudeGeometry(new T.Shape(points.map(([x,y])=>new T.Vector2(x*w/2,y))),{depth,bevelEnabled:false}).translate(0,0,-depth/2)
  return [
    part(prism([[-1,from],[1,from],...top],d)),
    part(prism([...top.map(([x,y])=>[x*.97,y-.03]),...top.map(([x,y])=>[x*.93,y+.07]).reverse()],d*.94),1),
  ]
}
const shapes:Record<Kind|'lantern',()=>T.BufferGeometry[]>={
  slab:()=>[box(1.02,.42,.34,-.3),...slab(.9,.17,.1,[[1,.6],[.6,.66],[0,.69],[-.6,.66],[-1,.6]])],
  tall:()=>[box(.76,.5,.34,-.3),...slab(.6,.16,.18,[[1,1],[.75,1.1],[.4,1.18],[0,1.21],[-.4,1.18],[-.75,1.1],[-1,1]])],
  pillar:()=>[box(.5,.75,.5,-.3),box(.42,.1,.42,.45),part(new T.CylinderGeometry(.17,.24,1.05,4,1).rotateY(Math.PI/4).translate(0,1.07,0)),box(.23,.09,.23,1.57,1)],
  cross:()=>[box(.5,.55,.4,-.3),box(.13,1.05,.12,.22),box(.6,.13,.12,.82),box(.11,.07,.11,1.25,1),box(.22,.06,.11,.93,1,0,.18),box(.22,.06,.11,.93,1,0,-.18)],
  block:()=>[box(.6,.47,.44,-.3),box(.56,.09,.4,.16,1)],
  lantern:()=>[box(.13,.34,.13,-.3),box(.1,.13,.1,.04,0,1),box(.13,.03,.13,.17),box(.11,.03,.11,.19,.3)],
}

/** One draw call for each kind of stone, and one each for the lanterns, their halos and the summer flowers. */
export function addGraves(scene:T.Scene,graves:Grave[]){
  const stone=new T.MeshStandardNodeMaterial({roughness:.75})
  const cap=attribute<'float'>('cap','float')
  stone.positionNode=positionLocal.sub(vec3(0,cap.mul(snow.oneMinus()).mul(.13),0))
  stone.colorNode=vec3(mx_noise_float(positionWorld.mul(28)).mul(.22).add(1))
  frost(stone,max(upturned,cap))
  const candle=stone.clone()
  candle.emissiveNode=vec3(1,.42,.1).mul(attribute<'float'>('glow','float')).mul(2.6)
  frost(candle,max(upturned,cap))
  const dummy=new T.Object3D(),tint=new T.Color()
  const instances=(geometry:T.BufferGeometry,material:T.Material,list:Grave[],place:(g:Grave)=>void)=>{
    const mesh=new T.InstancedMesh(geometry,material,list.length)
    list.forEach((g,i)=>{
      dummy.scale.set(1,1,1);dummy.rotation.set(0,-g.angle,0)
      place(g);dummy.updateMatrix()
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,tint.setHex(g.color))
    })
    mesh.computeBoundingSphere()
    mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
    scene.add(mesh)
    return mesh
  }
  // In front of the stone, `out` metres from its middle.
  const before=({x,z,angle}:Grave,out:number,side=0)=>{
    const a=x-Math.sin(angle)*out+Math.cos(angle)*side,b=z+Math.cos(angle)*out+Math.sin(angle)*side
    dummy.position.set(a,ground(a,b),b)
  }
  for(const kind of ['slab','tall','pillar','cross','block'] as const)instances(mergeGeometries(shapes[kind]()),stone,graves.filter(g=>g.kind===kind),g=>{
    before(g,0);dummy.scale.set(kind==='cross'?1:g.width,g.height,1)
  })
  const lit=graves.filter(g=>g.lantern),halos=new Float32Array(lit.length*3)
  let n=0
  instances(mergeGeometries(shapes.lantern()),candle,lit.map(g=>({...g,color:0x3a3634})),g=>{
    before(g,.36,.2)
    halos.set([dummy.position.x,dummy.position.y+.12,dummy.position.z],3*n++)
  })
  const halo=new T.SpriteNodeMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  // Drawn half a metre towards the camera, so that the ground does not cut it.
  const at=instancedBufferAttribute<'vec3'>(new T.InstancedBufferAttribute(halos,3))
  halo.positionNode=at.add(cameraPosition.sub(at).normalize().mul(.5))
  halo.scaleNode=float(1.2)
  halo.colorNode=vec4(1,.5,.16,smoothstep(.5,0,uv().sub(.5).length()).pow(2.4).mul(.55))
  const sprite=new T.Sprite(halo)
  sprite.count=lit.length;sprite.frustumCulled=false
  scene.add(sprite)
  // Red begonias are planted along the war graves and by some of the others.
  const bloom=new T.IcosahedronGeometry(.075),leaf=new T.Color(0x24401c),red=new T.Color(0xc02018)
  const flowers=mergeGeometries(Array.from({length:12},(_,i)=>{
    const g=(i%3?bloom.clone():new T.IcosahedronGeometry(.13).scale(1.2,.7,.8)).translate((i/11-.5)*.62,i%3?.12:.03,(i%2-.5)*.13)
    const color=i%3?red:leaf
    return g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).map((_,k)=>color.toArray()[k%3]),3))
  }))
  const petals=instances(flowers,new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.8}),
    graves.filter((g,i)=>g.kind==='block'||g.z<232&&i%6===0).map(g=>({...g,color:0xffffff})),g=>before(g,g.kind==='block'?-.55:.36,g.lantern?-.15:0))
  petals.castShadow=false
  only(petals,false,.3)
}
