import * as T from 'three/webgpu'
import {cameraPosition,diffuseColor,distance,dot,exp,float,instancedBufferAttribute,materialColor,materialOpacity,modelWorldMatrix,modelWorldMatrixInverse,positionLocal,smoothstep,texture,uniform,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import type {Vehicle} from './driving.js'
import {daylight,fade,moonlight,night} from './daytime.js'
import {bounds,paint} from './stage.js'
import type {Contact} from './trails.js'
import {winter} from './season.js'
import {air,wet} from './weather.js'

// Right-hand headlamp and tail-lamp centres of each car the player can drive, in glb space.
export const lampsAt={
  r32:{head:[.52,.631,-2.1],tail:[.556,.76,2.18]},
  w124:{head:[.58,.69,-2.2],tail:[.62,.68,2.62]},
  felicia:{head:[.58,.64,-1.92],tail:[.62,.7,1.87]},
  'parked-car':{head:[.68,.67,-2],tail:[.7,.85,2.08]},
  'car-estate':{head:[.72,.72,-2.32],tail:[.78,1,2.4]},
  'car-saloon':{head:[.71,.73,-2.22],tail:[.76,.91,2.3]},
  'car-suv':{head:[.73,.88,-2.16],tail:[.72,1.1,2.24]},
  'car-van':{head:[.76,.86,-2.34],tail:[.88,1.4,2.46]},
  'car-pickup':{head:[.72,.96,-2.58],tail:[.88,1.16,2.7]},
}

/** How thick the air is with drops, 0 to 1, in mist, winter fog or rain: how much of a lamp's light shows beside the lamp. mist.ts sets it. */
export const murk=uniform(0)
/** What the lamps near the camera give to thick fog around it, which shows when there is no moon. */
export const lampGlow=new T.Color(0)

/** The lamps of buildings, which `lighting` shows a few at a time: a light in the scene costs every pixel on the screen, however far off it is. Add to these, never to the scene. */
export const buildingLights:T.PointLight[]=[]

/** The player's headlights as reflectors see them. */
export const lampAt=uniform(new T.Vector3()),lampDir=uniform(new T.Vector3())
// The nearest street lamps: where, and how bright from 0 to 1.
const street=Array.from({length:3},()=>uniform(new T.Vector4()))
const lampLight=uniform(new T.Color(0))
/** Tells `headlight` how the ride's lamps shine now. */
export const shine=([lamp]:T.SpotLight[])=>{lampLight.value.copy(lamp.color).multiplyScalar(Math.min(1,lamp.intensity/50))}
/** The headlights' light on something small in the air at `p`. */
export const headlight=(p:T.Node<'vec3'>)=>{
  const ray=p.sub(lampAt),far=ray.length()
  return lampLight.rgb.mul(smoothstep(.8,.97,dot(ray.div(far.max(.1)),lampDir))).mul(exp(far.mul(-.055)))
}
/** All the light on something small in the air at `p` that has no shading, such as a snowflake: the sky's, the headlights' and the street lamps'. */
export const airlight=(p:T.Node<'vec3'>)=>street.reduce((sum,lamp)=>sum.add(vec3(1,.66,.33).mul(lamp.w).mul(smoothstep(20,2,distance(p,lamp.xyz))).mul(night)),air.rgb.add(headlight(p))).min(1.1).toVarying()

export function lighting(scene:T.Scene,car:T.Object3D,lamps:T.Vector3[],paving:T.MeshStandardNodeMaterial[],coupes:Partial<Record<keyof typeof lampsAt,T.Object3D>>={}){
  const glow=paint(128,128,c=>{
    const radial=c.createRadialGradient(64,64,0,64,64,64)
    for(const [r,a] of [[0,1],[.08,.68],[.28,.25],[.6,.07],[1,0]])radial.addColorStop(r,'rgba(255,255,255,'+a+')')
    c.fillStyle=radial;c.fillRect(0,0,128,128)
  })
  const halo=new T.SpriteMaterial({map:glow,color:0xffc777,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.75})
  const haloPos=new Float32Array(lamps.length*3)
  const spillW=bounds.w,spillH=bounds.h
  const canvas=paint(2048,2048,c=>{
    c.fillStyle='black';c.fillRect(0,0,2048,2048)
    c.save();c.scale(2048/spillW,2048/spillH)
    for(let i=0;i<lamps.length;i++){
      const p=lamps[i]
      const x=p.x-bounds.x,z=p.z-bounds.z
      const pool=c.createRadialGradient(x,z,0,x,z,19)
      pool.addColorStop(0,'#ffb25d');pool.addColorStop(.42,'#ba8144');pool.addColorStop(1,'#00000000')
      c.fillStyle=pool;c.fillRect(x-19,z-19,38,38)
      haloPos[i*3]=p.x;haloPos[i*3+1]=p.y;haloPos[i*3+2]=p.z
    }
    c.restore()
  })
  const lampHalo=new T.SpriteNodeMaterial({color:0xffc777,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  const lampAt=instancedBufferAttribute<'vec3'>(new T.InstancedBufferAttribute(haloPos,3))
  lampHalo.positionNode=lampAt
  // In mist, fog and rain the lamp blazes and a wide, faint ring of light grows round it. Rings far off are dimmer, or a row of them would run into one.
  const wide=murk.mul(1.4).add(1),off=uv().sub(.5),inner=off.length().mul(2).oneMinus().max(0)
  const ring=inner.pow(4).mul(.26).div(varying(distance(cameraPosition,lampAt).mul(.012).add(1))).add(inner.pow(22).mul(.9))
  lampHalo.scaleNode=wide.mul(6)
  lampHalo.colorNode=materialColor.mul(texture(glow,off.mul(wide).add(.5).clamp(0,1)).a.mul(.75).add(ring.mul(murk)))
  fade(lampHalo)
  const halos=new T.Sprite(lampHalo)
  halos.count=lamps.length;halos.frustumCulled=false
  halos.matrixAutoUpdate=false;halos.updateMatrix()
  scene.add(halos)
  canvas.wrapS=canvas.wrapT=T.ClampToEdgeWrapping
  // Bake distant lamp pools into the paving and the grass beside it. Only nearby lamps need real-time specular.
  const spill=texture(canvas,vec2(positionLocal.x.sub(bounds.x).div(spillW),positionLocal.z.sub(bounds.z).div(spillH).oneMinus())).rgb
  for(const material of paving)material.emissiveNode=spill.mul(diffuseColor.rgb).mul(1.12).mul(night)
  const lights=Array.from({length:3},()=>{
    const light=new T.PointLight(0xffc285,0,27,2)
    scene.add(light);return light
  })
  const near=Array.from({length:4},()=>{
    const light=new T.PointLight()
    scene.add(light);return light
  })
  const shade=paint(128,128,c=>{
    c.fillStyle='black'
    c.filter='blur(8px)'
    c.fillRect(20,19,88,90)
  })
  const contact=new T.Mesh(new T.PlaneGeometry(3.12,6.12),new T.MeshBasicMaterial({
    map:shade,transparent:true,opacity:.91,depthWrite:false,
  }))
  contact.rotation.x=-Math.PI/2;contact.position.y=.045
  car.add(contact)
  const neon=new T.Mesh(new T.PlaneGeometry(5.8,8.5),new T.MeshBasicMaterial({
    map:glow,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  }))
  fade(neon.material)
  neon.rotation.x=-Math.PI/2;neon.position.y=.066;car.add(neon)
  // A lamp's glow is drawn .8 m towards the camera, so the bodywork around the lamp does not cut into it, and only
  // from the side the lamp faces: `way` is the sign of its local z.
  const flare=(color:T.ColorRepresentation,opacity:number,way:number)=>{
    const material=new T.SpriteNodeMaterial({map:glow,color,opacity,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
    const eye=modelWorldMatrixInverse.mul(vec4(cameraPosition,1)).xyz
    material.positionNode=eye.mul(float(.8).div(distance(cameraPosition,modelWorldMatrix.mul(vec4(0,0,0,1)).xyz)))
    material.opacityNode=materialOpacity.mul(smoothstep(-.2,.5,eye.normalize().z.mul(way)))
    return material
  }
  const red=flare(0xff0320,.38,1),front=flare(0xbdeaff,.32,-1)
  // Each car carries its own lamps; the renderer skips those of the hidden cars.
  let neonColor:T.ColorRepresentation=0x10efff
  const unders:T.PointLight[]=[],tails:T.PointLight[]=[]
  function rig(model:keyof typeof lampsAt,coupe:T.Object3D,underglow=true){
    const {head:[hx,hy,hz],tail:[tx,ty,tz]}=lampsAt[model]
    const tail=new T.PointLight(0xff0729,2,4,1.65)
    tail.position.set(0,.6,tz+.5)
    coupe.add(tail)
    tails.push(tail)
    if(underglow){
      const under=new T.PointLight(neonColor,6,3.8,1.8)
      under.position.y=.24
      coupe.add(under)
      unders.push(under)
    }
    for(const side of [-1,1]){
      const lamp=new T.SpotLight(0xcceaff,155,56,.48,.8,1.32)
      lamp.position.set(hx*side,hy,hz)
      lamp.target.position.set(side*1.72,-.44,-17)
      const rear=new T.Sprite(red),head=new T.Sprite(front)
      rear.position.set(tx*side,ty,tz);rear.scale.set(1.86,1.06,1)
      head.position.copy(lamp.position);head.scale.set(2.2,1.2,1)
      coupe.add(lamp,lamp.target,rear,head)
    }
  }
  for(const [model,coupe] of Object.entries(coupes))if(coupe)rig(model as keyof typeof lampsAt,coupe)
  const smoke=Array.from({length:32},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,color:0xb0c3dc}))
    sprite.visible=false
    scene.add(sprite)
    return sprite
  })
  let puff=0,interval=0
  const top=[0,0,0],glowing=new T.Color(),sodium=new T.Color(1,.6,.3).multiplyScalar(.035)
  return {
    rig,
    tint(color:T.ColorRepresentation){
      neonColor=color
      for(const under of unders)under.color.set(color)
      neon.material.color.set(color)
    },
    // `skid` is a rear wheel while the tyres slide.
    update({airborne,ride}:Vehicle,braking:boolean,skid:Contact|undefined,dt:number,focus:T.Vector3){
      neon.visible=!airborne&&ride.options.includes('neon')
      contact.visible=!airborne&&!!ride.shadow
      if(ride.shadow)contact.scale.set(...ride.shadow,1)
      for(const sprite of smoke)if(sprite.visible){
        sprite.scale.addScalar(dt*2.7)
        sprite.position.y+=dt*.58
        sprite.material.opacity-=dt*.42
        if(sprite.material.opacity<=0)sprite.visible=false
      }
      interval+=dt
      if(!airborne&&skid&&interval>.046){
        interval=0
        for(const side of [-1,1]){
          const sprite=smoke[puff++%smoke.length]
          sprite.position.set(side*(Math.abs(skid[0])+Math.random()*.16),.24,skid[1]+.14)
          car.localToWorld(sprite.position)
          sprite.scale.setScalar(.93)
          sprite.material.opacity=.46
          sprite.visible=true
        }
      }
      let d0=Infinity,d1=Infinity,d2=Infinity,i0=0,i1=0,i2=0
      for(let i=0;i<lamps.length;i++){
        const d=lamps[i].distanceToSquared(focus)
        if(d<d0){d2=d1;i2=i1;d1=d0;i1=i0;d0=d;i0=i}
        else if(d<d1){d2=d1;i2=i1;d1=d;i1=i}
        else if(d<d2){d2=d;i2=i}
      }
      top[0]=i0;top[1]=i1;top[2]=i2
      for(let i=0;i<3;i++){
        const p=lamps[top[i]]
        lights[i].position.copy(p)
        const share=T.MathUtils.smoothstep(29-focus.distanceTo(p),0,13)
        lights[i].intensity=155*(1-daylight.value)*share
        street[i].value.set(p.x,p.y,p.z,share)
      }
      glowing.copy(lampLight.value).multiplyScalar(.012).lerp(sodium,top.reduce((sum,n)=>sum+T.MathUtils.smoothstep(60-focus.distanceTo(lamps[n]),0,45),0)/3)
      lampGlow.lerp(glowing.multiplyScalar(T.MathUtils.smoothstep(murk.value,.65,1)),1-Math.exp(-dt))
      const order=buildingLights.map(light=>({light,d:light.position.distanceTo(focus)})).sort((a,b)=>a.d-b.d)
      for(const [i,shown] of near.entries()){
        const {light,d}=order[i]
        shown.position.copy(light.position);shown.color.copy(light.color)
        shown.distance=light.distance;shown.decay=light.decay
        // Dark by the time the next one off takes its place.
        shown.intensity=light.intensity*(1-daylight.value)*T.MathUtils.smoothstep(order[near.length].d-d,0,6)
      }
      red.opacity=braking?.9:.38
      for(const tail of tails)tail.intensity=(braking?4:1.2)*(1-.7*Math.max(daylight.value,winter?0:wet.value))
    }
  }
}
