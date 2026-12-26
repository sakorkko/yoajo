import {MathUtils,type Object3D} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {contact} from '../map/collide.js'
import {wrapAngle} from '../missions/ghost.js'
import {advance,snowAhead} from './moving.js'
import type {Input} from './rides.js'
import {winter} from '../weather/season.js'
import {firmAt} from '../snow/snowpack.js'
import {cover} from '../map/surfaces.js'

// How a snowmobile rides: a long-track mountain sled of 600 to 850 cc, about 340 kg with its rider. It pushes only as
// hard as the track holds in the snow, floats up with speed, digs itself in when the track spins at a standstill, feels
// the slope under it and turns on the edge that the rider leans it on.
// Speeds are in m/s along the ground, and forces in m/s², as they act on the whole sled.
const {clamp,damp,euclideanModulo,lerp,smoothstep}=MathUtils
const G=9.81

/** Multipliers for trying out other handling, set from the panel in tuning.ts. The last three are for the pro way: how fast the track digs, how deep the sled can sit, and how much each thing done to free it helps. */
export const sledTune={float:1,bite:1,slide:1,power:1,weight:1,dig:1,deep:1,free:1}

/**
 * The pro way: what a sled is like in loose snow, where it can get stuck. `still` is how deep it settles when slow and `planes` the speed in m/s at
 * which half of that is gone, `digs` how fast its lugs dig, `slow` and `fast` how well the track holds at a crawl and at speed, `power` its engine's, and `snap` how fast that answers the thumb.
 */
export type Loose={still:number,planes:number,digs:number,slow:number,fast:number,power:number,snap:number}
/** What tells a snowmobile from the mountain sleds on either way: its engine's power, how hard that pushes at most, and how readily it turns and leans. */
export type Build={power:number,torque:number,turn:number}

// What lasts from step to step besides the vehicle: how far the track has dug itself in, how firm the snow under it is
// packed by it, both 0 to 1, which way it last pushed, how steep the ground is along and across, and how fast the nose turns in the air.
// On the pro way also: how far under the untouched snow its tail lies in metres, how much of the snow that it hangs on is off the running boards, 0 to 1,
// how long it has flown with the rider's weight thrown and whether it came down on its back,
// the rider's thumb on the throttle, the side and the end that they last threw their weight on, how long it has hung at the back, 0 to 1,
// how much deeper than it settles by itself the tail hangs, and how far its nose is still coming round as it is rocked.
// `gain` is how hard it speeds up in g, `rearing` and `tipping` how fast its nose and its uphill side come up, and once it has fallen
// `down` is for how long, `rest` for how long it has lain still, and `rolls` over which it went: 0 backwards, else the way it rolls.
const fresh={gain:0,rearing:0,tipping:0,down:0,rest:0,rolls:0,dig:0,firm:0,way:0,up:0,side:0,tumble:0,flown:0,over:false,hole:0,clear:0,thumb:0,swung:0,tipped:0,since:0,rear:0,pit:0,round:0}
const felt={...fresh}
/** Forgets how the last sled lay, for one that is put somewhere else, and how `clear` of snow that is. */
export const lift=(clear=0)=>{Object.assign(felt,fresh,{clear})}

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
  const at=(ahead:number,right:number)=>firmAt(p.x+ahead*s+right*c,p.z-ahead*c+right*s,p.y)
  const d=at(-1.4,-.5),e=at(-1.4,.5),on=2*at(0,0)-(d+e)/2-.2,a=Math.max(at(1.4,-.5),on),b=Math.max(at(1.4,.5),on)
  return [clamp((a+b-d-e)/5.6,-1.4,1.4),clamp((b+e-a-d)/2,-1.4,1.4)] as const
}
// It sinks as if no more than DEEP metres of loose snow lay there, and at the most HOLD metres below the untouched snow, however often it goes there.
// On the pro way it can dig itself down to PIT.
const DEEP=.9,HOLD=.6,PIT=1
const firm=({full}:ReturnType<typeof snowAhead>,pro?:Loose)=>pro?Math.max(.08*full,full-PIT*sledTune.deep):Math.max(.2*full,full-HOLD)
/** Shakes or stamps some of the snow that a stuck sled hangs on down under its track. `share` is how much of a whole one it is. */
export function ease(share=1){const much=share*sledTune.free;felt.clear=Math.min(1,felt.clear+.3*much);felt.hole-=.28*felt.pit*much}
/** Turns a sled that stands by hand. Its tail comes out of its hole onto other snow. */
export function heave(v:Pick<Vehicle,'angle'>,turn:number){v.angle+=turn;felt.hole*=Math.exp(-1.6*Math.abs(turn)*sledTune.free)}
const cosOf=(...rises:number[])=>1/Math.hypot(1,...rises)

