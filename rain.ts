import * as T from 'three/webgpu'
import {cameraPosition,cross,dot,float,floor,fract,hash,instanceIndex,int,ivec2,length,max,min,mix,mod,normalize,positionGeometry,sin,smoothstep,step,texture,textureLoad,uint,uniform,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import {daylight} from './daytime.js'
import {altitude} from './elevation.js'
import {landmarks,roofs} from './landmarks.js'
import {buildingLights} from './lights.js'
import {cover,groundHeight,inside} from './surfaces.js'
import town from './town.js'
import {blown,flash,rain,wind} from './weather.js'

// Falling rain around the camera: streaks, splashes on the ground, sheets of rain drifting by in a storm and drops on
// the lens. All of it is worked out from uniforms in the shaders; only the heights below go to the GPU, now and then.

type Vec2=T.Node<'vec2'>
type Vec3=T.Node<'vec3'>
type Float=T.Node<'float'>
type Point=[x:number,z:number]
const STREAKS=18000,SPLASHES=5000,SHEETS=16,DROPS=26
/** How long a streak a drop draws, in seconds of its flight past the camera. */
const EXPOSURE=.026
/** The height of the topmost surface, in SIDE by SIDE cells of CELL metres round the camera. */
const SIDE=64,CELL=.75,REACH=(SIDE/2-1)*CELL
/** The river's surface. */
const RIVER=27.05
/** How much of the light that falls on a drop reaches the eye. */
const SCATTER=.05

// What one can stand or drive under: the roofs on posts of the map, and the canopy over the pumps of SEO, which only its model has.
const covers=town.buildings.filter(([,name])=>roofs.has(name)).map(([,,outline])=>outline)
for(const [,name,[[x,z],[u,v]]] of town.buildings)if(name===landmarks.seo.at[0]){
  const yaw=Math.atan2(x-u,z-v),sin=Math.sin(yaw),cos=Math.cos(yaw)
  covers.push([[22.6,-5.4],[42.4,-5.4],[42.4,2.2],[22.6,2.2]].map(([a,b]):Point=>[x+a*cos-b*sin,z-a*sin-b*cos]))
}
const sheds=covers.map(outline=>({outline,x:outline[0][0],z:outline[0][1],r:Math.max(...outline.map(([x,z])=>Math.hypot(x-outline[0][0],z-outline[0][1])))}))
function roofed(x:number,z:number){
  for(const {outline,...at} of sheds){
    if(Math.abs(x-at.x)>at.r||Math.abs(z-at.z)>at.r)continue
    let within=false
    for(let i=0,j=outline.length-1;i<outline.length;j=i++){
      const [a,b]=outline[i],[c,d]=outline[j]
      if((b>z)!==(d>z)&&x<a+(z-b)*(c-a)/(d-b))within=!within
    }
    if(within)return true
  }
  return false
}

// Keeps the heights round the camera, where a splash lands and what the rain does not get past: the top of a bridge's
// deck, and of roofs, roughly. The second channel says what is there: 0 a roof, 1 soft ground, 2 paving or water.
function heights(){
  const data=new Float32Array(SIDE*SIDE*2),map=new T.DataTexture(data,SIDE,SIDE,T.RGFormat,T.FloatType),centre=uniform(new T.Vector2(1e6,1e6))
  const queue:number[]=[]
  let cx=1e6,cz=1e6,next=0,batch=0
  function measure(i:number,j:number){
    const x=(i+.5)*CELL,z=(j+.5)*CELL,o=(((j%SIDE+SIDE)%SIDE)*SIDE+(i%SIDE+SIDE)%SIDE)*2
    if(!inside(x,z)){data[o]=altitude(x,z);data[o+1]=1;return}
    // From high above, every deck counts as the ground.
    const y=groundHeight(x,z,1e3),kind=cover(x,z,1e3),water=y<RIVER,roof=kind==='solid'||roofed(x,z)
    data[o]=water?RIVER:roof?y+4.6:y
    data[o+1]=roof?0:water||kind==='road'?2:1
  }
  return {
    centre,
    at:(cell:Vec2)=>textureLoad(map,ivec2(mod(cell,SIDE))).xy,
    update(x:number,z:number){
      const i=Math.round(x/CELL),j=Math.round(z/CELL),far=Math.max(Math.abs(i-cx),Math.abs(j-cz))
      if(next>=queue.length&&far>3){
        queue.length=next=0
        const h=SIDE/2
        for(let b=j-h;b<j+h;b++)for(let a=i-h;a<i+h;a++)if(a<cx-h||a>=cx+h||b<cz-h||b>=cz+h)queue.push(a,b)
        // Few a frame on the move, more in a new place, where no height holds yet.
        batch=far<SIDE/2?120:1000
        cx=i;cz=j
      }
      if(next>=queue.length)return
      const end=Math.min(queue.length,next+batch)
      for(;next<end;next+=2)measure(queue[next],queue[next+1])
      if(next>=queue.length){centre.value.set(cx*CELL,cz*CELL);map.needsUpdate=true}
    },
  }
}
/** Puts the rain in the scene, lit by the lamps of the current ride in `pool` and by the street lamps, and returns what moves it on each frame, once the camera and the lamps are in place. With `lens` the camera looks out from the vehicle itself, and drops land on it. */
export function createRain(scene:T.Scene,streetLamps:T.Vector3[],pool:{spots:T.SpotLight[],points:T.PointLight[]}){
  const ground=heights(),sky=uniform((scene.fog as T.FogExp2).color)
  // `fallen` is how far the rain has come down, `speed` how fast, and `motion` is the camera's own speed.
  const fallen=uniform(new T.Vector3()),speed=uniform(new T.Vector3()),motion=uniform(new T.Vector3()),clock=uniform(0),pixel=uniform(.001),aspect=uniform(1),low=uniform(1),front=uniform(new T.Vector2())
  const random=(n:number)=>hash(instanceIndex.add(uint(n*65537)))

  // Light. Each lamp is a position and a colour with its intensity in; `reach` is where it ends.
  const spots=pool.spots.map(light=>({light,at:uniform(light.position),way:uniform(new T.Vector3()),color:uniform(new T.Vector3()),reach:uniform(1),cone:uniform(new T.Vector2())}))
  const points=[0,1,2,3,4,5].map(i=>({light:pool.points[i-4],at:uniform(new T.Vector3()),color:uniform(new T.Vector3()),reach:uniform(1)}))
  const lamps=[...streetLamps.map(at=>({at,color:new T.Color(0xffc285),intensity:155,reach:27})),...buildingLights.map(l=>({at:l.position,color:l.color,intensity:l.intensity,reach:l.distance}))]
  const falloff=(d:Float,reach:Float)=>d.div(reach).pow(4).oneMinus().max(0).pow(2)
  function lit(p:Vec3){
    let sum:Vec3=vec3(flash.mul(.7))
    for(const {at,way,color,reach,cone} of spots){
      const to=p.sub(at),d=length(to).max(.6)
      sum=sum.add(color.mul(smoothstep(cone.x,cone.y,dot(to.div(d),way))).mul(d.pow(-1.32)).mul(falloff(d,reach)))
    }
    points.forEach(({at,color,reach},i)=>{
      const to=p.sub(at),d=length(to).max(.6),light=color.div(d.mul(d)).mul(falloff(d,reach))
      // Lamps on posts and under canopies shine down.
      sum=sum.add(i<4?light.mul(smoothstep(-.1,.5,to.y.negate().div(d))):light)
    })
    return sum
  }
  // The colour and the strength of something as clear as water: the sky's light, and what the lamps add.
  function shine(p:Vec3,own:number,share=1){
    const light=lit(p).mul(share),bright=max(light.x,light.y,light.z).min(1.2)
    return varying(vec4(sky.mul(1.25).add(.015).mul(own).add(light).div(bright.add(own)),bright.add(own)))
  }
  const layer=(count:number,material:T.MeshBasicNodeMaterial)=>{
    const quad=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry()
    quad.index=plane.index;quad.attributes=plane.attributes
    quad.instanceCount=count
    const mesh=new T.Mesh(quad,material)
    mesh.frustumCulled=false;mesh.userData.rain=true
    scene.add(mesh)
    return {mesh,quad}
  }
  const clear=()=>new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,fog:false})
  const corner=positionGeometry.xy

  // Streaks. Every other one stays close to the camera, the rest fill a box further out and stand for more drops each.
  const falling=(()=>{
    const wide=mod(float(instanceIndex),2),box=mix(vec3(15,11,15),vec3(42,20,42),wide),middle=cameraPosition.add(vec3(front.x,0,front.y).mul(box.x.mul(.36)))
    const pace=random(3).mul(.3).add(.85),p=mod(vec3(random(0),random(1),random(2)).mul(box).add(fallen.mul(pace)).sub(middle),box).sub(box.mul(.5)).add(middle)
    const past=speed.mul(pace).sub(motion),eye=p.sub(cameraPosition),far=length(eye)
    const width=mix(float(.0028),float(.0055),wide).mul(rain.mul(.5).add(.5)),seen=max(width,far.mul(pixel))
    const roof=ground.at(floor(p.xz.div(CELL))).x,near=max(p.x.sub(ground.centre.x).abs(),p.z.sub(ground.centre.y).abs()).lessThan(REACH)
    const dry=near.and(p.y.lessThan(roof))
    const edge=smoothstep(.5,.4,max(p.x.sub(middle.x).abs(),p.z.sub(middle.z).abs()).div(box.x))
    // The rain comes in waves, as the gusts do.
    const wave=sin(p.x.sub(blown).mul(.09).add(p.z.mul(.05))).mul(wind).mul(.3).add(.85)
    const strength=varying(width.div(seen).mul(smoothstep(.7,2.4,far)).mul(edge).mul(wave))
    const material=clear()
    material.positionNode=p.add(normalize(cross(past,eye)).mul(corner.x.mul(seen).mul(2))).add(past.mul(corner.y.mul(mix(EXPOSURE,EXPOSURE*1.5,wide)))).mul(dry.select(float(0),float(1)))
    const look=shine(p,.42)
    material.colorNode=look.rgb
    material.opacityNode=look.a.mul(strength).mul(smoothstep(1,.2,uv().x.sub(.5).abs().mul(2))).mul(smoothstep(0,.35,uv().y)).mul(smoothstep(1,.75,uv().y)).min(.85)
    return layer(STREAKS,material)
  })()

  // Splashes: a little spatter and, on paving and water, a ring that spreads. Each lands somewhere new every time.
  const splashes=(()=>{
    const wide=mod(float(instanceIndex),2),box=mix(float(13),float(34),wide),middle=cameraPosition.xz.add(front.mul(box.mul(.36)))
    const beat=clock.div(random(4).mul(.16).add(.36)).add(random(5).mul(9)),turn=uint(floor(beat)).mul(7919),life=fract(beat)
    const spot=mod(vec2(hash(instanceIndex.add(turn)),hash(instanceIndex.add(turn).add(uint(524287)))).mul(box).sub(middle),box).sub(box.mul(.5)).add(middle)
    const grid=spot.div(CELL).sub(.5),cell=floor(grid),part=grid.sub(cell),around=[vec2(0,0),vec2(1,0),vec2(0,1),vec2(1,1)].map(o=>ground.at(cell.add(o)))
    const [a,b,c,d]=around,all=[a.x,b.x,c.x,d.x]
    const kind=min(a.y,b.y,c.y,d.y),level=mix(mix(a.x,b.x,part.x),mix(c.x,d.x,part.x),part.y)
    const near=max(spot.x.sub(ground.centre.x).abs(),spot.y.sub(ground.centre.y).abs()).lessThan(REACH)
    const lands=kind.greaterThan(.5).and(near).and(max(all[0],all[1],all[2],all[3]).sub(min(all[0],all[1],all[2],all[3])).lessThan(.6))
    const foot=vec3(spot.x,level.add(.012),spot.y),eye=cameraPosition.sub(foot),far=length(eye),hard=varying(kind.greaterThan(1.5).select(float(1),float(0)))
    const size=random(6).mul(.5).add(.75).mul(rain.mul(.4).add(.6)).mul(kind.greaterThan(1.5).select(float(.07),float(.045))),seen=max(size,far.mul(pixel).mul(1.8))
    // It stands upright towards the camera, a little nearer than the ground, and the ring is drawn as flat as it looks from there.
    const side=normalize(vec3(eye.z,0,eye.x.negate())),flat=varying(eye.y.div(far).clamp(.12,1))
    const material=clear()
    const x=uv().x.sub(.5).mul(2),y=uv().y.mul(2).sub(.7),age=varying(life)
    material.positionNode=foot.add(eye.div(far).mul(.14)).add(side.mul(corner.x.mul(2).mul(seen))).add(vec3(0,corner.y.mul(2).add(.3).mul(seen),0)).mul(lands.select(float(1),float(0)))
    const round=length(vec2(x,y.div(flat))),ring=smoothstep(.13,.01,round.sub(age.mul(.75).add(.1)).abs()).mul(age.oneMinus().pow(1.6)).mul(hard)
    // A few beads thrown up from a short burst of spray.
    const own=varying(random(7).add(hash(turn))).mul(6.28),beads=[0,1,2,3].map(n=>{
      const out=sin(own.mul(n*1.7+1).add(n*2.1)),rise=sin(own.mul(n+2.3)).mul(.35).add(1.15).mul(2.6)
      return smoothstep(.13,.03,length(vec2(x.sub(out.mul(age).mul(.95)),y.sub(rise.mul(age).sub(age.mul(age).mul(3.1))))))
    })
    const burst=smoothstep(.36,0,length(vec2(x,y.sub(.02).mul(1.5)))).mul(smoothstep(.35,.03,age)),crown=max(max(beads[0],beads[1]),max(beads[2],beads[3])).mul(smoothstep(.95,.6,age)).add(burst.mul(.65)).mul(smoothstep(-.1,.02,y))
    const look=shine(foot,.34,.5),strength=varying(size.div(seen).mul(smoothstep(.5,.38,max(spot.x.sub(middle.x).abs(),spot.y.sub(middle.y).abs()).div(box))))
    material.colorNode=look.rgb
    material.opacityNode=ring.mul(.45).add(crown.mul(1.05)).mul(look.a).mul(strength).mul(1.3).min(.8)
    return layer(SPLASHES,material)
  })()

  // Sheets of rain further off, which the gusts of a storm carry across the land.
  const sheets=(()=>{
    const grain=new T.DataTexture(Uint8Array.from({length:128*128},()=>Math.random()*256),128,128,T.RedFormat)
    grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter;grain.generateMipmaps=true;grain.needsUpdate=true
    const box=170,at=mod(vec2(random(0),random(1)).mul(box).add(vec2(blown.mul(random(2).mul(.4).add(.8)),0)).sub(cameraPosition.xz),box).sub(box/2),far=length(at)
    const material=clear(),high=random(3).mul(8).add(24),broad=random(4).mul(16).add(24),up=corner.y.add(.5)
    const side=normalize(vec3(at.y.negate(),0,at.x))
    material.positionNode=vec3(at.x,-6,at.y).add(cameraPosition).add(side.mul(corner.x.mul(broad))).add(vec3(up.mul(wind).mul(-9),up.mul(high),0))
    const u=uv(),shift=varying(random(5)),fine=texture(grain,vec2(u.x.mul(.55).add(shift),u.y.mul(.05).add(clock.mul(.09)))).r,coarse=texture(grain,vec2(u.x.mul(.07).add(shift),u.y.mul(.012).add(clock.mul(.012)).add(shift))).r
    material.colorNode=sky.mul(1.12).add(flash.mul(.3))
    material.opacityNode=fine.mul(.5).add(.35).mul(smoothstep(.3,.75,coarse)).mul(smoothstep(.5,.12,u.x.sub(.5).abs())).mul(smoothstep(1,.55,u.y)).mul(smoothstep(0,.2,u.y))
      .mul(varying(smoothstep(16,36,far).mul(smoothstep(box/2,box*.36,far)))).mul(smoothstep(.6,1,rain)).mul(low).mul(.5)
    const made=layer(SHEETS,material)
    made.mesh.renderOrder=-1
    return made
  })()

  // Drops on the lens, for the views from the vehicle. Each shows the world upside down, as a real one does.
  const drops=(()=>{
    const beat=clock.div(random(1).mul(3).add(2.2)).add(random(2).mul(9)),turn=uint(floor(beat)).mul(7919),life=fract(beat),luck=(n:number)=>hash(instanceIndex.add(turn).add(uint(n*65537)))
    const size=luck(3).pow(3).mul(.02).add(.006),run=life.mul(life).mul(luck(4).sub(.55).max(0))
    const place=vec2(luck(5).mul(2).sub(1),luck(6).mul(2).sub(1).sub(run))
    const material=clear()
    material.depthTest=false
    material.vertexNode=vec4(place.add(corner.mul(2).mul(size).mul(vec2(float(1).div(aspect),1.12))),.5,1)
    const q=uv().sub(.5).mul(2),r=length(q.add(vec2(sin(q.y.mul(3).add(varying(luck(7)).mul(6))).mul(.12),0)))
    material.colorNode=sky.mul(mix(float(1.5),float(.18),smoothstep(-.55,.6,q.y))).add(flash.mul(.4))
    material.opacityNode=smoothstep(1,.72,r).mul(r.mul(r).mul(.4).add(.22)).mul(varying(smoothstep(0,.03,life).mul(smoothstep(1,.7,life)))).mul(step(.02,rain))
    const made=layer(DROPS,material)
    made.mesh.renderOrder=1000
    return made
  })()

  const was=new T.Vector3(),moved=new T.Vector3(),look=new T.Vector3(),top=points.slice(0,4).map(()=>({n:0,d:0}))
  /** Finds the four lamps that matter most and lets each fade before another takes its place. */
  function choose(x:number,y:number,z:number){
    for(const t of top)t.d=Infinity
    let fifth=Infinity
    lamps.forEach(({at},n)=>{
      const d=(at.x-x)**2+(at.y-y)**2+(at.z-z)**2
      if(d>=fifth)return
      if(d>=top[3].d){fifth=d;return}
      fifth=top[3].d
      let i=3
      for(;i&&top[i-1].d>d;i--){top[i].n=top[i-1].n;top[i].d=top[i-1].d}
      top[i].n=n;top[i].d=d
    })
    top.forEach(({n,d},i)=>{
      const {at,color,intensity,reach}=lamps[n],to=points[i]
      to.at.value.copy(at);to.reach.value=reach
      to.color.value.set(color.r,color.g,color.b).multiplyScalar(SCATTER*intensity*(1-daylight.value)*T.MathUtils.smoothstep(Math.sqrt(fifth)-Math.sqrt(d),0,6))
    })
  }
  return (camera:T.PerspectiveCamera,lens:boolean,dt:number)=>{
    const {position:p}=camera,hard=rain.value,on=hard>.004
    moved.subVectors(p,was);was.copy(p)
    // From high up the sheets would be seen to cut into the ground, and the splashes not at all.
    low.value=on?1-T.MathUtils.smoothstep(p.y-altitude(p.x,p.z),14,32):0
    falling.mesh.visible=on
    splashes.mesh.visible=low.value>0
    sheets.mesh.visible=hard>.6&&low.value>0
    drops.mesh.visible=on&&lens
    if(!on)return
    clock.value+=dt
    camera.getWorldDirection(look)
    front.value.set(look.x,look.z)
    pixel.value=Math.tan(camera.fov*Math.PI/360)/innerHeight*1.1
    aspect.value=camera.aspect
    // A jump of the camera, to another view or place, is no speed.
    if(dt&&moved.length()/dt<90)motion.value.lerp(moved.divideScalar(dt),1-Math.exp(-dt*12))
    const t=clock.value,gust=.85+.25*Math.sin(t*.7)*Math.sin(t*.31+1)
    speed.value.set(wind.value**2*7*gust,-4.5-4.5*hard,Math.sin(t*.23)*.7*wind.value)
    fallen.value.addScaledVector(speed.value,dt)
    falling.quad.instanceCount=Math.ceil(STREAKS*hard**.8)
    splashes.quad.instanceCount=Math.ceil(SPLASHES*hard)
    ground.update(p.x+look.x*4,p.z+look.z*4)
    choose(p.x+look.x*7,p.y,p.z+look.z*7)
    for(const {light,way,color,reach,cone} of spots){
      way.value.subVectors(light.target.position,light.position).normalize()
      color.value.set(light.color.r,light.color.g,light.color.b).multiplyScalar(SCATTER*light.intensity)
      reach.value=light.distance||1
      cone.value.set(Math.cos(light.angle),Math.cos(light.angle*(1-light.penumbra)))
    }
    for(const {light,at,color,reach} of points)if(light){
      at.value.copy(light.position);reach.value=light.distance||1
      color.value.set(light.color.r,light.color.g,light.color.b).multiplyScalar(SCATTER*light.intensity)
    }
  }
}
