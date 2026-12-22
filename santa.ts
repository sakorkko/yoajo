import * as T from 'three/webgpu'
import {abs,attribute,cameraPosition,cos,exp,float,fract,hash,instanceIndex,length,modelWorldMatrix,positionGeometry,positionLocal,sin,smoothstep,time,uniform,uv,vec2,vec3,vec4} from 'three/tsl'
import {day} from './daytime.js'
import {nearest} from './driving.js'
import type {Egg,Models,Moment} from './eggs.js'
import {bell} from './eggSounds.js'
import {altitude} from './elevation.js'
import {winter} from './season.js'
import {find,say} from './secrets.js'
import {cover,groundHeight,region} from './surfaces.js'
import {carOffset} from './walking.js'

// Joulupukki crosses the sky on a rare winter night. Whoever keeps up with him in the helicopter gets a present, which
// falls onto the nearest road. `?joulupukki` in the address brings him at once.
const soon=new URLSearchParams(location.search).has('joulupukki')
const SPEED=22,FAR=380,CLOSE=60,PATIENCE=5
/** The present on the ground, for the radar. */
export const drop:{at?:{x:number,z:number}}={}
const between=(a:number,b:number)=>a+(b-a)*Math.random()
const inside=(x:number,z:number,edge:number)=>x>region.x+edge&&x<region.x+region.w-edge&&z>region.z+edge&&z<region.z+region.h-edge
// The churches and their graves are left in peace.
const churchyard=(x:number,z:number)=>Math.hypot(x-815,z-120)<145

/** Where on a road a present let go at (x, z) comes down: under the sleigh, or further along its way. */
function landing(x:number,z:number,dx:number,dz:number){
  for(let on=0;on<1500;on+=30){
    const at=nearest(x+dx*on,z+dz*on)
    if(!churchyard(at.x,at.z)&&cover(at.x,at.z)==='road')return at
  }
  return nearest(x,z)
}

/** His comings and goings, without a scene. */
export function createSanta(){
  const s={
    wait:soon?0:between(180,480),
    // `near` is how long the helicopter has kept up with him, `given` whether he has dropped a present this time.
    flight:undefined as {x:number,y:number,z:number,dx:number,dz:number,climb:number,near:number,given:boolean}|undefined,
    gift:undefined as {x:number,y:number,z:number,from:T.Vector3,to:T.Vector3,t:number,time:number}|undefined,
    /** Moves him and his present; returns true when the player opens it. */
    step({dt,p,v,walker,racing}:Omit<Moment,'camera'|'photo'|'honking'>){
      if(!winter)s.gift=drop.at=undefined
      if(!winter||day||racing)s.flight=undefined
      else if(s.flight)fly(s.flight,dt,p,!!v.ride.flies&&!walker.active&&v.height>5)
      else if((s.wait-=dt)<0)s.flight=arrive(p,walker.active?walker.yaw:v.angle)
      const g=s.gift
      if(!g)return false
      if(g.t<1){
        g.t=Math.min(1,g.t+dt/g.time)
        const sway=Math.sin(g.t*g.time*1.7)*1.6*Math.min(1,(1-g.t)*4)
        g.x=T.MathUtils.lerp(g.from.x,g.to.x,g.t)+sway;g.y=T.MathUtils.lerp(g.from.y,g.to.y,g.t);g.z=T.MathUtils.lerp(g.from.z,g.to.z,g.t)
        return false
      }
      const away=walker.active?Math.hypot(p.x-g.x,p.z-g.z)-.8:carOffset(g.x,g.z,v).d
      if(racing||away>2.4||Math.abs(p.y-g.y)>4)return false
      s.gift=drop.at=undefined
      return true
    },
  }
  // He comes from about where the player is looking, and passes a little to one side.
  function arrive(p:T.Vector3,heading:number){
    let x=p.x,z=p.z
    for(let turn=between(-.4,.4),i=0;i<12&&!(i&&inside(x,z,40));i++,turn+=.55){x=p.x+Math.sin(heading+turn)*FAR;z=p.z-Math.cos(heading+turn)*FAR}
    const side=between(25,45)*Math.sign(Math.random()-.5),l=Math.hypot(p.x-x,p.z-z),a=Math.atan2(p.x-x,z-p.z)+side/l
    return {x,z,y:Math.min(134,Math.max(altitude(p.x,p.z),altitude(x,z))+between(60,75)),dx:Math.sin(a),dz:-Math.cos(a),climb:0,near:0,given:false}
  }
  function fly(f:NonNullable<typeof s.flight>,dt:number,p:T.Vector3,chased:boolean){
    f.x+=f.dx*SPEED*dt;f.z+=f.dz*SPEED*dt
    const away=Math.hypot(f.x-p.x,f.z-p.z),leaving=(f.x-p.x)*f.dx+(f.z-p.z)*f.dz>0
    if(f.climb||leaving&&away>450||!inside(f.x,f.z,60)&&(f.x-region.x-region.w/2)*f.dx+(f.z-region.z-region.h/2)*f.dz>0)f.climb=Math.min(26,f.climb+9*dt)
    f.y+=f.climb*dt
    if(f.y>330){s.flight=undefined;s.wait=soon?15:between(480,840);return}
    if(!chased||f.given||s.gift||Math.hypot(away,f.y-p.y)>CLOSE||(f.near+=dt)<PATIENCE)return
    f.given=true
    const {x,z}=landing(f.x,f.z,f.dx,f.dz),from=new T.Vector3(f.x,f.y,f.z),to=new T.Vector3(x,groundHeight(x,z),z)
    s.gift={x:from.x,y:from.y,z:from.z,from,to,t:0,time:(from.y-to.y)/9}
    drop.at={x,z}
    say('santaDrop')
  }
  return s
}