/** Whether the sled has gone over and is not back on its feet yet. */
export const toppled=()=>felt.down>0
// How far a sled turned by `a` must come up for its end or edge, `reach` metres from the middle, and what stands on it not to go through the snow.
const rises=(a:number,reach:number)=>Math.max(0,reach*Math.abs(Math.sin(a)),.8*reach*Math.abs(Math.sin(a))-.95*Math.cos(a))

/** Turns a sled that `pitch` tips over about the middle of it and its rider, and not about its track: in a flip, or on its back. One that rears up on a slope by `nose` stands on its tail, and one that `roll` has tipped over lies on its side. */
export function poise({position}:Object3D,{pitch,angle,roll,nose=0}:Pick<Vehicle,'pitch'|'angle'|'roll'>&{nose?:number}){
  position.y+=smoothstep(Math.abs(roll),1,1.35)*rises(roll,.5)
  if(nose){
    const up=rises(nose,1.25),slope=pitch-nose
    position.x-=up*Math.sin(slope)*Math.sin(angle);position.y+=up*Math.cos(slope);position.z+=up*Math.sin(slope)*Math.cos(angle)
    return
  }
  const much=.55*smoothstep(Math.abs(pitch),1.1,1.9),along=much*Math.sin(pitch)
  position.x+=along*Math.sin(angle);position.y+=much*(1-Math.cos(pitch));position.z-=along*Math.cos(angle)
}

/** Where the rider's weight is, from -1 at the front to 1 at the back: Shift and Ctrl throw it to an end, and a stick leans it gradually. */
const weightOf=({weight,clutch,shift}:Input)=>weight??Number(clutch)-Number(shift)

// In the air the throttle lifts the nose and the brake drops it. Else it follows the arc, and the ground as it comes near.
// The rider's weight kept at one end takes the sled right round: Ctrl or Shift, or on the easy way Shift with the throttle or the brake.
// Let go, it comes upright again, on round if it is past halfway.
function soar(v:Vehicle,dt:number,input:Input){
  const {gas,brake,hand,steer,shift,open=1,press=1}=input
  if(v.loose)v.heft=damp(v.heft,weightOf(input),7,dt)
  const {pos:p,angle}=v,[up,side]=slopes(v),falling=v.vy,going=Math.max(8,Math.abs(v.speed))
  const near=falling<0?1-smoothstep(p.y-firmAt(p.x,p.z,p.y),.5,5):0
  const aim=lerp(Math.atan(falling/going)*.6,Math.atan(up),near)
  const thrown=v.loose?v.heft:input.weight??(shift?Number(gas)-Number(brake):0)
  felt.flown=Math.abs(thrown)>.6?felt.flown+dt:0
  // Not on a hop, where the weight is thrown for the climb and not for a flip.
  const flip=smoothstep(felt.flown,.15,.5),drift=felt.tumble*.25,off=wrapAngle(aim-v.pitch-drift)+drift,most=1.6+1.5*Math.max(0,Math.abs(off)-1.1)
  felt.tumble=damp(felt.tumble,lerp((gas?.9*open:0)-(hand?1.5:brake?1.5*press:0)+1.1*v.heft+clamp(off*(gas||brake||hand?.8:2.2),-most,most),(gas||brake?5.6:4.6)*thrown,flip),5-2*flip,dt)
  v.pitch=wrapAngle(v.pitch+felt.tumble*dt)
  v.roll=damp(v.roll,lerp(-steer*.22,Math.atan(side),near),3,dt)
  v.lean=damp(v.lean,steer,4,dt);v.steer=damp(v.steer,steer,8,dt)
  v.spin=damp(v.spin,gas?18*open:0,4,dt);v.lift=damp(v.lift,0,6,dt)
  v.rpm=damp(v.rpm,gas?1:.45,8,dt)
  // The rider's weight turns it a little, on an unchanged course.
  const yaw=v.steer*.55*dt
  v.angle+=yaw;v.slip+=yaw
  const snow=snowAhead(v),step=advance(v,dt,angle,{left:snow.left,sink:.3*Math.min(DEEP,snow.powder),rise:3,firm:firm(snow,v.loose)})
  if(v.airborne)return step
  // Down again: the speed goes on along the slope, and what went into it is the blow.
  const [rise,across]=slopes(v),level=cosOf(rise),way=Math.sign(v.speed)||1,blow=Math.max(0,(rise*v.speed-falling)*level),soft=Math.min(1,snow.powder/.5)
  // On its nose, its tail or its back it all but stops, and the rider heaves it upright.
  const askew=Math.max(0,Math.abs(wrapAngle(v.pitch-Math.atan(rise)))-.35)
  felt.over=askew>.9
  if(felt.over&&v.loose&&Math.hypot(rise,across)>.5){v.nose=euclideanModulo(v.pitch-Math.atan(rise),2*Math.PI);topple(v,0)}
  v.speed=way*Math.max(0,Math.abs(v.speed*level+falling*rise*level)-Math.max(0,blow-(6+5*soft))*.35)*(1-Math.min(.5,askew)-.4*smoothstep(askew,.6,1.1))
  v.dip=Math.min(.16,blow*.018*(1-.6*soft))
  felt.up=rise;felt.dig=.4*soft;felt.hole=0
  // Hard ground throws it back up.
  if(blow>7&&soft<.5){v.vy=Math.min(2.2,(blow-5)*.2);v.airborne=true}
  return step
}

