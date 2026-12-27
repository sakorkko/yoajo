import * as T from 'three/webgpu'
import {abs,attribute,fract,fwidth,instanceIndex,length,max,mix,positionView,smoothstep,uniform,uv,vec2,vec3} from 'three/tsl'
import {cover,groundHeight,onGravel} from '../map/surfaces.js'
import {wheelspin} from '../rides/pro.js'
import {LUGS,PITCH,SMOOTH,TREAD,fallen,press} from './snowpack.js'
import {snow,winter} from '../weather/season.js'
import type {Vehicle} from '../rides/driving.js'
import type {Ride} from '../rides/rides.js'
import {fill} from '../rides/sledBody.js'
import {dugIn,ease} from '../rides/sledding.js'
import {print} from '../rides/tumbling.js'
import {carOffset,type Walker} from '../people/walking.js'

// Tracks: where loose snow lies deep all that touches the ground presses it down (snowpack.ts), and on packed roads and the river
// ice they are marks, like those of skidding tyres on any other ground. main.ts
// calls `update` once a frame after moving the player, with the handbrake in `hand` and the wheels of what is `towed`. As the season turns they fade, and the other one starts clean. Every mark is a ground-hugging quad in one ring buffer, so the oldest go first;
// they fade with age, unlit and multiplied over whatever lights the snow, so they add no light to the scene.
const N=16384,STEP=.5,LIFT=.03
// From how many metres of snow on it is pressed.
const DEEP=.06
export const TYRE=0,TRACK=1,SKI=2
const FOOT=3,SKID=4
export type Contact=[x:number,z:number,width:number,kind:number]

