import * as T from 'three/webgpu'
import {abs,attribute,cameraPosition,clamp,cross,dot,exp,float,floor,fract,fwidth,int,length,max,mix,normalLocal,normalWorldGeometry,normalize,positionWorld,pow,reflect,sin,smoothstep,texture,time,transformNormalToView,uv,vec2,vec3} from 'three/tsl'
import {burning,daylight,moonlight} from '../weather/daytime.js'
import {fineness,release} from '../page/phone.js'
import {frost,lying,snow,upturned} from '../weather/season.js'
import {paint} from '../render/stage.js'
import {noiseAt,wet} from '../weather/weather.js'

/** What a wall or a roof is made of, in the order of the layers that `grain` draws. */
export const surfaces=['boards','planks','logs','brick','plaster','sheet','seam','tiles','felt','concrete','panel','plain'] as const
export type Surface=typeof surfaces[number]

const SIDE=512*fineness
// Every surface as 2 m square, which repeats: how light it is, half being its own colour, how it slopes along and up, and how much of it is mortar.
function grain(){
  const table=Float32Array.from({length:4096},(_,i)=>{const s=Math.sin(i*127.1+311.7)*43758.5453;return s-Math.floor(s)})
  const at=(i:number,j:number)=>table[(i*131+j*57+((i*j)&63)*17)&4095]
  // Smooth noise with nx by ny lumps in the square.
  const lumps=(x:number,y:number,nx:number,ny:number)=>{
    const u=x*nx/2,v=y*ny/2,i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j,s=f*f*(3-2*f),t=g*g*(3-2*g),k=(i+1)%nx,l=(j+1)%ny
    return (at(i,j)*(1-s)+at(k,j)*s)*(1-t)+(at(i,l)*(1-s)+at(k,l)*s)*t
  }
  const step=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
  // Each gives the height in metres, the lightness and the mortar at x along and y up.
  const draw:Record<Surface,(x:number,y:number)=>[number,number,number]>={
    boards(x,y){
      const p=x*7,i=Math.floor(p),t=p-i,lid=step(.02,.05,t)*step(.36,.33,t),wood=lumps(x,y,160,6)
      return [lid*.022+wood*.0012,(.93+at(i,3+ +(lid>.5))*.09+(wood-.5)*.1)*(1-.42*step(.5,.37,t)*step(.33,.36,t)-.42*step(-.03,.02,t-1+.04)*(1-lid)),0]
    },
    planks(x,y){
      const p=y*6.5,i=Math.floor(p),t=p-i,wood=lumps(x,y,6,160)
      return [step(0,.1,t)*.01+(1-t)*.006+wood*.001,(.93+at(i,7)*.09+(wood-.5)*.1)*(1-.5*step(.1,.02,t)),0]
    },
    logs(x,y){
      const p=y*5,i=Math.floor(p),t=p-i,r=Math.sqrt(Math.max(0,1-(2*t-1)**2)),wood=lumps(x,y,5,140),crack=step(.72,.8,lumps(x,y,4,60))*step(.3,.5,t)*step(.75,.6,t)
      return [r*.05-crack*.006,(.5+.5*Math.min(1,r*1.5))*(.86+at(i,11)*.14+(wood-.5)*.24)*(1-crack*.35),0]
    },
    brick(x,y){
      const q=y*12,j=Math.floor(q),p=x*3.5+(j%2)*.5,i=Math.floor(p)%7,t=p-Math.floor(p),s=q-j
      const face=step(.012,.035,t)*step(.988,.965,t)*step(.05,.13,s)*step(.95,.87,s),tone=at(i+j*7,19)
      return [face*.006+lumps(x,y,200,200)*.0012,.8+tone*.3-(tone>.9?.22:0)+(lumps(x,y,120,120)-.5)*.12,1-face]
    },
    plaster:(x,y)=>[lumps(x,y,180,180)*.0022+lumps(x,y,60,60)*.002,.95+(lumps(x,y,150,150)-.5)*.07+(lumps(x,y,9,9)-.5)*.05,0],
    sheet(x){
      const p=x*5,t=p-Math.floor(p),up=step(.1,.22,t)*step(.72,.6,t)
      return [up*.022,.9+up*.1-.12*step(.06,.1,t)*step(.2,.14,t),0]
    },
    seam(x,y){
      const p=x*2,t=p-Math.floor(p),rib=step(0,.02,t)*step(.075,.055,t),q=y+(Math.floor(p)%2)*.9,lap=step(.02,.005,Math.abs(q%2-.6))
      return [rib*.026+lumps(x,y,6,5)*.004+lap*.002,.96+(lumps(x,y,8,5)-.5)*.08-.3*step(.13,.075,t)*step(.06,.075,t)-.12*lap,0]
    },
    tiles(x,y){
      const p=y*3,t=p-Math.floor(p),wave=.5+.5*Math.cos(x*11*Math.PI)
      return [wave*.02+(1-t)*.016,(.8+.2*wave)*(1-.45*step(.9,.99,t))*(.97+at(Math.floor(p),23)*.05),0]
    },
    felt(x,y){
      const t=x%1,lap=step(.012,.004,Math.min(t,1-t))
      return [lumps(x,y,250,250)*.0015+(t<.5?0:.002),.82+lumps(x,y,250,250)*.3+(lumps(x,y,8,6)-.5)*.14-lap*.25,0]
    },
    concrete:(x,y)=>[lumps(x,y,90,90)*.002,.86+(lumps(x,y,7,7)-.5)*.2+(lumps(x,y,140,140)-.5)*.16,0],
    panel(x,y){
      const p=y*2,t=p-Math.floor(p),wood=lumps(x,y,5,200)
      return [step(0,.03,t)*step(1,.97,t)*.008+wood*.0006,.98-.45*step(.03,.0,Math.min(t,1-t)),0]
    },
    plain:(x,y)=>[lumps(x,y,8,120)*.0008,.96+(lumps(x,y,8,120)-.5)*.07,0],
  }
  const data=new Uint8Array(SIDE*SIDE*4*surfaces.length),height=new Float32Array(SIDE*SIDE),px=2/SIDE
  let to=0
  for(const name of surfaces){
    const start=to
    for(let j=0,n=0;j<SIDE;j++)for(let i=0;i<SIDE;i++,n++,to+=4){
      const [h,light,bare]=draw[name]((i+.5)*px,(j+.5)*px)
      height[n]=h;data[to]=light*127.5;data[to+3]=bare*255
    }
    to=start
    for(let j=0;j<SIDE;j++)for(let i=0;i<SIDE;i++,to+=4){
      const slope=(a:number,b:number)=>127.5+Math.max(-1,Math.min(1,(height[a]-height[b])/(2*px)))*127.5
      data[to+1]=slope(j*SIDE+(i+1)%SIDE,j*SIDE+(i+SIDE-1)%SIDE)
      data[to+2]=slope((j+1)%SIDE*SIDE+i,(j+SIDE-1)%SIDE*SIDE+i)
    }
  }
  const map=new T.DataArrayTexture(data,SIDE,SIDE,surfaces.length)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.anisotropy=8;map.needsUpdate=true;map.onUpdate=()=>release(data)
  return map
}