// Golden points: `spots` gives each its place in the parent's frame and its size, from two random numbers of its own.
function sparkles(count:number,spots:(a:T.Node<'float'>,b:T.Node<'float'>)=>{at:T.Node<'vec3'>,size:T.Node<'float'>}){
  const material=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending})
  const a=hash(instanceIndex),b=hash(instanceIndex.add(977)),{at,size}=spots(a,b),r=length(uv().sub(.5)).mul(2)
  material.positionNode=at
  // From afar they shrink no further than a star.
  const apart=cameraPosition.sub(modelWorldMatrix.mul(vec4(at,1)).xyz).length()
  material.scaleNode=size.mul(apart.div(55).max(1))
  material.colorNode=vec3(1,.74,.3).mul(1.7)
  material.opacityNode=exp(r.mul(r).mul(-14)).add(exp(r.mul(-5)).mul(.35)).mul(smoothstep(1,.6,r))
  const sprite=new T.Sprite(material)
  sprite.count=count;sprite.frustumCulled=false
  return sprite
}
const cord=(material:T.Material,...points:[number,number,number][])=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),12,.016,5),material)

export function addSanta(scene:T.Scene,models:Models):Egg{
  const santa=createSanta(),team=new T.Group()
  team.rotation.order='YXZ'
  const put=(model:Models['lahja'],to:T.Object3D)=>{for(const {geometry,material} of model)to.add(new T.Mesh(geometry,material))}
  put(models.joulupukki,team)

  // Two pairs of reindeer at a gallop: the legs reach out and gather, and the body rocks over them.
  const hide=new T.MeshStandardNodeMaterial({vertexColors:true}),pbr=attribute<'vec2'>('pbr','vec2'),p=positionGeometry
  hide.roughnessNode=pbr.x;hide.metalnessNode=pbr.y
  hide.emissiveNode=attribute<'vec3'>('color','vec3').mul(.09)
  const beat=time.mul(9.5).add(instanceIndex.toFloat().mul(1.9)),leg=smoothstep(.95,.1,p.y),rear=smoothstep(-.1,.1,p.z)
  const reach=sin(beat.add(rear.mul(2.5)).add(smoothstep(-.05,.05,p.x).mul(.5)))
  hide.positionNode=positionLocal.add(vec3(0,sin(beat).mul(p.z).mul(.1).add(cos(beat).mul(.07)).add(leg.mul(float(1).sub(abs(reach))).mul(.2)),leg.mul(reach).mul(.42)))
  const deer=new T.InstancedMesh(models.reindeer[0].geometry,hide,4),spot=new T.Matrix4()
  deer.frustumCulled=false
  const pairs=[-3.7,-6.2]
  pairs.forEach((z,i)=>[-.5,.5].forEach((x,k)=>deer.setMatrixAt(i*2+k,spot.makeTranslation(x,.1,z))))
  team.add(deer)
  const leather=new T.MeshStandardMaterial({color:0x6a3a1c,roughness:.7,emissive:0x2a1406})
  for(const s of [-1,1]){
    team.add(cord(leather,[s*.23,1.2,-.32],[s*.35,1.32,-1.9],[s*.4,1.3,-3.2],[s*.34,1.45,-4.4]),cord(leather,[s*.3,.55,-1.5],[s*.72,.85,-3],[s*.78,1.02,-4],[s*.74,1,-5.6],[s*.76,1.05,-6.5]))
    for(const z of pairs)team.add(cord(leather,[s*.24,1.05,z-.35],[s*.5,1.32,z-.32],[s*.77,1.05,z-.35],[s*.5,.74,z-.3],[s*.24,1.05,z-.35]))
  }
  // Rudolf, who leads.
  const red=new T.Mesh(new T.SphereGeometry(.055,20,14),new T.MeshStandardMaterial({color:0xff2010,emissive:0xff1a08,emissiveIntensity:4}))
  red.position.set(.5,1.4,-7.4);team.add(red)
  // The dust stays where he passed, so it streams back at his own speed and sinks.
  team.add(sparkles(150,(a,b)=>{
    const life=fract(time.mul(SPEED/66).add(a)),wide=life.mul(2.4).add(.35)
    return {
      at:vec3(sin(b.mul(39)).mul(wide),cos(b.mul(71)).mul(wide).add(.6).sub(life.mul(life).mul(5)),life.mul(66).add(.6)),
      size:float(1).sub(life).mul(b.mul(.5).add(.35)).mul(sin(time.mul(11).add(b.mul(90))).mul(.35).add(.75)),
    }
  }))
  // His lanterns, from afar.
  team.add(sparkles(1,()=>({at:vec3(0,1,-1),size:float(1.6)})))
  team.visible=false

  const box=new T.Group(),burst=uniform(0),shower=new T.Group()
  put(models.lahja,box)
  box.add(sparkles(16,(a,b)=>{
    const life=fract(time.mul(.35).add(a))
    return {at:vec3(sin(b.mul(40)).mul(.75),life.mul(2.6).add(.1),cos(b.mul(40)).mul(.75)),size:sin(life.mul(3.14)).mul(.22)}
  }))
  const halo=sparkles(1,()=>({at:vec3(0,.5,0),size:sin(time.mul(2)).mul(.5).add(4.6)}))
  halo.material.opacityNode=exp(length(vec2(uv().sub(.5))).mul(-9)).sub(.012).max(0).mul(smoothstep(.36,.52,uv().y)).mul(.45)
  box.add(halo)
  shower.add(sparkles(70,(a,b)=>{
    const turn=b.mul(77),out=a.mul(3.4).add(.6).mul(float(1).sub(exp(burst.mul(-2.2))))
    return {at:vec3(sin(turn).mul(out),.6,cos(turn).mul(out)).add(vec3(0,a.mul(-3).add(5.4).mul(burst).sub(burst.mul(burst).mul(2.3)),0)),size:float(1).sub(burst.div(1.8)).max(0).mul(b.mul(.3).add(.2))}
  }))
  box.visible=shower.visible=false
  scene.add(team,box,shower)

  let ring=0
  return now=>{
    const {dt,camera}=now,{x,y,z}=box.position,opened=santa.step(now),{flight:f,gift:g}=santa
    team.visible=!!f
    if(f){
      const t=performance.now()/1000
      team.position.set(f.x,f.y+Math.sin(t*1.1)*.7,f.z)
      team.rotation.set(Math.cos(t*1.1)*.03+Math.atan(f.climb/SPEED)*.7,-Math.atan2(f.dx,-f.dz),Math.sin(t*.7)*.05)
      const near=1-camera.position.distanceTo(team.position)/300
      // Before the first key or click the browser would save the bells up and play them all at once.
      if((ring-=dt)<0&&near>0&&navigator.userActivation?.hasBeenActive){
        ring=.13+(Math.random()<.2?.12:0)
        bell(2050+Math.random()*750,.05*near*near,0,.28)
      }
    }
    box.visible=!!g
    if(g){box.position.set(g.x,g.y,g.z);box.rotation.set(g.t<1?.12*Math.sin(g.t*g.time*1.7):0,g.t*5,0)}
    if(opened){shower.position.set(x,y,z);burst.value=0;shower.visible=true;find('santa');say('santaGift')}
    if(shower.visible&&(burst.value+=dt)>1.8)shower.visible=false
  }
}