// How a sled on the pro way tips over, as a balance about its tail or its downhill edge. The middle of it and its rider is HIGH metres up, ARM ahead of the
// tail and HALF inside the edge, and the rider's weight moves it. INERTIA is how slowly it turns over, so that one sees it come and can save it.
const HIGH=.5,ARM=.62,HALF=.24,INERTIA=2.2
/** How far forward the rider's weight belongs on a climb, 0 to 1: farther back the skis hang light, and farther forward the track loses its hold. */
export const best=(up:number)=>clamp(.2+(up-.4)*1.1,.15,.85)
function topple(v:Vehicle,rolls:number){
  felt.down=1e-6;felt.rest=0;felt.rolls=rolls
  v.lift=v.spin=0;v.shake=rolls||1
  // It is thrown down the slope.
  const steep=Math.hypot(felt.up,felt.side)||1,x=v.speed*Math.cos(v.slip)-3*felt.up/steep,y=-v.speed*Math.sin(v.slip)-3*felt.side/steep,way=x<0?-1:1
  v.speed=way*Math.hypot(x,y);v.slip=Math.atan2(-way*y,way*x)
}
// Head over heels or side over side down the slope, until the snow has stopped it. Then the rider puts it back on its feet, nose downhill.
function tumble(v:Vehicle,dt:number){
  const angle=v.angle,snow=snowAhead(v),[up,side]=slopes(v),rolls=felt.rolls,turn=2*Math.PI
  felt.down+=dt
  felt.up=damp(felt.up,up,14,dt);felt.side=damp(felt.side,side,14,dt)
  v.heft=damp(v.heft,0,5,dt);v.lean=damp(v.lean,0,5,dt);v.steer=damp(v.steer,0,5,dt);v.spin=damp(v.spin,0,5,dt);v.rpm=damp(v.rpm,.15,3,dt)
  let x=v.speed*Math.cos(v.slip),y=-v.speed*Math.sin(v.slip)
  const flat=cosOf(felt.up,felt.side)
  if(!v.airborne){
    x-=G*felt.up*flat*dt;y-=G*felt.side*flat*dt
    // It ploughs up ever more snow before it.
    const fast=Math.hypot(x,y),keep=Math.max(0,1-(G*flat*(.24+.2*felt.down)+.04*fast*fast)*dt/(fast||1))
    x*=keep;y*=keep
  }
  const fast=Math.hypot(x,y),way=x<0?-1:1,over=rolls?v.tip*rolls:v.nose,round=euclideanModulo(over,turn)
  if(!felt.rest&&!v.airborne&&felt.down>.6&&fast<1)felt.rest=1e-6
  let next=over
  if(!felt.rest){
    const rate=felt.rearing=damp(felt.rearing,clamp(fast/(rolls?1.1:1.5),1.6,4.5),4,dt)
    next+=rate*dt
    // Each time it comes down on its back or its feet the snow flies.
    if(Math.floor(next/Math.PI)!==Math.floor(over/Math.PI)&&fast>1)v.shake=rolls||(Math.floor(next/Math.PI)%2?1:-1)
  }else{
    felt.rest+=dt
    // One that has rolled lies on its side for a moment.
    const lies=rolls&&felt.rest<.7?round<Math.PI?1.45:turn-1.45:round<(rolls?Math.PI:1.2)?0:turn
    next=over-round+damp(round,lies,rolls&&felt.rest>.7?4.5:5,dt)
    if(!rolls||felt.rest>.7){
      const down=Math.atan2(-felt.side,-felt.up),off=Math.hypot(felt.up,felt.side)>.15?Math.sign(down)*Math.max(0,Math.abs(down)-.45):0
      v.angle+=off*Math.min(1,3.2*dt)
    }
    x=y=0
  }
  if(rolls)v.tip=next*rolls
  else v.nose=next
  v.speed=way*Math.hypot(x,y);v.slip=v.speed?Math.atan2(-way*y,way*x):0
  v.pitch=wrapAngle(Math.atan(felt.up)+(rolls?0:next));v.roll=wrapAngle(Math.atan(felt.side)+(rolls?v.tip:0))
  if(felt.rest>1.8){
    const {up,side}=felt
    lift();Object.assign(felt,{up,side});v.nose=v.tip=0
  }
  return advance(v,dt,angle,{left:snow.left,sink:.3*Math.min(DEEP,snow.powder),rise:3,firm:firm(snow,v.loose)},v.airborne?1:cosOf(felt.up*Math.cos(v.slip)-felt.side*Math.sin(v.slip)))
}