/** Walls, roofs and all else that stands on a house: `tint` is the square root of the colour and, as its fourth, the surface; `uv` runs along and up in squares of 2 m, up from the ground on a wall. */
export function shellMaterial(){
  const m=new T.MeshStandardNodeMaterial()
  const tint=attribute<'vec4'>('tint','vec4'),kind=tint.w.mul(255).round()
  const s=texture(grain(),uv()).depth(int(kind)) as unknown as T.Node<'vec4'>
  const is=(name:Surface)=>float(kind.equal(surfaces.indexOf(name)))
  const roof=smoothstep(.02,.1,normalWorldGeometry.y),wall=float(1).sub(roof)
  const patch=noiseAt(positionWorld.xz.add(positionWorld.y.mul(.7)).mul(1.1)),streak=noiseAt(vec2(uv().x.mul(9),uv().y.mul(.7)))
  // Rain splashes earth on the foot of a wall and runs down it in streaks; roofs gather lichen.
  const foot=smoothstep(1.1,.15,uv().y.mul(2).add(patch.mul(.7))).mul(wall).mul(.38)
  const own=mix(tint.rgb.mul(tint.rgb).mul(s.r.mul(2)),vec3(.36,.335,.3),s.a.mul(.8))
  const aged=own.mul(patch.mul(.16).add(streak.mul(.12)).oneMinus().add(.08))
  m.colorNode=mix(mix(aged,vec3(.13,.115,.09),foot),vec3(.15,.15,.115),smoothstep(.5,1,patch.mul(streak.mul(.6).add(.7))).mul(roof).mul(.28))
  const metal=is('sheet').add(is('seam')).add(is('tiles'))
  m.roughnessNode=mix(mix(float(.92),float(.52),metal).add(patch.sub(.5).mul(.14)),float(.24),wet.mul(roof).mul(.8))
  m.metalnessNode=float(0)
  const n=normalize(normalLocal),along=normalize(cross(n,vec3(0,1,0)).add(vec3(1e-4,0,0))),up=cross(along,n)
  const relief=upturned.mul(lying).oneMinus()
  const slope=s.gb.mul(2).sub(1).mul(relief)
  m.normalNode=transformNormalToView(normalize(n.sub(along.mul(slope.x)).sub(up.mul(slope.y))))
  return frost(m),m
}
/** The boards, pipes and rungs that are boxes. */
export function trimMaterial(){
  const m=new T.MeshStandardMaterial({roughness:.8})
  return frost(m),m
}

