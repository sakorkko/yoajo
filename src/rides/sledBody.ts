import {Euler,MathUtils,Quaternion} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {move,recover} from '../map/collide.js'
import {blocked,cover,perch,vehicleHit,waterAt} from '../map/surfaces.js'
import {wrapAngle} from '../missions/ghost.js'
import {crust,depthAt,fallen,firmAt} from '../snow/snowpack.js'
import {winter} from '../weather/season.js'
import {crashed} from './moving.js'
import type {Input} from './rides.js'
import {sledTune} from './sledding.js'
import {HEAVES,MIDDLE,STANDS} from './tumbling.js'

// A snowmobile on the pro way: one rigid body with its rider as a second mass that moves about on it, held up, held back and pushed by what
// touches the snow, and held steady by the rider. No key turns it by itself: the keys tell the rider how hard to turn and how far to roll the sled, and
// the skis, its edges and the slope of its track in the snow bring it round. It rides, slides, jumps, flips and falls by the same steps.
// There is one at a time, the player's. All is in metres, seconds, kilograms and newtons. In its own axes x is right, y up and z back, from the
// middle of its underside.
const {clamp,smoothstep}=MathUtils
const G=9.81

/** What tells the sleds apart: the power at the track in W and the most it pulls in N, its own mass, how well its lugs hold in loose snow and how fast they dig, and how fast its engine answers. */
export type Body={power:number,pull:number,mass:number,lugs:number,digs:number,snap:number}

const H=1/480
// The sled's own middle of mass, and where the rider's is as they stand, sit back or lean out: how far each way, and how fast.
const CY=.42,CZ=.16,RIDER=90,STAND=.6,SEAT=.12,OUT=.56,HANG=.66,FORE=.5,AFT=.45,LIMB=9.82,HASTE=15
// How hard it is to turn about the axes across, up and along it, for each kilogram.
const PITCHES=.5,YAWS=.52,ROLLS=.095
// Snow. Its strength for each metre of depth in Pa, how deep half of that is left, the speed at which it carries twice as much, its density when it is
// thrown aside, how well it holds together, and how well it rubs.
const FIRM=9500,EVENS=1.3,PLANES=17.5,DENSE=170,HOLDS=900,RUBS=.55
// How much of what stands in the way it takes to press it down, what packing it costs for each metre a second, how much stronger it holds as a wall,
// how a ski's keel holds in it, how deep the skis plough at the most, how many metres of it are loose enough to carve in, and how much of it the lugs throw back, which pushes too.
const RAM=.25,PACKS=.029,SIDES=1.16,KEEL=2.42,SHALLOW=.533,THIN=.593,THROWS=.0066
// The track's underside is round like a ski's, which brings a rolled sled round: how far away the middle of that circle is, where along the sled it lies, and where the track ends. On firm ground it lies flat, and the springs press the skis so far below it.
const ROCKER=3.1,ROCKS=1.44,TAIL=1.2,SPRUNG=.21
// The belt's own mass, how the turning of it turns the sled in the air, how fast it runs at the most, and how fast it digs.
const BELT=26,WHIRL=5,TOP_SPEED=34,DIGS=.0033
// The rider's skill. How far they mean to roll the sled, laid over or not, and how fast they get there; how late they feel it, how many seconds ahead they reckon from how fast it rolls, the speed below which they lean less, how much of their moving comes from the hips and turns the sled back, and what share of a slope they tip it into the hill as it stops.
const CARVE=.34,LAID=.55,SLEWS=.953,LATE=.0843,LEADS=.128,SLOWS=10.9,HIPS=.022,TIPS=.8
// Their body: how far it goes for each radian that is missing, how many times farther to catch a sled that falls in, with the roll, and more each second;
// on hard ground to the inside, and forward under gas; and forward for each radian that the nose rears up from the slope.
const LEANS=2.19,SAVES=9.8,CALMS=.00756,LEARNS=1.06,HANGS=.276,INTO=.276,REARS=5.95
// The bars' end in radians, and how much of that they turn at once. What they are turned for: how hard a turn pushes to the side in m/s², on hard ground, in loose snow and more with the sled laid over, and how fast it comes round at the most. How they follow what is missing of that, how they hold a straight line, and how they catch a tail that slides out by more than SLACK.
const BARS=.6,EAGER=.25,FIRMLY=6,SOFTLY=7,SHARPER=3,QUICK=1,FOLLOWS=.8,KEEPS_LINE=3,CATCHES=4,SLACK=.2
// How they hold the sled itself, in N·m: to the roll they mean, against swinging past it, with the turn, and at the most; and the same for its nose, which they leave alone between LOW and HIGH radians over the slope, and higher by WHEELIE with the weight back. Past that they ease off the throttle too.
const KEEPS=3500,EASES=1100,SUPPORTS=.25,MOST=4000,NOSE=4500,NODS=1100,NOSE_MOST=2600,LOW=.02,HIGH=.12,WHEELIE=.3,LETS_GO=.33
// Where it touches: what kind of thing, its place, which way the snow pushes it, how large it is in m², and how hard it is on firm ground in N/m.
const TRACK=0,SKI=1,PLATE=2,WALL=3,TOP=4
const touches=[
  ...[-.4,0,.4,.78,TAIL].flatMap((z,row)=>{const o=z-ROCKS,l=Math.hypot(1,o/ROCKER);return [-.17,.17].map(x=>[TRACK,x,row?o*o/2/ROCKER:.05,z,0,row?1/l:.88,row?-o/ROCKER/l:.47,.082,26e3])}),
  ...[-.44,.44].flatMap(x=>[[SKI,x,.05,-1.3,0,.93,.36,.05,9e3],[SKI,x,0,-.8,0,1,0,.075,13e3]]),
  ...[-.3,.3].flatMap(x=>[[PLATE,x,.29,.1,0,1,0,.17,26e3],[PLATE,x,.29,.7,0,1,0,.17,26e3],[PLATE,x*.7,.2,-.9,0,.86,.5,.2,26e3]]),
  ...[-.2,.2].flatMap(x=>[.1,.6,1.1].map(z=>[WALL,x,.13,z,-Math.sign(x),0,0,.15,0])),
  ...[[.45,.45,-.6],[.38,1.02,-.2],[.27,.75,-.75],[.2,.66,1.45],[.43,.34,.3]].flatMap(([x,y,z])=>[-x,x].map(x=>[TOP,x,y,z,0,0,0,.13,26e3])),
]
const N=touches.length,kind=touches.map(t=>t[0]),at=new Float64Array(touches.flatMap(([,x,y,z])=>[x,y-CY,z-CZ])),faces=new Float64Array(touches.flatMap(t=>t.slice(4,7))),size=touches.map(t=>t[7]),hard=touches.map(t=>t[8])
// How much lower it is on firm ground, where the track lies nearly flat and springs press the skis down.
const flat=touches.map(([what,,y,z])=>what===TRACK?y:what===SKI&&z>-1?SPRUNG:0)
// How wide the snow is that the front ones among them drive through.
const wide=touches.map(([what,,,z])=>what===SKI&&z<-1?.17:what===PLATE?z<0?.25:.12:0)
// What the snow is like under each of them, read once a step: its place, the firm ground there, how much snow fell on it and how much of that is left. And how much the track has thrown out from under each row of it.
const ground=new Float64Array(N*5),near=new Uint8Array(N),dug=new Float64Array(5)

