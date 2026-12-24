import {MathUtils} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {advance,snowAhead} from './moving.js'
import type {Input} from './rides.js'
import {winter} from './season.js'
import {cover,groundHeight} from './surfaces.js'

// How a snowmobile rides: a long-track mountain sled of 600 to 850 cc, about 340 kg with its rider. It pushes only as
// hard as the track holds in the snow, floats up with speed, digs itself in when the track spins at a standstill, feels
// the slope under it and turns on the edge that the rider leans it on.
// Speeds are in m/s along the ground, and forces in m/s², as they act on the whole sled.
const {clamp,damp,lerp,smoothstep}=MathUtils
const G=9.81

/** Multipliers for trying out other handling, set from the panel in tuning.ts. */
export const sledTune={float:1,bite:1,slide:1,power:1,weight:1}

// What lasts from step to step besides the vehicle: how far the track has dug itself in, how firm the snow under it is
// packed by it, both 0 to 1, which way it last pushed, how steep the ground is along and across, and how fast the nose turns in the air.
const fresh={dig:0,firm:0,way:0,up:0,side:0,tumble:0},felt={...fresh}
/** Forgets how the last sled lay, for one that is put somewhere else. */
export const lift=()=>{Object.assign(felt,fresh)}

// How hard the track holds along (`pull`) and the sled across (`edge`), as shares of its weight, what it takes to roll,
// how fast a slide ends (`catches`), and how much the track can spin.
const grounds={
  road:{pull:.92,edge:1.35,roll:1.6,air:.0026,catches:7,spin:6},
  bare:{pull:.92,edge:1.35,roll:1.75,air:.03,catches:7,spin:3},
  grass:{pull:1,edge:1.3,roll:1.75,air:.0074,catches:8,spin:6},
  snow:{pull:1.08,edge:1.4,roll:1.6,air:.0026,catches:9,spin:24},
  ice:{pull:.9,edge:.72,roll:1,air:.0022,catches:2.6,spin:12},
}

// The ground's rise per metre along and across the sled, to its right, under all of its length. Where it breaks off ahead,
// as at a jump's lip, the skis go on straight over the edge.
function slopes({pos:p,angle}:Vehicle){
  const s=Math.sin(angle),c=Math.cos(angle)
  const at=(ahead:number,right:number)=>groundHeight(p.x+ahead*s+right*c,p.z-ahead*c+right*s,p.y)
  const d=at(-1.4,-.5),e=at(-1.4,.5),on=2*at(0,0)-(d+e)/2-.2,a=Math.max(at(1.4,-.5),on),b=Math.max(at(1.4,.5),on)
  return [clamp((a+b-d-e)/5.6,-1.4,1.4),clamp((b+e-a-d)/2,-1.4,1.4)] as const
}
// It sinks as if no more than DEEP metres of loose snow lay there, and at the most HOLD metres below the untouched snow, however often it goes there.
const DEEP=.9,HOLD=.6
const firm=({full}:ReturnType<typeof snowAhead>)=>Math.max(.2*full,full-HOLD)
const cosOf=(...rises:number[])=>1/Math.hypot(1,...rises)

// In the air the throttle lifts the nose and the brake drops it. Else it follows the arc, and the ground as it comes near.
function soar(v:Vehicle,dt:number,{gas,brake,hand,steer}:Input){
  const {pos:p,angle}=v,[up,side]=slopes(v),falling=v.vy,going=Math.max(8,Math.abs(v.speed))
  const near=falling<0?1-smoothstep(p.y-groundHeight(p.x,p.z,p.y),.5,5):0
  const aim=lerp(Math.atan(falling/going)*.6,Math.atan(up),near)
  felt.tumble=damp(felt.tumble,(gas?.9:0)-(brake||hand?1.5:0)+clamp((aim-v.pitch)*(gas||brake||hand?.8:2.2),-1.6,1.6),5,dt)
  v.pitch=clamp(v.pitch+felt.tumble*dt,-1.1,1.1)
  v.roll=damp(v.roll,lerp(-steer*.22,Math.atan(side),near),3,dt)
  v.lean=damp(v.lean,steer,4,dt);v.steer=damp(v.steer,steer,8,dt)
  v.spin=damp(v.spin,gas?18:0,4,dt);v.lift=damp(v.lift,0,6,dt)
  v.rpm=damp(v.rpm,gas?1:.45,8,dt)
  // The rider's weight turns it a little, on an unchanged course.
  const yaw=v.steer*.55*dt
  v.angle+=yaw;v.slip+=yaw
  const snow=snowAhead(v),step=advance(v,dt,angle,{left:snow.left,sink:.3*Math.min(DEEP,snow.powder),rise:3,firm:firm(snow)})
  if(v.airborne)return step
  // Down again: the speed goes on along the slope, and what went into it is the blow.
  const [rise]=slopes(v),level=cosOf(rise),way=Math.sign(v.speed)||1,blow=Math.max(0,(rise*v.speed-falling)*level),soft=Math.min(1,snow.powder/.5)
  const askew=Math.max(0,Math.abs(v.pitch-Math.atan(rise))-.35)
  v.speed=way*Math.max(0,Math.abs(v.speed*level+falling*rise*level)-Math.max(0,blow-(6+5*soft))*.35)*(1-Math.min(.5,askew))
  v.dip=Math.min(.16,blow*.018*(1-.6*soft))
  felt.up=rise;felt.dig=.4*soft
  // Hard ground throws it back up.
  if(blow>7&&soft<.5){v.vy=Math.min(2.2,(blow-5)*.2);v.airborne=true}
  return step
}

