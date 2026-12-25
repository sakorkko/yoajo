import * as T from 'three/webgpu'
import town from '../map/town.js'
import {houses} from './houses.js'
import {altitude} from '../map/elevation.js'
import {cover,disc,groundHeight,onGrass} from '../map/surfaces.js'
import {contact,type Solid} from '../map/collide.js'
import {mergedLater,SURFACED,type Part} from '../render/merge.js'
import type {models as loaded} from '../render/models.js'
import {breathe} from '../page/pace.js'
import {instance,type Spot} from '../rides/parked.js'
import {only} from '../weather/season.js'
import {plotSleds} from './seitasaari.js'

type Pt=[number,number]

const area=(p:Pt[])=>p.reduce((sum,[x,z],i)=>{const [u,v]=p[(i+1)%p.length];return sum+x*v-u*z},0)/2

// Non-pedestrian road centrelines, used to keep parking-corner piles and trailers clear of carriageways.
const carWays:Pt[][]=[town.route as Pt[],...town.roads.filter(([k])=>!['cycleway','footway','path','track','bridleway'].includes(k)).map(([,,c])=>c)]
function lineDist(x:number,z:number,a:number,b:number,u:number,v:number){
  const dx=u-a,dz=v-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
  return Math.hypot(x-a-t*dx,z-b-t*dz)
}
const roadDist=(x:number,z:number)=>Math.min(...carWays.map(line=>line.slice(1).reduce((best,p,i)=>Math.min(best,lineDist(x,z,...line[i],...p)),Infinity)))

function insidePoly(x:number,z:number,poly:Pt[]){
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [xi,zi]=poly[i],[xj,zj]=poly[j]
    if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)hit=!hit
  }
  return hit
}

function boxOf(poly:Pt[]){
  const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1])
  return {minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)}
}
// Precompute building bboxes for fast exact footprint checks (finer than the 0.5 m collision raster).
const bldBoxes=[...town.buildings.map(b=>b[2]),...town.churches].map(raw=>{
  const poly=raw.map(([x,z])=>[x,z] as Pt)
  return {poly,...boxOf(poly)}
})
const inBuilding=(x:number,z:number)=>bldBoxes.some(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ&&insidePoly(x,z,b.poly))

const sledPaints=[0x8d2424,0x1f3654,0x274734,0x2c3035,0xb88b1e,0xd6dbe0,0x4f2c38]

// The clutter by model, and whether it is out only in winter.
const clutter={'parked-snowmobile':true,trailer:false,'kick-sled':true,'snow-shovel':true,'firewood-rack':false,'wheelie-bin':false}
type Clutter=keyof typeof clutter
type Way=[x:number,z:number,r:number,u:number,w:number]
export type YardProp={model:Clutter,winter:boolean,matrix:T.Matrix4,solid?:Solid,sled?:Spot}