// The body: the middle of all its mass, its speed, how much it turns, which way it lies as a quaternion and as a matrix, how fast it turns, and how readily.
const c=new Float64Array(3),u=new Float64Array(3),L=new Float64Array(3),q=new Float64Array([0,0,0,1]),R=new Float64Array(9),w=new Float64Array(3),I=new Float64Array(9)
// The rider from the sled's middle, and how fast they move there.
const r=new Float64Array(3),rv=new Float64Array(3),to=new Float64Array(3)
let wants=0,strays=0,mass=250,rider=RIDER,belt=0,thumb=0,bars=0,trim=0,sense=0,bore=0,flown=0,flip=0,calm=0,still=false,tucked=false,fresh=true,blow=0,rocked=0,sx=0,sz=0,climbs=0
const told={x:NaN,y:0,z:0,angle:0,pitch:0,roll:0,speed:0,slip:0,vy:0,airborne:false}
/** What a test or a panel may look at. */
export const state={rider:r,bars:()=>bars,belt:()=>belt,dug,velocity:u,turns:w,carried:()=>bore}

/** Forgets how the last sled lay, for one that is put somewhere else. */
export const settle=()=>{fresh=true}
/** Stamps or shakes snow down into the hole under its track. `share` is how much of a whole step or shake it is. */
export const fill=(share=1)=>{for(let i=0;i<5;i++)dug[i]*=1-.35*share}

// Its matrix, and how readily it turns with the rider where they are.
function lies(){
  const [x,y,z,o]=q
  R[0]=1-2*(y*y+z*z);R[1]=2*(x*y-z*o);R[2]=2*(x*z+y*o)
  R[3]=2*(x*y+z*o);R[4]=1-2*(x*x+z*z);R[5]=2*(y*z-x*o)
  R[6]=2*(x*z-y*o);R[7]=2*(y*z+x*o);R[8]=1-2*(x*x+y*y)
  const m=mass*rider/(mass+rider),[a,b,d]=r
  const xx=mass*PITCHES+m*(b*b+d*d),yy=mass*YAWS+m*(a*a+d*d),zz=mass*ROLLS+m*(a*a+b*b),xy=-m*a*b,xz=-m*a*d,yz=-m*b*d
  const A=yy*zz-yz*yz,B=xz*yz-xy*zz,C=xy*yz-xz*yy,D=1/(xx*A+xy*B+xz*C)
  const i0=A*D,i1=B*D,i2=C*D,i4=(xx*zz-xz*xz)*D,i5=(xy*xz-xx*yz)*D,i8=(xx*yy-xy*xy)*D
  for(let k=0;k<3;k++){
    const p=R[k*3],s=R[k*3+1],t=R[k*3+2],e=p*i0+s*i1+t*i2,f=p*i1+s*i4+t*i5,g=p*i2+s*i5+t*i8
    for(let n=k;n<3;n++)I[k*3+n]=I[n*3+k]=e*R[n*3]+f*R[n*3+1]+g*R[n*3+2]
  }
  // What turns is all of it, less what the rider's own moving takes.
  const hx=m*(b*rv[2]-d*rv[1]),hy=m*(d*rv[0]-a*rv[2]),hz=m*(a*rv[1]-HIPS*b*rv[0])
  const lx=L[0]-(R[0]*hx+R[1]*hy+R[2]*hz),ly=L[1]-(R[3]*hx+R[4]*hy+R[5]*hz),lz=L[2]-(R[6]*hx+R[7]*hy+R[8]*hz)
  w[0]=I[0]*lx+I[1]*ly+I[2]*lz;w[1]=I[3]*lx+I[4]*ly+I[5]*lz;w[2]=I[6]*lx+I[7]*ly+I[8]*lz
}
function aim(pitch:number,angle:number,roll:number){
  const a=Math.sin(pitch/2),b=Math.cos(pitch/2),d=Math.sin(-angle/2),e=Math.cos(-angle/2),f=Math.sin(roll/2),g=Math.cos(roll/2)
  q[0]=a*e*g+b*d*f;q[1]=b*d*g-a*e*f;q[2]=b*e*f-a*d*g;q[3]=b*e*g+a*d*f
}
// Gives it all the turning that goes with turning at (x, y, z), however the rider moves.
function turning(x:number,y:number,z:number){
  L[0]=L[1]=L[2]=0;lies()
  x-=w[0];y-=w[1];z-=w[2]
  const [a,b,d,,e,f,,,g]=I,A=e*g-f*f,B=d*f-b*g,C=b*f-d*e,D=1/(a*A+b*B+d*C)
  L[0]=(A*x+B*y+C*z)*D;L[1]=(B*x+(a*g-d*d)*y+(b*d-a*f)*z)*D;L[2]=(C*x+(b*d-a*f)*y+(a*e-b*b)*z)*D
  lies()
}
// How much one kilogram-metre-per-second along (x, y, z) at the arm (a, b, d) moves that place.
function eases(a:number,b:number,d:number,x:number,y:number,z:number){
  const p=b*z-d*y,s=d*x-a*z,t=a*y-b*x
  return 1/(mass+rider)+p*(I[0]*p+2*(I[1]*s+I[2]*t))+s*(I[4]*s+2*I[5]*t)+t*I[8]*t
}
function push(a:number,b:number,d:number,x:number,y:number,z:number,j:number){
  const m=j/(mass+rider)
  u[0]+=x*m;u[1]+=y*m;u[2]+=z*m
  twist((b*z-d*y)*j,(d*x-a*z)*j,(a*y-b*x)*j)
}
function twist(p:number,s:number,t:number){
  L[0]+=p;L[1]+=s;L[2]+=t
  w[0]+=I[0]*p+I[1]*s+I[2]*t;w[1]+=I[3]*p+I[4]*s+I[5]*t;w[2]+=I[6]*p+I[7]*s+I[8]*t
}
/** Turns a sled that stands about its middle by hand. */
export function heave(v:Pick<Vehicle,'angle'>,turn:number){v.angle+=turn;fill(Math.min(1,2*Math.abs(turn)))}

