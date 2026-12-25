import * as T from 'three/webgpu'
import {float,fwidth,length,max,mix,smoothstep,texture,uniform,uv,vec2,vec3} from 'three/tsl'
import {daylight} from '../weather/daytime.js'
import type {createDriver,Point} from './driver.js'
import {phone} from '../page/phone.js'
import {mirrorGlass,type Glass} from '../render/rearMirror.js'
import {fromSeat,type Frame,type RideModel} from './rideModel.js'
import type {Vehicle} from './driving.js'

// The view from the driver's eyes: the live instruments, and glass that is clear from within. Both show only while the
// camera is there: `update` puts the car right for all who look from outside, and then `camera` for whoever sits in it.

/** A dial with its middle at `at` on the panel and radius `r`, whose needle reaches `to`, with a number at every `step`. `full` is the share of the scale that the engine's highest revs take. */
type Dial={at:readonly [x:number,y:number],r:number,to:number,step:number,full?:number,red?:number,text:string}
/** An instrument panel `size` metres wide and high round `at`, which leans back by `tilt`. Its small dials stand still. `mirror` is the one over the windscreen. */
export type Panel={at:Point,tilt:number,size:readonly [w:number,h:number],speed:Dial,revs:Dial,small?:readonly (readonly [x:number,y:number,r:number,ends:string,share:number])[],face?:string,ink:string,glow:string,needle:string,mirror:Glass}

// Needles go clockwise from lower left to lower right.
const FROM=Math.PI*1.25,SWEEP=Math.PI*1.5
const faces=new Map<Panel,T.CanvasTexture>()
function face(panel:Panel){
  const made=faces.get(panel)
  if(made)return made
  const {size:[w,h],speed,revs,small=[],ink,needle}=panel,canvas=document.createElement('canvas'),k=(phone?640:1024)/w
  canvas.width=w*k;canvas.height=Math.round(h*k)
  const c=canvas.getContext('2d',{willReadFrequently:true})!
  c.fillStyle=panel.face??'#070809';c.fillRect(0,0,canvas.width,canvas.height)
  c.translate(canvas.width/2,canvas.height/2);c.scale(k,-k)
  c.textAlign='center';c.textBaseline='middle'
  const write=(text:string,x:number,y:number,high:number,color=ink)=>{c.save();c.translate(x,y);c.scale(high/40,-high/40);c.font='600 40px Nunito,sans-serif';c.fillStyle=color;c.fillText(text,0,3);c.restore()}
  const tick=([x,y]:readonly number[],a:number,from:number,to:number,wide:number,color=ink)=>{c.strokeStyle=color;c.lineWidth=wide;c.beginPath();c.moveTo(x+Math.cos(a)*from,y+Math.sin(a)*from);c.lineTo(x+Math.cos(a)*to,y+Math.sin(a)*to);c.stroke()}
  for(const {at,r,to,step,red=Infinity,text} of [speed,revs]){
    const n=to/step*(step===40?4:to/step>8?2:5)
    for(let i=0;i<=n;i++){
      const value=to*i/n,a=FROM-SWEEP*i/n,whole=Math.abs(value/step-Math.round(value/step))<1e-6
      tick(at,a,r*(whole?.82:.89),r*.97,r*(whole?.035:.018),value>=red?'#ff3b28':ink)
      if(whole)write(String(Math.round(value)),at[0]+Math.cos(a)*r*.65,at[1]+Math.sin(a)*r*.66,r*(n>12&&to/step>10?.155:to>=100?.2:.26))
    }
    c.strokeStyle='#4a4d52';c.lineWidth=r*.03;c.beginPath();c.arc(at[0],at[1],r*1.03,0,Math.PI*2);c.stroke()
    if(red<to){c.strokeStyle='#ff3b28';c.lineWidth=r*.05;c.beginPath();c.arc(at[0],at[1],r*.955,FROM-SWEEP,FROM-SWEEP*red/to);c.stroke()}
    write(text,at[0],at[1]-r*.45,r*.15)
  }
  for(const [x,y,r,ends,share] of small){
    for(let i=0;i<=4;i++)tick([x,y],Math.PI*(1-.15-.7*i/4),r*.8,r,r*.07)
    write(ends[0],x-r*.72,y+r*.02,r*.42);write(ends[1],x+r*.72,y+r*.02,r*.42)
    tick([x,y],Math.PI*(.85-.7*share),0,r*.78,r*.08,needle)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  faces.set(panel,map)
  return map
}

// Only the car that the player sits in shows its needles.
const speeding=uniform(0),revving=uniform(0)
function instruments(panel:Panel){
  const {size:[w,h],at,tilt,speed,revs}=panel,material=new T.MeshBasicNodeMaterial(),p=uv().sub(.5).mul(vec2(w,h))
  const ink=texture(face(panel)),lit=uniform(new T.Color(panel.glow)),red=uniform(new T.Color(panel.needle))
  let needles=float(0) as T.Node<'float'>,caps=needles
  for(const [{at:[x,y],r},turn] of [[speed,speeding],[revs,revving]] as const){
    const q=p.sub(uniform(new T.Vector2(x,y))),a=turn.mul(-SWEEP).add(FROM),along=q.x.mul(a.cos()).add(q.y.mul(a.sin())).div(uniform(r)),off=q.y.mul(a.cos()).sub(q.x.mul(a.sin())).div(uniform(r)).abs(),thin=fwidth(off)
    needles=max(needles,smoothstep(thin,thin.negate(),off.sub(along.mul(-.022).add(.04))).mul(smoothstep(-.1,-.08,along)).mul(smoothstep(.88,.85,along)))
    caps=max(caps,smoothstep(.135,.12,length(vec2(along,off))))
  }
  // By day the light of the cabin falls on it. Its own lamps are what one reads it by at night.
  const plain=ink.rgb.mul(mix(lit.mul(.85),vec3(.55),daylight))
  material.colorNode=mix(mix(plain,red.mul(mix(.95,.7,daylight)),needles),vec3(.012),caps)
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h).rotateX(-tilt),material)
  mesh.position.set(...at)
  return mesh
}

