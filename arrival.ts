import * as T from 'three/webgpu'
import {daylight} from './daytime.js'
import {winter} from './season.js'

// Each season's picture holds two squares of satellite photo side by side, 1536 pixels each: [left edge, x, z, width in metres].
const SQUARES=[[0,-61000,-67000,130000],[1536,-9500,-17000,28000]]
// The towns that glow at night: Kemi, Tornio, Keminmaa and Rovaniemi, as [x, z, radius].
const TOWNS=[[-9975,38794,5200],[-28868,26306,4600],[-10879,31435,2600],[42683,-46615,7000]]
const SECONDS=3.4,CLOUD=[24000,7000,2400]
// The picture gives way to the town itself inside a cloud, between these distances from the vehicle.
const HIGH=600,LOW=330
const {lerp,smoothstep}=T.MathUtils

// A ragged patch of cloud: noise in five sizes, thinning out towards the edge.
function drawCloud(){
  const cloud=document.createElement('canvas'),c=cloud.getContext('2d')!,n=512,image=c.createImageData(n,n)
  const noise=Float32Array.from({length:4096},Math.random),at=(x:number,y:number)=>noise[(y&63)*64+(x&63)]
  const value=(x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y),u=smoothstep(x-i,0,1),v=smoothstep(y-j,0,1)
    return lerp(lerp(at(i,j),at(i+1,j),u),lerp(at(i,j+1),at(i+1,j+1),u),v)
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let sum=0
    for(let o=0;o<5;o++)sum+=value(x/n*6*2**o+o*17,y/n*9*2**o+o*31)/2**(o+1)
    const edge=smoothstep(Math.hypot(x/n-.5,y/n-.5),.12,.5)
    image.data.set([255,255,255,235*smoothstep(sum-.4*edge,.33,.72)],(y*n+x)*4)
  }
  cloud.width=cloud.height=n
  c.putImageData(image,0,0)
  return cloud
}

