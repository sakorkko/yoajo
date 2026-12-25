import * as T from 'three/webgpu'
import {abs,dot,float,mix,normalView,normalize,positionViewDirection,pow,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Input} from '../rides/rides.js'

export const GHOST_STEP=.1
// A quarter of an hour, which even the kick-sled's lap fits in. A long course takes a sample less often.
const MAX_SAMPLES=9000,MAX_BYTES=130000
const POS_SCALE=100,ANG_SCALE=1000

export type Pose={x:number,y:number,z:number,angle:number}
// `keys` has a character per sample for what the driver held.
export type SavedGhost={splits?:number[],samples?:number[],keys?:string,step?:number}

export const wrapAngle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const round2=(n:number)=>Math.round(n*100)/100

const held=['gas','brake','hand','clutch','shift'] as const
// Keys go as they always have, below GRADUAL. A stick, a thumb or a trigger lies above it: the pedals in sevenths and the steering in fifteenths.
const GRADUAL=256
const sevenths=(on:boolean,far=1)=>on?Math.max(1,Math.round(far*7)):0
const pack=(i:Input)=>String.fromCharCode(i.steer%1||(i.open??1)<1||(i.press??1)<1?
  GRADUAL+(Number(i.hand)|Number(i.clutch)<<1|Number(i.shift)<<2|Math.round(i.steer*15)+15<<3|sevenths(i.gas,i.open)<<8|sevenths(i.brake,i.press)<<11):
  48+held.reduce((bits,key,n)=>bits|Number(i[key])<<n,(Math.sign(i.steer)+1)<<5))
function unpack(keys:string,n:number):Input{
  const code=keys.charCodeAt(n),gradual=code>=GRADUAL,bits=code-(gradual?GRADUAL:48),on=(n:number)=>!!(bits>>n&1)
  if(gradual){
    const open=bits>>8&7,press=bits>>11
    return {hand:on(0),clutch:on(1),shift:on(2),steer:((bits>>3&31)-15)/15,gas:!!open,brake:!!press,open:open/7,press:press/7}
  }
  return {gas:on(0),brake:on(1),hand:on(2),clutch:on(3),shift:on(4),steer:(bits>>5)-1}
}

// Records [x, y, z, angle] and the held keys every `step` seconds, interpolating between frame poses.
export function createRecorder(){
  let samples:number[]=[],keys='',step=GHOST_STEP,prevT=0,prevX=0,prevY=0,prevZ=0,prevA=0,hasPrev=false
  return {
    samples:()=>samples,
    keys:()=>keys,
    reset(every=GHOST_STEP){samples=[];keys='';hasPrev=false;step=every},
    push(t:number,x:number,y:number,z:number,angle:number,input:Input){
      if(t<0||samples.length/4>=MAX_SAMPLES)return
      if(!hasPrev){
        prevT=t;prevX=x;prevY=y;prevZ=z;prevA=angle;hasPrev=true
        samples.push(x,y,z,angle);keys+=pack(input)
        return
      }
      const span=t-prevT
      let nextT=samples.length/4*step
      while(samples.length/4<MAX_SAMPLES&&nextT<=t+1e-9){
        const u=span>1e-9?Math.min(1,Math.max(0,(nextT-prevT)/span)):1
        samples.push(
          prevX+(x-prevX)*u,
          prevY+(y-prevY)*u,
          prevZ+(z-prevZ)*u,
          prevA+wrapAngle(angle-prevA)*u,
        )
        keys+=pack(input)
        nextT+=step
      }
      prevT=t;prevX=x;prevY=y;prevZ=z;prevA=angle
    },
  }
}

export function sampleGhost(samples:number[],t:number,out:Pose,step=GHOST_STEP){
  const count=Math.floor(samples.length/4)
  if(count<1)return false
  if(t<=0){
    out.x=samples[0];out.y=samples[1];out.z=samples[2];out.angle=samples[3]
    return true
  }
  const f=t/step,i=Math.min(count-1,Math.floor(f))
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

const {clamp}=T.MathUtils
/** How the recorded vehicle moves at `t`, on a curve through the samples: its pose, `speed` along its nose, `slip` as the vehicle has it, and how fast it climbs and turns. */
export function motionAt(samples:number[],t:number,step=GHOST_STEP){
  const last=samples.length/4-1,at=(n:number,k:number)=>samples[n*4+k]
  // Past either end the run goes on as it was going.
  const sample=(n:number,k:number)=>n<0?2*at(0,k)-at(1,k):n>last?2*at(last,k)-at(last-1,k):at(n,k)
  const f=clamp(t/step,0,last),i=Math.min(last-1,Math.floor(f)),u=f-i
  const [[x,vx],[y,climb],[z,vz],[angle,yaw]]=[0,1,2,3].map(k=>{
    const [a,b,c,d]=[-1,0,1,2].map(j=>sample(i+j,k)),m=(c-a)/2,n=(d-b)/2,p=3*(c-b)-2*m-n,q=2*(b-c)+m+n
    return [b+u*(m+u*(p+u*q)),(m+u*(2*p+u*3*q))/step]
  })
  const way=Math.sign(vx*Math.sin(angle)-vz*Math.cos(angle))||1,speed=way*Math.hypot(vx,vz)
  return {x,y,z,angle,climb,yaw,speed,slip:Math.abs(speed)<1?0:wrapAngle(angle-Math.atan2(way*vx,-way*vz))}
}
/** What the driver held at `t`, or for a run from before the keys were kept, what the motion suggests. */
export function keysAt({samples,keys,step=GHOST_STEP}:{samples:number[],keys?:string,step?:number},t:number):Input{
  if(keys)return unpack(keys,clamp(Math.round(t/step),0,keys.length-1))
  const {speed,slip,yaw}=motionAt(samples,t,step),push=(motionAt(samples,t+.3,step).speed-motionAt(samples,t-.3,step).speed)/.6
  return {gas:push>-1.2,brake:push<-7,hand:Math.abs(slip)>.35,clutch:false,shift:false,steer:clamp(yaw/Math.min(1.9,.5+Math.abs(speed)*.22),-1,1)}
}

// Delta-encoded integers: 1 cm position and 0.001 rad heading, ~11 kB for a 90 s lap.
export function encodeGhost(time:number,splits:number[],samples:number[],keys:string,step=GHOST_STEP){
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
  const json=JSON.stringify({t,s,d,k:keys,...step!==GHOST_STEP&&{e:step}})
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
  return {splits,samples,keys:samples&&typeof rec.k==='string'&&rec.k.length===samples.length/4?rec.k:undefined,...typeof rec.e==='number'&&rec.e>0&&{step:rec.e}}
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
