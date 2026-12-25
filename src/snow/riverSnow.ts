import * as T from 'three/webgpu'
import {Fn,If,cos,float,floor,fract,int,ivec2,sin,smoothstep as smooth,texture,textureLoad,vec2} from 'three/tsl'
import {track} from '../map/iceTrack.js'

// The snow on the river's ice when the player wants much of it: swept thin here and there, with ridges along the wind and long
// drifts, whose lips throw up whoever is fast. It depends on nothing but the place, so it is the same for everybody. snowpack.ts lays
// it on the ice, and beyond the squares of snowfield.ts the river's own material (water.ts) shows it. What both have to tell is
// written twice, for scripts and for shaders, from one table of numbers.
const {smoothstep,lerp}=T.MathUtils
const table=Uint8Array.from({length:256**2},(_,k)=>{let h=Math.imul(k+1,374761393);h=Math.imul(h^h>>>13,1274126177);return (h^h>>>16)&255})
const numbers=new T.DataTexture(table,256,256,T.RedFormat)
numbers.wrapS=numbers.wrapT=T.RepeatWrapping;numbers.magFilter=numbers.minFilter=T.LinearFilter;numbers.needsUpdate=true
const number=(i:number,j:number)=>table[(j&255)*256+(i&255)]/255
function wave(x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,s=u*u*(3-2*u),t=v*v*(3-2*v)
  return (number(i,j)*(1-s)+number(i+1,j)*s)*(1-t)+(number(i,j+1)*(1-s)+number(i+1,j+1)*s)*t
}

// One drift at most to each square of FIELD metres, none of which reaches farther than that from the square's middle: its windward side
// `long` metres long up to the lip, and a steep lee. The wind mostly blew down the valley, but not always.
const FIELD=34,SHARE=.56,WIND=.5
// Slow bends in the place asked for, so that no two outlines are alike.
function drift(x0:number,z0:number){
  const x=x0+13*wave(x0/29,z0/29+20)+5*wave(x0/11,z0/11+110),z=z0+13*wave(x0/29+60,z0/29)+5*wave(x0/11+150,z0/11)
  const i0=Math.floor(x/FIELD-.5),j0=Math.floor(z/FIELD-.5)
  let most=0
  for(let i=i0;i<i0+2;i++)for(let j=j0;j<j0+2;j++){
    const own=(n:number)=>number(i+n*37,j+n*91)
    if(own(0)>SHARE)continue
    const dx=x-(i+.25+own(1)*.5)*FIELD,dz=z-(j+.25+own(2)*.5)*FIELD,angle=WIND+(own(3)-.5)*1.8+(own(4)<.3?Math.PI:0),c=Math.cos(angle),s=Math.sin(angle)
    const high=.6+1.05*own(5)**1.6,long=high*(7+4*own(6)),v=(dz*c-dx*s)/(3+high*(5.5+5*own(7))),w=1-v*v
    if(w<=0)continue
    const e=dx*c+dz*s+(.6*own(8)-.15)*long*v*v
    most=Math.max(most,high*w**1.5*(e<0?Math.max(0,1+e/long)**1.5:1-smoothstep(e,0,1.2+1.6*high)))
  }
  return most
}
const swept=(x:number,z:number)=>smoothstep(.65*wave(x/53,z/53)+.35*wave(x/19+9,z/19),.34,.6)
/** How many metres of snow lie on the ice at a place, on open river. */
export function piled(x:number,z:number){
  const bed=swept(x,z),high=drift(x,z),a=x*Math.cos(WIND)+z*Math.sin(WIND),b=z*Math.cos(WIND)-x*Math.sin(WIND)+3*wave(x/13,z/13+70)
  const ridge=1-Math.abs(2*wave(a/8+20,b/2.3)-1)
  return high+bed*(.36+.58*wave(x/31+50,z/31)+.12*wave(x/3.7,z/3.7))+.28*ridge*ridge*lerp(.3,1,wave(x/27,z/27+30))*lerp(.25,1,bed)*(1-.6*Math.min(1,high))
}
// The outer kerb of the ice track stands 12 m from its middle, and within the inner one is room for whoever cuts the corners. The way up to the town hall is as wide as its gates.
const OUT=12.6,IN=37
/** How many metres a place is from what the plough keeps clear for the ice track. */
export function offTrack(x:number,z:number){
  const {west,east,centre,radius}=track,dx=x<west?west-x:x>east?x-east:0,r=Math.hypot(dx,z-centre)-radius
  return Math.max(0,Math.min(Math.max(r-OUT,-r-IN),Math.hypot(Math.max(0,east-x,x-1110),Math.max(0,Math.abs(z-centre+radius)-8))))
}