/** Advances a snowmobile, as rides.ts' `Ride.step`. */
export function carve(v:Vehicle,dt:number,input:Input){
  if(v.airborne)return soar(v,dt,input)
  const {gas,brake,hand,steer,shift}=input,angle=v.angle
  const kind=cover(v.pos.x,v.pos.z,v.pos.y),snow=snowAhead(v),ground=grounds[kind==='solid'||kind==='road'?winter?'road':'bare':kind]
  v.soft=kind==='snow'||kind==='grass'
  // How much of a sled in powder it is, rather than one on a packed trail.
  const deep=smoothstep(snow.powder,.03,.35),{power,weight}=sledTune
  const [up,side]=slopes(v)
  felt.up=damp(felt.up,up,14,dt);felt.side=damp(felt.side,side,14,dt)
  const press=G*cosOf(felt.up,felt.side)

  // Along and across the sled, forwards and to the right.
  let x=v.speed*Math.cos(v.slip),y=-v.speed*Math.sin(v.slip)
  const speed=Math.abs(v.speed),slow=1/(1+(speed/3.5)**2),drive=hand?0:brake?(x>.1?0:-1):Number(gas)

  // Stuck snow gives way in the end: the track packs a floor under itself, faster when rocked to and fro or with the
  // rider's weight thrown about. Moving on, it comes to loose snow again.
  if(drive&&drive!==felt.way){if(felt.way&&slow>.6)felt.firm+=.22;felt.way=drive}
  felt.firm=clamp(felt.firm+dt*((drive?slow*(shift?1.6:.8):0)-felt.firm*speed*.09),0,1)
  const loose=snow.powder*(1-.7*felt.firm)

  // The engine's torque and power against the hold of the track, which spins with what is left.
  const hold=press*ground.pull*(1-.4*felt.dig*deep*smoothstep(snow.powder,.4,1.1)),strength=230*power/weight
  let push=0
  if(drive>0){
    const wants=Math.min(15*power/weight,strength/Math.max(4,x+v.spin))
    push=Math.min(hold,strength/Math.max(4,x),15*power/weight)
    v.spin=clamp(v.spin+(wants-hold)*2.6*dt,deep*Math.min(4,x*.1),lerp(Math.min(6,ground.spin),ground.spin,deep||+(kind==='ice')))
  }else{
    if(drive<0&&x>-6)push=-Math.min(6.5,hold)
    v.spin=damp(v.spin,0,7,dt)
  }
  felt.dig=damp(felt.dig,drive>0?clamp(v.spin/14,0,1)*slow*(1-.7*felt.firm):0,drive>0?1.7:.8+speed*.35,dt)

  // It settles by its weight, planes up with speed and goes down where the track digs.
  const heavy=weight**.7/sledTune.float,planing=1/(1+(speed/(6.2*heavy))**2)
  const sink=Math.min(snow.left*.92,Math.min(DEEP,loose)*(.5*heavy*(.13+.87*planing)+.3*felt.dig)+.03*Math.min(1,snow.left*4))
  const wading=(10*sink+Math.min(1.1,.25+.7*snow.powder)*(1.2+.15*speed)+3*slow*smoothstep(snow.powder,.8,1.4))*(1-.65*felt.firm)*(x<0?.5:1)*(1-.3*v.lift)*deep
  const braking=hand||brake&&x>.1
  const drag=ground.roll+speed*speed*ground.air+wading+(drive||x<0?0:.9)+Math.max(0,-x-6)*1.5+(braking?hold*(hand?.75:.9):0)
  x+=(push-G*felt.up*cosOf(felt.up))*dt
  // The locked track of the handbrake slides whichever way the sled goes, and holds that back as a whole.
  if(!hand)x-=Math.sign(x)*Math.min(Math.abs(x),drag*dt)

  // The rider leans into the turn, and with Shift lays the sled on its side. Uphill of a slope that holds its edge there.
  v.steer=damp(v.steer,steer,12,dt)
  v.lean=damp(v.lean,steer*(shift?1:.6),shift?6:5,dt)
  // Shift without steering pulls the skis up.
  v.lift=damp(v.lift,shift&&drive>0?smoothstep(x,.5,6)*(1-Math.min(1,Math.abs(v.steer)*1.4)):0,6,dt)
  const steep=Math.abs(felt.side),uphill=v.lean*Math.sign(felt.side),leaned=Math.abs(v.lean)
  const spinning=clamp(v.spin/16,0,1)*(1-.7*deep)
  const edge=press*ground.edge*sledTune.slide*(1+.35*Math.max(0,leaned-.6)*(1+deep))*(hand?.42:1)*(1-.3*spinning)
    *(1-clamp((steep-.3)*1.1*(1-uphill),0,.6))

  // The skis turn it by the weight on them. Power takes that off them on hard ground, and a lifted throttle puts it back.
  const skis=sledTune.bite*(1-.65*v.lift)*(1-.5*clamp(felt.up,0,.7)*Number(drive>0))*(drive>0?1-.2*(1-deep):1.08)
  const tight=lerp(.33,lerp(.26,.42,smoothstep(leaned,.55,.95)),deep)
  const most=Math.min(Math.abs(x)*tight,v.ride.pivot,edge*(hand?2.6:kind==='ice'?1.45:1.04)/Math.max(1,speed))*skis
  // A slide opens only so far under the keys, and closes by itself once they are let go.
  const into=v.steer*v.slip*Math.sign(x)>0?1-smoothstep(Math.abs(v.slip),.5,.95):1
  // The spinning track pulls the nose round when it stands, so that one can turn out of a hole or down a slope.
  let yaw=v.steer*(Math.sign(x)*most*into+(drive>0?.55*slow*slow*clamp(v.spin/8,0,1):0))
  if(x>2)yaw-=clamp(v.slip,-.6,.6)*(1-Math.min(1,Math.abs(v.steer)))*1.6
  // Across a slope the nose falls off downhill unless the rider leans the other way.
  yaw-=felt.side*.42*smoothstep(Math.abs(x),1,7)*(1-clamp(uphill*1.5,0,1))
  v.angle+=yaw*dt

  // Across, the edges first stop what already slides and hold it on the slope, as far as they can.
  const fall=-G*felt.side*cosOf(felt.side)
  // The turn moves the heading, not the course.
  const turned=yaw*dt,cx=x*Math.cos(turned)+y*Math.sin(turned)
  y=y*Math.cos(turned)-x*Math.sin(turned);x=cx
  y+=(fall+clamp(-y*Math.min(ground.catches*(hand?.4:1),1/dt)-fall,-edge,edge))*dt

  if(hand){const keep=Math.max(0,1-drag*dt/(Math.hypot(x,y)||1));x*=keep;y*=keep}

  const way=x<0?-1:1
  v.speed=way*Math.hypot(x,y)
  if(Math.abs(v.speed)<1e-4)v.speed=0
  v.slip=v.speed?Math.atan2(-way*y,way*x):0

  // The clutch bites around 3800 rpm, then the CVT holds the power band.
  const track=Math.abs(x)+v.spin
  v.rpm=damp(v.rpm,drive?.46+.47*smoothstep(track,0,4)+.04*Math.exp(-((track-5)**2)/9):.15+.52*smoothstep(speed,3,36),drive?14:6,dt)

  // In the powder the nose rides high, the more so the deeper the tail digs.
  const squat=deep*(.05*planing+.16*felt.dig)*Math.min(1,drive>0?1:.3)
  v.pitch=damp(v.pitch,Math.atan(felt.up+v.ramp)+squat,12,dt);v.roll=damp(v.roll,Math.atan(felt.side),12,dt)
  felt.tumble=0
  const level=cosOf(felt.up*Math.cos(v.slip)-felt.side*Math.sin(v.slip))
  const step=advance(v,dt,angle,{left:snow.left,sink,rise:1.6+.22*speed,firm:firm(snow)},level)
  if(v.airborne)v.speed*=level
  return step
}
