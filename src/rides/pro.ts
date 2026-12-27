import {MathUtils} from 'three/webgpu'

// The pro handling: a two-axle rear-drive car with momentum of its own. Each axle can push only as hard as the weight
// on it times the grip of the ground, shared between driving, braking and cornering, so the tail steps out under
// power, on a lifted throttle or with the handbrake, and has to be caught with the steering.
// Lengths in metres from the centre of mass, force in N, power in W, inertia in kg m². `air` is the drag, in m/s² per (m/s)².
export type Spec={mass:number,inertia:number,front:number,rear:number,height:number,power:number,force:number,lock:number,air:number}
export const specs:Record<string,Spec>={
  coupe:{mass:1400,inertia:2300,front:1.24,rear:1.38,height:.5,power:215e3,force:10500,lock:1.05,air:.00043},
  w124:{mass:1500,inertia:2700,front:1.34,rear:1.46,height:.54,power:105e3,force:8200,lock:1,air:.0018},
  felicia:{mass:950,inertia:1450,front:1.12,rear:1.33,height:.52,power:62e3,force:5200,lock:1,air:.0019},
  model3:{mass:1760,inertia:2900,front:1.5,rear:1.38,height:.46,power:208e3,force:8600,lock:1,air:.0005},
  jimny:{mass:1080,inertia:1500,front:1.08,rear:1.17,height:.68,power:60e3,force:5600,lock:1,air:.0022},
  heavy:{mass:2050,inertia:4100,front:1.42,rear:1.5,height:.72,power:105e3,force:9200,lock:.95,air:.0021},
  bus:{mass:12500,inertia:13e4,front:3.6,rear:2.5,height:1.1,power:235e3,force:42e3,lock:.9,air:.0018},
}
export type Ground={grip:number,bite:number,drag:number}
export const grounds={
  summer:{grip:1.02,bite:12,drag:.15},
  winter:{grip:.62,bite:9,drag:.2},
  snow:{grip:.5,bite:7,drag:.6},
  grass:{grip:.6,bite:7,drag:.7},
  ice:{grip:.36,bite:9,drag:.05},
}
type Motion={speed:number,slip:number,angle:number,steer:number}
type Controls={gas:boolean,brake:boolean,hand:boolean,clutch?:boolean,nos?:boolean,input:number,open?:number,press?:number,lift?:number,drag?:number,nudge?:number}

// What the car carries over between steps besides its velocity: turning rate, rear wheel surface speed, felt
// acceleration along and across the car, the driver's hands and foot, and the angle the rear tyres slide at. `crank` is
// the engine's speed, as that of the wheels it would turn in this gear. It runs free on the clutch (`open`), and kicks
// the wheels when let back in above theirs.
export const body={skid:0,yaw:0,wheel:0,ax:0,ay:0,hands:0,foot:0,sway:0,crank:0,open:false,kick:0}
// Multipliers for trying out other handling, set from the panel in tuning.ts. `turning` is how unwilling the car is to
// start and stop rotating, `snap` how hard it swings back out of a slide. `assist` is how much the keys set the angle of a
// slide and hold it, and `angle` how far they open it. `leftFoot` is how hard the brake bites with the throttle down, and
// `nos` how much the nitrous adds. For each axle, `Grip` is how hard the tyres
// hold while they roll, `Break` the force it takes to tear them loose, and `Slide` the grip left once they spin or slide.
export const tune={turning:1,snap:1,assist:1,angle:1,leftFoot:1,nos:1,frontGrip:1,frontBreak:1,frontSlide:1,rearGrip:1,rearBreak:1,rearSlide:1}
// How much faster than the car the driven wheels turn, in m/s; it revs the engine past the road speed.
export const wheelspin=(v:{speed:number,pro?:Spec})=>v.pro?Math.max(0,Math.abs(body.wheel)-Math.abs(v.speed)):0
const {damp,clamp,smoothstep}=MathUtils
// Grip builds with slip, peaks and falls away to three quarters once the tyre slides.
const end=Math.sin(1.45*Math.PI/2)
function curve(s:number,bite:number,grip:number,loose:number,slide:number){
  const a=1.45*Math.atan(bite*Math.abs(s)/loose),peak=grip*loose,f=Math.sin(a)
  return Math.sign(s)*(a<Math.PI/2?peak*f:end*slide+(peak-end*slide)*(f-end)/(1-end))
}