// How loose, thin, icy or hard what it runs on is: the share of its load that firm ground there gives the track along, all of it across, and the skis.
const holds={road:[.95,.98,.53],bare:[.9,1.1,.44],grass:[.95,1.05,.5],snow:[1,1.05,.56],ice:[.5,.39,.31]}

// Reads the snow under all that comes near it.
function feel(v:Vehicle,dt:number){
  const y0=v.pos.y,k=rider/(mass+rider),cx=c[0]+u[0]*dt/2,cy=c[1]+u[1]*dt/2,cz=c[2]+u[2]*dt/2
  sx=clamp((firmAt(cx+1,cz,y0)-firmAt(cx-1,cz,y0))/2,-1.7,1.7);sz=clamp((firmAt(cx,cz+1,y0)-firmAt(cx,cz-1,y0))/2,-1.7,1.7)
  climbs=Math.atan(firmAt(cx+.4*R[2],cz+.4*R[8],y0)-firmAt(cx+1.4*R[2],cz+1.4*R[8],y0))
  // What holds it up from below, a deck, a roof or open water, on which skimming.ts takes over.
  const rest=v.airborne||floor>-Infinity?perch(v.pos,v.ride.discs,v.angle):undefined
  floor=Math.max(rest?.top??-Infinity,v.airborne?waterAt(cx,cz,y0)??-Infinity:-Infinity)
  const top=Math.max(floor,firmAt(cx,cz,y0)+fallen(cx,cz,y0)-crust(cx,cz,y0))
  for(let i=0;i<N;i++){
    const wall=kind[i]===WALL?Math.sign(at[i*3])*.66:0,px=at[i*3]-k*r[0]+wall,py=at[i*3+1]-k*r[1],pz=at[i*3+2]-k*r[2]
    const x=cx+R[0]*px+R[1]*py+R[2]*pz,y=cy+R[3]*px+R[4]*py+R[5]*pz,z=cz+R[6]*px+R[7]*py+R[8]*pz
    near[i]=+(y<top+sx*(x-cx)+sz*(z-cz)+(kind[i]===TOP?.3:.9))
    if(!near[i])continue
    const g=i*5,all=fallen(x,z,y0),old=crust(x,z,y0)
    ground[g]=x;ground[g+1]=z;ground[g+2]=Math.max(firmAt(x,z,y0),floor);ground[g+3]=Math.max(0,all-old);ground[g+4]=all?Math.max(0,depthAt(x,z,y0)-old):0
  }
}
let floor=-Infinity

