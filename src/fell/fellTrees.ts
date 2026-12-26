import * as T from 'three/webgpu'

// The shapes of what grows and lies on the fell, without a scene. Each is built twice, `fine` and rough, from the same random
// numbers, so that one can take the other's place far off. A solid part has where snow holds on it (`coat`, 0 to 1), how much
// sky reaches it (`open`) and the colour under the snow (`color`); the sprays are cards of needles or twigs that stick out of it.

export type Shape={solid:T.BufferGeometry,sprays?:T.BufferGeometry}
export type Pair={fine:Shape,rough:Shape}
/** How tall a tree is built, in metres. */
export const TALL=8
const {sin,cos,PI,max,min,abs,hypot}=Math,tau=2*PI
const mixed=(a:number,b:number,t:number)=>a+(b-a)*t
export function numbers(seed:number){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}
type Random=()=>number
type P=[x:number,y:number,z:number]
const NEEDLE:P=[.1,.135,.085],BARK:P=[.13,.09,.07],BIRCH:P=[.34,.31,.29],STONE:P=[.17,.17,.175]

/** Gathers rings of points into one geometry. */
function mesh(){
  const at:number[]=[],coats:number[]=[],colors:number[]=[],index:number[]=[]
  return {
    point([x,y,z]:P,coat:number,open:number,color:P){at.push(x,y,z);coats.push(coat,open);colors.push(...color);return at.length/3-1},
    /** Joins rings of points, `sides` to each from `first` on, into a tube. They run upwards, or `down`. */
    tube(first:number,rings:number,sides:number,down=false){
      for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
        const a=first+i*sides+j,b=first+i*sides+(j+1)%sides
        index.push(...down?[a,b,a+sides,b,b+sides,a+sides]:[a,a+sides,b,b,a+sides,b+sides])
      }
    },
    done(){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('coat',new T.Float32BufferAttribute(coats,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      g.setIndex(index);g.computeVertexNormals()
      return g
    },
  }
}
type Mesh=ReturnType<typeof mesh>
/** Gathers cards that hang from a point outwards. `u` picks the half of the picture. */
function cards(){
  const at:number[]=[],uv:number[]=[],shade:number[]=[],index:number[]=[]
  return {
    add([x,y,z]:P,way:number,long:number,wide:number,drop:number,bank:number,light:number){
      const i=at.length/3,dx=cos(way),dz=sin(way)
      for(const v of [0,1])for(const u of [-1,1]){
        const w=wide*u*(v?1:.6)
        at.push(x+dx*long*v-dz*w*cos(bank),y-drop*long*v+w*sin(bank),z+dz*long*v+dx*w*cos(bank))
        uv.push((u+1)/2,v);shade.push(light*(v?1.2:.6))
      }
      index.push(i,i+1,i+2,i+1,i+3,i+2)
    },
    done(){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('light',new T.Float32BufferAttribute(shade,1))
      g.setIndex(index);g.computeVertexNormals()
      return g
    },
  }
}
type Cards=ReturnType<typeof cards>

/** A spruce as tiers of boughs that hang over one another. */
type Spruce={tiers:number,wide:number,/** How far the boughs hang, by their length. */droop:number,/** How deep the gaps under them go, 0 to 1. */gap:number,/** How evenly snow has rounded it. */plump:number,/** How far its top has bent over, in radians. */hook:number,lean:number,/** How it narrows upwards: 1 a cone, less a column. */taper:number,lump:number}
function spruce(seed:number,s:Spruce,fine:boolean):Shape{
  const random=numbers(seed),m=mesh(),c=cards(),skip=fine||s.plump>.5?1:2,sides=fine?20:skip>1?9:7,way=random()*tau
  // Where the stem is, `t` of the way up, and how far it has bent there. A point round it is `dx` and `dz` off it, `up` along it and `sag` straight down.
  const line=[{x:0,y:0,bend:0}],steps=40
  for(let i=1;i<=steps;i++){const p=line[i-1],bend=s.lean*i/steps+s.hook*max(0,(i/steps-.62)/.38)**1.4,l=TALL/steps;line.push({x:p.x+sin(bend)*l,y:p.y+cos(bend)*l,bend})}
  const round=(t:number,dx:number,dz:number,up:number,sag:number):P=>{
    const {x,y,bend}=line[Math.round(min(1,t)*steps)],out=dx*cos(way)+dz*sin(way),side=dz*cos(way)-dx*sin(way),o=x+out*cos(bend)+up*sin(bend)
    return [cos(way)*o-sin(way)*side,y-out*sin(bend)+up*cos(bend)-sag,sin(way)*o+cos(way)*side]
  }
  const tiers=Array.from({length:s.tiers},(_,k)=>({t:mixed(.07,mixed(.94,.985,s.plump),k/(s.tiers-1))+(random()-.5)*.35/s.tiers,boughs:5+Math.floor(random()*3),turn:random()*tau,size:1+(random()-.5)*s.lump,side:random()*tau,sway:random()*s.lump*.6}))
  const blunt=s.plump>.5?.3:.1,tip=s.plump>.5?s.wide*.27:.12,first=m.point(round(1,0,0,tip,0),1,1,NEEDLE)
  for(let j=1;j<sides;j++)m.point(round(1,0,0,tip,0),1,1,NEEDLE)
  let rings=1
  // From the top down: over each tier's back to its tips, and in under them.
  for(let k=s.tiers-1;k>=0;k-=skip){
    const {t,boughs,turn,size,side,sway}=tiers[k],step=TALL/s.tiers*skip
    const r=(s.wide*(1-t)**s.taper+s.wide*blunt)*size*(fine?1:.94)
    const profile:[reach:number,down:number,coat:number,open:number][]=fine
      ?[[mixed(.3,.62,s.plump),-.34,1,.75],[.74,-.2+.12*s.plump,1,1],[.95,.1,1,1],[1,.36,.85,.85],[mixed(.86,.95,s.plump),.56,.3,.55],[mixed(.72,.28,s.gap),.5,0,.22]]
      :[[mixed(.4,.66,s.plump),-.3,1,.8],[1,.2,.95,1],[mixed(.93,.45,s.gap),.5,.35,.5]]
    for(const [reach,down,coat,open] of profile){
      for(let j=0;j<sides;j++){
        const a=j/sides*tau,lobe=abs(cos((a-turn)*boughs/2)),notch=mixed(1,.52+.48*lobe**.7,(1-s.plump)*min(1,reach*1.15))
        const lump=1+sway*cos(a-side)+s.lump*.2*sin(a*3+k*2.3)*sin(k*1.7+a)+s.lump*.14*sin(a*5-k*4.1)
        const l=r*reach*notch*lump,sag=l*s.droop*(reach>.9?1:.8)*(.7+.3*lobe)
                m.point(round(t,cos(a)*l,sin(a)*l,-(down+s.lump*.3*sin(a*2+k*3.7))*step,sag),coat,open*mixed(1,.62+.38*lobe,1-s.plump),NEEDLE)
      }
      rings++
    }
    if(fine)for(let i=0,n=Math.round(boughs*mixed(2.4,1.2,s.plump));i<n;i++){
      const a=turn+(i+random()*.7)/n*tau,l=r*mixed(.5,.62,random())
      c.add(round(t,cos(a)*l,sin(a)*l,-step*(.35+.2*random()),l*s.droop*.8),a,r*mixed(.62,.4,s.plump)*(.8+random()*.5),r*.3+.1,s.droop+.25+random()*.3,(random()-.5)*1.4,.55+random()*.5)
    }
  }
  // The skirt goes into the snow.
  for(let j=0;j<sides;j++){const a=j/sides*tau;m.point([cos(a)*s.wide*(.5+.6*s.plump),-.9,sin(a)*s.wide*(.5+.6*s.plump)],.9,.6,NEEDLE)}
  m.tube(first,rings+1,sides,true)
  return {solid:m.done(),sprays:fine?c.done():undefined}
}

/** A limb through points, thinner towards its end. */
function limb(m:Mesh,line:P[],from:number,to:number,sides:number,color:P,coat:number){
  const first=m.point([line[0][0]+from,line[0][1],line[0][2]],coat,.7,color)
  for(let i=0;i<line.length;i++)for(let j=0;j<sides;j++){
    if(!i&&!j)continue
    const [x,y,z]=line[i],[u,v,w]=line[min(i+1,line.length-1)],[p,q,o]=line[max(0,i-1)],r=mixed(from,to,i/(line.length-1)),a=j/sides*tau
    // Two ways across the limb.
    const dx=u-p,dy=v-q,dz=w-o,flat=hypot(dx,dz),l=hypot(flat,dy)||1,ex=flat>.01?-dz/flat:1,ez=flat>.01?dx/flat:0
    const fx=-dy*ez/l,fy=(dx*ez-dz*ex)/-l,fz=dy*ex/l
    m.point([x+(ex*cos(a)+fx*sin(a))*r,y-fy*sin(a)*r,z+(ez*cos(a)+fz*sin(a))*r],coat,.85,color)
  }
  m.tube(first,line.length,sides)
}
/** A clump of needles under a pillow of snow, or with `below` at 1 nothing but snow. */
function clump(m:Mesh,[x,y,z]:P,r:number,flat:number,random:Random,rings:number,sides:number,below=.15){
  const a0=random()*tau,k=random()*9,first=m.point([x,y+r*flat,z],1,1,NEEDLE)
  for(let j=1;j<sides;j++)m.point([x,y+r*flat,z],1,1,NEEDLE)
  for(let i=1;i<rings;i++)for(let j=0;j<sides;j++){
    const e=i/(rings-1)*PI*.94,a=a0+j/sides*tau,bump=1+.2*sin(a*3+k)+.12*sin(a*5+e*4+k),h=cos(e)
    m.point([x+cos(a)*sin(e)*r*bump,y+h*r*flat*(h<0?.8:1),z+sin(a)*sin(e)*r*bump],h>-.15?1:below,h>0?1:mixed(.8,.3,-h),NEEDLE)
  }
  m.tube(first,rings,sides,true)
}
/** A pine: boughs that end in a few clumps each, with sprays of needles all over them. */
function pine(seed:number,wide:number,bare:number,laden:number,fine:boolean):Shape{
  const random=numbers(seed),m=mesh(),c=cards(),bow=(random()-.5)*.9,turn=random()*tau
  const stem=(t:number):P=>[cos(turn)*bow*sin(t*PI),TALL*t,sin(turn)*bow*sin(t*PI)]
  limb(m,[[0,-.9,0],...[0,.25,.5,.75,.95].map(stem)],.15,.04,fine?7:4,BARK,.2)
  const boughs=17
  for(let i=0;i<boughs;i++){
    const u=min(1,(i+random()*.9)/(boughs-1)),t=mixed(bare,.97,u),a=i*2.39996+random()*.9,[x,y,z]=stem(t)
    const reach=wide*(sin(min(1,u*.95+.2)*PI)*.8+.12)*(.5+random()*.65),rise=reach*(.42*u+.12-laden*.5+(random()-.5)*.5)
    const on=(k:number):P=>[x+cos(a)*reach*k,y+rise*k*k+.1*k,z+sin(a)*reach*k]
    if(fine)limb(m,[[x,y-.1,z],on(.5),on(.95)],.045,.02,4,BARK,.5)
    for(let n=0;n<4;n++){
      const k=n<3?.42+n*.29:.75,side=n<3?(random()-.5)*.5:(random()<.5?-1:1)*.55,r=mixed(.17,.33,random())*wide*mixed(.95,.7,u)*(fine?mixed(.72,1,laden):1.75),[p,q,o]=on(k),at:P=[p-sin(a)*side*reach*.6,q+(random()-.4)*.5,o+cos(a)*side*reach*.6]
      if(!fine&&n!==1&&!(n===2&&i%3===0))continue
      clump(m,at,r,mixed(.66,1,laden),random,fine?5:4,fine?8:6)
      if(fine)for(let e=0;e<9;e++){const b=e*2.4+random(),up=random();c.add([at[0]+cos(b)*r*.35,at[1]+r*(up*.8-.35),at[2]+sin(b)*r*.35],b,r*(1.05+random()*.6),r*.55,.35+laden*.4-up*.9,(random()-.5)*2,.65+random()*.5)}
    }
  }
  return {solid:m.done(),sprays:fine?c.done():undefined}
}
/** A mountain birch, many-stemmed and twisted, whose twigs are thick with rime. With `bow` the snow has bent it over and lies on it in pillows. */
function birch(seed:number,stems:number,fine:boolean,bow=0):Shape{
  const random=numbers(seed),m=mesh(),c=cards()
  const grow=(from:P,way:number,rise:number,long:number,thick:number,depth:number)=>{
    const line:P[]=[from];let [x,y,z]=from
    for(let i=0,steps=depth>1&&bow?7:depth?5:3;i<steps;i++){
      way+=(random()-.5)*(1.15-.6*bow);rise=min(1.45,max(-.1-bow,rise+(random()-.42)*.5-(i?bow*.42:0)))
      const l=long/steps
      x+=cos(way)*cos(rise)*l;y+=sin(rise)*l;z+=sin(way)*cos(rise)*l
      line.push([x,y,z])
      if(depth&&i>0)grow([x,y,z],way+(random()<.5?-1:1)*(.7+random()*.7),rise*.6,long*mixed(.36,.6,random()),thick*.5,depth-1)
      const a=way+(random()-.5)*2.6,size=long*mixed(.3,.46,random())*(depth?.7:1.15),bank=random()*3
      if(depth<2&&(fine||i%2))c.add([x,y,z],a,size*(fine?1:1.5),size*(fine?.42:.75),-rise*.5+random()*.3,bank,.8+random()*.4)
    }
    // Snow lies in a roll along the limbs, and in a pillow where they end.
    if(bow&&depth){
      const thick=depth>1?.17:.1,[x,y,z]=line.at(-1)!
      limb(m,line.slice(depth>1?2:0).map(([x,y,z])=>[x,y+thick*.8,z]),thick,thick*.7,fine?6:4,BIRCH,1.1)
      clump(m,[x,y+.05,z],mixed(.2,.36,random()),.75,random,fine?5:4,fine?7:5,1.1)
    }
    if(fine||depth)limb(m,line,thick,thick*.4,fine?5:3,BIRCH,.62)
  }
  for(let i=0;i<stems;i++){const a=i/stems*tau+random();grow([cos(a)*.18,-.9,sin(a)*.18],a,1.05+random()*.3,TALL*mixed(.8,1.05,random())*(1+.25*bow),.13,2)}
  return {solid:m.done(),sprays:c.done()}
}

/** A stone, or with `slabs` a crag of ledges, about a metre in size and sunk by a third. */
function rock(seed:number,slabs:number,fine:boolean):Shape{
  const random=numbers(seed),m=mesh(),sides=fine?13:7,levels=slabs?slabs*2:fine?6:4
  const cuts=Array.from({length:7},()=>[random()*tau,.62+random()*.34] as const),steps=Array.from({length:slabs},()=>[(random()-.5)*.24,(random()-.5)*.24,.85+random()*.25])
  const first=0
  for(let i=0;i<=levels;i++)for(let j=0;j<sides;j++){
    const a=j/sides*tau,ledge=steps[Math.min(slabs-1,i>>1)],t=i/levels
    // Flat faces: the nearest of a few planes that cut it.
    let r=cuts.reduce((r,[way,d])=>{const f=cos(a-way);return f>.2?min(r,d/f):r},1.15)
    r*=slabs?i===0?0:ledge[2]*mixed(.8,1.1,t):i===0?0:Math.pow(sin(max(.24,t)*PI*.5),.55)
    const y=slabs?mixed(.75,-.6,((i+1)>>1)/((levels+1)>>1))+.02*sin(a*3+i):mixed(.62,-.4,t**1.25)+.05*sin(a*2+seed+i)*(1-t)
    m.point([cos(a)*r*.62+(ledge?.[0]??0)+(slabs?.07*sin(a*4+i*2.1):0),y,sin(a)*r*.5+(ledge?.[1]??0)],t<.45?1:.55,slabs&&!(i%2)?1:.8,STONE)
  }
  m.tube(first,levels+1,sides,true)
  const g=m.done().toNonIndexed();g.computeVertexNormals()
  // Snow lies on a crag's ledges, and its walls are bare but for some rime.
  if(slabs)for(let i=0;i<g.attributes.position.count;i++)g.attributes.coat.setX(i,g.attributes.normal.getY(i)>.35?1.15:.3)
  return {solid:g}
}

/** A tuft of heath: thin sprigs from one foot, a metre high. */
function tuft(){
  const random=numbers(77),m=mesh(),g:number[]=[]
  for(let i=0;i<26;i++){
    const a=random()*tau,l=.25+random()*.75,x=cos(a)*.25*random(),z=sin(a)*.25*random(),high=mixed(.4,1,random()),w=.035,twig:P=[.2,.12,.085]
    const p=m.point([x-sin(a)*w,-.2,z+cos(a)*w],0,.6,twig),q=m.point([x+sin(a)*w,-.2,z-cos(a)*w],0,.6,twig),r=m.point([x+cos(a)*l*.8,high,z+sin(a)*l*.8],.5,1,twig)
    g.push(p,q,r,q,p,r)
  }
  const made=m.done()
  made.setIndex(g);made.setAttribute('normal',new T.Float32BufferAttribute(Array.from({length:26*9},(_,i)=>i%3===1?1:0),3))
  return made
}

const pair=(make:(fine:boolean)=>Shape):Pair=>({fine:make(true),rough:make(false)})
const tykky={droop:.75,gap:.18,plump:.82,taper:.6,lump:.62},airy={plump:.12,hook:0,lean:.015,gap:.85}
/** Several shapes of each kind: `laden` spruces are thick with crown snow, and `bowed` birches bent under it. */
export const makeShapes=()=>({
  tuft:tuft(),
  laden:[
    pair(f=>spruce(11,{...tykky,tiers:17,wide:1.05,hook:.5,lean:.04},f)),
    pair(f=>spruce(29,{...tykky,tiers:16,wide:1.1,hook:2.5,lean:.08},f)),
    pair(f=>spruce(43,{...tykky,tiers:14,wide:1.4,hook:1.2,lean:.12,taper:.72,lump:.6},f)),
    pair(f=>spruce(71,{...tykky,tiers:18,wide:1.2,hook:.1,lean:.02,taper:.85,plump:.6,gap:.4},f)),
  ],
  spruce:[
    pair(f=>spruce(5,{...airy,tiers:15,wide:1.25,droop:.62,taper:.8,lump:.35},f)),
    pair(f=>spruce(17,{...airy,tiers:17,wide:1.02,droop:.8,taper:.68,lump:.45},f)),
    pair(f=>spruce(37,{...airy,tiers:14,wide:1.5,droop:.5,taper:.92,lump:.3,plump:.25},f)),
  ],
  pine:[pair(f=>pine(3,1.5,.42,.25,f)),pair(f=>pine(23,1.75,.3,.5,f)),pair(f=>pine(61,1.3,.16,.95,f))],
  birch:[pair(f=>birch(7,2,f)),pair(f=>birch(19,3,f)),pair(f=>birch(41,4,f))],
  bowed:[pair(f=>birch(53,2,f,.75)),pair(f=>birch(67,3,f,1))],
  rock:[pair(f=>rock(2,0,f)),pair(f=>rock(9,0,f)),pair(f=>rock(15,0,f))],
  crag:[pair(f=>rock(21,4,f)),pair(f=>rock(33,6,f))],
})

/** A tree seen from far off, a metre high and as wide: two rings of four and a top. The x and z of a ring are its corners. */
export function speck(){
  const at:number[]=[],index:number[]=[]
  for(const [r,y] of [[.62,0],[1,.32],[.62,.72]])for(let j=0;j<4;j++)at.push(cos(j*PI/2)*r,y,sin(j*PI/2)*r)
  at.push(0,1,0)
  for(let i=0;i<2;i++)for(let j=0;j<4;j++){const a=i*4+j,b=i*4+(j+1)%4;index.push(a,a+4,b,b,a+4,b+4)}
  for(let j=0;j<4;j++)index.push(8+j,12,8+(j+1)%4)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setIndex(index);g.computeVertexNormals()
  return g
}
