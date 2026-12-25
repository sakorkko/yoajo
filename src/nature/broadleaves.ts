import * as T from 'three/webgpu'
import {numbers} from '../fell/fellTrees.js'
import type {Detail,TreeMaker,TreeShape} from './treeShapes.js'
import type {TreeKind} from './trees.js'

// Birches, aspens, rowans, alders, willows and bushes, and two for yards: `round`, the old willow with a crown like a ball, and `rowan`, on clean stems. A tree is grown once, from its stems over limbs to twigs, and every detail is made of
// that same tree: farther off it has fewer and larger sprays, and leaves out the twigs and some limbs.

const {sin,cos,PI,max,min,sqrt,hypot,abs,floor}=Math,tau=2*PI
type V=[x:number,y:number,z:number]
const mixed=(a:number,b:number,t:number)=>a+(b-a)*t,clamp=(t:number)=>max(0,min(1,t))
const cross=([a,b,c]:V,[d,e,f]:V):V=>[b*f-c*e,c*d-a*f,a*e-b*d]
const unit=([x,y,z]:V):V=>{const l=hypot(x,y,z)||1;return [x/l,y/l,z/l]}
const along=(a:V,b:V,t:number):V=>[mixed(a[0],b[0],t),mixed(a[1],b[1],t),mixed(a[2],b[2],t)]

/** How one tree grows. Lengths are parts of its height, angles are in radians from the ground up. */
type Look={
  stems:number
  /** How far the stems lean apart, and all of them to one side. */
  apart:number,lean?:number
  /** Where the crown begins, where it is widest (0 to 1 within it) and how wide it is across. */
  from:number,widest:number,wide:number
  limbs:number
  /** The rise of the lowest limbs, and how much they bend down outwards. */
  rise:number,arch:number
  /** How steeply the sprays hang, 0 to 1. */
  hang:number
  /** A stem's radius at the foot. */
  thick:number
  /** A spray's length, and which squares of the picture hold its leaves and its bare twigs. */
  spray:number,leaves:number[],twigs:number[]
  /** How high the one trunk parts into the stems. */
  trunk?:number
  /** No limb leaves a ball round the crown, and the twigs point out of it. */
  ball?:true
  /** Little rime stays on its twigs, which are dark against the sky. */
  dark?:true
}
const birch:Look={stems:1,apart:0,from:.3,widest:.35,wide:.42,limbs:34,rise:.75,arch:.5,hang:.3,thick:.0105,spray:.094,leaves:[0,1,2],twigs:[9,10,11]}
const looks:Partial<Record<TreeKind,Look[]>>={
  birch:[
    {...birch,from:.42,widest:.45,wide:.36,hang:.25},
    {...birch,from:.17,widest:.3,wide:.54,limbs:35,rise:.8,arch:1.1,hang:.85,thick:.0135,spray:.1,leaves:[2,3,2,0],twigs:[11,12,11,9]},
    {...birch,stems:3,apart:.16,from:.24,widest:.45,wide:.52,limbs:33,hang:.45,thick:.0085,leaves:[0,1,2,3],twigs:[9,10,11,12]},
    {...birch,from:.2,widest:.25,wide:.27,limbs:32,rise:.95,arch:.3,thick:.0065,spray:.078},
    {...birch,stems:2,apart:.07,lean:.2,from:.32,widest:.4,wide:.44,limbs:34,arch:.8,hang:.6,thick:.009,leaves:[0,2,3],twigs:[10,11,12]},
  ],
  leafy:[
    {...birch,from:.27,widest:.4,wide:.42,rise:.6,arch:.1,hang:.05,thick:.013,spray:.095,leaves:[4],twigs:[13]},
    {...birch,stems:4,apart:.24,from:.14,widest:.5,wide:.62,limbs:34,rise:.8,arch:.3,hang:.05,thick:.0085,spray:.1,leaves:[5],twigs:[13]},
    {...birch,stems:2,apart:.12,from:.14,widest:.35,wide:.5,limbs:34,rise:.55,arch:.15,hang:0,thick:.011,spray:.095,leaves:[6],twigs:[13]},
    {...birch,from:.16,widest:.45,wide:.66,limbs:35,rise:.7,arch:.35,hang:.1,thick:.016,spray:.11,leaves:[4],twigs:[13]},
  ],
  willow:[
    {...birch,stems:7,apart:.5,from:.1,widest:.55,wide:.98,limbs:34,rise:.8,arch:.3,hang:0,thick:.011,spray:.17,leaves:[7],twigs:[14,15]},
    {...birch,stems:5,apart:.36,from:.14,widest:.5,wide:.8,limbs:32,rise:.9,arch:.5,hang:.15,thick:.014,spray:.17,leaves:[7,7,8],twigs:[14,15]},
    {...birch,stems:8,apart:.66,from:.08,widest:.6,wide:1.2,limbs:34,rise:.7,arch:.2,hang:0,thick:.01,spray:.17,leaves:[8,7],twigs:[15,14]},
  ],
  bush:[
    {...birch,stems:7,apart:.55,from:.05,widest:.5,wide:1.1,limbs:14,rise:.8,arch:.2,hang:0,thick:.007,spray:.3,leaves:[7],twigs:[14,15]},
    {...birch,stems:6,apart:.45,from:.05,widest:.45,wide:.95,limbs:12,rise:.9,arch:.2,hang:0,thick:.007,spray:.3,leaves:[8],twigs:[15,14]},
    {...birch,stems:5,apart:.35,from:.08,widest:.4,wide:.8,limbs:12,rise:1,arch:.3,hang:.1,thick:.007,spray:.3,leaves:[0,1],twigs:[9,10]},
    {...birch,stems:8,apart:.7,from:.05,widest:.55,wide:1.4,limbs:16,rise:.65,arch:.2,hang:0,thick:.007,spray:.32,leaves:[6,8],twigs:[14,13]},
  ],
  round:[{...birch,stems:6,apart:.62,from:.3,widest:.5,wide:.72,limbs:30,rise:.75,arch:-.3,hang:0,thick:.019,spray:.12,leaves:[7,7,8],twigs:[11,12],trunk:.17,ball:true,dark:true}],
  rowan:[
    {...birch,stems:3,apart:.4,from:.4,widest:.5,wide:.68,limbs:30,rise:.85,arch:-.2,hang:0,thick:.0105,spray:.1,leaves:[5],twigs:[13],dark:true},
    {...birch,stems:2,apart:.3,from:.36,widest:.55,wide:.74,limbs:30,rise:.8,arch:-.15,hang:0,thick:.0125,spray:.1,leaves:[5],twigs:[13],dark:true},
  ],
}
const size={birch:{tall:12,wide:7.3},leafy:{tall:10,wide:7.2},willow:{tall:5.5,wide:7},bush:{tall:2,wide:2.9},round:{tall:9,wide:9},rowan:{tall:7.4,wide:6}} satisfies TreeMaker['size']
/** How many sprays each detail has, and how many sides a stem. */
const counts={tree:{fine:700,plain:220,rough:60},bush:{fine:170,plain:58,rough:14},round:{fine:900,plain:280,rough:75}},many=(kind:TreeKind)=>counts[kind==='bush'||kind==='round'?kind:'tree'],sides={fine:7,plain:4,rough:3}

