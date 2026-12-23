import * as T from 'three/webgpu'
import {daylight} from './daytime.js'
import {load} from './models.js'
import {paint} from './stage.js'
import {groundHeight} from './surfaces.js'
import {crossings,line,longest,onLand,rail,type Make} from './train.js'

// Draws the trains and the crossings with barriers. Each kind of vehicle is instanced, and only those in sight are drawn.
// Their lamps are flat glows that add light to the picture, since a light in the scene would cost every frame.

type Vector=T.Vector3
const up=new T.Vector3(0,1,0),frame=new T.Object3D()
frame.rotation.order='YXZ'
const REACH=700

/** Adds them once the game runs, so that loading does not wait for them. The function it returns draws the train where train.ts has it now. */
export async function addTrains(scene:T.Scene,renderer:T.WebGPURenderer,camera:T.PerspectiveCamera){
  const group=new T.Group(),posts=crossings.flatMap(c=>c.posts.map(p=>({...p,c}))),shine=new T.MeshBasicMaterial({color:0xfff6e4})
  const crowd=async(name:string,max:number)=>(await load(name)).map(({geometry,material})=>{
    const mesh=new T.InstancedMesh(geometry,material.name==='headglow'?shine:material,max)
    mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.count=0
    group.add(mesh)
    return mesh
  })
  const [loco,coach,timber,bogies,stands,booms]=await Promise.all([
    crowd('train-loco',longest.loco),crowd('train-coach',longest.coach),crowd('train-timber',longest.timber),
    crowd('train-bogie',2*(longest.loco+Math.max(longest.coach,longest.timber))),crowd('crossing-post',posts.length),crowd('crossing-boom',posts.length),
  ])
  const wagons:Record<Make,T.InstancedMesh[]>={loco,coach,timber}
  const push=(meshes:T.InstancedMesh[])=>{
    frame.updateMatrix()
    for(const mesh of meshes)mesh.setMatrixAt(mesh.count++,frame.matrix)
  }

  // Every glow is one quad of a soft round picture: a lamp's halo turned to the camera, or light that lies on the ground.
  // Opaque grey rather than see-through white, whose dark steps would show as rims at night.
  const soft=paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    for(let i=0;i<=20;i++){
      const r=i/20,level=255*((1-r)**2*(.12+.88*Math.exp(-r*11)))**(1/2.2)
      g.addColorStop(r,`rgb(${level} ${level} ${level})`)
    }
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
  const glows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,fog:false}),64)
  const lenses=new T.InstancedMesh(new T.CircleGeometry(.105,18),new T.MeshBasicMaterial(),3*posts.length)
  for(const mesh of [glows,lenses]){mesh.frustumCulled=false;mesh.setColorAt(0,new T.Color(0));group.add(mesh)}
  const tint=new T.Color(),matrix=new T.Matrix4(),size=new T.Vector3(),basis=new T.Matrix4(),turn=new T.Quaternion()
  // What of a glow comes through the air from `p`.
  const through=(p:Vector)=>Math.exp(-((camera.position.distanceTo(p)*((scene.fog as T.FogExp2).density)*.75)**2))
  function glow(p:Vector,color:number,level:number,w:number,h:number,facing:T.Quaternion){
    if(level<.004||glows.count>=64)return
    glows.setMatrixAt(glows.count,matrix.compose(p,facing,size.set(w,h,1)))
    glows.setColorAt(glows.count++,tint.set(color).multiplyScalar(level*through(p)))
  }
  const lamp=new T.Vector3(),eye=new T.Vector3()
  // A lamp's halo, drawn a little towards the camera and seen from the side it shines to. From afar it stays a clear point.
  function halo(p:Vector,way:Vector,color:number,level:number,width:number){
    eye.copy(camera.position).sub(p)
    const far=eye.length()
    eye.divideScalar(far)
    const facing=T.MathUtils.smoothstep(eye.dot(way),-.05,.45)
    glow(lamp.copy(p).addScaledVector(eye,Math.min(.6,far*.3)),color,level*facing,width+far*.022,width+far*.022,camera.quaternion)
  }

  posts.forEach(({x,z,angle})=>{
    frame.position.set(x,groundHeight(x,z,undefined,false)-.02,z);frame.rotation.set(0,-angle,0);frame.scale.setScalar(1)
    push(stands)
  })
  // The renderer makes the pipelines before the first train needs them.
  await renderer.compileAsync(group,camera,scene)
  scene.add(group)

  const a=new T.Vector3(),b=new T.Vector3(),way=new T.Vector3(),right=new T.Vector3(),p=new T.Vector3(),ahead=new T.Vector3()
  function drawTrain(night:number){
    const {train}=line
    if(!train)return
    const {dir}=train
    // A vehicle hangs between two points of the rails, `front` and `rear`.
    const hang=(front:number,rear:number)=>{
      rail(front,a);rail(rear,b)
      way.copy(a).sub(b).normalize()
      frame.position.copy(a).add(b).multiplyScalar(.5)
      frame.rotation.set(Math.asin(way.y),Math.atan2(-way.x,-way.z),0)
    }
    camera.getWorldDirection(ahead)
    train.wagons.forEach(({make,s,pivot,wheel,length},i)=>{
      if(!onLand(s))return
      hang(s+dir*pivot/2,s-dir*pivot/2)
      const off=p.copy(frame.position).sub(camera.position),far=off.length()
      // What lies behind the camera is drawn only as near as its shadow may show.
      if(far>REACH||far>60&&off.dot(ahead)<-20)return
      frame.scale.setScalar(1)
      push(wagons[make])
      right.crossVectors(way,up).normalize()
      const at=(x:number,y:number,z:number)=>p.copy(frame.position).addScaledVector(right,x).addScaledVector(up,y).addScaledVector(way,z)
      const flat=(tilt:number)=>turn.setFromRotationMatrix(basis.makeBasis(right,way,eye.crossVectors(right,way))).multiply(new T.Quaternion().setFromAxisAngle(up,tilt))
      if(make==='loco'){
        const level=.25+.75*night
        for(const x of [-1,1])halo(at(x,1.7,9.02),way,0xffedcc,1.5*level,3.2)
        halo(at(0,3.62,8),way,0xffedcc,1.2*level,2.6)
        // The light on the track ahead, and in the air over it.
        flat(0)
        glow(at(0,.1,30),0xffe6bd,.5*night,11,62,turn)
        glow(at(0,.12,17),0xffe6bd,.4*night,6,22,turn)
        // This one stands on edge along the track and turns about it towards the camera.
        const side=eye.copy(camera.position).sub(at(0,2,34)).cross(way).normalize()
        turn.setFromRotationMatrix(basis.makeBasis(way,side,right.clone().crossVectors(way,side)))
        glow(p,0xffe6bd,.16*night,60,7,turn)
      }else if(make==='coach')for(const x of [-1,1]){
        // The windows' light on the ground beside.
        flat(x*.16)
        glow(at(x*4.2,-.42,0),0xffb469,.42*night,8,30,turn)
      }
      if(i===train.wagons.length-1)for(const x of [-1,1])halo(at(x*1.1,make==='coach'?4.1:1.35,-length/2+.2),way.clone().negate(),0xff1a10,.35+.65*night,1.1)
      const {x,y,z}=frame.position,pitch=frame.rotation.x
      for(const k of [-1,1]){
        const m=s+k*pivot/2
        hang(m+dir*1.25,m-dir*1.25)
        frame.scale.set(1,wheel,wheel)
        push(bogies)
      }
      frame.position.set(x,y,z);frame.rotation.x=pitch
    })
  }
  const out=new T.Vector3()
  function drawCrossings(night:number,now:number){
    posts.forEach(({x,z,angle,reach,c},i)=>{
      if(Math.hypot(x-camera.position.x,z-camera.position.z)>REACH)return
      const y=groundHeight(x,z,undefined,false)-.02,sin=Math.sin(angle),cos=Math.cos(angle)
      // From beside the post towards the driver it stops.
      const at=(o:number,h:number,back:number)=>p.set(x+cos*o-sin*back,y+h,z+sin*o+cos*back)
      at(-.1,1.02,-.3);frame.position.copy(p)
      frame.rotation.set(0,Math.PI-angle,0);frame.rotateZ((1-c.down)*Math.PI*.485)
      frame.scale.set((reach+.15)/3,1,1)
      push(booms)
      out.set(-sin,0,cos)
      const red=c.lit>0,phase=Math.floor(now*1.8)%2,near=camera.position.distanceTo(p)<REACH
      const lights:[number,number,number,boolean][]=[[-.21,2.5,0xff1408,red&&!phase],[.21,2.5,0xff1408,red&&!!phase],[0,2.2,0xe8f2ff,!red&&now%1.4<.7]]
      lights.forEach(([o,h,color,on],k)=>{
        at(o,h,.105)
        turn.setFromAxisAngle(up,-angle)
        lenses.setMatrixAt(3*i+k,matrix.compose(p,turn,size.setScalar(1)))
        lenses.setColorAt(3*i+k,tint.set(color).multiplyScalar(on?1:.035))
        if(on&&near)halo(p,out,color,(k<2?.9:.3)*(.15+.85*night),k<2?1.3:.7)
      })
    })
  }
  let now=0,last=performance.now()
  return ()=>{
    const time=performance.now()
    now+=Math.min(.1,(time-last)/1000);last=time
    const night=1-daylight.value,moving=[...Object.values(wagons).flat(),...bogies,...booms,glows]
    for(const mesh of moving)mesh.count=0
    drawTrain(night);drawCrossings(night,now)
    const some=booms[0].count>0
    for(const mesh of [...stands,lenses])mesh.visible=some
    for(const mesh of moving){mesh.visible=mesh.count>0;if(mesh.visible)mesh.instanceMatrix.needsUpdate=true}
    if(some)lenses.instanceMatrix.needsUpdate=lenses.instanceColor!.needsUpdate=true
    if(glows.visible)glows.instanceColor!.needsUpdate=true
  }
}
