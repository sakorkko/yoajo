import * as T from 'three/webgpu'
import {cameraPosition,clamp,color,cos,dot,floor,fwidth,length,max,mix,mx_noise_float,normalize,positionWorld,pow,sin,smoothstep,time,vec2,vec3} from 'three/tsl'
import {snow,white} from './season.js'
import {altitude} from './elevation.js'
import {crossingHeight} from './crossings.js'
import {paint} from './stage.js'
import town from './town.js'
import {ICE_LEVEL} from './pier.js'

// OSM 207839484 runs west to east. Positive lateral offsets face downstream.
const [[x0,z0],[x1,z1]]=town.bridge
const span=Math.hypot(x1-x0,z1-z0)
// Lamps stand outside the north railing, 29 m apart.
const bays=Math.round(span/29)
const ux=(x1-x0)/span,uz=(z1-z0)/span
const start=-28,end=span+28
function at(s:number,o:number,y:number){
  return new T.Vector3(x0+ux*s-uz*o,y,z0+uz*s+ux*o)
}
function bank(s:number){
  const p=at(s,0,0)
  return altitude(p.x,p.z)-.686
}
const west=bank(start),east=bank(end)
function deck(s:number){
  const t=(s-start)/(end-start)
  return west+(east-west)*t+1.8*Math.sin(Math.PI*t)+1.2*T.MathUtils.smoothstep(Math.min(s-start,(end-s)*1.5),0,21)
}
export const rails=[-3.99,3.99].map(o=>[start,end].map(s=>{
  const {x,z}=at(s,o,0)
  return [x,z]
}))

// Pier footprints, which stand in the ice when the river freezes.
export const piers=Array.from({length:22},(_,i)=>[[-.84,-1.05],[.84,-1.05],[.84,1.05],[-.84,1.05]].map(([a,b])=>{
  const {x,z}=at(Math.floor(i/2)*span/10+a,(i%2?2.7:-2.7)+b,0)
  return [x,z]
}))

export function bridgeHeight(x:number,z:number,y?:number){
  const s=(x-x0)*ux+(z-z0)*uz,o=(z-z0)*ux-(x-x0)*uz
  if(s>=start&&s<=end&&o>=-5.8&&o<=4.5&&(y===undefined||y>ICE_LEVEL))return deck(s)+(o<-3.8?.16:0)
  return crossingHeight(x,z,y)
}

export function waterMaterial(ox:number,oz:number,dirX:number,dirZ:number,lengthSpan:number,lampBays:number,calm=false){
  const p=positionWorld.xz
  const wave=sin(p.x.mul(1.7).add(p.y.mul(5.3)).add(time.mul(1.6)).add(sin(p.y.add(p.x.mul(.72)))))
    .add(sin(p.y.mul(7.4).sub(p.x.mul(1.5)).add(time).add(cos(p.x.mul(.9).sub(p.y)))))
  const glint=pow(max(0,wave.mul(.5)),5).mul(smoothstep(.15,1.2,length(fwidth(p))).oneMinus()).mul(calm?.25:1)
  const silver=pow(max(0,dot(normalize(cameraPosition.xz.sub(p)),vec2(.8,.6))),12)
  const local=p.sub(vec2(ox,oz))
  const along=dot(local,vec2(dirX,dirZ)),across=dot(local,vec2(-dirZ,dirX))
  const lamp=clamp(floor(along.div(lengthSpan/lampBays).add(.5)),0,lampBays).mul(lengthSpan/lampBays)
  const delta=vec2(along.sub(lamp).add(wave),across.add(3.5))
  const lamps=vec3(.82,.43,.13).div(dot(delta,delta).mul(.014).add(1))
  const open=vec3(.11,.23,.38).mul(glint.add(.1)).mul(silver.add(.32)).add(lamps.mul(glint.add(.08))).add(color(calm?0x11283c:0x183853))
  // Frozen, it is lit ice under blown snow, bared in darker swept patches that catch the bridge lamps.
  const swept=smoothstep(.15,.4,mx_noise_float(p.mul(.04)).add(mx_noise_float(p.mul(.31)).mul(.3)))
  const water=new T.MeshStandardNodeMaterial()
  water.colorNode=mix(white.mul(mx_noise_float(p.mul(1.3)).mul(.08).add(.9)),vec3(.07,.1,.14),swept).mul(snow)
  water.roughnessNode=mix(1,mix(.8,.15,swept),snow)
  water.emissiveNode=mix(open,lamps.mul(swept).mul(.07),snow)
  return water
}