/** A stem, limb or twig: the points along it, its radius at both ends, and the number its corners share. */
type Bough={rank:0|1|2,at:V[],thick:number,thin:number,own:number,/** How far out on its limb it starts and ends. */ out:[number,number]}
type Spray={at:V,way:V,side:V,own:number,out:number,/** The middle of its limb's sprays. */ limb:number,pick:number,size:number}
type Tree={boughs:Bough[],sprays:Spray[],look:Look,tall:number}

/** Walks out from a point, turning by `bend` in height all in all and a little at random. */
function reach(random:()=>number,from:V,way:V,long:number,steps:number,bend:number,wander:number){
  const at=[from];let d=unit(way)
  for(let i=0;i<steps;i++){
    d=unit([d[0]+(random()-.5)*wander,d[1]+bend/steps+(random()-.5)*wander,d[2]+(random()-.5)*wander])
    const p=at[i],l=long/steps;at.push([p[0]+d[0]*l,p[1]+d[1]*l,p[2]+d[2]*l])
  }
  return at
}
const point=(at:V[],t:number)=>{const f=clamp(t)*(at.length-1),i=min(at.length-2,floor(f));return along(at[i],at[i+1],f-i)}
const heading=(at:V[],t:number)=>{const i=min(at.length-2,floor(clamp(t)*(at.length-1))),a=at[i],b=at[i+1];return unit([b[0]-a[0],b[1]-a[1],b[2]-a[2]])}

