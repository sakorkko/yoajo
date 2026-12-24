import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {BASKET,createBasket,EGG,straw} from './basket.js'
import type {RideModel} from './rideModel.js'

// The eggs of the trike's basket as they are drawn, and the straw they lie in. All of it hangs on the trike, hidden, from
// the start, so that it is compiled with it, the splats on the road too: those are worked back into its frame each frame.

// Seconds that a splat lies on the road, the last two of which it shrinks.
const LIES=40
const paint=(geometry:T.BufferGeometry,color:T.ColorRepresentation)=>{
  const {r,g,b}=new T.Color(color),n=geometry.attributes.position.count
  return geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(3*n).map((_,i)=>[r,g,b][i%3]),3))
}
/** An egg along y, its blunt end down. */
function shell(){
  const geometry=new T.SphereGeometry(1,18,14),{position:p}=geometry.attributes
  for(let i=0;i<p.count;i++){const y=p.getY(i),wide=EGG.wide*(1-.13*y);p.setXYZ(i,p.getX(i)*wide,y*EGG.long,p.getZ(i)*wide)}
  geometry.computeVertexNormals()
  return geometry
}
function nest(){
  const bed=paint(new T.LatheGeometry(Array.from({length:13},(_,i)=>new T.Vector2(1-i/12,straw(1-i/12))),36).scale(BASKET.a,1,BASKET.b),'#8f6a2c'),stalk=new T.Object3D()
  const stalks=Array.from({length:190},(_,i)=>{
    const s=Math.sqrt((i+.5)/190)*.97,a=i*2.4,x=BASKET.a*s*Math.cos(a),z=BASKET.b*s*Math.sin(a),k=3*BASKET.deep*s
    stalk.position.set(x,straw(s)+.002,z)
    stalk.up.set(-k*x/BASKET.a**2,1,-k*z/BASKET.b**2).normalize()
    // Laid along the straw's surface, each its own way.
    const way=new T.Vector3(Math.cos(i*1.7),0,Math.sin(i*1.7)).projectOnPlane(stalk.up)
    stalk.lookAt(way.add(stalk.position));stalk.updateMatrix()
    return paint(new T.BoxGeometry(.0035,.0025,.05+.03*(i%5)/4).applyMatrix4(stalk.matrix),['#d9b25a','#c39a44','#e6c878','#a97f35'][i%4])
  })
  return mergeGeometries([bed,...stalks])
}
/** A broken egg on the ground, a metre wide. */
function splat(){
  const white=new T.SphereGeometry(1,30,5,0,2*Math.PI,0,Math.PI/2),{position:p}=white.attributes
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),a=Math.atan2(z,x),r=.4+.05*Math.sin(3*a+1)+.045*Math.sin(5*a)+.03*Math.sin(8*a+2)
    p.setXYZ(i,x*r,p.getY(i)*.05,z*r)
  }
  white.computeVertexNormals()
  const bits=[[.24,.2,.3],[-.27,.13,1.9],[-.08,-.29,4]].map(([x,z,turn])=>paint(new T.SphereGeometry(.13,9,4,0,2*Math.PI,0,1.1).rotateX(2.5).rotateY(turn).translate(x,.13,z),'#c98d5e'))
  return mergeGeometries([paint(white,'#efeadb'),paint(new T.SphereGeometry(.15,16,8).scale(1,.62,1).translate(.03,.07,-.02),'#ff9d0a'),...bits])
}

/** Adds the eggs to the trike's `group`, hidden. `cat` is what sits in the basket without them, whose straw reaches up to the rim. */
export function createEggs(group:T.Group,cat:T.Object3D){
  const basket=createBasket(),{eggs}=basket,at=new T.Vector3(0,1.004-BASKET.deep,.664)
  const shells=new T.InstancedMesh(shell(),new T.MeshStandardMaterial({roughness:.55}),12),bed=new T.Mesh(nest(),new T.MeshStandardMaterial({vertexColors:true,roughness:.95}))
  const splats=new T.InstancedMesh(splat(),new T.MeshStandardMaterial({vertexColors:true,roughness:.22}),12)
  eggs.forEach((_,i)=>shells.setColorAt(i,new T.Color(['#f4efe4','#b9784a','#c98d5e','#f4efe4','#a9683c'][i%5])))
  bed.position.copy(at)
  const all=[bed,shells,splats],lying=eggs.map(()=>LIES)
  for(const mesh of all){mesh.visible=false;mesh.frustumCulled=false;group.add(mesh)}
  const middle=new T.Vector3(),turn=new T.Quaternion(),scale=new T.Vector3(),back=new T.Matrix4(),put=new T.Object3D()
  let on=false
  const show=(loaded:boolean)=>{on=bed.visible=shells.visible=loaded;cat.visible=!loaded}
  return {
    eggs:{
      async load(){basket.fill();lying.fill(LIES);show(true)},
      left:basket.left,
      clear(){show(false)},
    } satisfies RideModel['eggs'],
    /** The trike was put somewhere else, or to a stop by no hit. */
    settle:basket.settle,
    update(dt:number){
      if(!on&&!splats.visible)return
      group.updateWorldMatrix(true,false)
      group.matrixWorld.decompose(middle,turn,scale)
      if(on)basket.ride(middle.copy(at).applyMatrix4(group.matrixWorld),turn,dt)
      back.copy(group.matrixWorld).invert()
      splats.visible=false
      eggs.forEach((e,i)=>{
        const broken=e.state==='broken'
        put.position.copy(e.at);put.quaternion.copy(e.turn);put.scale.setScalar(broken?0:1)
        if(e.state==='aboard')put.position.add(at)
        put.updateMatrix()
        shells.setMatrixAt(i,e.state==='falling'?put.matrix.premultiply(back):put.matrix)
        if(broken&&lying[i]>0){lying[i]-=dt;splats.visible=true}
        // It spreads as it lands, drawn out the way it flew.
        const wide=broken?.27*Math.min(1,.3+(LIES-lying[i])*9,Math.max(0,lying[i]/2)):0
        put.position.y+=.03;put.rotation.set(0,Math.atan2(e.way.x,e.way.z),0);put.scale.set(wide,.27*Math.min(1,wide*4),wide*(1+Math.min(1,.07*Math.hypot(e.way.x,e.way.z))))
        put.updateMatrix();splats.setMatrixAt(i,put.matrix.premultiply(back))
      })
      shells.instanceMatrix.needsUpdate=splats.instanceMatrix.needsUpdate=true
    },
  }
}
