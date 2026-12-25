import {MathUtils,Quaternion,Vector3} from 'three/webgpu'
import {snowTop} from '../snow/snowpack.js'

// Twelve eggs loose in the basket behind the trike's rider, without the page: a solver of its own, since PhysX would be
// 2 MB more for a phone to load. An egg aboard is counted in the basket's frame, whose origin is the middle of its straw
// and whose axes are the trike's, and one that has left it in the world's. A broken one's `turn` is that of its splat.
const {clamp}=MathUtils

/** Half of an egg's width and of its length, and the basket: its half axes at the rim and how deep the straw is hollowed. */
export const EGG={wide:.032,long:.041},BASKET={a:.236,b:.205,deep:.1}
/** How high the straw lies `s` of the way from the middle to the rim. */
export const straw=(s:number)=>BASKET.deep*s**3
const STEP=1/240,G=9.81
// The handling is an arcade's, whose speed may jump in a single frame. So the basket takes on the trike's speed at `TAKES` a
// second, thrown by `MOST` m/s² at most, of which the eggs feel `FEELS`, and ever less of it past `SOFT`.
const TAKES=9,MOST=20,SOFT=10,FEELS=.79
// It nods as the trike brakes, which adds to that. A bump throws it by up to `HOP` m/s² and tips it back by `KICK` of that.
const NOD=1.5,HOP=35,KICK=1.5
const SPREAD=EGG.long**2-EGG.wide**2,INERTIA=.4*EGG.wide*EGG.long

