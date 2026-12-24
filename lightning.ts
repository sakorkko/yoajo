import * as T from 'three/webgpu'
import {attribute,cameraProjectionMatrix,cameraViewMatrix,exp,length,smoothstep,uniform,vec3,vec4} from 'three/tsl'
import {flash,flashWay,gloom,strikes} from './weather.js'

// Lightning in a thunderstorm. A strike lights the clouds and the land through `flash` and calls `strikes`; one that is
// near enough also shows its bolt, which stands on the sky behind everything else.
const SHAPES=5,BASE=750
/** Metres within which a bolt shows. Farther off the rain hides it, and only the clouds light up. */
const NEAR=1900
const rand=(from:number,to:number)=>from+Math.random()*(to-from)

// Bolts as ribbons in one geometry, from the clouds at y 1 to the ground at y 0.
function shapes(){
  const at:number[]=[],side:number[]=[],index:number[]=[],starts=[0]
  const piece=(x:number,y:number,u:number,w:number,from:number,to:number)=>{
    const n=at.length/3,l=Math.hypot(u-x,w-y),nx=(w-y)/l,ny=(x-u)/l
    at.push(x,y,0,x,y,0,u,w,0,u,w,0)
    // Which way the ribbon widens, and how strong it is.
    for(const [edge,power] of [[-1,from],[1,from],[-1,to],[1,to]])side.push(nx*edge,ny*edge,edge,power)
    index.push(n,n+1,n+2,n+2,n+1,n+3)
  }
  function channel(x:number,y:number,way:number,down:number,power:number,depth:number){
    const step=.028
    let bend=0
    for(let gone=0;gone<down&&y>0;gone+=step){
      bend=bend*.55+rand(-.75,.75)
      const a=way+bend,u=x+Math.sin(a)*step*1.3,w=Math.max(0,y-Math.cos(a)*step),left=depth?1-gone/down:1
      piece(x,y,u,w,power*left,power*Math.max(0,depth?left-step/down:1))
      x=u;y=w
      if(depth<2&&y>.12&&Math.random()<(depth?.1:.2))channel(x,y,way*.6+rand(.35,.85)*(Math.random()<.5?-1:1),rand(.1,depth?.18:.42),power*left*.45,depth+1)
    }
  }
  for(let i=0;i<SHAPES;i++){channel(0,1,rand(-.2,.2),9,1,0);starts.push(index.length)}
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(at,3))
  geometry.setAttribute('side',new T.Float32BufferAttribute(side,4))
  geometry.setIndex(index)
  return {geometry,starts}
}

let start:(metres:number,bearing:number)=>void=()=>{}
/** Strikes at once, `metres` away towards `bearing` (0 is north), whatever the weather: to look at one. */
export const strike=(metres:number,bearing:number)=>start(metres,bearing)

export function createLightning(scene:T.Scene,renderer:T.WebGPURenderer){
  const {geometry,starts}=shapes(),towards=uniform(new T.Vector3(0,0,-1)),metres=uniform(1000),glow=uniform(0),mirror=uniform(1)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true})
  const p=attribute<'vec3'>('position','vec3'),s=attribute<'vec4'>('side','vec4'),right=vec3(towards.z.negate(),0,towards.x)
  const spot=towards.mul(metres).add(right.mul(p.x.mul(mirror).mul(BASE))).add(vec3(0,p.y.mul(BASE).sub(25),0))
  // The same width on the screen near and far.
  const wide=length(spot).mul(s.w.mul(.0035).add(.0012)),stood=spot.add(right.mul(s.x.mul(mirror)).add(vec3(0,s.y,0)).mul(wide))
  const onScreen=cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(stood,0)).xyz,1))
  material.vertexNode=renderer.reversedDepthBuffer?onScreen.mul(vec4(1,1,0,1)):onScreen.xyww
  const edge=s.z.mul(s.z)
  material.colorNode=vec3(.8,.87,1.1).mul(exp(edge.mul(-14)).mul(1.5).add(exp(edge.mul(-3)).sub(.05).mul(.3)))
  // It sinks into the rain near the ground and comes out of the cloud.
  material.opacityNode=glow.mul(s.w.mul(.8).add(.2)).mul(smoothstep(0,.12,p.y).mul(.7).add(.3)).mul(smoothstep(1,.9,p.y))
  const bolt=new T.Mesh(geometry,material)
  bolt.frustumCulled=false;bolt.visible=false
  bolt.renderOrder=10001
  scene.add(bolt)

  const calm=matchMedia('(prefers-reduced-motion:reduce)'),ahead=new T.Vector3()
  // At most three pulses in a strike, and seconds between strikes. A pulse rises in a few hundredths and dies away in a fifth of a second.
  const pulse=(t:number,strength:number)=>t<0?0:strength*Math.min(1,t/.035)*Math.exp(-Math.max(0,t-.035)/.075)
  let since=9,wait=rand(3,9),strength=0,second=.15,third=0
  start=(far,bearing)=>{
    since=0;strength=1-.6*Math.min(1,far/4000)
    second=rand(.13,.2);third=Math.random()<.4?rand(.38,.5):0
    towards.value.set(Math.sin(bearing),0,-Math.cos(bearing));metres.value=far
    flashWay.value.copy(towards.value).setY(Math.min(1.2,BASE/far)).normalize()
    const i=Math.floor(Math.random()*SHAPES)
    geometry.setDrawRange(starts[i],starts[i+1]-starts[i])
    mirror.value=Math.random()<.5?-1:1
    for(const hear of strikes)hear(far)
  }
  return (dt:number,camera:T.Camera)=>{
    since+=dt
    if(gloom.value<.85)wait=Math.max(wait,3)
    else if((wait-=dt)<0){
      wait=rand(8,25)
      // More often than not in view, and the near ones rarer.
      camera.getWorldDirection(ahead)
      start(300+3700*Math.random()**.8,Math.atan2(ahead.x,-ahead.z)+(Math.random()<.65?rand(-.7,.7):rand(-Math.PI,Math.PI)))
    }
    if(calm.matches){
      // One slow, soft glow instead.
      flash.value=since<3?.22*strength*Math.sin(since/3*Math.PI)**2:0
      bolt.visible=false
      return
    }
    const now=since>1.5?0:pulse(since,.75)+pulse(since-second,1)+(third&&pulse(since-third,.55))
    flash.value=Math.min(1,now)*strength
    // The channel glows on a little between the pulses.
    glow.value=Math.min(1,now*1.3+(since<second+.25?.12:0))
    bolt.visible=metres.value<NEAR&&glow.value>.01
  }
}
