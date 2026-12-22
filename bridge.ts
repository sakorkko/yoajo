import * as T from 'three/webgpu'
import {altitude} from './elevation.js'
import {crossingDecks,crossingHeight} from './crossings.js'
import {railwayDecks} from './railway.js'
import type {Deck,Hit} from './collide.js'
import {paint} from './stage.js'
import town from './town.js'
import {waterMaterial} from './water.js'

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
const siltatie:Deck={
  x:x0,z:z0,ux,uz,from:start,to:end,left:-5.88,right:4.35,rails:[-5.87,-3.99,3.99],top:deck,depth:1.96,
  piers:Array.from({length:22},(_,i)=>({s:Math.floor(i/2)*span/10,o:i%2?2.7:-2.7,along:1.68,across:2.1})),
}
const decks=[siltatie,...crossingDecks,...railwayDecks]
// From this far below a deck one still climbs onto it; from further down one passes beneath.
const climb=({step=1.5}:Deck)=>step
const local=(d:Deck,x:number,z:number)=>[(x-d.x)*d.ux+(z-d.z)*d.uz,(z-d.z)*d.ux-(x-d.x)*d.uz]

/** The surface of the bridge deck at a point, for whoever is at height `y` or, without it, for the ground's own traffic. */
export function deckHeight(x:number,z:number,y?:number){
  for(const d of decks){
    const [s,o]=local(d,x,z)
    if(s<d.from||s>d.to||o<d.left||o>d.right)continue
    const top=d.top(s)
    if(y===undefined?!d.aloft:y>top-climb(d))return top+(d===siltatie&&o<-3.8?.16:0)
  }
}
export function bridgeHeight(x:number,z:number,y?:number){
  return deckHeight(x,z,y)??crossingHeight(x,z,y)
}

/** What a disc meets of a bridge: its railings up on the deck, or its piers and too low a deck beneath it. */
export function deckHit(x:number,z:number,r:number,y?:number,height=1.9):Hit|undefined{
  for(const d of decks){
    const [s,o]=local(d,x,z)
    if(s<d.from-r||s>d.to+r||o<d.left-r||o>d.right+r)continue
    const top=d.top(T.MathUtils.clamp(s,d.from,d.to))
    const meet=(ds:number,off:number,reach:number,wall:boolean):Hit|undefined=>{
      const l=Math.hypot(ds,off)
      if(l<reach)return {nx:l?(ds*d.ux-off*d.uz)/l:-d.uz,nz:l?(ds*d.uz+off*d.ux)/l:d.ux,depth:reach-l,wall}
    }
    if(y===undefined?!d.aloft:y>top-climb(d)){
      if(y===undefined||y<=top+2.5)for(const rail of d.rails){
        const hit=meet(s-T.MathUtils.clamp(s,d.from,d.to),o-rail,r+.16,false)
        if(hit)return hit
      }
    }else if(y!==undefined){
      if(y+height>top-d.depth)return {nx:0,nz:0,depth:0}
      for(const p of d.piers){
        const a=s-p.s,b=o-p.o
        const hit=meet(a-T.MathUtils.clamp(a,-p.along/2,p.along/2),b-T.MathUtils.clamp(b,-p.across/2,p.across/2),r,true)
        if(hit)return hit
      }
    }
  }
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
  for(const {s,o,along,across} of siltatie.piers)box(s,o,-7,along,9.6,across,concrete)
  for(let i=0;i<=10;i++){
    const s=i*span/10
    box(s,-.68,-2.14,1.9,.61,9.7,concrete)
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