// The camera's fall from space to the vehicle. start() begins it, and draw() then shows each frame in place of the
// game's own draw, given the camera where the game wants it. hurry() is for a player who already drives.
export function createArrival(canvas:HTMLCanvasElement,land:CanvasImageSource,town:{x:number,z:number,w:number,h:number},lamps:{x:number,z:number}[]){
  const c=canvas.getContext('2d')!,cloud=drawCloud(),pictures=new Map<boolean,HTMLImageElement>()
  const offset=new T.Vector3(),ahead=new T.Vector3(),rest=new T.Vector3(),up=new T.Vector3(0,1,0),settled=new T.Quaternion()
  let t=1,rate=1
  function picture(){
    let image=pictures.get(winter)
    if(!image){image=new Image();image.src=`./space-${winter?'winter':'summer'}.avif`;pictures.set(winter,image)}
    return image
  }
  function stop(){t=1;canvas.hidden=true;document.body.classList.remove('arriving')}
  // What lies below (x, z) from `d` metres up, `heading` upwards.
  function paint(x:number,z:number,d:number,heading:number,fov:number,haze:T.Color){
    const w=canvas.width=innerWidth,h=canvas.height=innerHeight,scale=h/(2*d*Math.tan(fov*Math.PI/360))
    c.translate(w/2,h/2);c.rotate(-heading);c.scale(scale,scale);c.translate(-x,-z)
    for(const [from,left,top,size] of SQUARES)c.drawImage(picture(),from,0,1536,1536,left,top,size,size)
    if(!winter){c.globalAlpha=1-smoothstep(d,1500,5000);c.drawImage(land,town.x,town.z,town.w,town.h)}
    CLOUD.forEach((height,n)=>{
      const above=d-height
      if(above<0)return
      c.globalAlpha=smoothstep(above/height,.02,.5)*(1-smoothstep(above/height,2,9))*.9
      const grow=d/above,size=height*1.5*grow
      for(let i=0;i<5;i++){const a=n*2+i*2.5,r=height*(.35+i*.22)*grow;c.drawImage(cloud,x+Math.cos(a)*r-size/2,z+Math.sin(a)*r-size/2,size,size)}
    })
    c.globalAlpha=1
    const night=1-daylight.value
    if(night){
      c.globalCompositeOperation='multiply';c.fillStyle=`rgb(${[52,72,128].map(v=>lerp(255,v,night))})`
      c.fillRect(x-2*d,z-2*d,4*d,4*d)
      c.globalCompositeOperation='lighter';c.globalAlpha=night
      for(const [u,v,r] of TOWNS){
        const glow=c.createRadialGradient(u,v,0,u,v,r);glow.addColorStop(0,'#ffc77ae0');glow.addColorStop(.3,'#e0914470');glow.addColorStop(1,'#a0501000')
        c.fillStyle=glow;c.fillRect(u-r,v-r,2*r,2*r)
      }
      const dot=Math.max(9,1.6/scale);c.fillStyle='#ffb566';c.globalAlpha=night*lerp(.25,.8,smoothstep(scale,.005,.1))
      for(const {x,z} of lamps)c.fillRect(x-dot/2,z-dot/2,dot,dot)
      c.globalCompositeOperation='source-over'
    }
    c.resetTransform()
    // Space darkens the rim, and the last cloud hides the change to the town.
    const rim=c.createRadialGradient(w/2,h/2,h*.35,w/2,h/2,Math.hypot(w,h)/2);rim.addColorStop(0,'#02061600');rim.addColorStop(1,'#020616')
    c.globalAlpha=smoothstep(d,8000,60000);c.fillStyle=rim;c.fillRect(0,0,w,h)
    c.globalAlpha=1-smoothstep(d,HIGH,2.2*HIGH);c.fillStyle='#'+haze.getHexString();c.fillRect(0,0,w,h)
    canvas.style.opacity=String(smoothstep(d,LOW,HIGH))
  }
  return {
    stop,picture,
    get on(){return t<1},
    start(){
      if(!picture().complete||matchMedia('(prefers-reduced-motion:reduce)').matches)return
      t=0;rate=1;canvas.hidden=false;document.body.classList.add('arriving')
    },
    hurry(){rate=6},
    draw(camera:T.PerspectiveCamera,p:T.Vector3,fog:T.FogExp2,dt:number,draw:()=>void){
      const opening=!t
      if(t<1&&(t+=dt*rate/SECONDS)>=1)stop()
      if(t>=1){draw();return}
      rest.copy(camera.position);settled.copy(camera.quaternion);offset.subVectors(rest,p)
      const near=offset.length(),far=50000/Math.tan(camera.fov*Math.PI/360)/Math.max(1,camera.aspect),k=smoothstep(t,0,1)
      const d=Math.exp(lerp(Math.log(far),Math.log(near),k)),tilt=1-smoothstep(Math.log(d),Math.log(near),Math.log(LOW))
      camera.getWorldDirection(ahead)
      const heading=Math.atan2(ahead.x,-ahead.z)+.9*(1-k)**2,shown=Math.min(d,HIGH)
      // Straight down at first, with the way the vehicle faces at the top of the screen.
      camera.position.copy(offset.divideScalar(near).lerp(up,1-tilt).setLength(shown)).add(p)
      camera.up.set(Math.sin(heading),0,-Math.cos(heading)).lerp(up,tilt)
      camera.lookAt(p);camera.quaternion.slerp(settled,tilt**4);camera.up.copy(up)
      const {far:reach}=camera
      camera.far=Math.max(reach,1.5*shown);camera.updateProjectionMatrix()
      fog.density*=Math.min(1,60/shown)
      if(d>LOW)paint(p.x,p.z,d,heading,camera.fov,fog.color)
      else canvas.hidden=true
      // A new place takes a moment to load, so the picture is on screen before the town is first drawn behind it.
      if(!opening)draw()
      camera.position.copy(rest);camera.far=reach
    },
  }
}