export type Egg={at:Vector3,way:Vector3,spin:Vector3,turn:Quaternion,state:'aboard'|'falling'|'broken'}
export function createBasket(){
  const eggs=Array.from({length:12},():Egg=>({at:new Vector3(),way:new Vector3(),spin:new Vector3(),turn:new Quaternion(),state:'broken'}))
  const was=new Vector3(),speed=new Vector3(),taken=new Vector3(),pull=new Vector3(),step=new Vector3(),rest=new Quaternion(),back=new Quaternion()
  let known=0,height=0,rising=0
  const n=new Vector3(),long=new Vector3(),armA=new Vector3(),armB=new Vector3(),slide=new Vector3(),push=new Vector3(),other=new Vector3(),roll=new Quaternion()
  // From an egg's middle to where its skin is farthest along `n`.
  const reach=({turn}:Egg,side:number,to:Vector3)=>{
    long.set(0,1,0).applyQuaternion(turn)
    const along=long.dot(n)*side
    to.copy(n).multiplyScalar(side*EGG.wide**2).addScaledVector(long,SPREAD*along)
    const far=Math.sqrt(EGG.wide**2+SPREAD*along**2)
    to.divideScalar(far)
    return far
  }
  const moving=({way,spin}:Egg,arm:Vector3,to:Vector3)=>to.crossVectors(spin,arm).add(way)
  const hit=({way,spin}:Egg,arm:Vector3,by:number)=>{way.addScaledVector(push,by);spin.addScaledVector(other.crossVectors(arm,push),by/INERTIA)}
  // Parts what overlaps by `deep` along `n`, which points to `a`. Without `b` it is the straw. `share` is how much of the push each one takes.
  function meet(a:Egg,b:Egg|undefined,deep:number,grip:number,bounce:number){
    const share=b?.5:1
    a.at.addScaledVector(n,Math.max(0,deep-.0003)*.4*share);b?.at.addScaledVector(n,-Math.max(0,deep-.0003)*.4*share)
    moving(a,armA,slide);if(b)slide.sub(moving(b,armB,other))
    const into=-slide.dot(n)
    if(into<=0)return
    slide.addScaledVector(n,into)
    const lean=1+other.crossVectors(armA,n).lengthSq()/INERTIA,force=into*(into>.25?1+bounce:1)*share/lean,rubs=slide.length()
    push.copy(n).multiplyScalar(force)
    if(rubs>1e-6)push.addScaledVector(slide,-Math.min(grip*force,rubs*share/3.5)/rubs)
    hit(a,armA,1);if(b)hit(b,armB,-1)
  }
  function tick(dt:number,pull:Vector3){
    for(const e of eggs)if(e.state==='aboard'){
      e.at.addScaledVector(e.way.addScaledVector(pull,dt),dt)
      const {x,y,z}=e.spin
      e.turn.premultiply(roll.set(x*dt/2,y*dt/2,z*dt/2,1)).normalize()
    }
    for(let round=0;round<3;round++){
      for(let i=1;i<12;i++)for(let j=0;j<i;j++){
        const a=eggs[i],b=eggs[j]
        if(a.state!=='aboard'||b.state!=='aboard')continue
        n.subVectors(a.at,b.at)
        const apart=n.length()
        if(apart>2*EGG.long||apart<1e-6)continue
        n.divideScalar(apart)
        const deep=reach(a,-1,armA)+reach(b,1,armB)-apart
        if(deep>0)meet(a,b,deep,.12,.25)
      }
      for(const e of eggs)if(e.state==='aboard'){
        const {x,y,z}=e.at,s=Math.hypot(x/BASKET.a,z/BASKET.b),k=3*BASKET.deep*s
        n.set(-k*x/BASKET.a**2,1,-k*z/BASKET.b**2)
        const steep=n.length();n.divideScalar(steep)
        const deep=reach(e,-1,armA)-(y-straw(s))/steep
        if(deep<=0)continue
        meet(e,undefined,deep,.55,.1)
        // Straw gives way, which slows what rolls on it.
        if(!round){e.way.multiplyScalar(1-1.2*dt);e.spin.multiplyScalar(1-5*dt)}
      }
    }
  }
  return {
    eggs,
    left:()=>eggs.reduce((n,{state})=>n+ +(state==='aboard'),0),
    /** Lays all twelve in the straw, at rest. */
    fill(){
      eggs.forEach((e,i)=>{
        const inner=i<3,a=inner?i*2.1:i*.698,r=inner?.034:.105
        e.at.set(r*Math.cos(a),straw(r/.22)+.05,r*Math.sin(a)*.87);e.turn.setFromAxisAngle(n.set(Math.cos(i*2.4),0,Math.sin(i*2.4)),1.57)
        e.way.set(0,0,0);e.spin.set(0,0,0);e.state='aboard'
      })
      for(let i=0;i<480;i++)tick(STEP,pull.set(0,-G,0))
      known=0
    },
    /** Forgets how fast the basket went, so that being stopped or put elsewhere by the game throws nothing. */
    settle(){known=0},
    /** Moves all of it on by `dt` with the basket, whose middle is now at `at` in the world and which lies as `turn`. */
    ride(at:Vector3,turn:Quaternion,dt:number){
      if(!dt)return
      step.subVectors(at,was)
      // Put somewhere else, it carries nothing over.
      if(!known||step.length()>1+60*dt){known=1;height=at.y;rising=0;was.copy(at);step.set(0,0,0)}
      speed.copy(step).divideScalar(dt)
      // At first it is taken to have gone as fast all along.
      if(known<3){known++;taken.copy(speed).setY(0)}
      step.copy(speed).setY(0).sub(taken).multiplyScalar((1-Math.exp(-TAKES*dt))/dt).clampLength(0,MOST)
      taken.addScaledVector(step,dt)
      step.multiplyScalar(FEELS/Math.hypot(1,step.length()/SOFT))
      // Its springs even out the road, the more the slower one goes over a bump.
      const spring=Math.min(24,7+1.7*Math.hypot(speed.x,speed.z)),steps=Math.ceil(dt/STEP-.01),each=dt/steps
      back.copy(turn).invert()
      for(let i=1;i<=steps;i++){
        const up=clamp(spring**2*(was.y+speed.y*dt*i/steps-height)-2*spring*rising,-HOP,HOP)
        rising+=up*each;height+=rising*each
        pull.set(-step.x,-G-up,-step.z).applyQuaternion(back)
        pull.z=pull.z*NOD+Math.max(0,up)*KICK
        tick(each,pull)
        for(const e of eggs){
          if(e.state==='aboard'&&Math.hypot(e.at.x/BASKET.a,e.at.z/BASKET.b)>1){
            // Over the rim. The rider's back is in the way of one that goes forwards, so it falls off to the side.
            n.set(e.at.x,0,e.at.z).normalize()
            e.way.addScaledVector(n,Math.max(0,.5-e.way.dot(n)))
            if(n.z<-.5){e.way.x+=6*e.at.x+.4*(Math.sign(e.at.x)||1);e.way.z=Math.max(e.way.z,-.3)}
            e.way.applyQuaternion(turn).add(speed);e.spin.applyQuaternion(turn);e.at.applyQuaternion(turn).add(at);e.turn.premultiply(turn)
            e.state='falling'
          }else if(e.state==='falling'){
            e.way.y-=G*each;e.at.addScaledVector(e.way,each)
            const {x,y,z}=e.spin
            e.turn.premultiply(rest.set(x*each/2,y*each/2,z*each/2,1)).normalize()
            const floor=snowTop(e.at.x,e.at.z,e.at.y)
            if(e.at.y<floor+EGG.wide){
              // It lies as the ground does, turned the way it flew.
              const rise=(x:number,z:number)=>(floor-snowTop(e.at.x+x,e.at.z+z,e.at.y))/.15
              e.at.y=floor;e.state='broken'
              e.turn.setFromUnitVectors(push.set(0,1,0),n.set(rise(.15,0),1,rise(0,.15)).clampLength(0,2).normalize()).multiply(rest.setFromAxisAngle(push,Math.atan2(e.way.x,e.way.z)))
            }
          }
        }
      }
      was.copy(at)
    },
  }
}