export function trails(scene:T.Scene){
  const plane=new T.PlaneGeometry().rotateX(-Math.PI/2)
  const data=new T.InstancedBufferAttribute(new Float32Array(N*4),4)
  plane.setAttribute('trail',data)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.MultiplyBlending,premultipliedAlpha:true,toneMapped:false,fog:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4})
  const head=uniform(0),shown=uniform(1)
  // Per mark: pattern, strength and the distance along the trail at its start and end (u runs across, v from end to start).
  const mark=attribute<'vec4'>('trail','vec4'),kind=mark.x
  // 1 up to `lo`, easing to 0 at `hi` (Metal leaves smoothstep with swapped edges undefined). Multisampling can
  // shade a thin mark outside its quad, so every shape stays within 0..1 for any uv.
  const fall=(lo:number,hi:number,x:T.Node<'float'>)=>smoothstep(lo,hi,x).oneMinus()
  const q=uv().x.mul(2).sub(1),d=mix(mark.w,mark.z,uv().y),lug=fract(d.div(PITCH)),sharp=fall(.15,.5,fwidth(d).div(PITCH))
  const tyre=fall(.6,1,abs(q)).mul(fract(lug.add(abs(q).mul(.6))).lessThan(.5).select(.8,1))
  const track=fall(.8,1,abs(q)).mul(mix(.8,smoothstep(.15,.4,lug).mul(fall(.6,.85,lug)).mul(.3).add(.7),sharp))
  const ski=q.mul(q).oneMinus().max(0).pow(2)
  const sole=(at:number,reach:number,wide:number)=>fall(.7,1,length(vec2(q.mul(wide),d.sub(at).div(reach))))
  const foot=max(sole(.64,.34,1),sole(.17,.17,1.2))
  const rubber=fall(.6,1,abs(q))
  const shape=kind.greaterThan(3.5).select(rubber,kind.lessThan(.5).select(tyre,kind.lessThan(1.5).select(track,kind.lessThan(2.5).select(ski,foot))))
  const age=head.sub(instanceIndex.toFloat()).add(N-1).mod(N).div(N)
  material.colorNode=kind.greaterThan(3.5).select(vec3(.2,.19,.19),vec3(.5,.58,.8))
  material.opacityNode=shape.mul(mark.y).mul(fall(.55,1,age)).mul(fall(90,200,positionView.z.negate())).mul(shown)
  const mesh=new T.InstancedMesh(plane,material,N)
  mesh.count=0
  mesh.frustumCulled=false
  scene.add(mesh)

  const m=new T.Matrix4()
  let next=0
  function lay(x0:number,z0:number,x1:number,z1:number,y:number,width:number,type:number,strength:number,from:number,to:number){
    const y0=groundHeight(x0,z0,y)+LIFT,y1=groundHeight(x1,z1,y)+LIFT
    const ax=x1-x0,az=z1-z0,s=width/Math.hypot(ax,az),mx=(x0+x1)/2,mz=(z0+z1)/2
    const yl=groundHeight(mx-az*s/2,mz+ax*s/2,y)+LIFT,yr=groundHeight(mx+az*s/2,mz-ax*s/2,y)+LIFT
    m.set(az*s,yr-yl,ax,mx, 0,1,y1-y0,Math.max((y0+y1)/2,(yl+yr)/2), -ax*s,0,az,mz, 0,0,0,1)
    mesh.setMatrixAt(next,m)
    data.setXYZW(next,type,strength,from,to)
    mesh.instanceMatrix.addUpdateRange(next*16,16);mesh.instanceMatrix.needsUpdate=true
    data.addUpdateRange(next*4,4);data.needsUpdate=true
    mesh.count=Math.max(mesh.count,++next)
    next%=N;head.value=next
  }
  const packed=(x:number,z:number,y:number)=>{
    const ground=cover(x,z,y)
    return ground==='snow'?1:ground==='ice'?.55:0
  }
  // How dark a mark the sliding, locked or spinning rear tyres leave: rubber on asphalt, a scuff on anything looser.
  const clamp=(x:number)=>Math.max(0,Math.min(1,x))
  function skid(v:Vehicle,hand:boolean){
    if(!v.ride.smokes||v.airborne||v.knocked)return 0
    const speed=Math.abs(v.speed)
    return Math.max(clamp((v.skid-.12)/.3)*clamp((speed-2)/4),hand?.8*clamp((speed-1)/3):0,clamp((wheelspin(v)-1.5)/5))
  }

  let stride=0,side=1,cold=winter
  function ways(){
    // Where each contact last left a mark, and how far along its trail that was.
    const last:({x:number,z:number,d:number,left:number}|undefined)[]=[]
    let belly:{x:number,z:number,left:number}|undefined,ride:Ride|undefined,printed=false
    /** `deep` presses only loose snow and leaves out the marks. */
    return (v:Vehicle,contacts:Contact[],hand=false,towed:Contact[]=[],deep=false)=>{
      if(cold!==winter)return
      if(ride!==v.ride){ride=v.ride;last.length=0}
      const c=Math.cos(v.angle),s=Math.sin(v.angle),p=v.pos,sliding=skid(v,hand)
      // How much snow is left under it, and under its belly, which lies `clear` metres higher.
      const left=Math.max(.03,p.y-groundHeight(p.x,p.z,p.y)),clear=v.ride.skis?.16-.12*clamp((v.sink-.1)/.2):.2
      // One that lies aslant to the slope cuts deeper on one side: on the other the trench runs out into the snow. In deep snow it is a single groove.
      const dug=v.ride.skis&&!v.airborne&&!v.down?Math.max(-.8,Math.min(.8,-dugIn(v))):0,lies=[dug*c,dug*s] as const
      // Where a sled that has gone over comes down or stays lying it leaves its print.
      if(v.down){
        if(v.shake||v.rest&&!printed){print(v);printed=v.rest>0}
        belly=undefined;last.length=0;return
      }
      printed=false
      if(contacts.length&&!v.airborne&&fallen(p.x,p.z,p.y)>left+clear){
        const wide=2*Math.max(...contacts.map(([x,,width])=>Math.abs(x)+width/2)),{nose,tail}=v.ride.box,fore=nose-wide/2,aft=tail-wide/2
        if(belly&&Math.hypot(p.x-belly.x,p.z-belly.z)<8)press(belly.x,belly.z,p.x,p.z,wide,left+clear,SMOOTH,0,belly.left,lies)
        // Where it is set down or lands, all its length sinks in.
        else press(p.x-s*aft,p.z+c*aft,p.x+s*fore,p.z-c*fore,wide,left+clear,SMOOTH,0,left+clear,lies)
        belly={x:p.x,z:p.z,left:left+clear}
      }else belly=undefined
      last.length=Math.min(last.length,contacts.length+towed.length)
      ;[...contacts,...towed].forEach(([lx,lz,width,type],i)=>{
        const x=p.x+lx*c-lz*s,z=p.z+lx*s+lz*c
        // A wheelie lifts the front contacts off the ground.
        const track=v.airborne||lz<0&&v.lift>.3?0:packed(x,z,p.y)
        const strength=track||(lz>0&&i<contacts.length?sliding*(winter?.5:onGravel(x,z)?.45:cover(x,z,p.y)==='grass'?.55:.85):0)
        const t=last[i],gap=t?Math.hypot(x-t.x,z-t.z):Infinity
        if(track&&fallen(x,z,p.y)>DEEP){
          const under=Math.max(.03,left+lx*dug)
          if(gap>8)last[i]={x,z,d:0,left:under}
          else{
            press(t!.x,t!.z,x,z,Math.max(.17,width),under,type===TRACK?LUGS:type===TYRE?TREAD:SMOOTH,t!.d,t!.left,lies)
            if(gap>.05){t!.x=x;t!.z=z;t!.left=under;t!.d=(t!.d+gap)%(PITCH*1000)}
          }
          return
        }
        if(!strength||deep)last[i]=undefined
        else if(gap>8)last[i]={x,z,d:0,left}
        else if(gap>=STEP){
          lay(t!.x,t!.z,x,z,p.y,width,track?type:SKID,strength,t!.d,t!.d+gap)
          t!.x=x;t!.z=z;t!.d=(t!.d+gap)%(PITCH*1000)
        }
      })
    }
  }
  const own=ways()
  return {
    /** The tracks of another vehicle, to be called with it whenever it has moved. */
    ways,
    update(v:Vehicle,contacts:Contact[],w:Walker,hand:boolean,towed:Contact[]=[]){
      if(cold!==winter){
        shown.value=cold?snow.value:1-snow.value
        if(shown.value)return
        shown.value=1;cold=winter;next=mesh.count=0
      }
      if(w.active){
        const strength=w.grounded?packed(w.pos.x,w.pos.z,w.pos.y):0
        if(!strength||w.distance<stride)stride=Math.max(stride,w.distance)
        else{
          stride=w.distance+(w.sprint?.95:.62);side=-side
          const dx=Math.sin(w.facing),dz=-Math.cos(w.facing),x=w.pos.x-dz*side*.1,z=w.pos.z+dx*side*.1
          const deep=fallen(x,z,w.pos.y)
          // Beside a snowmobile they stamp the snow to a floor.
          if((v.loose||v.body)&&deep>DEEP&&carOffset(x,z,v).d<1.8){press(x-dx*.4,z-dz*.4,x+dx*.4,z+dz*.4,1.3,deep*.5);ease();fill()}
          // A foot drags its heel in and its toe out.
          else if(deep>DEEP){press(x-dx*.12,z-dz*.12,x+dx*.12,z+dz*.12,.2,deep*.4);press(x-dx*.3,z-dz*.3,x+dx*.34,z+dz*.34,.16,deep*.78)}
          else lay(x-dx*.14,z-dz*.14,x+dx*.14,z+dz*.14,w.pos.y,.12,FOOT,strength,0,1)
        }
        return
      }
      own(v,contacts,hand,towed)
    }
  }
}