function grow(kind:TreeKind,variant:number):Tree{
  const look=looks[kind]![variant],{tall}=size[kind as keyof typeof size],random=numbers(9173+variant*7919+tall*1301),boughs:Bough[]=[],turn=random()*tau
  const stems=Array.from({length:look.stems},(_,k)=>{
    const a=turn+k/look.stems*tau+random()*.7,off=look.stems>1?look.thick*tall*(look.trunk?.8:1.3*sqrt(look.stems)):0,l=look.lean??0,apart=look.apart*(.55+random()*.75)*(look.trunk&&!k?.2:1)
    const long=tall*(k?.78+random()*.18:1),way:V=[cos(a)*apart+l,1,sin(a)*apart]
    // They lean out from the root and rise towards their tops.
    const at=reach(random,[cos(a)*off,(look.trunk??0)*tall*.55,sin(a)*off],way,long,look.stems>3?5:10,look.stems>1||l?.45:.1,look.stems>2?.17:.085)
    boughs.push({rank:0,at,thick:look.thick*tall*(k?.7+random()*.3:1),thin:.0055*tall**.5,own:random(),out:[0,0]})
    return {at,a,long}
  })
  if(look.trunk)boughs.push({rank:0,at:[0,.5,1.2].map(t=>[0,look.trunk!*tall*t,0]),thick:look.thick*tall*2,thin:look.thick*tall*1.8,own:0,out:[0,0]})
  for(let i=0;i<look.limbs;i++){
    const stem=stems[i%look.stems],s=(floor(i/look.stems)+random()*.7)/(look.limbs/look.stems),t=mixed(look.from,.985,s**.9)
    // On a tree of many stems the limbs keep to their stem's own side.
    const a=look.stems>1?stem.a+((i*.618%1)-.5)*4.6:i*2.39996+random()*.7
    const w=s<look.widest?mixed(.55,1,sin(s/look.widest*PI/2)):max(0,1-((s-look.widest)/(1-look.widest))**2)**.75,e=mixed(look.rise,1.3,s*s)+(random()-.5)*.35
    const long=look.wide*tall*.5*mixed(.14,1,w)*(.72+random()*.5)*(look.stems>1?.8:1)/mixed(1,cos(e),.45*(1-s)),own=random()
    const from=point(stem.at,t),thick=look.thick*tall*mixed(.42,.2,s)*(look.stems>2?.8:1)
    const at=reach(random,from,[cos(a)*cos(e),sin(e),sin(a)*cos(e)],long,kind==='bush'?2:4,-look.arch*(1-s*.6),.22)
    boughs.push({rank:1,at,thick,thin:thick*.22,own,out:[0,.85]})
    const n=kind==='bush'?2:3
    for(let k=0;k<n;k++){
      const f=.3+.55*(k+random()*.6)/n,d=heading(at,f),h=(k%2?1:-1)*(.65+random()*.5),level=unit(cross(d,[0,1,0]))
      const way:V=[d[0]+level[0]*h,d[1]+(random()-.42)*1.3,d[2]+level[2]*h]
      boughs.push({rank:2,at:reach(random,point(at,f),way,long*(.52-.24*f)*(.8+random()*.5),kind==='bush'?1:2,-look.arch*.8,.3),thick:thick*.42,thin:thick*.13,own,out:[f*.85,min(1,f*.85+.3)]})
    }
  }
  // Where a point lies in the crown's ball, whose skin is 1 from its middle.
  const middle=tall*.56,round=([x,y,z]:V):V=>[x/tall/.44,(y-middle)/tall/.4,z/tall/.44]
  const keep=(p:V)=>{const [x,y,z]=round(p),far=hypot(x,y,z);if(far>1&&y>-.6){p[0]/=far;p[1]=middle+(p[1]-middle)/far;p[2]/=far}}
  if(look.ball)for(const {at} of boughs)at.forEach(keep)
  // Sprays stand evenly along everything that is thin enough to carry leaves.
  const carry=boughs.map((b,limb)=>({b,limb,from:[.86,.35,.1][b.rank]})).filter(({b})=>!look.trunk||b.at[0][1]>0),long=(b:Bough)=>b.at.reduce((sum,p,i)=>i?sum+hypot(p[0]-b.at[i-1][0],p[1]-b.at[i-1][1],p[2]-b.at[i-1][2]):0,0)
  const count=many(kind).fine-look.stems-look.limbs,every=carry.reduce((sum,{b,from})=>sum+long(b)*(1-from),0)/count,sprays:Spray[]=[]
  let left=every*.5,limb=0
  for(const {b,limb:i,from} of carry){
    if(b.rank<2)limb=i
    const l=long(b)*(1-from)
    const spray=(t:number,loose:number)=>{
      const at=point(b.at,t),o=round(at),d=look.ball?unit([o[0]*1.2,o[1]+.7,o[2]*1.2]):heading(b.at,t),a=random()*tau,r=loose*(1-t*.55),hang=look.hang*(.6+random()*.7),roll=random()*tau
      const way=unit([d[0]+cos(a)*r,(d[1]+(random()-.4)*r)*(1-hang*.6)-hang*1.5,d[2]+sin(a)*r])
      // In a ball they fill the room between the limbs too.
      if(look.ball){for(let k=0;k<3;k++)at[k]+=(random()-.5)*tall*.24;keep(at)}
      sprays.push({at,way,side:unit(cross(way,[cos(roll),sin(roll)*.6,sin(roll+1)])),own:b.own,out:mixed(b.out[0],b.out[1],t),limb,pick:random(),size:mixed(1.05,.62,clamp(at[1]/tall)**3)})
    }
    if(b.rank<2)spray(1,.1)
    for(;left<l;left+=every)spray(from+(1-from)*left/l,.75)
    left-=l
  }
  // The highest leaves are as high as was asked for.
  const tight=tall/sprays.reduce((top,{at,way})=>max(top,at[1]+way[1]*look.spray*tall*.6),0)
  for(const b of boughs)for(const p of b.at)p[1]*=tight
  for(const {at} of sprays)at[1]*=tight
  return {boughs,sprays,look,tall}
}