// One short step of the body. Returns how hard the snow carried it, in N.
function step(h:number,hold:number[],lock:number,drive:number,sled:Body,catches:number){
  const k=rider/(mass+rider),n1=1/Math.hypot(sx,1,sz),n0=-sx*n1,n2=-sz*n1,quick=Math.hypot(u[0],u[1],u[2]),plane=1+quick/(PLANES*sledTune.plane),strong=FIRM*sledTune.float
  // The sled goes the other way as the rider moves on it.
  const rx=-k*(R[0]*rv[0]+R[1]*rv[1]+R[2]*rv[2]),ry=-k*(R[3]*rv[0]+R[4]*rv[1]+R[5]*rv[2]),rz=-k*(R[6]*rv[0]+R[7]*rv[1]+R[8]*rv[2])
  const cs=Math.cos(bars),sn=Math.sin(bars)
  let carried=0
  // The engine or the brake on the belt first, then what the snow does to it.
  belt+=drive*h/BELT
  if(lock)belt-=Math.sign(belt)*Math.min(Math.abs(belt),lock*h/BELT)
  u[1]-=G*h
  for(let i=0;i<N;i++){
    if(!near[i])continue
    const o=i*3,g=i*5,px=at[o]-k*r[0],py=at[o+1]-k*r[1],pz=at[o+2]-k*r[2],a=R[0]*px+R[1]*py+R[2]*pz,b=R[3]*px+R[4]*py+R[5]*pz,d=R[6]*px+R[7]*py+R[8]*pz
    const y=c[1]+b,firm=ground[g+2]+sx*(c[0]+a-ground[g])+sz*(c[2]+d-ground[g+1]),full=ground[g+3],top=firm+ground[g+4],what=kind[i],area=size[i]
    if(y>top+.1)continue
    let mx=u[0]+rx+w[1]*d-w[2]*b,my=u[1]+ry+w[2]*a-w[0]*d,mz=u[2]+rz+w[0]*b-w[1]*a
    // How deep it is in what fell there, unless that has gone before.
    const row=what===TRACK?i>>1:-1,deep=Math.max(0,firm+full-y-(row<0?0:dug[row]))*n1,share=clamp((top+.1-y)/.06,0,1),strength=strong*deep/(1+deep/EVENS)*share
    if(what===WALL){
      // The side of the track and of the tunnel, which the snow beside it holds as a wall.
      const side=Math.sign(at[o]),x=R[0]*side,yy=R[3]*side,z=R[6]*side,into=mx*x+my*yy+mz*z
      if(into<=0||!full)continue
      const most=SIDES*strength*Math.sqrt(plane)*area*sledTune.slide*Math.min(1,into/(.05+.08*quick))+.5*DENSE*into*into*area*share
      push(a,b,d,x,yy,z,-Math.min(most*h,into/eases(a,b,d,x,yy,z)))
      continue
    }
    let load=0,loose=0
    if(full>.02&&share){
      let x=n0,yy=n1,z=n2
      if(what!==TOP){const p=faces[o],s=faces[o+1],t=faces[o+2];x=R[0]*p+R[1]*s+R[2]*t;yy=R[3]*p+R[4]*s+R[5]*t;z=R[6]*p+R[7]*s+R[8]*t}
      const into=-(mx*x+my*yy+mz*z),up=x*n0+yy*n1+z*n2,facing=Math.max(up,.7*clamp(into/.3,0,1))
      if(facing>0){
        // It gives way under what presses on, and never throws it back.
        const falls=-(mx*n0+my*n1+mz*n2),f=strength*plane*area*facing*(into<0?Math.max(0,1+into/(.12+.03*quick)):1+Math.min(2,Math.max(0,falls)/.4))+(into>0?RAM*DENSE*into*into*area*share:0)
        loose=f*h
        push(a,b,d,x,yy,z,loose);load=loose*Math.max(0,up)
      }
    }
    const under=firm+.03-y+flat[i]
    let solid=0
    if(under>0){
      const into=-(mx*n0+my*n1+mz*n2)
      solid=Math.max(0,hard[i]*under+(what===SKI?2010:3250)*into)*h
      push(a,b,d,n0,n1,n2,solid)
    }
    carried+=load+solid
    // The lugs paddle in whatever snow is round them, also while that carries nothing, or a sled sliding back would never catch itself.
    if(!load&&!solid&&(what!==TRACK||!deep))continue
    mx=u[0]+rx+w[1]*d-w[2]*b;my=u[1]+ry+w[2]*a-w[0]*d;mz=u[2]+rz+w[0]*b-w[1]*a
    // It packs the snow that it runs on, and throws aside what its front drives through: the more, the faster and the deeper that is.
    if(loose&&what<WALL){
      const l=Math.hypot(mx,my,mz),j=PACKS*l*Math.min(1,full)*loose+.5*DENSE*l*l*wide[i]*Math.min(what===SKI?SHALLOW:.6,deep)*share*h
      if(l>.1){const m=-Math.min(j,.5*l/eases(a,b,d,mx/l,my/l,mz/l))/l;push(a,b,d,mx,my,mz,m)}
    }
    if(what===TRACK){
      // The lugs shear the snow, as hard as that holds together under their load.
      const x=-R[2],yy=-R[5],z=-R[8],slips=belt-(mx*x+my*yy+mz*z),off=Math.abs(slips),e=eases(a,b,d,x,yy,z)
      const most=(sled.lugs*(HOLDS*area*h*Math.min(1,deep/.12)*share+RUBS*loose)*(1-.15*Math.min(1,off/12))+THROWS*DENSE*Math.min(1,deep/.12)*share*Math.abs(belt)*off*h+hold[0]*solid)*sledTune.bite
      const j=Math.sign(slips)*Math.min(most*Math.min(1,off/(.25+.05*Math.abs(belt))),off/(e+1/BELT))
      push(a,b,d,x,yy,z,j);belt-=j/BELT
      // What spins throws the snow out behind.
      if(deep&&off>1)dug[row]=Math.min(Math.max(0,full-.05),dug[row]+DIGS*sled.digs*sledTune.dig*(off-1)*h)
      const across=mx*R[0]+my*R[3]+mz*R[6],l=Math.abs(across)
      if(l>1e-6)push(a,b,d,R[0],R[3],R[6],-Math.sign(across)*Math.min((.4*load+hold[1]*solid)*sledTune.slide*(1-.35*Math.min(1,off/14)),l/eases(a,b,d,R[0],R[3],R[6])))
    }else if(what===SKI){
      // Its keel holds across it, and it runs along itself.
      const x=R[0]*cs+R[2]*sn,yy=R[3]*cs+R[5]*sn,z=R[6]*cs+R[8]*sn,across=mx*x+my*yy+mz*z,l=Math.abs(across)
      const f=(strength*Math.sqrt(plane)*KEEL*h+.3*load)*sledTune.bite
      if(l>1e-6)push(a,b,d,x,yy,z,-Math.sign(across)*Math.min(f*Math.min(1,l/(.08+.12*quick))+hold[2]*solid*sledTune.bite*Math.min(1,l/(.03+.04*quick)),l/eases(a,b,d,x,yy,z)))
      const ax=-R[2]*cs+R[0]*sn,ay=-R[5]*cs+R[3]*sn,az=-R[8]*cs+R[6]*sn,along=mx*ax+my*ay+mz*az,m=Math.abs(along)
      if(m>1e-6)push(a,b,d,ax,ay,az,-Math.sign(along)*Math.min(.05*load+.07*solid,m/eases(a,b,d,ax,ay,az)))
    }else{
      const into=mx*n0+my*n1+mz*n2,x=mx-into*n0,yy=my-into*n1,z=mz-into*n2,l=Math.hypot(x,yy,z)
      if(l>1e-4){
        const top=what===TOP,most=((top?.45:.08)*load+.45*solid)*catches+(top?1.2*catches*strength*area*h*Math.min(1,l/.3)+.3*Math.min(1,catches)*DENSE*l*l*area*share*h:0)
        push(a,b,d,x/l,yy/l,z/l,-Math.min(most,l/eases(a,b,d,x/l,yy/l,z/l)))
      }
    }
  }
  const air=.8*quick*h/(mass+rider)
  for(let i=0;i<3;i++){u[i]-=u[i]*air;c[i]+=u[i]*h}
  const [x,y,z,s]=q,p=w[0]*h/2,e=w[1]*h/2,f=w[2]*h/2
  q[0]=x+p*s+e*z-f*y;q[1]=y+e*s+f*x-p*z;q[2]=z+f*s+p*y-e*x;q[3]=s-p*x-e*y-f*z
  const l=1/Math.hypot(q[0],q[1],q[2],q[3]);for(let i=0;i<4;i++)q[i]*=l
  return carried/h
}

