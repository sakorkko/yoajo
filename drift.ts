import * as T from 'three/webgpu'
import {attribute,cameraPosition,cos,cross,dot,float,hash,instanceIndex,instancedBufferAttribute,length,mix,mod,normalize,positionGeometry,positionWorld,sin,smoothstep,time,uniform,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import {only,winter} from './season.js'
import {cover,groundHeight,onGravel,ploughed} from './surfaces.js'
import {air,beam,blown,gustAt,noiseAt,rain,wet,wind} from './weather.js'

// What the wind carries. In summer leaves and pollen fly round the camera, and gusts lift dust off dry gravel. In winter
// snow snakes low across the roads and blows off the snowbanks and roofs. It all goes towards +x, as the wind does.
const LEAVES=170,POLLEN=700,PUFFS=260,SNAKES=110,SOURCES=9
/** A snake is a strip of ground this long and wide that the snow streams over, with its height known at eight places. */
const LONG=15.4,WIDE=3.4
const {smoothstep:step}=T.MathUtils
const spread=(by:number)=>(Math.random()-.5)*2*by

// Instance data in a ring, where each new one takes the oldest one's place: `rows` of four numbers an instance.
function ring(count:number,rows:number){
  const parts=Array.from({length:rows},()=>new T.InstancedBufferAttribute(new Float32Array(count*4).fill(-99),4))
  let next=0
  return {
    nodes:parts.map(p=>instancedBufferAttribute<'vec4'>(p,'vec4')),
    add(values:ArrayLike<number>){
      parts.forEach((p,i)=>{
        for(let k=0;k<4;k++)p.array[next*4+k]=values[i*4+k]
        p.addUpdateRange(next*4,4);p.needsUpdate=true
      })
      next=(next+1)%count
    },
  }
}

/** Returns what moves it all a frame on. `roofs` are the tops of chimneys, on the ridges that snow blows off. */
export function createDrift(scene:T.Scene,roofs:[x:number,y:number,z:number][]){
  const clock=uniform(0),floor=uniform(0),leafy=uniform(0),dusty=uniform(0),snaking=uniform(0)
  function add<O extends T.Mesh|T.Sprite>(object:O,count:number,cold?:boolean){
    object.count=count;object.frustumCulled=false
    if(cold!==undefined)only(object,cold)
    scene.add(object)
    return object
  }

  const seed=(n:number)=>hash(instanceIndex.add(n*7919)),box=vec3(46,9,46),middle=vec3(cameraPosition.x,floor.add(4.5),cameraPosition.z)
  // Where the wind has taken a thing that drifts for ever in a box round the camera and over the ground.
  const flying=(pace:T.Node<'float'>,flutter:T.Node<'vec3'>)=>mod(vec3(seed(1),seed(2),seed(3)).mul(box).add(vec3(blown.mul(pace),0,0)).add(flutter).sub(middle),box).sub(box.mul(.5)).add(middle)
  const leaf=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide})
  {
    const t=time.mul(seed(4).mul(2).add(2.2)).add(seed(5).mul(40))
    const at=flying(seed(4).mul(.4).add(.55),vec3(sin(t.mul(.7)),sin(t.mul(.9)).mul(.7).sub(time.mul(.35)),cos(t.mul(.6)).mul(1.4)))
    const a=normalize(vec3(cos(t),sin(t.mul(.7)).mul(.8),sin(t))),b=normalize(cross(a,vec3(sin(t.mul(1.3)),cos(t.mul(1.1)),.4)))
    const near=length(at.sub(cameraPosition)),size=seed(6).mul(.05).add(.055).mul(float(instanceIndex).lessThan(leafy.mul(LEAVES)).select(1,0))
    leaf.positionNode=at.add(a.mul(positionGeometry.x).add(b.mul(positionGeometry.y)).mul(size))
    leaf.colorNode=varying(mix(vec3(.17,.27,.05),vec3(.62,.48,.09),smoothstep(.45,.75,seed(7))).mul(air.rgb.add(beam(at).mul(.8))).mul(sin(t.mul(1.7)).mul(.25).add(.85)))
    const q=uv().sub(.5).mul(2)
    leaf.opacityNode=smoothstep(0,.12,q.x.mul(q.x).oneMinus().mul(.55).sub(q.y.abs())).mul(varying(smoothstep(.8,2,near).mul(smoothstep(23,18,near))))
  }
  const leaves=add(new T.Mesh(new T.PlaneGeometry(1,1),leaf),LEAVES)
  const mote=new T.SpriteNodeMaterial({transparent:true,depthWrite:false})
  {
    const t=time.mul(.5).add(seed(5).mul(40)),at=flying(float(.22),vec3(sin(t),sin(t.mul(.8)).mul(.6),cos(t.mul(.7))))
    const near=length(at.sub(cameraPosition)),light=air.mul(.9).add(beam(at))
    mote.positionNode=at
    mote.scaleNode=seed(6).mul(.012).add(.012)
    mote.colorNode=varying(light.mul(vec3(1,.95,.7)))
    mote.opacityNode=smoothstep(.5,.15,length(uv().sub(.5))).mul(varying(smoothstep(.6,1.6,near).mul(smoothstep(16,7,near)).mul(dusty).mul(light.g).mul(.8)))
  }
  const pollen=add(new T.Sprite(mote),POLLEN)

  const puffs=ring(PUFFS,3),puff=new T.SpriteNodeMaterial({transparent:true,depthWrite:false})
  {
    // Start and birth; speed and life; size, strength, whether it is snow, and a seed.
    const [from,way,look]=puffs.nodes,age=clock.sub(from.w),t=age.div(way.w.max(.01)),alive=t.greaterThanEqual(0).and(t.lessThan(1)).select(1,0)
    const at=from.xyz.add(way.xyz.mul(age)),near=length(at.sub(cameraPosition)),q=uv().sub(.5)
    puff.positionNode=at
    puff.scaleNode=look.x.mul(t.mul(2.2).add(.6)).mul(alive)
    puff.colorNode=varying(mix(vec3(.62,.53,.42),vec3(1,1,1),look.z).mul(air.rgb.add(beam(at).mul(.7))))
    const wisp=noiseAt(q.mul(3.4).add(look.w).sub(vec2(t.mul(.8),0))).mul(.65).add(noiseAt(q.mul(8).add(look.w.mul(2))).mul(.35))
    puff.opacityNode=smoothstep(.5,.05,length(q)).mul(smoothstep(.2,.75,wisp)).mul(varying(smoothstep(0,.15,t).mul(smoothstep(1,.35,t)).mul(look.y).mul(smoothstep(1.2,4.5,near))))
  }
  const blowing=add(new T.Sprite(puff),PUFFS)

  const snakes=ring(SNAKES,3),strip=new T.PlaneGeometry(1,1,7,1),snake=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide})
  {
    const x=strip.attributes.position,weigh=(from:number)=>Float32Array.from({length:x.count*4},(_,i)=>+(Math.round((x.getX(i>>2)+.5)*7)===from+i%4))
    strip.setAttribute('low',new T.BufferAttribute(weigh(0),4));strip.setAttribute('high',new T.BufferAttribute(weigh(4),4))
    // Its western end, birth and life, then the eight heights.
    const [from,west,east]=snakes.nodes,t=clock.sub(from.z).div(from.w.max(.01)),alive=t.greaterThanEqual(0).and(t.lessThan(1)).select(1,0)
    const y=dot(west,attribute<'vec4'>('low','vec4')).add(dot(east,attribute<'vec4'>('high','vec4')))
    snake.positionNode=vec3(from.x.add(positionGeometry.x.add(.5).mul(LONG)),y.add(.09),from.y.add(positionGeometry.y.mul(WIDE).mul(alive)))
    // The streaks belong to the land, so that strips that overlap agree.
    const {x:u,z:v}=positionWorld,run=u.sub(blown.mul(1.15))
    const sideways=v.add(sin(u.mul(.33).sub(blown.mul(.12))).mul(.45)).add(noiseAt(vec2(run.mul(.16),v.mul(.3))).mul(1.6))
    const streak=noiseAt(vec2(run.mul(.17),sideways.mul(1.5))).mul(.5).add(noiseAt(vec2(run.mul(.5),sideways.mul(4.3))).mul(.27)).add(noiseAt(vec2(run.mul(1.5),sideways.mul(13))).mul(.23))
    const q=uv(),near=length(positionWorld.sub(cameraPosition))
    snake.colorNode=air.mul(1.08).add(beam(positionWorld).mul(.6))
    snake.opacityNode=smoothstep(.42,.86,streak).mul(smoothstep(0,.25,q.x)).mul(smoothstep(1,.75,q.x)).mul(smoothstep(0,.3,q.y)).mul(smoothstep(1,.7,q.y))
      .mul(varying(smoothstep(0,.2,t).mul(smoothstep(1,.75,t)))).mul(snaking).mul(smoothstep(1.5,5,near)).mul(.72)
  }
  const snaky=add(new T.Mesh(strip,snake),SNAKES,true)
  // Snow lies on the ground first, and what flies over it is drawn after.
  snaky.renderOrder=1

  // Places that dust or snow comes off for a second or two before the wind takes hold of another.
  const sources=Array.from({length:SOURCES},()=>({x:0,y:0,z:0,until:0,due:0,roof:false}))
  const twelve=new Float32Array(12)
  const row=(at:number,a:number,b:number,c:number,d:number)=>{twelve[at]=a;twelve[at+1]=b;twelve[at+2]=c;twelve[at+3]=d}
  let owed=0
  // Somewhere within `r` metres of the middle of the view, more often close.
  const near=new T.Vector3(),ahead=new T.Vector3(),pick=new T.Vector3()
  const somewhere=(r:number)=>{const a=Math.random()*2*Math.PI,d=r*Math.random()**.7;return pick.set(near.x+Math.cos(a)*d,near.y,near.z+Math.sin(a)*d)}
  function source(s:typeof sources[number],i:number){
    s.roof=winter&&i%3===0&&roofs.length>0
    if(s.roof){
      const [x,y,z]=roofs[Math.floor(Math.random()*roofs.length)]
      if(Math.hypot(x-near.x,z-near.z)>90)return
      s.x=x;s.y=y-.7;s.z=z
    }else{
      const {x,z}=somewhere(42),y=near.y
      if(winter?!ploughed(x,z):!onGravel(x,z)||cover(x,z,y)!=='road')return
      s.x=x;s.z=z;s.y=groundHeight(x,z,y)
    }
    s.until=clock.value+.8+Math.random()*1.8
  }
  return (dt:number,camera:T.Camera,focus:T.Vector3)=>{
    clock.value+=dt
    const blow=wind.value,y=groundHeight(focus.x,focus.z,focus.y),low=camera.position.y-y<70
    floor.value=y
    camera.getWorldDirection(ahead).setY(0).normalize()
    near.copy(focus).addScaledVector(ahead,22)
    const calm=winter||!low
    leafy.value=calm?0:step(blow,.3,.95)*.9+.02
    dusty.value=calm?0:1-step(rain.value,0,.15)
    leaves.visible=!calm;pollen.visible=!calm&&dusty.value>.01
    const power=low?winter?step(blow,.28,.95):step(blow,.3,.55)*(1-step(wet.value,0,.25)):0
    snaking.value=winter?step(blow,.28,.6)*.6+.4*power:0
    snaky.visible=winter&&power>0
    blowing.visible=power>0
    if(!power)return
    const speed=4+12*blow
    sources.forEach((s,i)=>{
      if(s.until<clock.value){source(s,i);return}
      const gust=gustAt(s.x,s.z)
      s.due+=dt*power*(winter?17:11)*(.25+gust)
      for(;s.due>1;s.due--){
        const size=winter?s.roof?.8+Math.random()*.7:.5+Math.random()*.6:.9+Math.random()*1.1
        row(0,s.x+spread(s.roof?1.6:1.1),s.y+size*.3+Math.random()*.2,s.z+spread(s.roof?2.2:1.1),clock.value)
        row(4,speed*(winter?.62:.4)*(.8+Math.random()*.4),s.roof?.1+spread(.4):.15+Math.random()*.3,spread(.6),1.2+Math.random()*1.3)
        row(8,size,(winter?.45:.26)*(.4+.6*gust),+winter,Math.random()*200)
        puffs.add(twelve)
      }
    })
    if(!winter)return
    // As many as live at once come and go in the time one lives.
    for(owed=Math.min(4,owed+dt*SNAKES*power/4.2);owed>1;owed--){
      let at=somewhere(48)
      for(let i=0;i<3&&cover(at.x,at.z,at.y)!=='road';i++)at=somewhere(48)
      const {x,z}=at,west=x-LONG*(.3+Math.random()*.4)
      row(0,west,z,clock.value,3+Math.random()*2.4)
      let least=Infinity,most=-Infinity
      for(let i=0;i<8;i++){
        const y=twelve[4+i]=groundHeight(west+LONG*i/7,z,near.y)
        least=Math.min(least,y);most=Math.max(most,y)
      }
      // Not over the edge of a bridge or up a wall.
      if(most-least<1.6)snakes.add(twelve)
    }
  }
}
