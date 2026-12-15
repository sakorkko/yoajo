import * as T from 'three'
import {altitude} from './elevation.js'
import {paint} from './stage.js'
import town from './town.json' with {type:'json'}

// OSM 207839484 runs west to east. Positive lateral offsets face downstream.
const [[x0,z0],[x1,z1]]=town.bridge
const span=Math.hypot(x1-x0,z1-z0)
const ux=(x1-x0)/span,uz=(z1-z0)/span
const start=-28,end=span+28
function at(s,o,y){
  return new T.Vector3(x0+ux*s-uz*o,y,z0+uz*s+ux*o)
}
function bank(s){
  const p=at(s,0,0)
  return altitude(p.x,p.z)-.686
}
const west=bank(start),east=bank(end)
function deck(s){
  const t=(s-start)/(end-start)
  return west+(east-west)*t+1.8*Math.sin(Math.PI*t)+1.2*Math.min(1,(s-start)/21,(end-s)/14)
}
export const rails=[-3.99,3.99].map(o=>[start,end].map(s=>{
  const {x,z}=at(s,o,0)
  return [x,z]
}))

export function bridgeHeight(x,z){
  const s=(x-x0)*ux+(z-z0)*uz,o=(z-z0)*ux-(x-x0)*uz
  if(s<start||s>end||o< -5.8||o>4.5)return
  return deck(s)+(o< -3.8?.16:0)
}

export function addBridge(scene,lamps,asphalt){
  const shoreline=new T.Shape(town.river.map(([x,z])=>new T.Vector2(x,-z)))
  const water=new T.MeshBasicMaterial({color:0x183853})
  const time={value:0}
  water.onBeforeCompile=shader=>{
    shader.uniforms.seconds=time
    shader.vertexShader='varying vec3 riverPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n riverPos=(modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader='varying vec3 riverPos; uniform float seconds;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p=riverPos.xz;
      vec2 viewDir=normalize(cameraPosition.xz-p);
      float wave=sin(p.x*1.7+p.y*5.3+seconds*1.6+sin(p.y+p.x*.72))
        +sin(p.y*7.4-p.x*1.5+seconds+cos(p.x*.9-p.y));
      float glint=pow(max(0.,wave*.5),5.)*(1.-smoothstep(.15,1.2,length(fwidth(p))));
      float silver=pow(max(0.,dot(viewDir,vec2(.8,.6))),12.);
      diffuseColor.rgb+=vec3(.11,.23,.38)*(.1+glint)*(.32+silver);
      vec2 local=p-vec2(${x0},${z0});
      vec2 axis=vec2(${ux},${uz});
      float along=dot(local,axis);
      float across=dot(local,vec2(-axis.y,axis.x));
      float lamp=clamp(floor(along/${span/14}+.5),0.,14.)*${span/14};
      vec2 delta=vec2(along-lamp+wave,across+1.7);
      diffuseColor.rgb+=vec3(.82,.43,.13)*(.08+glint)/(1.+dot(delta,delta)*.014);
    `)
  }
  const river=new T.Mesh(new T.ShapeGeometry(shoreline),water)
  river.rotation.x=-Math.PI/2
  river.position.y=27.04
  river.onBeforeRender=()=>{time.value=performance.now()*.001}
  scene.add(river)

  const angle=-Math.atan2(uz,ux)
  const batches=new Map(),obj=new T.Object3D()
  const concrete=0x9ea5ae,metal=0xa8b5c3,blue=0x39536a
  function box(s,o,h,w,d,b,color,slope=0){
    obj.position.copy(at(s,o,deck(s)+h))
    obj.rotation.set(0,angle,slope,'YXZ')
    obj.scale.set(w,d,b);obj.updateMatrix()
    if(!batches.has(color))batches.set(color,[])
    batches.get(color).push(obj.matrix.clone())
  }
  const pos=[],uv=[],colors=[],indices=[]
  function band(a,b,l,r,h,tint){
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
      box(s,side*3.99,.7,step+.02,.26,.11,metal,slope)
      box(s,side*3.99,1.08,step+.02,.075,.09,metal,slope)
      for(const d of [a,s])box(d,side*3.99,.6,.095,1.02,.105,blue)
      if(i%3===0)box(s,side*3.928,.74,.18,.11,.015,0xffcf67)
      box(s,side*3.1,-1.23,step+.025,1.36,.41,blue,slope)
      box(s,side*3.1,-1.89,step+.025,.14,.84,metal,slope)
    }
    if(i>2&&i<sections-3)box(s,-.79,-.29,step+.02,.55,10.36,concrete,slope)
    box(s,-5.87,1.41,step+.02,.083,.09,metal,slope)
    box(s,-5.87,.69,.085,1.4,.09,metal)
    for(let k=0;k<8;k++)box(a+k*step/8,-5.87,.73,.027,1.32,.04,metal)
  }
  for(let i=0;i<=10;i++){
    const s=i*span/10
    box(s,-.68,-2.14,1.9,.61,9.7,concrete)
    for(const side of [-1,1])box(s,side*2.7,-7,1.68,9.6,2.1,concrete)
    box(s,-.68,.006,.12,.02,8.92,0x303743)
  }
  for(let i=0;i<=14;i++){
    const s=i*span/14
    box(s,-4.25,4.46,.133,8.92,.133,metal)
    box(s,-3.02,8.88,.11,.09,2.55,metal)
    box(s,-1.7,8.83,.38,.16,1.02,blue)
    box(s,-1.7,8.73,.32,.052,.89,0xfff1d4)
    lamps.push(at(s,-1.7,deck(s)+8.7))
  }
  for(const [color,matrices] of batches){
    const mat=color===0xffcf67||color===0xfff1d4?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.65})
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,matrices.length)
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.receiveShadow=true;mesh.castShadow=mat.isMeshStandardMaterial===true;scene.add(mesh)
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
    panel.position.copy(at(s,side*5.62,bank(s)+2.5))
    panel.rotation.y=angle-side*Math.PI/2
    const pole=new T.Mesh(new T.CylinderGeometry(.055,.055,2.8,8),new T.MeshStandardMaterial({color:metal}))
    pole.position.copy(panel.position);pole.position.y-=1.4
    scene.add(panel,pole)
  }
}