// Where the middle that `v.pos` lies below is, from the middle of all the mass, in the sled's own axes.
const MY=MIDDLE-CY,MZ=-CZ
function middle(way:number,x:number,y:number,z:number,to:{x:number,y:number,z:number}|Float64Array){
  const k=rider/(mass+rider),a=-k*r[0],b=MY-k*r[1],d=MZ-k*r[2]
  x+=way*(R[0]*a+R[1]*b+R[2]*d);y+=way*(R[3]*a+R[4]*b+R[5]*d);z+=way*(R[6]*a+R[7]*b+R[8]*d)
  if(to instanceof Float64Array){to[0]=x;to[1]=y;to[2]=z}else{to.x=x;to.y=y;to.z=z}
}
// Somebody else may have moved or stopped the vehicle since the last step: a wall, a trailer, the page. The body goes on from there.
function adopt(v:Vehicle,sled:Body){
  const {x,y,z}=v.pos
  mass=sled.mass*sledTune.weight
  if(fresh||Math.hypot(x-told.x,z-told.z)>3){
    const s=Math.sin(v.angle),o=Math.cos(v.angle),at=(x:number,z:number)=>firmAt(x,z,y)
    sx=(at(x+1,z)-at(x-1,z))/2;sz=(at(x,z+1)-at(x,z-1))/2
    rider=v.down?0:RIDER;r[0]=0;r[1]=STAND;r[2]=SEAT;rv.fill(0);dug.fill(0)
    flown=v.airborne?1:0;wants=strays=trim=bars=sense=flip=calm=bore=rocked=thumb=0;still=false;floor=-Infinity
    // On the ground it lies as that does, half as steep across it since its uphill edge is dug in, and the rider hangs out up the hill.
    sense=v.airborne?v.roll:Math.atan(sx*o+sz*s)/(fallen(x,z,y)-crust(x,z,y)>.3?2:1)
    aim(v.airborne?v.pitch:Math.atan(sx*s-sz*o),v.angle,sense)
    if(!v.airborne)r[0]=OUT*clamp(3*sense,-1,1)
    turning(0,0,0);middle(-1,x,y+MIDDLE,z,c)
    belt=v.speed;told.speed=NaN
  }else if(x!==told.x||y!==told.y||z!==told.z){c[0]+=x-told.x;c[1]+=y-told.y;c[2]+=z-told.z;still=false}
  if(!fresh&&(v.angle!==told.angle||v.pitch!==told.pitch||v.roll!==told.roll)){
    const [a,b,d]=w
    middle(1,c[0],c[1],c[2],c);aim(v.pitch,v.angle,v.roll);lies();middle(-1,c[0],c[1],c[2],c);turning(a,b,d);still=false
  }
  if(v.speed!==told.speed||v.slip!==told.slip||v.airborne!==told.airborne||v.airborne&&v.vy!==told.vy){
    const way=v.angle-v.slip,dx=Math.sin(way),dz=-Math.cos(way),rise=v.airborne?0:sx*dx+sz*dz,share=v.speed/Math.hypot(1,rise)
    u[0]=dx*share;u[2]=dz*share;u[1]=v.airborne?v.vy:rise*share;still=false
    if(Math.abs(v.speed)<.01)belt=0
  }
  fresh=false
}
// What it says of itself to the rest of the game.
function tell(v:Vehicle){
  middle(1,c[0],c[1],c[2],v.pos);v.pos.y-=MIDDLE
  const {x,y,z}=v.pos,up=R[4]
  let pitch=Math.asin(clamp(-R[5],-1,1)),angle=Math.atan2(-R[2],R[8]),roll=Math.atan2(R[3],up)
  // Stood on end its heading and its roll are one, so there it keeps the heading. Upside down there are two ways to say how it is turned, and the one nearest to the last keeps the numbers from jumping.
  if(Math.abs(R[5])>.9){
    const s=Math.sin(v.angle),o=Math.cos(v.angle)
    angle=v.angle;pitch=Math.atan2(-R[5],R[8]*o-R[2]*s);roll=Math.atan2(R[3]*Math.cos(pitch)+(R[6]*o-R[0]*s)*Math.sin(pitch),R[0]*o+R[6]*s)
  }else if(up<.05||v.airborne){
    const far=(a:number,b:number,d:number)=>Math.abs(wrapAngle(a-v.angle))+Math.abs(wrapAngle(b-v.pitch))+Math.abs(wrapAngle(d-v.roll))
    if(far(angle+Math.PI,Math.PI-pitch,roll+Math.PI)<far(angle,pitch,roll)){angle+=Math.PI;pitch=wrapAngle(Math.PI-pitch);roll=wrapAngle(roll+Math.PI)}
  }
  v.angle+=wrapAngle(angle-v.angle);v.pitch=pitch;v.roll=roll
  const s=Math.sin(v.angle),o=Math.cos(v.angle)
  v.nose=wrapAngle(pitch-Math.atan(sx*s-sz*o))
  // Along the ground, or on the map while it flies.
  const n1=1/Math.hypot(sx,1,sz),off=v.airborne?0:(-u[0]*sx+u[1]-u[2]*sz)*n1,a=u[0]+off*sx*n1,b=v.airborne?0:u[1]-off*n1,d=u[2]+off*sz*n1
  const fast=Math.hypot(a,b,d),way=a*s-d*o<0?-1:1
  v.speed=fast<.01?0:way*fast;v.slip=fast<.05?0:wrapAngle(v.angle-Math.atan2(way*a,-way*d));v.vy=u[1]
  v.sink=v.airborne?0:Math.max(0,firmAt(x,z,y)-crust(x,z,y)+fallen(x,z,y)-y)
  v.lean=clamp(r[0]/OUT,-1,1);v.heft=clamp((r[2]-SEAT)/(r[2]<SEAT?FORE:AFT),-1,1);v.steer=clamp(bars/BARS,-1,1);v.lift=v.ramp=0
  Object.assign(told,{x,y,z,angle:v.angle,pitch,roll,speed:v.speed,slip:v.slip,vy:v.vy,airborne:v.airborne})
}