export function pictures(signs:string[]){
  let seed=68
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const glow=paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    for(const [r,a] of [[0,1],[.28,.62],[.6,.16],[1,0]])g.addColorStop(r,`rgba(255,255,255,${a})`)
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
  // Four rows of interiors share a single draw per block. Tint the light at each window.
  const interiors=paint(1024,1024,c=>{
    for(let i=0;i<16;i++){
      c.save();c.translate(i%4*256,Math.floor(i/4)*256)
      c.beginPath();c.rect(0,0,256,256);c.clip()
      const store=i>=12, lamp=50+rng()*150
      const g=c.createRadialGradient(lamp,78,12,lamp,78,210)
      g.addColorStop(0,'#fff');g.addColorStop(.55,store?'#d9e2ec':'#d7c6bb');g.addColorStop(1,'#65575a')
      c.fillStyle=g;c.fillRect(0,0,256,256)
      if(store){
        for(let x=-i%3*35;x<256;x+=112){
          c.fillStyle='#414556';c.fillRect(x,0,108,33)
          c.fillStyle='#fff';c.fillRect(x+6,21,96,10)
          c.fillStyle='#666374';c.fillRect(x,55,5,183)
          for(let y=119;y<256;y+=39){
            for(let u=7;u<100;u+=10){
              const h=12+rng()*21
              c.fillStyle=['#a23324','#b79a54','#f4e3bf','#285058','#46589b'][Math.floor(rng()*5)]
              c.fillRect(x+u,y-h,9,h)
              c.fillStyle='#ffffff88';c.fillRect(x+u,y-h*.74,9,5)
            }
            c.fillStyle='#343849';c.fillRect(x,y,112,6)
          }
        }
        c.fillStyle='#ffffff36';c.fillRect(0,0,256,256)
      }else{
        if(i%2){
          c.fillStyle='#423b42';c.fillRect(lamp,0,3,68)
          c.beginPath();c.ellipse(lamp,71,29,17,0,Math.PI,2*Math.PI);c.fill()
          c.fillStyle='#fff';c.fillRect(lamp-24,71,48,6)
        }
        c.fillStyle='#352b35';c.fillRect(0,225,256,31)
        const pot=50+rng()*156
        c.fillRect(pot-13,200,26,29)
        for(let j=-2;j<=2;j++){
          c.beginPath();c.ellipse(pot+j*9,188+Math.abs(j)*5,6,23,-j*.57,0,2*Math.PI);c.fill()
        }
        for(const edge of [0,256]){
          const folds=3+Math.floor(rng()*6)
          for(let j=0;j<folds;j++){
            c.fillStyle=`rgba(54,36,49,${.28+rng()*.52})`
            c.fillRect(edge?244-j*12:j*12,0,12,256)
          }
        }
        c.fillStyle='#392d3e80'
        for(let y=0;y<(i%4)*69;y+=9)c.fillRect(0,y,256,6)
      }
      c.fillStyle='#bddaff21';c.transform(1,0,-.48,1,0,0);c.fillRect(156,0,34,256);c.fillRect(197,0,7,256)
      c.restore()
    }
    // Reserve a white texel cluster for the light strips and porch fixtures.
    c.fillStyle='#fff';c.fillRect(0,0,12,12)
  })
  const signMap=paint(1024,128*signs.length,(c,w)=>{
    for(let i=0;i<signs.length;i++){
      const name=signs[i],y=i*128
      c.fillStyle='#efe7dc';c.fillRect(0,y,w,128)
      c.fillStyle='#cbc5b7';c.fillRect(0,y+115,w,9)
      c.fillStyle='#233447'
      c.textBaseline='middle';c.textAlign='center'
      c.font='800 72px Arial, sans-serif'
      c.fillText(name,w/2,y+61,w-52)
    }
  })
  return {signs:signMap,interiors,glow}
}