/** Gathers corners into one geometry with the numbers `extra` names. */
function gather(extra:Record<string,number>){
  const at:number[]=[],normal:number[]=[],uv:number[]=[],give:number[]=[],more:number[]=[],index:number[]=[],[[name,wide]]=Object.entries(extra)
  return {
    index,
    corner(p:V,n:V,u:number,v:number,out:number,own:number,...rest:number[]){at.push(...p);normal.push(...n);uv.push(u,v);give.push(out,own);more.push(...rest);return at.length/3-1},
    done(){
      const g=new T.BufferGeometry()
      for(const [key,list,n] of [['position',at,3],['normal',normal,3],['uv',uv,2],['give',give,2],[name,more,wide]] as const)g.setAttribute(key,new T.Float32BufferAttribute(list,n))
      g.setIndex(index)
      return g
    },
  }
}

function wood({boughs,look,tall}:Tree,detail:Detail,white:boolean){
  const g=gather({tone:1})
  let limb=0
  for(const b of boughs){
    if(detail!=='fine'&&b.rank===2||detail==='rough'&&(b.rank===1&&limb++%3))continue
    const n=b.rank?3:max(3,sides[detail]-(look.trunk?1:look.stems>3?3:look.stems>1?1:0)),steps=b.at.length-1,last=detail==='fine'?steps:min(steps,detail==='rough'?b.rank||look.stems>3?1:2:b.rank?look.limbs<20?1:2:look.stems>3?2:5)
    const at=Array.from({length:last+1},(_,i)=>b.at[Math.round(i/last*steps)])
    let v=0,before=-1
    at.forEach((p,i)=>{
      const t=i/last,d=heading(at,t),e=unit(cross(d,abs(d[1])>.9?[1,0,0]:[0,1,0])),f=cross(d,e)
      // A stem widens into its root.
      const r=mixed(b.thick,b.thin,b.rank?t:t**.85)*(b.rank||i||p[1]?1:1.25)
      if(i)v+=hypot(p[0]-at[i-1][0],p[1]-at[i-1][1],p[2]-at[i-1][2])
      // Birch bark is white on a stem and on the thick end of a limb, and dark at the foot and on what is thin.
      const tone=!white?1:b.rank===2?0:b.rank?clamp((r-.024)/.03)*.85:min(clamp((p[1]-.25)/(tall*.09)),clamp((r-.012)/.016)),out=mixed(b.out[0],b.out[1],t)
      if(i===last){const tip=g.corner(p,d,.5,v,out,b.own,tone);for(let j=0;j<n;j++)g.index.push(before+j,before+j+1,tip);return}
      // The bark turns slowly round the stem, so that its picture does not show again right above itself.
      let ring=0
      for(let j=0;j<=n;j++){
        const c=cos(j/n*tau),s=sin(j/n*tau),o:V=[e[0]*c+f[0]*s,e[1]*c+f[1]*s,e[2]*c+f[2]*s]
        ring=g.corner([p[0]+o[0]*r,i||b.rank||p[1]?p[1]+o[1]*r:-.1,p[2]+o[2]*r],o,j/n+v*.37,v,out,b.own,tone)-j
      }
      if(i)for(let j=0;j<n;j++)g.index.push(before+j,before+j+1,ring+j,before+j+1,ring+j+1,ring+j)
      before=ring
    })
  }
  return g.done()
}

