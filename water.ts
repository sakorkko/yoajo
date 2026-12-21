import * as T from 'three/webgpu'
import {cameraPosition,clamp,color,cos,dot,floor,fwidth,length,max,mix,mx_noise_float,normalize,positionWorld,pow,sin,smoothstep,time,vec2,vec3} from 'three/tsl'
import {snow,white} from './season.js'

// Open water in summer and ice in winter, lit by `lampBays` lamps spread over `lengthSpan` metres from (ox, oz) along a bridge.
export function waterMaterial(ox:number,oz:number,dirX:number,dirZ:number,lengthSpan:number,lampBays:number,calm=false){
  const p=positionWorld.xz
  const wave=sin(p.x.mul(1.7).add(p.y.mul(5.3)).add(time.mul(1.6)).add(sin(p.y.add(p.x.mul(.72)))))
    .add(sin(p.y.mul(7.4).sub(p.x.mul(1.5)).add(time).add(cos(p.x.mul(.9).sub(p.y)))))
  const glint=pow(max(0,wave.mul(.5)),5).mul(smoothstep(.15,1.2,length(fwidth(p))).oneMinus()).mul(calm?.25:1)
  const silver=pow(max(0,dot(normalize(cameraPosition.xz.sub(p)),vec2(.8,.6))),12)
  const local=p.sub(vec2(ox,oz))
  const along=dot(local,vec2(dirX,dirZ)),across=dot(local,vec2(-dirZ,dirX))
  const lamp=clamp(floor(along.div(lengthSpan/lampBays).add(.5)),0,lampBays).mul(lengthSpan/lampBays)
  const delta=vec2(along.sub(lamp).add(wave),across.add(3.5))
  const lamps=vec3(.82,.43,.13).div(dot(delta,delta).mul(.014).add(1))
  const open=vec3(.11,.23,.38).mul(glint.add(.1)).mul(silver.add(.32)).add(lamps.mul(glint.add(.08))).add(color(calm?0x11283c:0x183853))
  // Frozen, it is lit ice under blown snow, bared in darker swept patches that catch the bridge lamps.
  const swept=smoothstep(.15,.4,mx_noise_float(p.mul(.04)).add(mx_noise_float(p.mul(.31)).mul(.3)))
  const water=new T.MeshStandardNodeMaterial()
  water.colorNode=mix(white.mul(mx_noise_float(p.mul(1.3)).mul(.08).add(.9)),vec3(.07,.1,.14),swept).mul(snow)
  water.roughnessNode=mix(1,mix(.8,.15,swept),snow)
  water.emissiveNode=mix(open,lamps.mul(swept).mul(.07),snow)
  return water
}
