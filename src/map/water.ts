import * as T from 'three/webgpu'
import {Fn,If,cameraPosition,clamp,color,cos,dot,exp,float,floor,fract,fwidth,length,max,mix,mx_noise_float,normalize,positionWorld,pow,roughness,sin,smoothstep,texture,time,transformNormalToView,vec2,vec3} from 'three/tsl'
import {daylight,moonlight,night,skylight} from '../weather/daytime.js'
import {coverOf} from '../snow/riverSnow.js'
import {heaped,patchy,snow,white} from '../weather/season.js'
import {flat,mirrored,sheen} from '../render/mirror.js'
import {blown,gust,mist,rain,wind} from '../weather/weather.js'

// A square of waves that repeats seamlessly, running before the wind towards +x: their slopes in red and green and their
// height in blue. Its mipmaps flatten them with the distance, so far water never flickers.
let square:T.DataTexture|undefined
function waves(){
  if(square)return square
  const n=128,height=new Float32Array(n*n),sx=new Float32Array(n*n),sz=new Float32Array(n*n)
  let seed=7
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let w=0;w<34;w++){
    // Whole waves across the square, the short ones lower and more astray.
    const k=2+14*random()**1.6,way=(random()+random()-1)*1.5,i=Math.round(k*Math.cos(way)),j=Math.round(k*Math.sin(way)),l=Math.hypot(i,j)||1,tall=l**-1.25,phase=random()*6.283
    for(let v=0;v<n;v++)for(let u=0;u<n;u++){
      const a=(i*u+j*v)*Math.PI*2/n+phase,o=v*n+u,c=Math.cos(a)*tall
      height[o]+=Math.sin(a)*tall;sx[o]+=c*i;sz[o]+=c*j
    }
  }
  const most=(list:Float32Array)=>list.reduce((m,v)=>Math.max(m,Math.abs(v)),0),steep=Math.max(most(sx),most(sz)),top=most(height),data=new Uint8Array(n*n*4)
  const byte=(v:number)=>Math.round(127.5+127.5*v)
  for(let o=0;o<n*n;o++)data.set([byte(sx[o]/steep),byte(sz[o]/steep),byte(height[o]/top),255],o*4)
  square=new T.DataTexture(data,n,n)
  square.wrapS=square.wrapT=T.RepeatWrapping
  square.magFilter=T.LinearFilter;square.minFilter=T.LinearMipmapLinearFilter
  square.generateMipmaps=true;square.anisotropy=4;square.needsUpdate=true
  return square
}

// The slopes of the rings that drops draw, one drop at a time in each square of a grid `size` metres wide.
function rings(p:T.Node<'vec2'>,size:number,rate:number){
  const q=p.div(size),cell=floor(q),beat=time.mul(rate).add(fract(sin(dot(cell,vec2(127.1,311.7))).mul(4375.85))),round=floor(beat),age=fract(beat)
  const luck=(a:number,b:number)=>fract(sin(dot(cell,vec2(a,b)).add(round.mul(7.31))).mul(4375.85))
  const d=fract(q).sub(vec2(luck(269.5,183.3),luck(113.5,271.9)).mul(.5).add(.25)),r=length(d),off=r.sub(age.mul(.26))
  const ring=sin(off.mul(75)).mul(exp(off.mul(off).mul(-900))).mul(age.oneMinus()).mul(luck(419.2,371.9).lessThan(rain.mul(1.4)).select(float(1),float(0)))
  return d.div(r.max(.01)).mul(ring)
}