/** Whole windows, casing and all, a rectangle each: glass before a room with curtains or blinds, lit rooms, now and then a
 * television's flicker, and in winter candle arches (kynttelikkö) and rows of fairy lights.
 * `win` is x and y in metres from the glass's lower left corner, a seed from 0 to 1 and a mode: 0 dark, 1 lit, 2 television, 3 dark with an arch, 4 dark with fairy lights, 5 and 6 the same lit, 7 a shop.
 * `pane` is the glass's width and height and its bars, upright and lying: none at 0, one at that part of the way below 1, or so many equal panes.
 * `lamp` is the light's colour and `frame` the wood's, both as square roots; their fourths are the interior's number and the casing's darkness round the sash. */
export function windowMaterial(interiors:T.Texture){
  const m=new T.MeshStandardNodeMaterial()
  const w=attribute<'vec4'>('win','vec4'),pane=attribute<'vec4'>('pane','vec4'),lamp=attribute<'vec4'>('lamp','vec4'),frame=attribute<'vec4'>('frame','vec4')
  const lu=w.x.div(pane.x),lv=w.y.div(pane.y),s=w.z,mode=w.w.round()
  const h1=fract(s.mul(13.73).add(.17))
  const h2=fract(s.mul(29.41).add(.53))
  const h3=fract(s.mul(47.19).add(.31))
  const h4=fract(s.mul(71.83).add(.11))

  const isDark=mode.lessThan(.5).or(mode.greaterThan(2.5).and(mode.lessThan(4.5)))
  const isTv=mode.greaterThan(1.5).and(mode.lessThan(2.5))
  const isShop=mode.greaterThan(6.5)
  const hasArch=mode.greaterThan(2.5).and(mode.lessThan(3.5)).or(mode.greaterThan(4.5).and(mode.lessThan(5.5)))
  const hasFairy=mode.greaterThan(3.5).and(mode.lessThan(4.5)).or(mode.greaterThan(5.5).and(mode.lessThan(6.5)))

  // Dark glass reflects the night sky gradient with Fresnel; winter snow slightly brightens and cools the sky.
  const V=normalize(cameraPosition.sub(positionWorld))
  const N=normalize(normalWorldGeometry)
  const fres=pow(clamp(float(1).sub(max(0,dot(N,V))),0,1),float(3))
  const R=reflect(V.negate(),N)
  const skyHoriz=mix(vec3(.024,.048,.102),vec3(.038,.072,.148),snow)
  const skyTop=mix(vec3(.006,.014,.040),vec3(.010,.024,.064),snow)
  const skyRefl=mix(skyHoriz,skyTop,clamp(R.y.mul(1.8).add(.18),0,1))
  const glint=smoothstep(float(.16),float(0),abs(lu.mul(.7).add(lv.mul(.6)).sub(.72))).mul(.038)
  const topSheen=smoothstep(float(0),float(.95),lv).mul(.028)
  const darkBlind=smoothstep(float(.62),float(.65),h2).mul(smoothstep(lv.sub(.02),lv,mix(.44,.80,h1)))
  const darkEm=vec3(.008,.012,.022).add(skyRefl.mul(mix(.42,1.25,fres))).add(vec3(.055,.082,.130).mul(glint.add(topSheen))).mul(darkBlind.mul(-.32).add(1)).mul(moonlight).mul(.45)

  // Lit interiors tinted by vertex colour with brightness variance and procedural curtains/blinds.
  // The room lies some way behind the glass, so it shifts as one passes.
  const T1=normalize(cross(N,vec3(0,1,0))),toward=max(dot(V,N),.3)
  const at=vec2(lu.sub(dot(V,T1).div(toward).mul(.13)),lv.sub(V.y.div(toward).mul(.1))).clamp(.015,.985)
  const tile=lamp.w.mul(255).round()
  const tex=texture(interiors,vec2(tile.mod(4),float(3).sub(floor(tile.div(4)))).add(at).div(4)).rgb
  const col=lamp.rgb.mul(lamp.rgb)
  const blindOn=h1.greaterThan(.64).and(isShop.not())
  const blindEdge=mix(.46,.78,h2)
  const slats=sin(lv.mul(82)).mul(.07).add(.93)
  const blindMask=blindOn.select(mix(float(1),float(.26).mul(slats),smoothstep(blindEdge.sub(.03),blindEdge.add(.02),lv)),float(1))
  const drapeOn=h2.lessThan(.6).and(blindOn.not()).and(isShop.not())
  const drapeW=mix(.13,.26,h3)
  const folds=sin(lu.mul(64).add(h1.mul(6.28))).mul(.09).add(.91)
  const drapeEdge=smoothstep(drapeW.add(.02),drapeW.sub(.02),lu).max(smoothstep(float(1).sub(drapeW).sub(.02),float(1).sub(drapeW).add(.02),lu))
  const drapeMask=drapeOn.select(mix(float(1),float(.32).mul(folds),drapeEdge),float(1))
  const mask=blindMask.mul(drapeMask)
  const vign=mix(float(.72),float(1),smoothstep(float(0),float(.08),lu).mul(smoothstep(float(1),float(.92),lu)).mul(smoothstep(float(0),float(.09),lv)).mul(smoothstep(float(1),float(.90),lv)))
  const bright=isShop.select(mix(.82,1.06,h1),mix(.50,1.18,h1))
  // Slightly dim lit rooms behind winter Christmas lights so candle arches stand out clearly.
  const xmasDim=hasArch.or(hasFairy).select(mix(float(1),float(.42),snow),float(1))
  const litEm=tex.mul(col).mul(bright).mul(mask).mul(vign).mul(xmasDim).mul(.94)

  // Slow irregular bluish TV flicker driven solely by the `time` uniform.
  const t=time.add(h4.mul(62.83))
  const raw=sin(t.mul(1.91)).mul(.36).add(sin(t.mul(3.17).add(1.3)).mul(.30)).add(sin(t.mul(4.73).add(2.7)).mul(.20)).add(sin(t.mul(1.07).add(4.1)).mul(.14))
  const tvPulse=smoothstep(float(-.32),float(.38),raw)
  const tvCol=mix(vec3(.18,.46,1),vec3(.56,.82,1),sin(t.mul(1.37).add(.9)).mul(.5).add(.5))
  const tvEm=tex.mul(vec3(.09,.10,.15).add(tvCol.mul(mix(.12,1.32,tvPulse)))).mul(mask).mul(vign).mul(.98)

  const aspect=pane.x.div(pane.y)
  // Winter-only Finnish 7-arm candle arch (kynttelikkö), placed in one half-pane clear of the centre mullion.
  const ax=h3.lessThan(.5).select(float(.26),float(.74))
  let archGlow:T.Node<'float'>=float(0),archBody:T.Node<'float'>=float(0)
  for(let k=-3;k<=3;k++){
    const bx=ax.add(k*.052),by=float(.365-Math.abs(k)*.056)
    const d=length(vec2(lu.sub(bx).mul(aspect),lv.sub(by)))
    archGlow=archGlow.add(smoothstep(float(.021),float(.005),d).mul(1.35)).add(exp(d.mul(-17)).mul(.26))
    const stalk=smoothstep(float(.009),float(.003),abs(lu.sub(bx))).mul(smoothstep(float(.05),float(.065),lv)).mul(smoothstep(by.sub(.008),by.sub(.02),lv))
    archBody=archBody.max(stalk)
  }
  const archBase=smoothstep(float(.185),float(.172),abs(lu.sub(ax))).mul(smoothstep(float(.035),float(.048),lv)).mul(smoothstep(float(.085),float(.072),lv))
  archBody=archBody.max(archBase)
  const archEm=vec3(1,.78,.42).mul(archGlow).add(vec3(.36,.28,.18).mul(archBody))

  // Winter-only row of 8 warm fairy points avoiding the centre mullion at u=0.5.
  const fy=h3.lessThan(.5).select(float(.62),float(.16))
  let fairyGlow:T.Node<'float'>=float(0)
  for(const u of [.10,.21,.32,.42,.58,.68,.79,.90]){
    const sag=0.03*(1-((u-.5)*2)**2)
    const d=length(vec2(lu.sub(u).mul(aspect),lv.sub(fy.sub(sag))))
    fairyGlow=fairyGlow.add(smoothstep(float(.016),float(.003),d).mul(1.25)).add(exp(d.mul(-25)).mul(.20))
  }
  const fairyEm=vec3(1,.82,.48).mul(fairyGlow)

  // A small share of residential rooms slowly switch on or off independently over 60-120 s cycles.
  const swFreq=mix(float(.052),float(.105),h1)
  const swWave=sin(time.mul(swFreq).add(h2.mul(6.2831853)).add(h3.mul(3.1415926)))
  const swOn=smoothstep(float(-.05),float(.05),swWave)
  const canSwitchLit=isDark.not().and(isTv.not()).and(isShop.not()).and(h4.lessThan(.26))
  const canSwitchDark=isDark.and(h4.lessThan(.14))
  const litFactor=isDark.select(canSwitchDark.select(swOn,float(0)),canSwitchLit.select(swOn,float(1)))

  const xmasEm=hasArch.select(archEm,hasFairy.select(fairyEm,vec3(0))).mul(snow)
  const baseEm=mix(darkEm,isTv.select(tvEm,litEm),litFactor)

  // A bar's cover, by how far a place is inside it.
  const cover=(inside:T.Node<'float'>)=>clamp(inside.div(max(fwidth(inside),1e-4)).add(.5),0,1)
  const bars=(x:T.Node<'float'>,size:T.Node<'float'>,n:T.Node<'float'>,half:number)=>n.lessThan(.01).select(float(-1),n.lessThan(1).select(
    float(half).sub(abs(x.sub(n.mul(size)))),float(half*.62).sub(abs(fract(x.div(size).mul(n).add(.5)).sub(.5)).mul(size).div(n))))
  const rim=max(abs(w.x.sub(pane.x.mul(.5))).sub(pane.x.mul(.5)),abs(w.y.sub(pane.y.mul(.5))).sub(pane.y.mul(.5)))
  const wood=cover(max(rim.add(.05),max(bars(w.x,pane.x,pane.z,.036),bars(w.y,pane.y,pane.w,.03))))
  const crease=smoothstep(.014,.002,abs(rim)).mul(frame.w).mul(.55).oneMinus()
  // By day the glass mirrors the sky before a dim room, with pale curtains or blinds close behind it.
  const shining=litFactor.mul(burning(h4)),drawn=mask.oneMinus().mul(1.4).clamp()
  const cloth=mix(vec3(.4,.38,.34),mix(vec3(.33,.36,.38),vec3(.4,.3,.22),h4),h3.mul(.6)).mul(folds)
  const under=smoothstep(0,.12,pane.y.sub(w.y)).mul(.5).add(.5)
  const behind=mix(mix(vec3(.012,.017,.022),tex.mul(.07),daylight),cloth,drawn).mul(under)
  m.colorNode=mix(mix(behind,vec3(.015),shining),frame.rgb.mul(frame.rgb).mul(crease).mul(.92),wood)
  m.roughnessNode=mix(mix(float(.1),float(.7),shining),float(.75),wood)
  m.metalnessNode=float(0)
  const sky=mix(vec3(.05,.055,.05),vec3(.3,.4,.52),smoothstep(-.1,.35,R.y)).mul(fres.mul(1.1).add(.09)).mul(daylight).mul(shining.oneMinus())
  m.emissiveNode=baseEm.add(xmasEm).add(sky).mul(wood.oneMinus())
  return m
}