let self:Vehicle
const free=(x:number,z:number)=>blocked(x,z,self.angle,self,self.pos.y),hits=(x:number,z:number)=>vehicleHit(x,z,self.angle,self,self.pos.y),spot={x:0,z:0}

// The rider: where their weight goes, and the bars. They feel how the sled lies a moment late, move no faster than a body does, and reach only so far.
function balance(v:Vehicle,h:number,{steer,shift,clutch,weight}:Input,soft:number,rears:number){
  const speed=Math.abs(v.speed),along=weight??Number(clutch)-Number(shift),far=weight===undefined?Number(shift!==clutch):Math.abs(weight)
  const roll=Math.atan2(R[3],R[4])
  // How fast the horizon rolls, which a sled that comes round with its nose down does not feel as a roll.
  const rolls=(R[4]*(w[2]*R[0]-w[0]*R[6])-R[3]*(w[2]*R[1]-w[0]*R[7]))/Math.max(.05,R[3]*R[3]+R[4]*R[4])
  const moves=smoothstep(speed,1,7),slow=smoothstep(speed,1,SLOWS)
  // As it stops across a slope they leave it tipped into the hill.
  const slope=Math.atan(sx*Math.cos(v.angle)+sz*Math.sin(v.angle)),goal=-soft*(steer*(.35+.65*slow)*(CARVE+(LAID-CARVE)*far)+TIPS*(1-moves)*slope)+(1-soft)*slope
  wants+=clamp(goal-wants,-SLEWS*h,SLEWS*h)
  sense+=(roll+LEADS*rolls-sense)*Math.min(1,h/LATE)
  const off=wants-sense,most=far?HANG:OUT+(HANG-OUT)*(1-moves),keen=sledTune.reflex,falls=soft*smoothstep(speed,1,8)*smoothstep(-off*Math.sign(sense),.04,.3)
  trim=clamp(trim-(v.airborne?trim*2:LEARNS*keen*moves*off)*h,-.5,.5)
  to[0]=clamp(soft*(trim*(1-falls)-keen*LEANS*(1+SAVES*falls)*off+CALMS*rolls)+(1-soft)*(HANGS*steer*OUT-off+.07*rolls),-most,most)
  // With nothing under them they keep their body where it is, since throwing it would only turn the sled the other way.
  if(flown>.05)to[0]=r[0]
  to[1]=STAND-.22*Math.abs(to[0])/OUT*(1-.3*far);to[2]=SEAT+(along<0?FORE:AFT)*along-(1-soft)*INTO*thumb*(1-Math.abs(along))-soft*(1-far)*Math.min(FORE,REARS*Math.max(0,rears-.1))
  for(let i=0;i<3;i++){
    rv[i]=clamp(rv[i]+clamp(LIMB*LIMB*(to[i]-r[i])-1.8*LIMB*rv[i],-HASTE,HASTE)*h,-2.4,2.4);r[i]+=rv[i]*h
  }
  // The skis steer, by how fast it comes round and not by how far they are turned, so that it neither ploughs on nor spins.
  const way=v.speed<0?-1:1,aims=way*steer*Math.min(QUICK,(soft*(SOFTLY+SHARPER*far)+(1-soft)*FIRMLY)/Math.max(1,speed)),slides=Math.sign(v.slip)*Math.max(0,Math.abs(v.slip)-SLACK)
  // With straight bars they hold their line, also across a slope.
  strays=steer||v.airborne?0:clamp(strays+w[1]*h,-.3,.3)*smoothstep(speed,.5,2)
  const turn=smoothstep(speed,0,.6)*way*clamp(EAGER*way*steer+FOLLOWS*(aims+w[1]+KEEPS_LINE*strays-CATCHES*slides),-1,1)
  bars+=clamp(BARS*turn-bars,-3.2*h,3.2*h)
}