type Node=T.Node<'float'>
type Place=T.Node<'vec2'>
const waveAt=(p:Place)=>{const i=floor(p),f=fract(p);return texture(numbers,i.add(f.mul(f).mul(f.mul(-2).add(3))).add(.5).div(256)).level(float(0)).r}
// `piled` without what is too small to see from afar.
const farPiled=Fn(([at]:[Place])=>{
  const p=at.add(vec2(waveAt(at.div(29).add(vec2(0,20))),waveAt(at.div(29).add(vec2(60,0)))).mul(13)).add(vec2(waveAt(at.div(11).add(vec2(0,110))),waveAt(at.div(11).add(vec2(150,0)))).mul(5)).toVar()
  const from=floor(p.div(FIELD).sub(.5)).toVar(),most=float(0).toVar()
  for(const a of [0,1])for(const b of [0,1]){
    const cell=from.add(vec2(a,b)),own=(n:number)=>(textureLoad(numbers,ivec2(cell).add(ivec2(n*37,n*91)).add(25600).mod(256),int(0)) as unknown as T.Node<'vec4'>).r
    If(own(0).lessThanEqual(SHARE),()=>{
      const d=p.sub(cell.add(.25).add(vec2(own(1),own(2)).mul(.5)).mul(FIELD)).toVar(),angle=own(3).sub(.5).mul(1.8).add(WIND).add(own(4).lessThan(.3).select(Math.PI,0)).toVar(),c=cos(angle).toVar(),s=sin(angle).toVar()
      const high=own(5).pow(1.6).mul(1.05).add(.6).toVar(),long=high.mul(own(6).mul(4).add(7)).toVar(),v=d.y.mul(c).sub(d.x.mul(s)).div(high.mul(own(7).mul(5).add(5.5)).add(3)).toVar()
      const e=d.x.mul(c).add(d.y.mul(s)).add(long.mul(v).mul(v).mul(own(8).mul(.6).sub(.15))).toVar()
      most.assign(most.max(high.mul(v.mul(v).oneMinus().max(0).pow(1.5)).mul(e.lessThan(0).select(e.div(long).add(1).max(0).pow(1.5),smooth(0,high.mul(1.6).add(1.2),e).oneMinus()))))
    })
  }
  const bed=smooth(.34,.6,waveAt(at.div(53)).mul(.65).add(waveAt(at.div(19).add(vec2(9,0))).mul(.35)))
  return most.add(bed.mul(waveAt(at.div(31).add(vec2(50,0))).mul(.58).add(.42))).add(.05)
})
/** The same for a shader, from afar: how much of the ice it covers at `p`, 0 to 1, and its slope east and south, where a pixel is `wide` metres. */
export function coverOf(p:Place,wide:Node){
  const {west,east,centre,radius}=track,reach=wide.max(.8).toVar(),here=farPiled(p).toVar()
  const slope=vec2(farPiled(p.add(vec2(reach,0))).sub(here),farPiled(p.add(vec2(0,reach))).sub(here)).div(reach).mul(smooth(9,3,wide))
  const aside=vec2(float(west).sub(p.x).max(p.x.sub(east)).max(0),p.y.sub(centre)).length().sub(radius)
  const ring=aside.sub(OUT).max(aside.add(IN).negate()),way=vec2(float(east).sub(p.x).max(0),p.y.sub(centre-radius).abs().sub(8).max(0)).length()
  return {share:smooth(.06,.16,here).mul(smooth(.8,3,ring.min(way))),slope}
}
