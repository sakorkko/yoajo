import {obstacle} from './surfaces.js'
import {altitude} from './elevation.js'
import * as T from 'three'
import {paint,point,heading} from './stage.js'

export function scenery(scene,nearest){
  const box=new T.BoxGeometry()
  const batches=new Map(), dummy=new T.Object3D(), up=new T.Vector3(0,1,0)
  const tint=new T.Color()
  const structure=new T.MeshStandardMaterial({roughness:.72})
  const black=0x20232b,white=0xfefbf4,steel=0x7d8a93
  let origin,angle,section,scale=1,seed=1895
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function at(s,o){
    origin=point(s,o);angle=heading(s);section=Math.floor(s/240);scale=1
  }
  function record(geometry,color){
    dummy.position.multiplyScalar(scale).applyAxisAngle(up,-angle).add(origin)
    dummy.scale.multiplyScalar(scale);dummy.updateMatrix()
    if(!batches.has(section))batches.set(section,new Map())
    const batch=batches.get(section)
    if(!batch.has(geometry))batch.set(geometry,[])
    batch.get(geometry).push([dummy.matrix.clone(),color])
  }
  function part(geometry,x,y,z,w,h,d,color,roll=0,tilt=0){
    dummy.position.set(x,y,z);dummy.rotation.set(tilt,-angle,roll,'YXZ')
    dummy.scale.set(w,h,d);record(geometry,color)
  }
  const block=(...args)=>part(box,...args)
  function sign(x,y,z,w,h,map,rot=0){
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,side:T.DoubleSide}))
    m.position.set(x,y,z).applyAxisAngle(up,-angle).add(origin)
    m.rotation.y=rot-angle;scene.add(m)
  }
  const paints=[0x903231,0xcacdd0,0x354759,0xf0f0ee,0x27323a,0x62768a]
  const tire=new T.CylinderGeometry(.31,.31,.2,14).rotateZ(Math.PI/2)
  const hub=new T.CylinderGeometry(.19,.19,.215,12).rotateZ(Math.PI/2)
  // Parking rows at the markets, pharmacy, municipal hall and parish centre.
  for(const [x,z,bearing,count,distance] of [
    [1220,-812,-.12,12,140],[1226,-836,-.12,10,140],
    [1185,-618,-.15,8,340],[1175,-558,-.08,11,410],
    [1173,-503,-.1,4,451],[1164,-460,-.14,10,498],
    [1136,-467,-1.57,9,500],[1129,-394,-1.57,5,565],
    [1101,-320,.05,9,650],[1143,-190,-.49,10,764],[908,-27,.46,9,1180],
  ]){
    for(let i=0;i<count;i++){
      const a=x+i*2.88*Math.cos(bearing),b=z-i*2.88*Math.sin(bearing)
      origin=new T.Vector3(a,altitude(a,b)-.695,b)
      section=Math.floor(distance/240);angle=-bearing;scale=1
      block(-1.39,.012,0,.074,.016,4.92,0xbdbcb6)
      if(random()<.36||nearest(a,b).distance<5.4)continue
      angle+=random()>.5?Math.PI:0
      scale=.92+random()*.15
      obstacle(a,b,1.8*scale,4.24*scale,angle)
      const base=paints[Math.floor(random()*paints.length)],glass=0x253442
      const h=.42+.17*random()
      block(0,.27,0,1.58,.2,4.14,black)
      block(0,.61,0,1.79,.55,4.25,base)
      block(0,.92,.28,1.7,.16,3,base)
      block(0,.95+h*.5,.35,1.62,h,2.1,glass)
      block(0,1+h,.36,1.62,.11,2.13,base)
      block(0,1.12,-.96,1.61,.12,.87,glass,0,-.7)
      block(0,1.13,1.52,1.61,.12,.6,glass,0,1)
      for(const k of [-1,1]){
        block(k*.82,.96+h*.5,.38,.07,h,.11,black)
        block(k*.61,.71,-2.14,.47,.16,.042,0xe7e6cc)
        block(k*.62,.71,2.14,.43,.17,.04,0xa81917)
        for(const j of [-1,1]){
          part(tire,k*.835,.31,j*1.37,1,1,1,0x161719)
          part(hub,k*.835,.31,j*1.37,1,1,1,0x9499a2)
        }
        block(0,.54,k*2.14,.46,.115,.04,white)
      }
    }
  }
  for(const [s,side,label,bg,fg] of [[124,1,'Sale','#ffce22','#be2227'],[315,-1,'APTEEKKI','#168354','white'],[468,-1,'K-MARKET','#152c49','white']]){
    at(s,side*7.9)
    block(0,2.1,0,.24,4.2,.26,steel)
    block(0,4.3,0,3.8,1.18,.24,bg==='#ffce22'?0xffce22:0x29394d)
    const board=paint(768,240,(c,w,h)=>{
      c.fillStyle=bg;c.fillRect(0,0,w,h)
      c.fillStyle=fg;c.font='800 150px Barlow';c.textAlign='center'
      c.fillText(label,w/2,170,w-50)
    })
    sign(0,4.3,.13,3.8,1.18,board)
  }
  for(const batch of batches.values())for(const [geometry,instances] of batch){
    const mesh=new T.InstancedMesh(geometry,structure,instances.length)
    instances.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.setHex(color))
    })
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)
  }
}