/** Advances a snowmobile on the pro way, as rides.ts' `Ride.step`. */
export function ride(v:Vehicle,dt:number,input:Input){
  const sled=v.body!,{gas,brake,hand,steer,shift,clutch,open=1,press=1}=input
  self=v;adopt(v,sled)
  if(v.rest)return standUp(v,dt)
  spot.x=v.pos.x;spot.z=v.pos.z;recover(spot,free)
  c[0]+=spot.x-v.pos.x;c[2]+=spot.z-v.pos.z
  const {x,z}=spot,{y}=v.pos,on=cover(x,z,y),down=v.down>0
  feel(v,dt)
  const full=(ground[TRACKS*5+3]+ground[(TRACKS+2)*5+3])/2,soft=near[TRACKS]||near[TRACKS+2]?smoothstep(full,.08,THIN):1
  const kindly=on==='ice'&&full>.1?'snow':on,hold=holds[kindly==='solid'||kindly==='road'?winter?'road':'bare':kindly]
  v.soft=kindly==='snow'||kindly==='grass'
  const drives=!hand&&!down?brake?v.speed>.4?0:-1:gas?1:0:0
  // Left alone it stands still, where nothing pushes it hard enough.
  if(gas&&!hand||brake||steer||v.airborne||down)still=false
  if(!still){
    const n=Math.max(1,Math.ceil(dt/H-1e-6)),h=dt/n
    const back=input.weight??Number(clutch)-Number(shift),high=HIGH+WHEELIE*Math.max(0,back)
    // Weight that was forward before a hop, for a turn or a climb, starts no flip.
    tucked=back<-.4&&(flown<=.05||tucked)
    let sum=0
    for(let i=0;i<n;i++){
      thumb+=((drives>0?open:drives<0?press:0)-thumb)*Math.min(1,h*8*sled.snap)
      const turns=Math.abs(belt),strong=sled.power*sledTune.power*thumb
      const rears=rearing(v),drive=drives>0&&belt<TOP_SPEED?(1-smoothstep(rears,high,high+LETS_GO))*Math.min(sled.pull*sledTune.power*thumb,strong/Math.max(3,turns)):drives<0&&belt>-5?-Math.min(.5*sled.pull,strong/3)*thumb:0
      // The belt's own drag, the brake on it, and the thumb off the throttle, which holds it back until the clutch lets go.
      const lock=hand?9000:down?300:brake&&!drives?5200*press:drives?90+5*turns:turns>2.5?260+10*turns:!gas&&!brake&&Math.abs(v.speed)<.5?4000:170
      if(!down)balance(v,h,input,soft,rears)
      lies()
      if(!down)if(flown>.05)steady(v,h,input,drives>0?drive*h/BELT:-Math.min(turns,lock*h/BELT)*Math.sign(belt))
      else upright(v,h,rears,high)
      sum+=step(h,hold,lock,drive,sled,down?1+.25*Math.max(0,v.down-2.5)**2:.2)
    }
    lies()
    bore=sum/n
    // Where the sled goes on, the trench stays behind.
    const gone=Math.min(1,Math.abs(v.speed)*dt/.4),ahead=v.speed>0
    for(let i=0;i<5;i++){const k=ahead?4-i:i,from=ahead?k-1:k+1;dug[k]+=((dug[from]??0)-dug[k])*gone}
    // As it rolls over in its hole, snow falls in under it.
    fall(v,dt)
  }
  middle(1,c[0],c[1],c[2],v.pos)
  const px=v.pos.x,pz=v.pos.z,dx=px-x,dz=pz-z
  spot.x=x;spot.z=z
  const hit=dx||dz?move(spot,dx,dz,hits,true):undefined
  if(hit){
    c[0]+=spot.x-px;c[2]+=spot.z-pz
    const was=Math.hypot(u[0],u[2]),x=hit.dx/dt-u[0],z=hit.dz/dt-u[2],lost=Math.hypot(x,z),{disc,nx,nz,tall=2,pole=false}=hit.first!
    if(disc)crashed(v,{x:disc.x-nx*disc.r,z:disc.z-nz*disc.r,dx:lost?x/lost:nx,dz:lost?z/lost:nz,lost,tall,pole})
    const back=was>4?1.1:1
    u[0]+=back*x;u[2]+=back*z;if(lost>.5*was)belt*=.3
  }
  v.knocked=!!hit
  const went=Math.hypot(spot.x-x,spot.z-z)*(v.speed<0?-1:1)
  v.km+=Math.abs(went)*.001
  // In the air once nothing has carried it for a moment.
  const flew=v.airborne,fell=-u[1]
  flown=bore>40?0:flown+dt
  v.airborne=!down&&flown>.12
  if(flew&&!v.airborne)v.dip=Math.min(.16,blow*.018)
  blow=Math.max(0,fell-Math.max(0,-(u[0]*sx+u[2]*sz)));v.dip*=Math.exp(-9*dt)
  if(down){
    v.down+=dt
    calm=Math.hypot(u[0],u[1],u[2])<.7&&Math.hypot(w[0],w[1],w[2])<.8?calm+dt:0
    v.rpm+=((v.down<.6?1:.12)-v.rpm)*Math.min(1,(v.down<.6?9:2.5)*dt)
    if(calm>.2&&v.down>.8||v.down>13){v.rest=1e-6;u.fill(0);turning(0,0,0)}
  }else{
    const track=Math.abs(belt)
    v.rpm+=((drives?.46+.47*smoothstep(track,0,4)+.04*Math.exp(-((track-5)**2)/9):.15+.52*smoothstep(track,3,36))-v.rpm)*Math.min(1,(drives?14:6)*dt)
    // Past what a rider can hold on to, it is a fall.
    const n1=1/Math.hypot(sx,1,sz),over=(-R[1]*sx+R[4]-R[7]*sz)*n1
    if(!v.airborne&&bore&&(R[4]<.1||over<-.2))throwOff(v)
    else if(!drives&&!brake&&!steer&&!v.airborne&&Math.hypot(u[0],u[1],u[2])<.09&&Math.hypot(w[0],w[1],w[2])<.12){
      calm+=dt
      if(calm>.4){still=true;u.fill(0);rv.fill(0);turning(0,0,0);belt=0}
    }else calm=0
  }
  v.spin=Math.max(0,Math.abs(belt)-Math.abs(u[0]*R[2]+u[1]*R[5]+u[2]*R[8]))
  tell(v)
  return went
}
const TRACKS=10
function fall(v:Vehicle,dt:number){
  const rolls=w[0]*R[2]+w[1]*R[5]+w[2]*R[8]
  if(Math.abs(v.speed)<2&&dug[2]>.03){
    const share=1-Math.exp(-.9*Math.abs(rolls)*dt)
    for(let i=0;i<5;i++)dug[i]*=1-share
    if(Math.abs(rolls)>.5&&Math.sign(rolls)!==rocked){rocked=Math.sign(rolls);v.shake=-rocked}
  }
}
// How far its nose has reared up from the slope, or from what its track still climbs where that ends, as on the lip of a jump.
const rearing=(v:Vehicle)=>v.airborne?0:Math.asin(clamp(-R[5],-1,1))-Math.max(climbs,Math.atan(sx*Math.sin(v.angle)-sz*Math.cos(v.angle)))
// On the ground the rider also holds the sled itself, though no harder than so: it goes to the roll they mean without swinging past it, and its nose neither dives nor climbs over them.
function upright(v:Vehicle,h:number,rears:number,high:number){
  const roll=Math.atan2(R[3],R[4]),rolls=w[0]*R[2]+w[1]*R[5]+w[2]*R[8],nods=w[0]*R[0]+w[1]*R[3]+w[2]*R[6]
  const t=clamp(KEEPS*(wants-roll)-EASES*rolls+SUPPORTS*(mass+rider)*v.speed*w[1],-MOST,MOST)*h
  const p=clamp(-NOSE*(Math.max(0,rears-high)+Math.min(0,rears-LOW))-NODS*nods,-NOSE_MOST,NOSE_MOST)*h
  twist(R[2]*t+R[0]*p,R[5]*t+R[3]*p,R[8]*t+R[6]*p)
}
// In the air the rider turns the sled with their arms and legs, no harder than those are: right round with the weight kept at one end, else level for the landing.
function steady(v:Vehicle,h:number,{gas,brake,steer}:Input,spun:number){
  const pitches=w[0]*R[0]+w[1]*R[3]+w[2]*R[6],yaws=w[0]*R[1]+w[1]*R[4]+w[2]*R[7],rolls=w[0]*R[2]+w[1]*R[5]+w[2]*R[8]
  const thrown=(r[2]-SEAT)/(r[2]<SEAT?FORE:AFT),s=Math.sin(v.angle),o=Math.cos(v.angle)
  flip=Math.abs(thrown)>.6&&!tucked?Math.min(1,flip+3*h):Math.max(0,flip-4*h)
  const near=1-smoothstep(c[1]-firmAt(c[0],c[2],v.pos.y),1,5),going=Math.max(8,Math.abs(v.speed))
  const lands=Math.atan(sx*s-sz*o),wants=Math.atan(u[1]/going)*.6*(1-near)+lands*near,off=wrapAngle(wants-v.pitch)
  const level=clamp((gas||brake?.8:2.2)*off,-1.6,1.6),rate=level+(5.6*thrown-level)*flip,most=350+750*flip
  // Its right side comes level by rolling, or by turning where it stands on end.
  const tilts=clamp(5*(-.3*steer*Math.max(0,R[4])-R[3]),-3,3)
  const p=clamp(160*(rate-pitches)*5,-most,most)*h+WHIRL*spun,t=clamp(400*(tilts*R[4]-rolls),-500,500)*h,e=clamp(450*(-.55*steer*R[4]-tilts*R[5]-yaws),-260,260)*h
  twist(R[0]*p+R[1]*e+R[2]*t,R[3]*p+R[4]*e+R[5]*t,R[6]*p+R[7]*e+R[8]*t)
}
// The rider comes off. What they weighed goes with them, and the sled goes on as it went.
function throwOff(v:Vehicle){
  const k=rider/(mass+rider),[a,b,d]=w,x=R[0]*r[0]+R[1]*r[1]+R[2]*r[2],y=R[3]*r[0]+R[4]*r[1]+R[5]*r[2],z=R[6]*r[0]+R[7]*r[1]+R[8]*r[2]
  c[0]-=k*x;c[1]-=k*y;c[2]-=k*z
  u[0]-=k*(b*z-d*y);u[1]-=k*(d*x-a*z);u[2]-=k*(a*y-b*x)
  rider=0;r.fill(0);rv.fill(0);turning(a,b,d)
  v.down=1e-6;v.rest=0;calm=0;belt*=.5;v.shake=1;v.bursts.push([c[0],c[1]-.3,c[2],Math.min(5,2+.3*Math.abs(v.speed))])
}