/** Place small-town clutter in residential yards and car park corners. It keeps clear of everything solid, so it goes last, and of the `ways` from doors, as `walks` gives them. */
export async function placeYardProps(ways:Way[]){
  let seed=4091
  const rng=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const dummy=new T.Object3D(),props:YardProp[]=[]
  const taken:[x:number,z:number,r:number][]=[]
  let near:Way[]=[]
  const free=(x:number,z:number,r:number)=>near.every(([a,b,half,u,v])=>lineDist(x,z,a,b,u,v)>r+half-.25)&&taken.every(([tx,tz,tr])=>(tx-x)**2+(tz-z)**2>(tr+r)**2)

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
      return !contact(fx,fz,.22)&&!inBuilding(x+hd*s*.65,z+hd*c*.65)
    }
    for(const [u,v] of [[0,0],[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd],[0,-hd],[0,hd]]){
      const px=x+u*c+v*s,pz=z-u*s+v*c
      if(!onGrass(px,pz)||inBuilding(px,pz))return false
    }
    return true
  }

  // Stand a prop at the dummy's pose, keeping others `r` away. A snowmobile has its `paint`.
  function add(model:Clutter,r:number,solid?:[width:number,depth:number,height:number],paint?:number){
    dummy.updateMatrix()
    const {position:{x,z},rotation:{y:yaw}}=dummy
    props.push({
      model,winter:clutter[model],matrix:dummy.matrix.clone(),solid:solid&&[x,z,...solid,-yaw],
      sled:paint===undefined?undefined:{name:'parked-snowmobile',x,z,angle:-yaw,scale:dummy.scale.x,paint,winter:true,drawn:[]},
    })
    taken.push([x,z,r])
  }
  function push(model:Clutter,x:number,z:number,yaw:number,scale:number,r:number,paint?:number,solid?:[number,number,number]){
    dummy.position.set(x,Math.min(groundHeight(x,z),altitude(x,z)-.72),z)
    dummy.rotation.set(0,yaw,0)
    dummy.scale.setScalar(scale)
    add(model,r*scale,solid&&[solid[0]*scale,solid[1]*scale,solid[2]*scale],paint)
  }

  plotSleds.forEach(({x,z,yaw},i)=>push('parked-snowmobile',x,z,yaw,1,1.5,sledPaints[i?1:3]))

  // Residential houses: roughly one in three gets one or two props along its walls or yard edge.
  for(const [kind,name,raw,id] of town.buildings){
    // The modelled yard of Seitasaarentie 1 still takes its turn, so that all other yards keep their clutter.
    if(name==='Seitasaarentie 1')rng()
    if(name)continue
    const look=houses[id]
    const pts=raw.filter(([x,z],k)=>k===0||x!==raw[k-1][0]||z!==raw[k-1][1])
    if(pts.length<3)continue
    const a=area(pts),size=Math.abs(a)
    const isHouse=look?look[0]==='home':kind==='house'||kind==='residential'||(kind==='yes'&&size>=60&&size<=260)
    if(!isHouse||rng()>.38)continue
    await breathe()
    if(a<0)pts.reverse()
    const edges=pts.map((p,k)=>{
      const q=pts[(k+1)%pts.length],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz)
      return {p,len,dx:dx/len,dz:dz/len,nx:dz/len,nz:-dx/len}
    }).filter(e=>e.len>=4.5)
    if(!edges.length)continue
    const {minX,maxX,minZ,maxZ}=boxOf(pts)
    near=ways.filter(([x,z,,u,w])=>Math.min(x,u)<maxX+8&&Math.max(x,u)>minX-8&&Math.min(z,w)<maxZ+8&&Math.max(z,w)>minZ-8)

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
      if(spot)push('firewood-rack',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.2,undefined,[2.1,.78,1.9])
    }else if(roll<.42){
      const spot=tryWalls(.60,.66,.78,y=>y,true)
      if(spot)push('wheelie-bin',spot.x,spot.z,spot.yaw,1,.45)
    }else if(roll<.60){
      const spot=tryWalls(.52,1.3,.70,y=>y,true)
      if(spot)push('snow-shovel',spot.x,spot.z,spot.yaw,1,.70)
    }else if(roll<.74){
      const spot=tryWalls(1.55,.55,1.85,y=>y+(rng()-.5)*.45)
      if(spot)push('kick-sled',spot.x,spot.z,spot.yaw,1,.95)
    }else if(roll<.88){
      const spot=tryWalls(2.7+rng()*1.2,1.15,3.3,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.3)
      if(spot)push('parked-snowmobile',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.5,sledPaints[Math.floor(rng()*sledPaints.length)])
    }else{
      const spot=tryWalls(2.8+rng()*1.2,1.65,3.4,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.25)
      if(spot)push('trailer',spot.x,spot.z,spot.yaw,.97+rng()*.06,1.8,undefined,[1.65,2.75,.79])
    }

    // Secondary accent on ~45% of chosen houses.
    if(rng()<.45){
      const r2=rng()
      if(r2<.30){
        const spot=tryWalls(.52,1.3,.70,y=>y,true)
        if(spot)push('snow-shovel',spot.x,spot.z,spot.yaw,1,.70)
      }else if(r2<.58){
        const spot=tryWalls(.60,.66,.78,y=>y,true)
        if(spot)push('wheelie-bin',spot.x,spot.z,spot.yaw,1,.45)
      }else if(r2<.80){
        const spot=tryWalls(1.45,.55,1.85,y=>y+(rng()-.5)*.45)
        if(spot)push('kick-sled',spot.x,spot.z,spot.yaw,1,.95)
      }else{
        const spot=tryWalls(2.8+rng()*1.4,1.15,3.3,y=>y+(rng()<.5?Math.PI/2:-Math.PI/2)+(rng()-.5)*.35)
        if(spot)push('parked-snowmobile',spot.x,spot.z,spot.yaw,.96+rng()*.08,1.5,sledPaints[Math.floor(rng()*sledPaints.length)])
      }
    }
  }

  // Car park corners: occasional parked trailers.
  near=ways
  for(const raw of town.parking){
    const poly=raw.filter(([x,z],k)=>k===0||x!==raw[k-1][0]||z!==raw[k-1][1]).map(([x,z])=>[x,z] as Pt)
    if(poly.length<3)continue
    const signed=area(poly)
    if(Math.abs(signed)<450)continue
    if(signed<0)poly.reverse()

    if(rng()<.36){
      for(let k=0;k<poly.length;k++){
        const prev=poly[(k+poly.length-1)%poly.length],curr=poly[k],next=poly[(k+1)%poly.length]
        let bx=next[0]-curr[0],bz=next[1]-curr[1],bl=Math.hypot(bx,bz)
        let ax=prev[0]-curr[0],az=prev[1]-curr[1],al=Math.hypot(ax,az)
        if(bl<6||al<2)continue
        bx/=bl;bz/=bl;ax/=al;az/=al
        const nx=-bz,nz=bx
        const px=curr[0]+bx*3.2+nx*1.8,pz=curr[1]+bz*3.2+nz*1.8
        if(!insidePoly(px,pz,poly)||!free(px,pz,2.5))continue
        if(cover(px,pz)!=='road'||roadDist(px,pz)<6.5||disc(px,pz,1.9))continue
        const yaw=Math.atan2(bx,bz)
        dummy.position.set(px,groundHeight(px,pz),pz)
        dummy.rotation.set(0,yaw,0)
        dummy.scale.setScalar(1)
        add('trailer',2.2,[1.65,2.75,.79])
        break
      }
    }
  }
  return props
}