/** Readies the cabin of a car for the fourth view, whose `panes` are materials that no other car has. `trim` is what else shows from within only. */
export function fitCabin(car:T.Group,eye:Point,panel:Panel,driver:Pick<ReturnType<typeof createDriver>,'headless'>,panes:readonly T.Material[],trim:readonly T.Object3D[]=[]){
  const own=[instruments(panel),...phone?[]:[mirrorGlass(panel.mirror)]],shown=[...own,...trim],outside=panes.map(pane=>({pane,opacity:pane.opacity,color:'color' in pane?(pane.color as T.Color).clone():undefined}))
  car.add(...own)
  const enter=(on:boolean,guest=false)=>{
    for(const o of shown)o.visible=on
    for(const {pane,opacity,color} of outside){
      if(pane.transparent)pane.opacity=on?.07:opacity
      else if(color)(pane as T.MeshStandardMaterial).color.copy(color).lerp(white,+on)
    }
    driver.headless(on,guest)
  }
  let revs=0
  enter(false)
  return {
    update(v:Vehicle,{dt,input,mounted}:Frame){
      enter(false)
      revs=T.MathUtils.damp(revs,mounted?v.ride.engine(v,input).rpm:0,9,dt)
    },
    camera:((camera,v,view)=>{
      enter(true,view.guest)
      speeding.value=Math.min(1.02,Math.abs(v.speed)*3.6/panel.speed.to);revving.value=revs*(panel.revs.full??1)
      fromSeat(camera,car,v,view,eye)
    }) satisfies RideModel['camera'],
  }
}
const white=new T.Color(1,1,1)