/** Advances a snowmobile, as rides.ts' `Ride.step`. */
export function carve(v:Vehicle,dt:number,input:Input){
  if(felt.down)return tumble(v,dt)
  if(v.airborne)return soar(v,dt,input)
  const {gas,brake,hand,steer,shift,clutch,open=1,press=1}=input,angle=v.angle
  const build=v.ride.sled!,pro=v.loose,snap=pro?.snap??1,snow=snowAhead(v,pro&&brake&&v.speed<=.1?-1:undefined),on=cover(v.pos.x,v.pos.z,v.pos.y),kind=on==='ice'&&snow.full>.1?'snow':on,ground=grounds[kind==='solid'||kind==='road'?winter?'road':'bare':kind]
  v.soft=kind==='snow'||kind==='grass'
  // On the pro way Shift throws the rider's weight forward and Ctrl back, and either also to the side steered to.
  if(pro)v.heft=damp(v.heft,weightOf(input),7,dt)
  const free=pro?felt.clear:0,back=Math.max(0,v.heft),fore=Math.max(0,-v.heft),thrown=pro?shift!==clutch:shift
  felt.rear=damp(felt.rear,back,back>felt.rear?.8:4,dt)
  // How far the snow there is pressed already. On the pro way a track carries once a third of it is, and the snow round a trunk is looser.
  const trod=snow.full-snow.left
  let {powder}=snow
  if(pro&&powder)powder*=clamp(1-trod/(.3*Math.min(DEEP,snow.full)),0,1)*(Math.abs(v.speed)<4&&contact(v.pos.x,v.pos.z,1.3)?1.4:1)
  // How much of a sled in powder it is, rather than one on a packed trail.
  const deep=smoothstep(powder,.03,.35),{power,weight}=sledTune
  const [up,side]=slopes(v)
  const lay=Math.atan(felt.up)
  felt.up=damp(felt.up,up,14,dt);felt.side=damp(felt.side,side,14,dt)
  // From some 27 degrees on a slope is sheer: there the sled can go over, and the rider's place on it counts.
  const sheer=pro?smoothstep(felt.up,.48,.62):0,across=pro?smoothstep(Math.abs(felt.side),.42,.56):0,place=best(felt.up),{nose,tip}=v
  const weighs=G*cosOf(felt.up,felt.side)
  // How far the skis hang light on a climb: weight forward holds them down, and left at the back it lets the nose rise more and more.
  const light=pro?smoothstep(felt.up,.15,.6)*(1-Math.min(1,fore/place)+1.4*felt.rear)*Number(gas&&!hand):0

  // Along and across the sled, forwards and to the right.
  let x=v.speed*Math.cos(v.slip),y=-v.speed*Math.sin(v.slip)
  const speed=Math.abs(v.speed),slow=1/(1+(speed/(pro?4:3.5))**2),drive=hand?0:brake?(x>.1?0:-1):gas?1:pro&&felt.thumb>.15&&(felt.way>0||x<=.1)?felt.way:0
  // Keys are all or nothing, so on the pro way the thumb comes down and up slowly at a crawl, and tapping keeps it halfway.
  if(drive&&drive!==felt.way)felt.thumb=0
  // A trigger says by itself how far, and the thumb follows it at once.
  const pressed=gas||brake,far=brake?press:open,thumb=pro?felt.thumb=damp(felt.thumb,Number(pressed)*far,(pressed&&(brake?input.press:input.open)!==undefined?12:lerp(pressed?12:8,pressed?3:2.6,slow))*snap,dt):far

  // Stuck snow gives way in the end: the track packs a floor under itself, faster when rocked to and fro or with the
  // rider's weight thrown about. Moving on, it comes to loose snow again.
  if(drive&&drive!==felt.way){if(felt.way&&slow>.6)felt.firm+=.22;felt.way=drive}
  felt.firm=pro?0:clamp(felt.firm+dt*((drive?slow*(shift?1.6:.8):0)-felt.firm*speed*.09),0,1)
  const loose=powder*(1-.7*felt.firm)
  // On the pro way it can hang on its belly in a hole that the track has dug, `pit` metres deeper than it settles by itself.
  const heavy=weight**.7/sledTune.float,planing=1/(1+(speed/((pro?pro.planes*(1-.18*back):6.2)*heavy))**2)
  const under=(dig:number)=>Math.min(snow.left*.92,Math.min(DEEP,loose)*(.5*heavy*(pro?.still??1)*(.13+.87*planing)+.3*dig)+.03*Math.min(1,snow.left*4)),settles=under(0)
  const pit=felt.pit=pro?Math.max(0,felt.hole-trod-settles):0,hung=smoothstep(pit,.05,.24)*(1-.85*felt.clear)

  // The engine's torque and power against the hold of the track, which spins with what is left.
  const grip=pro?lerp(pro.fast,pro.slow,slow)*(1+.22*back*slow)*(1-.34*Math.min(1.8,light))*(1-(.36*Math.min(1,powder/1.1)+.3*clamp(v.spin/12,0,1))*deep*slow*(1-free))*(1+.6*free*slow*deep)*(1-(drive<0?.45:.74)*hung)*(1+sheer*(.18*(1-smoothstep(felt.up,.8,1.05))*smoothstep(fore,.4*place,place)-.75*Math.max(0,fore-place)))*(1-.35*smoothstep(nose,.1,.8)):1-.4*felt.dig*deep*smoothstep(powder,.4,1.1)
  const hold=weighs*ground.pull*grip,strength=230*build.power*power/weight*(pro?.power??1)*thumb
  let push=0
  if(drive>0){
    const most=15*build.torque*power/weight*(pro?.power??1)*thumb,wants=Math.min(most,strength/Math.max(4,x+v.spin))
    push=Math.min(hold,strength/Math.max(4,x),most)
    v.spin=clamp(v.spin+(wants-hold)*2.6*dt,deep*Math.min(4,x*.1),lerp(Math.min(6,ground.spin),ground.spin,deep||+(kind==='ice'))*(slow>.5?thumb**2:1))
  }else{
    if(drive<0&&x>-6)push=-Math.min(6.5*thumb,hold)
    v.spin=damp(v.spin,pro&&drive<0&&hung?14*Math.max(0,6.5*thumb-hold)/6.5:0,7,dt)
  }
  if(!pro)felt.dig=damp(felt.dig,drive>0?clamp(v.spin/14,0,1)*slow*(1-.7*felt.firm):0,drive>0?1.7:.8+speed*.35,dt)

  // It settles by its weight, planes up with speed and goes down where the track digs.
  // The hole goes along with it as deep as it was only for a metre or so, and that is the wall before it. It lies no deeper than it settles where the snow is trodden.
  let sink=under(pro?0:felt.dig)
  if(pro){
    const rests=trod+settles
    felt.hole=felt.hole<rests?damp(felt.hole,rests,4,dt):rests+(felt.hole-rests)*Math.exp(-speed*dt/1.1)
    felt.hole=Math.min(felt.hole+.24*pro.digs*sledTune.dig*slow*deep*(1-.85*free)*(1+light+4*sheer)*Math.min(1.3,powder/.8)*clamp((v.spin-2)/14,0,1)*dt,Math.max(rests,snow.full-firm(snow,pro)))
    sink=Math.max(0,felt.hole-trod)
    // The rider rocks it from side to side with the bars, or to and fro with their weight: snow comes off the boards and falls under the track, unless that throws it out again.
    // Quicker ones than twice a second each count for less.
    felt.since+=dt
    const rocked=(at:number,last:number,turns:number)=>{
      const to=Math.abs(at)>.45?Math.sign(at):last
      if(last&&to!==last&&slow>.6){
        // On a climb the bars bring the nose round downhill with it, from where the sled slides off by itself. Not against full throttle.
        const share=Math.min(1,felt.since/.5)
        if((pit>.02||free)&&thumb<.7)felt.round+=turns*share*smoothstep(felt.up,.08,.2)*(Math.abs(felt.side)>.015?-Math.sign(felt.side):to)
        ease(share);felt.since=0;if(pit>.02)v.shake=to
      }
      return to
    }
    felt.swung=rocked(v.steer,felt.swung,.21);felt.tipped=rocked(v.heft,felt.tipped,0)
    const turn=felt.round*Math.min(1,5*dt);felt.round-=turn;v.angle+=turn
    felt.clear=clamp(felt.clear-dt*(.06+.1*speed+(drive>0?12*slow*smoothstep(thumb,.7,.82):0)),0,1)
    felt.dig=Math.min(1,pit/.3)
  }
  const wading=((pro?6*settles:10*sink)+Math.min(1.1,.25+.7*powder)*(1.2+.15*speed)+(pro?0:3*slow*smoothstep(powder,.8,1.4)))*(1-.65*felt.firm)*(x<0?.5:1)*(1-.3*v.lift)*(1-.75*free)*deep
    +pit*(drive<0?5:12)*(1-.85*free)+fore*deep*(1-light)*(.5+.13*speed)*(1-smoothstep(felt.up,.1,.3))
  const braking=hand||brake&&x>.1
  const drag=ground.roll+speed*speed*ground.air+wading+(drive||x<0?0:.9)+Math.max(0,-x-6)*1.5+(braking?hold*(hand?.75:.9*press):0)
  const was=x
  x+=(push-G*felt.up*cosOf(felt.up))*dt
  // The locked track of the handbrake slides whichever way the sled goes, and holds that back as a whole.
  if(!hand)x-=Math.sign(x)*Math.min(Math.abs(x),drag*dt)
  if(pro){
    // Speeding up lifts the nose, and slowing down drops it.
    felt.gain=damp(felt.gain,clamp((x-was)/dt/G,-1,drive>0?1:0),9,dt)
    const now=Math.atan(felt.up),turns=(now-lay)/dt,a=now+nose
    felt.rearing=(felt.rearing+G/INERTIA*(HIGH*(Math.sin(a)+(drive>0&&felt.gain<0?.3:1)*felt.gain*Math.cos(nose))-(ARM+.3*fore-(drive>0?.44*felt.rear*thumb:0)+1-sheer)*Math.cos(a)-.6*fore-(drive>0?0:.5))*dt)*Math.exp(-1.6*dt)
    v.nose+=(felt.rearing-turns)*dt
    // The ground throws the nose up where it gets steeper.
    if(v.nose<=0){v.nose=0;felt.rearing=.6*sheer*Math.max(0,turns)}
  }

  // The rider leans into the turn, and with Shift lays the sled on its side. Uphill of a slope that holds its edge there.
  v.steer=damp(v.steer,steer,12*build.turn,dt)
  v.lean=damp(v.lean,steer*(thrown?1:.6),(thrown?6:5)*build.turn,dt)
  // Shift without steering pulls the skis up, or on the pro way Ctrl.
  v.lift=damp(v.lift,(pro?clutch&&!shift:shift)&&drive>0?smoothstep(x,.5,6/snap)*(1-Math.min(1,Math.abs(v.steer)*1.4))*(1-sheer):0,6*snap,dt)
  const steep=Math.abs(felt.side),uphill=v.lean*Math.sign(felt.side),leaned=Math.abs(v.lean)
  const spinning=clamp(v.spin/16,0,1)*(1-.7*deep)
  const edge=weighs*ground.edge*sledTune.slide*(1+.35*Math.max(0,leaned-.6)*(1+deep))*(hand?.42:1)*(1-.3*spinning)
    *(1-clamp((steep-(pro?.2:.3))*(pro?1.5:1.1)*(1-uphill),0,.6))

  // The skis turn it by the weight on them. Power takes that off them on hard ground, and a lifted throttle puts it back.
  const skis=build.turn*sledTune.bite*(1-.65*v.lift)*(1+.3*fore)*(1-.5*clamp(felt.up,0,.7)*Number(drive>0))*(drive>0?1-.2*(1-deep):1.08)*(1-.8*smoothstep(nose,.05,.4))
  const tight=lerp(.33,lerp(.26,.42,smoothstep(leaned,.55,.95)),deep)
  const most=Math.min(Math.abs(x)*tight,v.ride.pivot,edge*(hand?2.6:kind==='ice'?1.45:1.04)/Math.max(1,speed))*skis
  // A slide opens only so far under the keys, and closes by itself once they are let go.
  const into=v.steer*v.slip*Math.sign(x)>0?1-smoothstep(Math.abs(v.slip),.5,.95):1
  // The spinning track pulls the nose round when it stands, so that one can turn out of a hole or down a slope.
  let yaw=v.steer*(Math.sign(x)*most*into+(drive>0?.55*slow*slow*clamp(v.spin/8,0,1)*(1-.6*hung):0))
  // Standing, the rider can pull the skis round.
  if(pro&&thrown&&!drive&&!hand&&speed<1)heave(v,v.steer*.4*dt)
  if(x>2)yaw-=clamp(v.slip,-.6,.6)*(1-Math.min(1,Math.abs(v.steer)))*1.6
  // Across a slope the nose falls off downhill unless the rider leans the other way.
  yaw-=felt.side*(pro?.6:.42)*smoothstep(Math.abs(x),1,7)*(1-clamp(uphill*1.5,0,1))
  v.angle+=yaw*dt
  if(pro){
    // Over the downhill edge, unless the rider hangs out uphill. A turn up the hill throws it outwards, down the hill.
    const hill=Math.sign(tip||felt.side),off=Math.abs(tip),a=Math.atan(felt.side)*hill+off,out=clamp(yaw*x*hill/G,-.4,.6)*.4
    felt.tipping=(felt.tipping+G/INERTIA*(1.2*HIGH*(Math.sin(a)+out*Math.cos(off))-(HALF+.36*Math.max(.3*v.lean*hill,v.lean*hill)+.2*slow+1-across)*Math.cos(a))*dt)*Math.exp(-dt)
    const over=off+felt.tipping*dt
    if(over<=0)felt.tipping=0
    v.tip=Math.max(0,over)*hill
  }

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
  const squat=pro?deep*(.05*planing-.07*fore*(1-planing))+Math.atan(pit*.75)+.12*light+.005*Math.max(0,push)*slow:deep*(.05*planing+.16*felt.dig)*Math.min(1,drive>0?1:.3)
  const lies=Math.atan(felt.up+v.ramp)+squat,left=wrapAngle(v.pitch-nose-lies)
  felt.over&&=Math.abs(left)>.2
  v.pitch=wrapAngle(lies+damp(left,0,felt.over?4:12,dt)+v.nose)
  // While the bars rock it in its pit, the whole sled rolls over.
  v.roll=damp(v.roll-tip,Math.atan(felt.side)-.2*v.steer*slow*Math.min(1,Math.max(5*pit,free)),12,dt)+v.tip
  felt.tumble=0
  const level=cosOf(felt.up*Math.cos(v.slip)-felt.side*Math.sin(v.slip))
  const step=advance(v,dt,angle,{left:snow.left,sink,rise:1.6+.22*speed,firm:firm(snow,pro)},level)
  if(v.airborne){
    v.speed*=level
    // The jump goes on from how it stood.
    if(v.nose){v.pos.y+=rises(v.nose,1.25)*cosOf(felt.up);felt.tumble=felt.rearing}
    v.nose=v.tip=felt.rearing=felt.tipping=0
  }else if(Math.atan(felt.up)+v.nose>1.75)topple(v,0)
  else if(Math.abs(Math.atan(felt.side)+v.tip)>1.3)topple(v,Math.sign(v.tip))
  return step
}