// The trailers are trailerModel.ts's. Draw the clutter by squares of the map, so that only what is near gets drawn: the snowmobiles instanced, everything
// else in a square merged into one mesh per season.
export function addYards(scene:T.Scene,models:typeof loaded,props:YardProp[]){
  const tint=new T.Color(),squares=new Map<string,YardProp[]>()
  for(const p of props){
    const {12:x,14:z}=p.matrix.elements,key=`${Math.floor(x/200)},${Math.floor(z/200)},${p.winter}`
    const square=squares.get(key)
    if(square)square.push(p);else squares.set(key,[p])
  }
  function dress(mesh:T.Mesh,winter:boolean){
    mesh.castShadow=mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    if(winter)only(mesh,true,2.2)
  }
  const {material}=models['wheelie-bin'][0],places:{material:T.Material,parts:Part[],winter:boolean}[]=[]
  for(const square of squares.values()){
    const [{winter}]=square,sleds=square.filter(p=>p.sled),light=square.filter(p=>!p.sled&&p.model!=='trailer')
    if(sleds.length)for(const {geometry,material} of models['parked-snowmobile']){
      const mesh=new T.InstancedMesh(geometry,material,sleds.length)
      sleds.forEach(({matrix,sled},i)=>{
        mesh.setMatrixAt(i,matrix)
        if(material.name==='paint')mesh.setColorAt(i,tint.setHex(sled!.paint))
        sled!.drawn.push(instance(mesh,i,matrix))
      })
      dress(mesh,winter)
      scene.add(mesh)
    }
    if(light.length)places.push({material,winter,parts:light.flatMap(({model,matrix})=>models[model].map(({geometry})=>({geometry,matrix})))})
  }
  for(const winter of [true,false])mergedLater(scene,places.filter(p=>p.winter===winter),mesh=>dress(mesh,winter),SURFACED)
}
