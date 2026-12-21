import * as T from 'three/webgpu'
import town from './town.js'
import {houses} from './houses.js'
import {altitude} from './elevation.js'
import {cover,groundHeight,obstacle,onGrass,winterObstacle} from './surfaces.js'
import {contact} from './collide.js'
import {firewoodRack,kickSled,parkedSnowmobile,snowPile,snowShovel,trailer,wheelieBin} from './models.js'
import {only} from './season.js'

type Pt=[number,number]
type Part={geometry:T.BufferGeometry,material:T.Material}
type Batch={parts:Part[],winter:boolean,items:{matrix:T.Matrix4,paint?:number}[]}

const area=(p:Pt[])=>p.reduce((sum,[x,z],i)=>{const [u,v]=p[(i+1)%p.length];return sum+x*v-u*z},0)/2

// Non-pedestrian road centrelines, used to keep parking-corner piles and trailers clear of carriageways.
const carWays:Pt[][]=[town.route as Pt[],...town.roads.filter(([k])=>!['cycleway','footway','path','track'].includes(k)).map(([,,c])=>c)]
function roadDist(x:number,z:number){
  let best=Infinity
  for(const line of carWays)for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1],[u,v]=line[i],dx=u-a,dz=v-b
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
    const d=(x-a-t*dx)**2+(z-b-t*dz)**2
    if(d<best)best=d
  }
  return Math.sqrt(best)
}

function insidePoly(x:number,z:number,poly:Pt[]){
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [xi,zi]=poly[i],[xj,zj]=poly[j]
    if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)hit=!hit
  }
  return hit
}

const sledPaints=[0x8d2424,0x1f3654,0x274734,0x2c3035,0xb88b1e,0xd6dbe0,0x4f2c38]

