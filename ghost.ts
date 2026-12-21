import * as T from 'three/webgpu'
import {abs,dot,float,mix,normalView,normalize,positionViewDirection,pow,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export const GHOST_STEP=.1
const MAX_SAMPLES=3600,MAX_BYTES=50000
const POS_SCALE=100,ANG_SCALE=1000

export type Pose={x:number,y:number,z:number,angle:number}
export type SavedGhost={splits?:number[],samples?:number[]}

export const wrapAngle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const round2=(n:number)=>Math.round(n*100)/100

// Records [x, y, z, angle] at fixed GHOST_STEP intervals, interpolating between frame poses.
export function createRecorder(){
  let samples:number[]=[],prevT=0,prevX=0,prevY=0,prevZ=0,prevA=0,hasPrev=false
  return {
    samples:()=>samples,
    reset(){samples=[];hasPrev=false},
    push(t:number,x:number,y:number,z:number,angle:number){
      if(t<0||samples.length/4>=MAX_SAMPLES)return
      if(!hasPrev){
        prevT=t;prevX=x;prevY=y;prevZ=z;prevA=angle;hasPrev=true
        if(t>=0)samples.push(x,y,z,angle)
        return
      }
      const span=t-prevT
      let nextT=samples.length/4*GHOST_STEP
      while(samples.length/4<MAX_SAMPLES&&nextT<=t+1e-9){
        const u=span>1e-9?Math.min(1,Math.max(0,(nextT-prevT)/span)):1
        samples.push(
          prevX+(x-prevX)*u,
          prevY+(y-prevY)*u,
          prevZ+(z-prevZ)*u,
          prevA+wrapAngle(angle-prevA)*u,
        )
        nextT+=GHOST_STEP
      }
      prevT=t;prevX=x;prevY=y;prevZ=z;prevA=angle
    },
  }
}

export function sampleGhost(samples:number[],t:number,out:Pose){
  const count=Math.floor(samples.length/4)
  if(count<1)return false
  if(t<=0){
    out.x=samples[0];out.y=samples[1];out.z=samples[2];out.angle=samples[3]
    return true
  }
  const f=t/GHOST_STEP,i=Math.min(count-1,Math.floor(f))
  if(i>=count-1){
    const o=(count-1)*4
    out.x=samples[o];out.y=samples[o+1];out.z=samples[o+2];out.angle=samples[o+3]
    return true
  }
  const u=f-i,o=i*4,n=o+4
  out.x=samples[o]+(samples[n]-samples[o])*u
  out.y=samples[o+1]+(samples[n+1]-samples[o+1])*u
  out.z=samples[o+2]+(samples[n+2]-samples[o+2])*u
  out.angle=samples[o+3]+wrapAngle(samples[n+3]-samples[o+3])*u
  return true
}

// Delta-encoded integers: 1 cm position and 0.001 rad heading, ~11 kB for a 90 s lap.
export function encodeGhost(time:number,splits:number[],samples:number[]){
  const s=splits.map(round2),t=Math.round(time*1000)/1000
  const count=Math.floor(samples.length/4),d:number[]=[]
  if(count>=2){
    let px=Math.round(samples[0]*POS_SCALE),py=Math.round(samples[1]*POS_SCALE)
    let pz=Math.round(samples[2]*POS_SCALE),pa=Math.round(samples[3]*ANG_SCALE)
    d.push(px,py,pz,pa)
    for(let i=4;i<count*4;i+=4){
      const x=Math.round(samples[i]*POS_SCALE),y=Math.round(samples[i+1]*POS_SCALE)
      const z=Math.round(samples[i+2]*POS_SCALE)
      const a=pa+Math.round(wrapAngle(samples[i+3]-pa/ANG_SCALE)*ANG_SCALE)
      d.push(x-px,y-py,z-pz,a-pa)
      px=x;py=y;pz=z;pa=a
    }
  }
  const json=JSON.stringify({t,s,d})
  return json.length<=MAX_BYTES?json:JSON.stringify({t,s,d:[]})
}

export function decodeGhost(raw:string|null,gateCount:number,expectedBest?:number):SavedGhost{
  if(!raw)return {}
  let data:unknown
  try{data=JSON.parse(raw)}catch{return {}}
  if(!data||typeof data!=='object'||Array.isArray(data))return {}
  const rec=data as Record<string,unknown>
  if(expectedBest!==undefined&&typeof rec.t==='number'&&Number.isFinite(rec.t)&&Math.abs(rec.t-expectedBest)>.05)return {}
  let splits:number[]|undefined
  if(Array.isArray(rec.s)&&rec.s.length===gateCount&&rec.s.every((v,i)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&(i===0||v>=(rec.s as number[])[i-1]))){
    splits=rec.s as number[]
  }
  let samples:number[]|undefined
  if(Array.isArray(rec.d)&&rec.d.length>=8&&rec.d.length%4===0&&rec.d.every(v=>typeof v==='number'&&Number.isFinite(v))){
    const d=rec.d as number[],out=new Array<number>(d.length)
    let px=d[0],py=d[1],pz=d[2],pa=d[3]
    out[0]=px/POS_SCALE;out[1]=py/POS_SCALE;out[2]=pz/POS_SCALE;out[3]=pa/ANG_SCALE
    let ok=Number.isFinite(out[0])&&Number.isFinite(out[1])&&Number.isFinite(out[2])&&Number.isFinite(out[3])
    for(let i=4;ok&&i<d.length;i+=4){
      px+=d[i];py+=d[i+1];pz+=d[i+2];pa+=d[i+3]
      const x=px/POS_SCALE,y=py/POS_SCALE,z=pz/POS_SCALE,a=pa/ANG_SCALE
      ok=Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&Number.isFinite(a)
      out[i]=x;out[i+1]=y;out[i+2]=z;out[i+3]=a
    }
    if(ok)samples=out
  }
  return {splits,samples}
}

export function formatSplit(delta:number){
  const r=round2(delta),ahead=r<0
  return {text:(ahead?'−':'+')+Math.abs(r).toFixed(2),ahead}
}

function normalizePart(src:T.BufferGeometry,rel:T.Matrix4){
  if(!src.getAttribute('position'))return
  const indexed=Boolean(src.index),base=indexed?src.toNonIndexed():src
  const g=new T.BufferGeometry()
  const bp=base.getAttribute('position'),pArr=new Float32Array(bp.count*3)
  for(let i=0;i<bp.count;i++){pArr[i*3]=bp.getX(i);pArr[i*3+1]=bp.getY(i);pArr[i*3+2]=bp.getZ(i)}
  g.setAttribute('position',new T.Float32BufferAttribute(pArr,3))
  g.applyMatrix4(rel)
  const flip=rel.determinant()<0
  if(flip){
    const p=g.attributes.position
    for(let i=0;i<p.count;i+=3){
      const bx=p.getX(i+1),by=p.getY(i+1),bz=p.getZ(i+1)
      p.setXYZ(i+1,p.getX(i+2),p.getY(i+2),p.getZ(i+2));p.setXYZ(i+2,bx,by,bz)
    }
  }
  const bn=base.getAttribute('normal')
  if(bn){
    const nArr=new Float32Array(bn.count*3)
    for(let i=0;i<bn.count;i++){nArr[i*3]=bn.getX(i);nArr[i*3+1]=bn.getY(i);nArr[i*3+2]=bn.getZ(i)}
    g.setAttribute('normal',new T.Float32BufferAttribute(nArr,3))
    g.attributes.normal.applyNormalMatrix(new T.Matrix3().getNormalMatrix(rel))
    if(flip){
      const n=g.attributes.normal
      for(let i=0;i<n.count;i+=3){
        const bx=n.getX(i+1),by=n.getY(i+1),bz=n.getZ(i+1)
        n.setXYZ(i+1,n.getX(i+2),n.getY(i+2),n.getZ(i+2));n.setXYZ(i+2,bx,by,bz)
      }
    }
  }else g.computeVertexNormals()
  if(indexed)base.dispose()
  return g
}

// Single-draw-call translucent Fresnel silhouette: no lights, no shadows, no collision.
export function createGhostMesh(scene:T.Scene){
  const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})
  const fresnel=pow(float(1).sub(abs(dot(normalize(normalView),normalize(positionViewDirection)))),2.2)
  mat.colorNode=vec3(.34,1,.94).mul(mix(float(.2),float(.85),fresnel))
  mat.opacityNode=mix(float(.12),float(.68),fresnel)
  const fallback:T.BufferGeometry=new T.BoxGeometry(1,1,1)
  const mesh=new T.Mesh<T.BufferGeometry,T.MeshBasicNodeMaterial>(fallback,mat)
  mesh.visible=false;mesh.castShadow=mesh.receiveShadow=false
  scene.add(mesh)
  const cache=new Map<T.Object3D,T.BufferGeometry>()
  const inv=new T.Matrix4(),rel=new T.Matrix4()
  return {
    mesh,
    setRide(root?:T.Object3D){
      if(!root)return
      let geo=cache.get(root)
      if(!geo){
        root.updateMatrixWorld(true)
        inv.copy(root.matrixWorld).invert()
        const parts:T.BufferGeometry[]=[]
        const walk=(node:T.Object3D)=>{
          for(const child of node.children){
            if(!child.visible)continue
            const m=child as T.Mesh<T.BufferGeometry,T.Material>
            if(m.isMesh&&!('isInstancedMesh' in m&&m.isInstancedMesh)){
              rel.multiplyMatrices(inv,m.matrixWorld)
              const part=normalizePart(m.geometry,rel)
              if(part)parts.push(part)
            }
            walk(child)
          }
        }
        walk(root)
        geo=parts.length===1?parts[0]:parts.length>1?mergeGeometries(parts):fallback
        if(parts.length>1)for(const p of parts)p.dispose()
        cache.set(root,geo)
      }
      mesh.geometry=geo
    },
  }
}
