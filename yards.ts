import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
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

// Precompute building bboxes for fast exact footprint checks (finer than the 0.5 m collision raster).
const bldBoxes=[...town.buildings.map(b=>b[2]),...town.churches].map(raw=>{
  const poly=raw.map(([x,z])=>[x,z] as Pt)
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity
  for(const [x,z] of poly){if(x<minX)minX=x;if(x>maxX)maxX=x;if(z<minZ)minZ=z;if(z>maxZ)maxZ=z}
  return {poly,minX,maxX,minZ,maxZ}
})
const inBuilding=(x:number,z:number)=>bldBoxes.some(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ&&insidePoly(x,z,b.poly))

const sledPaints=[0x8d2424,0x1f3654,0x274734,0x2c3035,0xb88b1e,0xd6dbe0,0x4f2c38]

// Dress residential yards and car park corners with small-town clutter.
// Static baked geometry is merged per season (+1 summer / +3 winter meshes, <= +6 draw calls incl. shadows).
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

  // Check an oriented footprint against unpaved ground (off roads/footways/lots/buildings/trees/lamps) and other props.
  // Wall-hugging props sample outward from the wall so the 0.5 m raster quantization along a facade doesn't reject them.
  function grassFootprint(x:number,z:number,w:number,d:number,yaw:number,wallHug=false){
    if(!free(x,z,Math.hypot(w,d)/2*.85))return false
    const s=Math.sin(yaw),c=Math.cos(yaw),hw=w/2,hd=d/2
    if(wallHug){
      // Local -Z faces outward away from the wall; verify rear isn't inside the building polygon and front sits on clear ground.
      const pts:[number,number][]=[[0,0],[-hw,0],[hw,0],[0,-hd],[-hw,-hd],[hw,-hd]]
      for(const [u,v] of pts){
        const px=x+u*c+v*s,pz=z-u*s+v*c
        if(inBuilding(px,pz))return false
        if(v<0&&!onGrass(px,pz))return false
        if(v===0&&cover(px,pz)==='road')return false
      }
      const fx=x-hd*s,fz=z-hd*c
      return !contact(fx,fz,.22,false)&&!inBuilding(x+hd*s*.65,z+hd*c*.65)
    }
    for(const [u,v] of [[0,0],[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd],[0,-hd],[0,hd]]){
      const px=x+u*c+v*s,pz=z-u*s+v*c
      if(!onGrass(px,pz)||inBuilding(px,pz))return false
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
    if(!isHouse||rng()>.38)continue
    if(a<0)pts.reverse()
    const edges=pts.map((p,k)=>{
      const q=pts[(k+1)%pts.length],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz)
      return {p,len,dx:dx/len,dz:dz/len,nx:dz/len,nz:-dx/len}
    }).filter(e=>e.len>=4.5)
    if(!edges.length)continue

    const ordered=edges.slice().sort((u,v)=>v.len-u.len)
    const walls=ordered.slice(0,Math.min(ordered.length,3))
    const tryWalls=(offset:number,w:number,d:number,yawFn:(wallYaw:number)=>number,wallHug=false)=>{
      const start=Math.floor(rng()*walls.length)
      for(let wi=0;wi<walls.length;wi++){
        const wall=walls[(start+wi)%walls.length]
        const wallYaw=Math.atan2(-wall.nx,-wall.nz),yaw=yawFn(wallYaw)
        for(const frac of [.22+rng()*.56,.35,.65,.5]){
          const px=wall.p[0]+wall.dx*wall.len*frac+wall.nx*offset
          const pz=wall.p[1]+wall.dz*wall.len*frac+wall.nz*offset
          if(grassFootprint(px,pz,w,d,yaw,wallHug))return {x:px,z:pz,yaw}
        }
      }
    }

    const roll=rng()
    if(roll<.22){
      const spot=tryWalls(.68,2.2,.85,y=>y,true)
      if(spot)push('firewood',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.2,undefined,[2.1,.78])
    }else if(roll<.42){
      const spot=tryWalls(.60,.66,.78,y=>y,true)
      if(spot)push('bin',spot.x,spot.z,spot.yaw,1,.45)
    }else if(roll<.60){
      const spot=tryWalls(.52,1.3,.70,y=>y,true)
      if(spot)push('shovel',spot.x,spot.z,spot.yaw,1,.70)
    }else if(roll<.74){
      const spot=tryWalls(1.55,.55,1.85,y=>y+(rng()-.5)*.45)
      if(spot)push('sled',spot.x,spot.z,spot.yaw,1,.95)
    }else if(roll<.88){
      const spot=tryWalls(2.7+rng()*1.2,1.15,2.75,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.3)
      if(spot)push('snowmobile',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.5,sledPaints[Math.floor(rng()*sledPaints.length)],[1.1,2.65])
    }else{
      const spot=tryWalls(2.8+rng()*1.2,1.65,3.4,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.25)
      if(spot)push('trailer',spot.x,spot.z,spot.yaw,.97+rng()*.06,1.8,undefined,[1.65,2.75])
    }

    // Secondary accent on ~45% of chosen houses.
    if(rng()<.45){
      const r2=rng()
      if(r2<.30){
        const spot=tryWalls(.52,1.3,.70,y=>y,true)
        if(spot)push('shovel',spot.x,spot.z,spot.yaw,1,.70)
      }else if(r2<.58){
        const spot=tryWalls(.60,.66,.78,y=>y,true)
        if(spot)push('bin',spot.x,spot.z,spot.yaw,1,.45)
      }else if(r2<.80){
        const spot=tryWalls(1.45,.55,1.85,y=>y+(rng()-.5)*.45)
        if(spot)push('sled',spot.x,spot.z,spot.yaw,1,.95)
      }else{
        const spot=tryWalls(2.8+rng()*1.4,1.15,2.75,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.35)
        if(spot)push('snowmobile',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.5,sledPaints[Math.floor(rng()*sledPaints.length)],[1.1,2.65])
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

  // Merge non-painted scultaMaterial geometry per season so all 7 props cost only 3 meshes in winter
  // (1 all-year, 1 winter, 1 painted snowmobile InstancedMesh) and 1 in summer: <= +6 draw calls incl. shadows.
  const seasonGeos:[T.BufferGeometry[],T.BufferGeometry[]]=[[],[]]
  let sharedMat:T.Material|undefined
  for(const batch of Object.values(batches)){
    if(!batch.items.length)continue
    for(const {geometry,material} of batch.parts){
      if(material.name==='paint'){
        const mesh=new T.InstancedMesh(geometry,material,batch.items.length)
        for(let i=0;i<batch.items.length;i++){
          mesh.setMatrixAt(i,batch.items[i].matrix)
          mesh.setColorAt(i,tint.setHex(batch.items[i].paint??0xffffff))
        }
        mesh.computeBoundingSphere()
        mesh.castShadow=mesh.receiveShadow=true
        mesh.matrixAutoUpdate=false
        if(batch.winter)only(mesh,true)
        scene.add(mesh)
        continue
      }
      sharedMat??=material
      const dst=seasonGeos[batch.winter?1:0]
      for(const {matrix} of batch.items){
        const g=geometry.index?geometry.toNonIndexed():geometry.clone()
        g.applyMatrix4(matrix)
        dst.push(g)
      }
    }
  }
  for(const [isWinter,list] of [[false,seasonGeos[0]],[true,seasonGeos[1]]] as const){
    if(!list.length||!sharedMat)continue
    const merged=mergeGeometries(list)
    for(const g of list)g.dispose()
    merged.computeBoundingSphere()
    const mesh=new T.Mesh(merged,sharedMat)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    if(isWinter)only(mesh,true)
    scene.add(mesh)
  }
}