/** The sprays in leaf and bare: the same cards on different squares of the picture, of which half are enough for the twigs. */
function crown({sprays,look,tall}:Tree,detail:Detail,count:number){
  const n=min(count,sprays.length),bigger=(sprays.length/n)**.42,g=gather({light:2}),bare:number[]=[]
  // The crown is a rough egg, and each limb's sprays are a lump on it.
  const middle:V=[0,0,0],lumps=new Map<number,[...V,number]>()
  for(const {at,limb} of sprays){
    const l=lumps.get(limb)??[0,0,0,0];lumps.set(limb,l);l[3]++
    for(let k=0;k<3;k++){middle[k]+=at[k]/sprays.length;l[k]+=at[k]}
  }
  let wide=0,high=0
  for(const {at} of sprays){wide+=hypot(at[0]-middle[0],at[2]-middle[2])*1.75/sprays.length;high+=abs(at[1]-middle[1])*2.1/sprays.length}
  // Larger sprays stand farther in, so that the crown keeps its size.
  const base=look.spray*tall,inward=1-(bigger-1)*base*.32/wide,size=look.wide*tall*.2
  for(let i=0;i<n;i++){
    const s=sprays[floor((i+.5)*sprays.length/n)],long=base*bigger*(.8+s.pick*.4)*s.size,half=long*.52,lump=lumps.get(s.limb)!
    const level=abs(s.way[2]*s.side[0]-s.way[0]*s.side[2]),back=.5-.42/bigger,k=i*4
    for(let c=0;c<4;c++){
      const v=c>>1,u=(c&1)*2-1,out=long*(v-back),off=half*u
      const x=middle[0]+(s.at[0]-middle[0])*inward+s.way[0]*out+s.side[0]*off,y=max(.03,middle[1]+(s.at[1]-middle[1])*inward+s.way[1]*out+s.side[1]*off),z=middle[2]+(s.at[2]-middle[2])*inward+s.way[2]*out+s.side[2]*off
      const ox=(x-middle[0])/wide,oy=(y-middle[1])/high,oz=(z-middle[2])/wide,wx=(x-lump[0]/lump[3])/size,wy=(y-lump[1]/lump[3])/size,wz=(z-lump[2]/lump[3])/size
      const square=(cells:number[]):[number,number]=>{const q=cells[floor(s.pick*997)%cells.length];return [(q%4+(u<0?.004:.996))/4,1-(floor(q/4)+(v?.004:.996))/4]}
      g.corner([x,y,z],unit([ox+wx*.45,oy+wy*.45+.25,oz+wz*.45]),...square(look.leaves),min(1,s.out+v*.15),s.own,clamp(.12+.5*hypot(ox,oy,oz)+.22*wy+.12*oy),level)
      bare.push(...square(look.twigs))
    }
    g.index.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  const leaves=g.done(),twigs=new T.BufferGeometry()
  twigs.attributes={...leaves.attributes,uv:new T.Float32BufferAttribute(bare,2)};twigs.setIndex(look.ball?g.index:g.index.filter((_,i)=>floor(i/6)%2===0))
  if(look.dark)twigs.setAttribute('light',new T.Float32BufferAttribute(Array.from(leaves.attributes.light.array,(l,i)=>i%2?l*.5:l*.4-.35),2))
  return {sprays:leaves,bare:twigs}
}

const grown=new Map<string,Tree>()
/** Broad-leaved trees. The birch's bark is white where `tone` is 1; mix it towards dark brown to 0, at the foot and on the thin limbs. */
export const broadleaves:TreeMaker={
  kinds:['birch','leafy','willow','bush','round','rowan'],size,
  variants:kind=>looks[kind]?.length??0,
  // Birch, aspen, rowan, alder, willow and bush, by the picture of its leaves.
  dye:(kind,variant)=>kind==='bush'?5:{4:1,5:2,6:3,7:4,8:4}[looks[kind]![variant].leaves[0]]??0,
  shape(kind,variant,detail):TreeShape{
    const key=kind+variant,tree=grown.get(key)??grow(kind,variant)
    grown.set(key,tree)
    return {wood:wood(tree,detail,kind==='birch'),...crown(tree,detail,many(kind)[detail])}
  },
  pictures:{sprays:'broadleaves.avif',bark:{birch:'birch-stem.avif',leafy:'grey-bark.avif',willow:'grey-bark.avif',bush:'grey-bark.avif',round:'grey-bark.avif',rowan:'grey-bark.avif'}},
}