// Dress residential yards and car park corners with small-town clutter. Static instanced meshes merged per material.
export function addYards(scene:T.Scene){
  let seed=4091
  const rng=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const dummy=new T.Object3D(),tint=new T.Color()
  const batches:Record<'snowmobile'|'trailer'|'sled'|'shovel'|'firewood'|'bin'|'pile',Batch>={
    snowmobile:{parts:parkedSnowmobile,winter:true,items:[]},
    trailer:{parts:trailer,winter:false,items:[]},
    sled:{parts:kickSled,winter:true,items:[]},
    shovel:{parts:snowShovel,winter:true,items:[]},
    firewood:{parts:firewoodRack,winter:false,items:[]},
    bin:{parts:wheelieBin,winter:false,items:[]},
    pile:{parts:snowPile,winter:true,items:[]},
  }
  const taken:[x:number,z:number,r:number][]=[],allYearSolids:[number,number,number,number,number][]=[],winterSolids:[number,number,number,number,number][]=[]
  const free=(x:number,z:number,r:number)=>taken.every(([tx,tz,tr])=>(tx-x)**2+(tz-z)**2>(tr+r)**2)

  // Check an oriented footprint against grass (off roads/footways/lots/buildings/trees/lamps) and other props.
  function grassFootprint(x:number,z:number,w:number,d:number,yaw:number){
    if(!free(x,z,Math.hypot(w,d)/2))return false
    const s=Math.sin(yaw),c=Math.cos(yaw),hw=w/2,hd=d/2
    for(const [u,v] of [[0,0],[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd],[0,-hd],[0,hd]]){
      if(!onGrass(x+u*c+v*s,z-u*s+v*c))return false
    }
    return true
  }

  function push(kind:keyof typeof batches,x:number,z:number,yaw:number,scale:number,r:number,paint?:number,solid?:[number,number],sink=0){
    const y=Math.min(groundHeight(x,z),altitude(x,z)-.72)-sink
    dummy.position.set(x,y,z)
    dummy.rotation.set(0,yaw,0)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    batches[kind].items.push({matrix:dummy.matrix.clone(),paint})
    taken.push([x,z,r*scale])
    if(solid){
      const box:[number,number,number,number,number]=[x,z,solid[0]*scale,solid[1]*scale,-yaw]
      ;(batches[kind].winter?winterSolids:allYearSolids).push(box)
    }
  }

  // Residential houses: roughly one in three gets one or two props along its walls or yard edge.
  for(let i=0;i<town.buildings.length;i++){
    const [kind,name,raw]=town.buildings[i]
    if(name)continue
    const look=houses[i]
    const pts=raw.filter(([x,z],k)=>k===0||x!==raw[k-1][0]||z!==raw[k-1][1])
    if(pts.length<3)continue
    const a=area(pts),size=Math.abs(a)
    const isHouse=look?look[0]==='home':kind==='house'||kind==='residential'||(kind==='yes'&&size>=60&&size<=260)
    if(!isHouse||rng()>.35)continue
    if(a<0)pts.reverse()
    const edges=pts.map((p,k)=>{
      const q=pts[(k+1)%pts.length],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz)
      return {p,len,dx:dx/len,dz:dz/len,nx:dz/len,nz:-dx/len}
    }).filter(e=>e.len>=4.5)
    if(!edges.length)continue

    // Pick a long wall for placing clutter; local -Z faces outward away from the wall.
    const ordered=edges.slice().sort((u,v)=>v.len-u.len)
    const wall=ordered[Math.floor(rng()*Math.min(ordered.length,3))]
    const wallYaw=Math.atan2(-wall.nx,-wall.nz)
    const tryWall=(offset:number,alongFrac:number,w:number,d:number,yaw=wallYaw)=>{
      const px=wall.p[0]+wall.dx*wall.len*alongFrac+wall.nx*offset
      const pz=wall.p[1]+wall.dz*wall.len*alongFrac+wall.nz*offset
      return grassFootprint(px,pz,w,d,yaw)?{x:px,z:pz,yaw}:undefined
    }

    const roll=rng()
    // Primary prop (one per chosen house).
    if(roll<.24){
      const spot=tryWall(.66,.22+rng()*.56,2.25,.85)
      if(spot)push('firewood',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.25,undefined,[2.1,.78])
    }else if(roll<.48){
      const spot=tryWall(.60,.18+rng()*.64,.66,.78)
      if(spot)push('bin',spot.x,spot.z,spot.yaw,1,.45)
    }else if(roll<.68){
      const spot=tryWall(.48,.22+rng()*.56,1.35,.70)
      if(spot)push('shovel',spot.x,spot.z,spot.yaw,1,.75)
    }else if(roll<.84){
      const yaw=wallYaw+(rng()-.5)*.5
      const spot=tryWall(1.45,.20+rng()*.60,.55,1.85,yaw)
      if(spot)push('sled',spot.x,spot.z,spot.yaw,1,.95)
    }else{
      const yaw=wallYaw+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.28
      const spot=tryWall(2.6+rng()*1.4,.2+rng()*.6,1.65,3.5,yaw)
      if(spot)push('trailer',spot.x,spot.z,spot.yaw,.97+rng()*.06,1.85,undefined,[1.65,2.75])
    }

    // Secondary winter/yard accent on ~45% of chosen houses.
    if(rng()<.45){
      const r2=rng()
      if(r2<.42){
        const yaw=wallYaw+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.35
        const spot=tryWall(2.8+rng()*1.8,.2+rng()*.6,1.15,2.8,yaw)
        if(spot)push('snowmobile',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.55,sledPaints[Math.floor(rng()*sledPaints.length)],[1.1,2.65])
      }else if(r2<.70){
        const spot=tryWall(.58,.15+rng()*.70,.66,.78)
        if(spot)push('bin',spot.x,spot.z,spot.yaw,1,.45)
      }else if(r2<.88){
        const spot=tryWall(.48,.18+rng()*.64,1.35,.70)
        if(spot)push('shovel',spot.x,spot.z,spot.yaw,1,.75)
      }else{
        const spot=tryWall(1.35,.2+rng()*.6,.55,1.85,wallYaw+(rng()-.5)*.45)
        if(spot)push('sled',spot.x,spot.z,spot.yaw,1,.95)
      }
    }
  }

  // Car park corners: ploughed snow piles (winter) and occasional parked trailers (all year).
  for(const raw of town.parking){
    const poly=raw.filter(([x,z],k)=>k===0||x!==raw[k-1][0]||z!==raw[k-1][1]).map(([x,z])=>[x,z] as Pt)
    if(poly.length<3)continue
    const signed=area(poly)
    if(Math.abs(signed)<220)continue
    if(signed<0)poly.reverse()

    let placedPiles=0
    const maxPiles=Math.abs(signed)>1100?2:1
    for(let k=0;k<poly.length&&placedPiles<maxPiles;k++){
      const prev=poly[(k+poly.length-1)%poly.length],curr=poly[k],next=poly[(k+1)%poly.length]
      let ax=prev[0]-curr[0],az=prev[1]-curr[1],al=Math.hypot(ax,az)
      let bx=next[0]-curr[0],bz=next[1]-curr[1],bl=Math.hypot(bx,bz)
      if(al<2||bl<2)continue
      ax/=al;az/=al;bx/=bl;bz/=bl
      // Skip straight-ish edges; target true corners.
      if(ax*bx+az*bz>.75)continue
      const mx=ax+bx,mz=az+bz,ml=Math.hypot(mx,mz)
      if(ml<.1)continue
      const step=2.6,px=curr[0]+mx/ml*step,pz=curr[1]+mz/ml*step
      if(!insidePoly(px,pz,poly)||!free(px,pz,2.6))continue
      if(cover(px,pz)!=='road'||roadDist(px,pz)<5.5||contact(px,pz,2.1,false))continue
      const clear=[[0,0],[1.7,0],[-1.7,0],[0,1.4],[0,-1.4]].every(([u,v])=>cover(px+u,pz+v)!=='solid')
      if(!clear)continue
      const yaw=Math.atan2(mx,mz)+rng()*.7-.35
      const scale=.82+rng()*.38
      // Snow pile sinks slightly so edges meet any gentle lot slope cleanly.
      const y=groundHeight(px,pz)-.04
      dummy.position.set(px,y,pz)
      dummy.rotation.set(0,yaw,0)
      dummy.scale.set(scale,scale*.9+rng()*.18,scale)
      dummy.updateMatrix()
      batches.pile.items.push({matrix:dummy.matrix.clone()})
      taken.push([px,pz,2.4*scale])
      winterSolids.push([px,pz,3.2*scale,2.3*scale,-yaw])
      placedPiles++
    }

    // Occasional car trailer tucked along a parking corner (roughly one lot in three of >=450 m²).
    if(Math.abs(signed)>=450&&rng()<.36){
      for(let k=0;k<poly.length;k++){
        const prev=poly[(k+poly.length-1)%poly.length],curr=poly[k],next=poly[(k+1)%poly.length]
        let bx=next[0]-curr[0],bz=next[1]-curr[1],bl=Math.hypot(bx,bz)
        let ax=prev[0]-curr[0],az=prev[1]-curr[1],al=Math.hypot(ax,az)
        if(bl<6||al<2)continue
        bx/=bl;bz/=bl;ax/=al;az/=al
        const nx=-bz,nz=bx
        const px=curr[0]+bx*3.2+nx*1.8,pz=curr[1]+bz*3.2+nz*1.8
        if(!insidePoly(px,pz,poly)||!free(px,pz,2.5))continue
        if(cover(px,pz)!=='road'||roadDist(px,pz)<6.5||contact(px,pz,1.9,false))continue
        const yaw=Math.atan2(bx,bz)
        const y=groundHeight(px,pz)
        dummy.position.set(px,y,pz)
        dummy.rotation.set(0,yaw,0)
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        batches.trailer.items.push({matrix:dummy.matrix.clone()})
        taken.push([px,pz,2.2])
        allYearSolids.push([px,pz,1.65,2.75,-yaw])
        break
      }
    }
  }

  // Register obstacles once at the end so surfaces.ts does not re-read the raster mid-loop.
  for(const box of allYearSolids)obstacle(...box,true)
  for(const box of winterSolids)winterObstacle(...box)

  // Emit one static InstancedMesh per geometry+material (at most 8 draw calls in winter, 3 in summer).
  for(const batch of Object.values(batches)){
    if(!batch.items.length)continue
    for(const {geometry,material} of batch.parts){
      const mesh=new T.InstancedMesh(geometry,material,batch.items.length)
      const painted=material.name==='paint'
      for(let i=0;i<batch.items.length;i++){
        mesh.setMatrixAt(i,batch.items[i].matrix)
        if(painted)mesh.setColorAt(i,tint.setHex(batch.items[i].paint??0xffffff))
      }
      mesh.computeBoundingSphere()
      mesh.castShadow=batch!==batches.shovel&&batch!==batches.sled
      mesh.receiveShadow=true
      mesh.matrixAutoUpdate=false
      if(batch.winter)only(mesh,true)
      scene.add(mesh)
    }
  }
}