export function addBridge(scene:T.Scene,lamps:T.Vector3[],asphalt:T.Material){
  const shoreline=new T.Shape(town.river.map(([x,z])=>new T.Vector2(x,-z)))
  const river=new T.Mesh(new T.ShapeGeometry(shoreline),waterMaterial(x0,z0,ux,uz,span,bays))
  river.rotation.x=-Math.PI/2
  river.position.y=27.04
  river.receiveShadow=true
  scene.add(river)

  const angle=-Math.atan2(uz,ux)
  const batches=new Map<number,T.Matrix4[]>(),obj=new T.Object3D()
  const concrete=0x9ea5ae,metal=0xa8b5c3,blue=0x39536a,white=0xe9ebe8
  function box(s:number,o:number,h:number,w:number,d:number,b:number,color:number,slope=0){
    obj.position.copy(at(s,o,deck(s)+h))
    obj.rotation.set(0,angle,slope,'YXZ')
    obj.scale.set(w,d,b);obj.updateMatrix()
    if(!batches.has(color))batches.set(color,[])
    batches.get(color)!.push(obj.matrix.clone())
  }
  const pos:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[]
  function band(a:number,b:number,l:number,r:number,h:number,tint:number){
    const i=pos.length/3
    for(const s of [a,b])for(const offset of [l,r]){
      pos.push(...at(s,offset,deck(s)+h).toArray())
      uv.push(s/7.4,offset/7.4+.5)
      colors.push(tint,tint,tint)
    }
    indices.push(i,i+1,i+2,i+1,i+3,i+2)
  }
  const sections=180,step=(end-start)/sections
  for(let i=0;i<sections;i++){
    const a=start+i*step,b=a+step,s=(a+b)/2,slope=Math.atan2(deck(b)-deck(a),step)
    band(a,b,-3.84,4.35,0,1)
    band(a,b,-5.88,-3.84,.16,1.55)
    for(const side of [-1,1]){
      band(a,b,side*3.47,side*3.6,.012,8)
      if(i%3===0)band(a,b,0,.14,.012,7.5)
      box(s,side*3.99,.1,step+.02,.21,.33,concrete,slope)
      box(s,side*3.99,.62,step+.02,.26,.11,white,slope)
      for(const d of [a,s])box(d,side*4.06,.35,.09,.6,.09,white)
      if(i%3===0)box(s,side*3.928,.74,.18,.11,.015,0xffcf67)
      box(s,side*3.1,-1.23,step+.025,1.36,.41,blue,slope)
      box(s,side*3.1,-1.89,step+.025,.14,.84,metal,slope)
    }
    if(i>2&&i<sections-3)box(s,-.79,-.29,step+.02,.55,10.36,concrete,slope)
    // White railings along both outer edges: posts, a top and a bottom rail, and upright bars between them.
    for(const [o,base] of [[-5.87,.16],[4.22,0]]){
      box(s,o,base+1.2,step+.02,.08,.1,white,slope)
      box(s,o,base+.26,step+.02,.05,.06,white,slope)
      for(let k=0;k<16;k++)box(a+k*step/16,o,base+(k%8?.73:.6),k%8?.022:.08,k%8?.92:1.2,k%8?.035:.1,white)
    }
  }
  for(let i=0;i<=10;i++){
    const s=i*span/10
    box(s,-.68,-2.14,1.9,.61,9.7,concrete)
    for(const side of [-1,1])box(s,side*2.7,-7,1.68,9.6,2.1,concrete)
    box(s,-.68,.006,.12,.02,8.92,0x303743)
  }
  for(let i=0;i<=bays;i++){
    const s=i*span/bays
    box(s,-6.1,4.2,.15,9.4,.15,metal)
    box(s,-4.8,8.88,.08,.08,2.6,metal)
    box(s,-3.5,8.86,.3,.13,.74,metal)
    box(s,-3.5,8.78,.24,.05,.62,0xfff1d4)
    lamps.push(at(s,-3.5,deck(s)+8.75))
  }
  for(const [color,matrices] of batches){
    const mat=color===0xffcf67||color===0xfff1d4?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.65})
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,matrices.length)
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.receiveShadow=true;mesh.castShadow=mat instanceof T.MeshStandardMaterial;scene.add(mesh)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices);geo.computeVertexNormals()
  const road=new T.Mesh(geo,asphalt)
  road.receiveShadow=true;scene.add(road)

  const sign=paint(768,192,(c,w,h)=>{
    c.fillStyle='#13529b';c.fillRect(0,0,w,h)
    c.strokeStyle='white';c.lineWidth=7;c.strokeRect(7,7,w-14,h-14)
    c.fillStyle='white';c.font='600 108px Barlow';c.fillText('Kemijoki',198,128)
    for(const y of [65,99,133]){
      c.beginPath();c.moveTo(32,y)
      for(let x=32;x<161;x++)c.lineTo(x,y+7*Math.sin((x-32)*.1))
      c.stroke()
    }
  })
  for(const side of [-1,1]){
    const s=side===1?start-8:end+8
    const panel=new T.Mesh(new T.PlaneGeometry(3.2,.8),new T.MeshBasicMaterial({map:sign}))
    // On the north it stands behind the causeway's path and guard rail.
    panel.position.copy(at(s,side>0?5.62:-8.6,bank(s)+2.5))
    panel.rotation.y=angle-side*Math.PI/2
    const pole=new T.Mesh(new T.CylinderGeometry(.055,.055,2.8,8),new T.MeshStandardMaterial({color:metal}))
    pole.position.copy(panel.position);pole.position.y-=1.4
    scene.add(panel,pole)
  }
}