// Open water in summer and ice in winter, lit by `lampBays` lamps spread over `lengthSpan` metres from (ox, oz) along a bridge.
// The wind raises waves on the water, less in a `calm` stream between its banks, and in mist it lies like a mirror.
export function waterMaterial(ox:number,oz:number,dirX:number,dirZ:number,lengthSpan:number,lampBays:number,calm=false){
  const p=positionWorld.xz,near=smoothstep(.15,1.2,length(fwidth(p))).oneMinus()
  const ripple=sin(p.x.mul(1.7).add(p.y.mul(5.3)).add(time.mul(1.6)).add(sin(p.y.add(p.x.mul(.72)))))
    .add(sin(p.y.mul(7.4).sub(p.x.mul(1.5)).add(time).add(cos(p.x.mul(.9).sub(p.y)))))
  // Gusts darken the water where they touch it.
  const chop=wind.mul(gust(positionWorld).mul(.7).add(.5)).mul(mist.mul(.9).oneMinus()).mul(calm?.35:1)
  const layer=(size:number,turn:number,drift:number)=>{
    const c=Math.cos(turn),s=Math.sin(turn),q=vec2(p.x.mul(c).add(p.y.mul(s)),p.y.mul(c).sub(p.x.mul(s))).div(size)
    const t=texture(waves(),q.sub(vec2(time.mul(.25).add(blown.mul(.1)).mul(drift/size),0))).xyz.mul(2).sub(1)
    return {slope:vec2(t.x.mul(c).sub(t.y.mul(s)),t.x.mul(s).add(t.y.mul(c))),height:t.z}
  }
  const swell=layer(31,.12,1.7),sea=layer(9.7,-.35,1),small=layer(2.3,.5,.6)
  const slopes=swell.slope.mul(chop).mul(.2).add(sea.slope.mul(chop).mul(.34)).add(small.slope.mul(chop.mul(.3).add(calm?.012:.02)))
    .add(rings(p,.55,1.5).add(rings(p.add(vec2(3.3,1.7)),.34,1.9)).mul(rain.greaterThan(0).select(near,float(0))).mul(.3))
  const height=swell.height.mul(.6).add(sea.height.mul(.5)).add(small.height.mul(.15))
  // The ice breaks up into floes that drift off as they shrink.
  const ice=patchy(p.add(vec2(3,9).mul(snow.oneMinus())),13,.07)
  const wave=mix(height.add(small.height.mul(.5)).mul(chop.mul(2).add(.35)),ripple,ice)
  const glint=pow(max(0,wave.mul(.5)),5).mul(near).mul(calm?.25:1)
  const silver=pow(max(0,dot(normalize(cameraPosition.xz.sub(p)),vec2(.8,.6))),12)
  const local=p.sub(vec2(ox,oz))
  const along=dot(local,vec2(dirX,dirZ)),across=dot(local,vec2(-dirZ,dirX))
  const lamp=clamp(floor(along.div(lengthSpan/lampBays).add(.5)),0,lampBays).mul(lengthSpan/lampBays)
  const delta=vec2(along.sub(lamp).add(wave),across.add(3.5))
  const lamps=vec3(.82,.43,.13).div(dot(delta,delta).mul(.014).add(1))
  const open=vec3(.11,.23,.38).mul(glint.add(.1)).mul(silver.add(.32)).add(color(calm?0x11283c:0x183853).mul(wave.mul(.25).add(1))).mul(moonlight).add(lamps.mul(glint.add(.08)))
  // Frozen, it is lit ice under blown snow, bared in darker swept patches that catch the bridge lamps.
  const windswept=smoothstep(.15,.4,mx_noise_float(p.mul(.04)).add(mx_noise_float(p.mul(.31)).mul(.3)))
  // The main river's drifts, when there is much snow: how much of the ice they cover and their slope.
  const drifts=calm?vec3(0):Fn(()=>{
    const out=vec3(0).toVar(),wide=length(fwidth(p)).toVar()
    If(heaped.mul(snow).greaterThan(0),()=>{const {share,slope}=coverOf(p,wide);out.assign(vec3(share,slope.mul(share)).mul(heaped))})
    return out
  })().toVar(),swept=mix(windswept,float(0),drifts.x)
  // By day open water is dark and mirrors the sky. In a storm the crests break and leave streaks of foam.
  const foam=calm?float(0):smoothstep(.34,.6,height).mul(smoothstep(-.1,.45,small.height.add(sea.slope.x.mul(.4)))).mul(smoothstep(.6,1,chop))
  const daily=mix(vec3(.03,.075,.11).mul(wave.mul(.25).add(1)),vec3(.5,.55,.58),foam.mul(.75)).mul(daylight)
  const water=new T.MeshStandardNodeMaterial()
  water.colorNode=mix(daily,mix(white.mul(mx_noise_float(p.mul(1.3)).mul(.08).mul(drifts.x.oneMinus()).add(.9)),vec3(.07,.1,.14),swept),ice)
  water.roughnessNode=mix(daylight.mul(chop.mul(.22).add(rain.mul(.12)).add(foam.mul(.5)).sub(.9)).add(1),mix(mix(.8,.15,swept),1,drifts.x),ice)
  // The water's meshes lie on their backs: their own z points up and their y north.
  water.normalNode=transformNormalToView(vec3(vec2(slopes.x.negate(),slopes.y).mul(ice.oneMinus()).add(vec2(drifts.y.negate(),drifts.z).mul(ice)),1).normalize())
  const glow=mix(open.add(vec3(.1,.12,.15).mul(foam).mul(moonlight)),lamps.mul(swept).mul(.07),ice)
  const image=mirrored(float(1),float(1),true)
  water.aoNode=image.a.mul(.9).oneMinus()
  // Occlusion takes the light in the water's depth too, which it still has.
  water.emissiveNode=glow.mul(night).mul(image.a.mul(.6).oneMinus()).add(image.rgb.mul(sheen(roughness).mul(.9))).add(daily.mul(skylight).mul(image.a).mul(.35))
  water.userData.fades=true;flat.add(water)
  return water
}