const lay=new Quaternion(),stand=new Quaternion(),turned=new Quaternion(),euler=new Euler(0,0,0,'YXZ'),from={x:0,y:0,z:0}
// It has come to rest. The rider digs themselves out, wades to it and heaves it back on its feet, nose down the hill or as far towards that as it need be turned.
function standUp(v:Vehicle,dt:number){
  const {x,y,z}=v.pos
  if(v.rest<=1e-6){
    const lies=Math.hypot(R[2],R[8])<.4?Math.atan2(-R[1],R[7]):Math.atan2(-R[2],R[8]),off=wrapAngle(Math.atan2(-sx,sz)-lies),most=1.2,angle=Math.hypot(sx,sz)>.15?lies+Math.sign(off)*Math.max(0,Math.abs(off)-most):lies
    const s=Math.sin(angle),o=Math.cos(angle)
    lay.set(q[0],q[1],q[2],q[3]);stand.setFromEuler(euler.set(Math.atan(sx*s-sz*o),-angle,Math.atan(sx*o+sz*s)))
    from.x=x;from.y=y;from.z=z
  }
  v.rest+=dt
  v.rpm+=(.12-v.rpm)*Math.min(1,2.5*dt)
  const share=smoothstep(v.rest,HEAVES,STANDS)
  if(share){
    turned.slerpQuaternions(lay,stand,share).toArray(q);lies()
    const full=fallen(from.x,from.z,y)-crust(from.x,from.z,y),rests=firmAt(from.x,from.z,y)+Math.max(.1*full,full-.4)
    v.pos.y=from.y+(rests-from.y)*share+.35*Math.sin(Math.PI*share)*lay.angleTo(stand)/Math.PI
    middle(-1,v.pos.x,v.pos.y+MIDDLE,v.pos.z,c)
  }
  tell(v);v.speed=v.slip=v.vy=v.spin=0
  if(v.rest>=STANDS){v.shake=1;v.bursts.push([c[0],c[1]-.3,c[2],2]);v.down=v.rest=0;fresh=true}
  return 0
}