export function ride(v:Motion,c:Spec,{grip,bite,drag}:Ground,{gas:pedal,brake,hand,clutch:foot=false,nos=false,input,open=1,press:pressed=1,lift=0,drag:extra=0,nudge=0}:Controls,dt:number){
  const s=body,clutch=foot||hand,gas=pedal&&!clutch // the handbrake opens the clutch too
  // Anything that parks the car (a teleport, a crash) also stops its spin.
  if(!v.speed&&!v.slip){s.yaw=s.ax=s.ay=0;if(!pedal)s.wheel=s.foot=0}
  let x=v.speed*Math.cos(v.slip),y=-v.speed*Math.sin(v.slip)
  s.hands=damp(s.hands,input,7,dt)

  const base=c.front+c.rear,shift=c.mass*s.ax*c.height/base
  const nf=clamp(c.mass*9.81*c.rear/base-shift,0,c.mass*9.81)*(1-.85*lift),nr=c.mass*9.81-nf
  const ref=Math.max(Math.abs(x),3),fy=y+c.front*s.yaw,ry=y-c.rear*s.yaw
  s.skid=Math.abs(Math.atan2(ry,ref))

  // Keys are all or nothing, so in a slide they set the angle rather than the wheel: into the slide opens it up to about
  // 45°, the other way closes it, and neither holds it on the throttle or lets it close off it. A pulled handbrake
  // overrides that and can spin the car.
  const drift=x>1?Math.abs(v.slip):0,held=hand?0:tune.assist*smoothstep(drift,.12,.22)*smoothstep(Math.abs(v.speed),2,5)
  // The weight still leans the way the car slid a moment ago. Steering hard the other way lets it go: the nose swings
  // through the middle on it and throws the car into the opposite slide.
  s.sway=damp(s.sway,x>1?v.slip:0,1.5/tune.snap,dt)
  const fling=hand?0:tune.assist*smoothstep(-s.hands*Math.sign(s.sway),.7,.95)*smoothstep(Math.abs(s.sway),.03,.15)*smoothstep(Math.abs(v.speed),3,7)
  // With the wheel left alone outside a slide the driver wants to go straight, and lets a fishtail die out.
  const calm=hand?0:1-Math.min(1,Math.abs(s.hands)*2.5)
  s.foot=damp(s.foot,pedal?(1-Math.max(.25*smoothstep(drift,.38,.8),.92*calm*(1-held)*smoothstep(drift,.03,.2)))*open:0,pedal?5:11,dt)
  // Caster: once the tail slides the front wheels swing towards where the car is going; the hands steer from there, and
  // barely wind on more lock into the slide, which would only scrub off speed.
  const sliding=x>1?smoothstep(Math.abs(Math.atan2(ry,ref)),.04,.28):0
  const reach=Math.max(.17,.66/(1+Math.abs(x)*.11))
  const steer=clamp(s.hands*reach*(1-.85*held)+1.04*sliding*Math.atan2(fy,ref),-c.lock,c.lock)
  const turn=damp(v.steer*.38,steer,16,dt)
  v.steer=turn/.38

  const cos=Math.cos(turn),sin=Math.sin(turn),leftFoot=gas&&brake&&x>.4,stopping=brake&&x>.4&&!gas||gas&&x<-.4
  const capF=grip*.97*nf,capR=grip*nr
  const press=stopping?Math.sign(x)*Math.min(1,Math.abs(x))*(brake&&x>.4?pressed:open):0
  // Braked against the throttle, only the front slows: the weight goes to the nose and the car draws a tighter line.
  const bitten=leftFoot?Math.min(.9,.55*tune.leftFoot)*Math.min(1,x)*pressed:press*.9
  const fl=-bitten*capF*tune.frontGrip
  const ft=-capF*curve((fy*cos-x*sin)/ref,bite,tune.frontGrip,tune.frontBreak,tune.frontSlide)*(stopping?.62:Math.sqrt(1-bitten*bitten))
  const fx=fl*cos-ft*sin,fs=fl*sin+ft*cos

  // Slow driving is forgiving: the tyres dig in harder and the foot stays short of wheelspin, so the car always pulls
  // away instead of grinding round on the spot.
  const slow=1-smoothstep(Math.abs(v.speed),4,11),drive=1.25+.75*(1-smoothstep(Math.abs(v.speed),4,16))
  let push=0
  if(gas&&x>=-.4)push=s.foot*(nos?1+.7*tune.nos:1)*Math.min(c.force,c.power/Math.max(1,Math.abs(s.wheel)))
  else if(brake&&!clutch&&x<=.4&&x>-8)push=-.45*c.force*pressed
  if(stopping)push-=press*.7*capR*tune.rearGrip
  // The wheel answers implicitly: its grip is far stiffer than a step is long.
  const inertia=c.mass*(clutch?.02:.09)
  const pull=()=>{
    const sx=(s.wheel-x)/ref,sy=ry/ref,m=Math.hypot(sx,sy)||1e-9,f=capR*curve(m,bite,tune.rearGrip,tune.rearBreak,tune.rearSlide)/m
    return [drive*f*sx,-f*sy] as const // treads bite harder along than across
  }
  if(hand)s.wheel=damp(s.wheel,0,30,dt)
  else s.wheel+=dt*(push-pull()[0])/(inertia+dt*drive*capR*tune.rearGrip*bite*1.45/ref)
  if(clutch)s.open=true
  else if(s.open){s.open=false;s.kick=smoothstep(s.crank-Math.abs(x),1,5)}
  if(s.kick&&!clutch&&!hand){
    // The flywheel is over three times as heavy as the wheels, so they come most of the way to it.
    const gap=Math.max(0,s.crank-s.wheel)*Math.min(1,25*dt)
    s.wheel+=gap*.78;s.crank-=gap*.22
    s.kick=s.kick>.02?damp(s.kick,0,1.5,dt):0
  }
  // The rev limiter, and that feathered foot, which also holds back wheelspin on a straight.
  const revs=Math.max(10,Math.abs(x)*(1.25+.75*(1-calm)*Math.min(1,drift*2.5))+4)
  const top=MathUtils.lerp(revs,Math.abs(v.speed)*1.06+1,Math.max(slow,calm*(1-held)*smoothstep(x,5,12)))
  s.wheel=clamp(s.wheel,-top,MathUtils.lerp(top,Math.max(top,s.crank),s.kick))
  if(!clutch&&!s.kick)s.crank=Math.abs(s.wheel)
  const [rx,rs]=pull()

  const ax=(fx+rx)/c.mass,ay=(fs+rs)/c.mass
  s.ax=damp(s.ax,ax,9,dt);s.ay=damp(s.ay,ay,9,dt)
  x+=ax*dt;y+=ay*dt
  // The faster the car, the more the nitrous also pushes at the car itself, since neither the engine nor tyres on snow could outdo the air.
  if(nos&&x>0)x+=.1*tune.nos*x*dt
  s.yaw+=((c.front*fs-c.rear*rs)/c.inertia+nudge)*dt/tune.turning
  // What the tyres cannot do in time: turn the nose against the course at the pace the keys ask for. Closing the angle
  // starts gently, so that a tap trims it and only a held key flicks the car over.
  const course=(x*ay-y*ax)/Math.max(16,x*x+y*y),side=Math.sign(v.slip),into=s.hands*side
  const pace=(into>0?(1.3+.8*fling)*into*(1-drift/((gas?.83+.42*fling:.55)*tune.angle)):(1.2+.8*fling*tune.snap)*into*Math.abs(into))-(1-Math.abs(s.hands))*(gas?0:.5*tune.snap)
  const guide=Math.max(held,fling),home=course+MathUtils.lerp(-clamp(1.8*v.slip,-.5,.5),side*pace,guide)
  s.yaw-=(s.yaw-home)*Math.min(1,MathUtils.lerp(x>4?10*calm/tune.snap:0,16-9*fling,guide)*dt/tune.turning)
  const speed=Math.hypot(x,y),loss=(drag+extra+speed*speed*c.air)*dt
  const keep=speed>loss?1-loss/speed:0
  x*=keep;y*=keep
  if(!gas&&!brake&&speed<.15){v.speed=v.slip=0;return}
  const way=x<0?-1:1
  v.speed=way*Math.hypot(x,y)
  v.slip=Math.atan2(-way*y,way*x+1e-9)+s.yaw*dt
  v.angle+=s.yaw*dt
}
