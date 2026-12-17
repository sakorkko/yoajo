import * as T from 'three/webgpu'
import {attribute,float,mix,mx_noise_float,normalMap,positionWorld,smoothstep,texture,uv,vec3} from 'three/tsl'
import {altitude} from './elevation.js'
import {bridgeHeight} from './bridge.js'
import {lots,roads,type Profile,type Rgb} from './roads.js'
import {outer,point,type ground,ring,ringEnd,section} from './stage.js'

// Every road but the main route, as three stacked layers that follow the graded ground: a grass verge at the
// bottom, the gravel shoulder over its inner edge and the carriageway over that. Each reaches under the next,
// whose ragged edge is cut per pixel, so no joint shows. Overlapping carriageways stack by rank.
type Line={id:number,profile:Profile,level:number,coords:[number,number][]}
type Station={x:number,z:number,nx:number,nz:number,along:number}

// Join ways that continue each other, so that bends and dashes run on across their shared node.
function join(){
  const lines:Line[]=[]
  const open=roads.filter(r=>r.profile.rank<7).map(r=>({...r,coords:[...r.coords]}))
  const same=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])<.05
  while(open.length){
    const {name,profile,coords}=open.shift()!
    for(let i=0;i<open.length;i++){
      const next=open[i],c=next.coords
      if(next.name!==name||next.profile!==profile)continue
      const [a,b]=[coords[0],coords.at(-1)!]
      if(same(b,c[0]))coords.push(...c.slice(1))
      else if(same(b,c.at(-1)!))coords.push(...c.reverse().slice(1))
      else if(same(a,c.at(-1)!))coords.unshift(...c.slice(0,-1))
      else if(same(a,c[0]))coords.unshift(...c.reverse().slice(0,-1))
      else continue
      open.splice(i,1);i=-1
    }
    // The map has a few implausible jumps between nodes.
    let from=0
    for(let i=1;i<=coords.length;i++)if(i===coords.length||Math.hypot(coords[i][0]-coords[i-1][0],coords[i][1]-coords[i-1][1])>500){
      if(i-from>1)lines.push({id:lines.length,profile,level:profile.rank+lines.length/400,coords:coords.slice(from,i)})
      from=i
    }
  }
  return lines
}

// Round each bend into a curve that stays within .4 m of the node, then place a station every 2.5 m.
function stations(coords:[number,number][]){
  const path:[number,number][]=[coords[0]]
  for(let i=1;i+1<coords.length;i++){
    const [x,z]=coords[i],[a,b]=coords[i-1],[u,v]=coords[i+1],l=Math.hypot(x-a,z-b),m=Math.hypot(u-x,v-z)
    const bend=Math.sqrt(Math.max(0,(1-((x-a)*(u-x)+(z-b)*(v-z))/(l*m))/2)),d=Math.min(8,.45*l,.45*m,.8/Math.max(bend,.01))
    const p=[x+(a-x)*d/l,z+(b-z)*d/l],q=[x+(u-x)*d/m,z+(v-z)*d/m],n=Math.max(1,Math.ceil(bend*9))
    for(let k=0;k<=n;k++){
      const t=k/n,s=1-t
      path.push([s*s*p[0]+2*s*t*x+t*t*q[0],s*s*p[1]+2*s*t*z+t*t*q[1]])
    }
  }
  path.push(coords.at(-1)!)
  const spots=[path[0]]
  for(let i=1;i<path.length;i++){
    const [a,b]=path[i-1],[x,z]=path[i],n=Math.ceil(Math.hypot(x-a,z-b)/2.5)
    for(let k=1;k<=n;k++)spots.push([a+(x-a)*k/n,b+(z-b)*k/n])
  }
  let along=0
  return spots.map(([x,z],i):Station=>{
    const [a,b]=spots[Math.max(0,i-1)],[u,v]=spots[Math.min(spots.length-1,i+1)],d=Math.hypot(u-a,v-b)
    if(i)along+=Math.hypot(x-a,z-b)
    return {x,z,nx:(v-b)/d,nz:(a-u)/d,along}
  })
}

const inside=(x:number,z:number,ring:number[][])=>{
  let within=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[u,v]=ring[j]
    if(b>z!==v>z&&x<a+(z-b)*(u-a)/(v-b))within=!within
  }
  return within
}

// Road segments hashed into 8 m cells, for finding what else covers a point.
const size=8,reach=3
function index(lines:Line[]){
  type Segment={line:number,level:number,half:number,hard:number,x:number,z:number,dx:number,dz:number,d:number}
  const cells=new Map<number,Segment[]>()
  function add(line:number,level:number,half:number,hard:number,[x,z]:number[],[u,v]:number[]){
    const seg={line,level,half,hard,x,z,dx:u-x,dz:v-z,d:(u-x)**2+(v-z)**2},r=hard+reach
    for(let i=Math.floor((Math.min(x,u)-r)/size);i<=(Math.max(x,u)+r)/size;i++)for(let j=Math.floor((Math.min(z,v)-r)/size);j<=(Math.max(z,v)+r)/size;j++){
      const key=i*4096+j
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(seg)
    }
  }
  for(const {id,level,profile:{half,shoulder},coords} of lines)for(let i=1;i<coords.length;i++)add(id,level,half,half+shoulder,coords[i-1],coords[i])
  for(let s=-70;s<ringEnd;s+=3){
    const a=point(s),b=point(s+3),half=Math.min(outer(s,1),outer(s,-1))
    add(-1,9,section(s).half,half,[a.x,a.z],[b.x,b.z])
  }
  return function*(x:number,z:number,self:number){
    for(const seg of cells.get(Math.floor(x/size)*4096+Math.floor(z/size))??[]){
      if(seg.line===self)continue
      const t=Math.min(1,Math.max(0,((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d))
      yield {seg,distance:Math.hypot(x-seg.x-t*seg.dx,z-seg.z-t*seg.dz)}
    }
  }
}

const buffer=()=>({pos:[] as number[],uv:[] as number[],colors:[] as number[],lane:[] as number[],marks:[] as number[],indices:[] as number[]})
type Buffer=ReturnType<typeof buffer>
const none=[0,1,99,0]

export function sideRoads(scene:T.Scene,{maps:{asphalt:stone,'asphalt-n':relief,grass_ground:turf,'asphalt-worn':worn,gravel:loose,'gravel-packed':packed,woodchips:chips,'gravel-n':grit},cover}:Awaited<ReturnType<typeof ground>>){
  const layers={asphalt:buffer(),gravel:buffer(),chips:buffer(),verge:buffer()}
  const lines=join(),near=index(lines)
  function vertex(to:Buffer,x:number,z:number,lift:number,color:Rgb,lane:number[],marks=none){
    to.pos.push(x,altitude(x,z)+lift,z);to.uv.push(x/8,z/8);to.colors.push(...color);to.lane.push(...lane);to.marks.push(...marks)
    return to.pos.length/3-1
  }
  // Whether something higher hides the point, with `margin` to spare: the main route, the bridge, a lot or another road.
  function covered(x:number,z:number,self:number,level:number,margin:number){
    if(Math.hypot(x-ring.x,z-ring.z)<19-margin||bridgeHeight(x,z)!==undefined)return true
    if(level<.5&&lots.some(l=>inside(x,z,l.coords)))return true
    for(const {seg,distance} of near(x,z,self))if(seg.level>level&&distance<(seg.line<0||level<-.15?seg.hard:seg.half)-margin)return true
    return false
  }
  // Whether the carriageway's edge opens onto other paving, where it neither crumbles nor carries an edge line.
  function joined(x:number,z:number,self:number){
    for(const {seg,distance} of near(x,z,self))if(seg.line<0||seg.level>=2&&distance<seg.half+.6)return distance<seg.half+.6
    return lots.some(l=>inside(x,z,l.coords))
  }
  for(const line of lines){
    const {id,profile,level,coords}=line,{half,shoulder,verge,tint,edge,ragged,dashes,lines:edges,paint,walk=0,rank}=profile
    const path=stations(coords),length=path.at(-1)!.along
    // Corners: where the road meets a higher one it flares out to the other's edge.
    const mouths:{at:number,from:number,radius:number}[]=[],ends=[true,true]
    let k=0
    for(const [n,[x,z]] of coords.entries()){
      while(k+1<path.length&&Math.hypot(path[k+1].x-x,path[k+1].z-z)<=Math.hypot(path[k].x-x,path[k].z-z)+1e-6)k++
      for(const {seg,distance} of near(x,z,id)){
        if(distance>(seg.line<0?3:1))continue
        if(!n)ends[0]=false
        if(n===coords.length-1)ends[1]=false
        const {nx,nz,along}=path[k]
        if(seg.level>level&&Math.abs(nx*seg.dx+nz*seg.dz)/Math.sqrt(seg.d)>.35)
          mouths.push({at:along,from:seg.half,radius:rank<2?.8:rank<4?3.5:seg.level>5?7:5})
      }
    }
    const rows=path.map(p=>{
      let flare=0,quiet=1
      for(const {at,from,radius} of mouths){
        const e=Math.max(0,Math.abs(p.along-at)-from)
        if(e<radius)flare=Math.max(flare,radius-Math.sqrt(radius*radius-(radius-e)**2))
      }
      // A road that just ends is rounded off.
      for(const [i,free] of ends.entries()){
        const d=i?length-p.along:p.along
        if(free&&d<half)flare=Math.sqrt(half*half-(half-d)**2)-half
      }
      for(const {seg,distance} of near(p.x,p.z,id))if(seg.level>=5&&distance<seg.hard+5)quiet=0
      return {...p,w:Math.max(.05,half+flare),quiet}
    })
    const at=({x,z,nx,nz}:Station,o:number):[number,number]=>[x+o*nx,z+o*nz]
    // A strip between two stations, `cols` giving offset, lift, colour and attributes across it.
    type Column=[offset:number,lift:number,color:Rgb,lane:number[],marks?:number[]]
    function strip(to:Buffer,under:number,margin:number,cols:(row:typeof rows[0])=>Column[]){
      let last:number[]=[],hid:boolean[]=[]
      for(const [i,row] of rows.entries()){
        const c=cols(row)
        const hidden=c.map(([o])=>covered(...at(row,o),id,under,margin))
        const now=c.map(([o,lift,color,lane,marks])=>vertex(to,...at(row,o),lift,color,lane,marks))
        if(i)for(let j=1;j<c.length;j++)if(!(hidden[j]&&hidden[j-1]&&hid[j]&&hid[j-1]))to.indices.push(last[j-1],last[j],now[j-1],now[j-1],last[j],now[j])
        last=now;hid=hidden
      }
    }
    const lift=-.7+.004*level
    strip(layers[profile.surface],level,.5,row=>{
      const {w,along,quiet}=row
      return [-1,-.5,0,.5,1].map((f):Column=>{
        const open=f&&joined(...at(row,Math.sign(f)*w),id),o=edges?.[f>0?0:1]
        return [f*w,lift,tint,[f*w,w,along,open?0:ragged],[dashes?.[0]??0,dashes?.[1]??1,f&&!open&&o?o:99,profile.surface==='asphalt'?paint*quiet:rank>2?1:0]]
      })
    })
    // Causeway: a pale concrete kerb and the raised path behind it, on the left of the way, level across mouths.
    if(walk)strip(layers.asphalt,level,0,row=>{
      const {w,along}=row,up=mouths.some(m=>Math.abs(m.at-along)<m.from+4)||joined(...at(row,w+1),id)?.004:.15
      const kerb:Rgb=[2.1,2,1.85],pale:Rgb=[1.45,1.4,1.3],solid=[0,9,along,0]
      return [[w-.01,lift,kerb,solid],[w,lift+up,kerb,solid],[w+.18,lift+up,kerb,solid],[w+.2,lift+up,pale,solid],[w+.2+walk,lift+up,pale,solid],[w+.22+walk,lift-.05,pale,solid]]
    })
    if(!verge)continue
    for(const side of [-1,1]){
      const rim=(w:number)=>w+(side>0&&walk?.2+walk:0)
      strip(layers.gravel,-.1,.6,row=>[-.5,shoulder+.25].map((o):Column=>
        [side*(rim(row.w)+o),-.715,edge,[rim(row.w)+o,rim(row.w)+shoulder+.25,row.along,.3],none]))
      strip(layers.verge,-.2,.6,row=>[-.4,shoulder+.35,shoulder+.3+verge*.55,shoulder+.3+verge].map((o,j):Column=>
        [side*(rim(row.w)+o),[-.73,-.73,-.75,-.83][j],[1,1,1],[[0,0,.4,1][j],0,row.along,0],none]))
    }
  }
  // Lots: the polygon cut into 3 m cells, with each vertex's distance to the lot's edge.
  for(const {coords,profile} of lots){
    const xs=coords.map(c=>c[0]),zs=coords.map(c=>c[1]),to=layers[profile.surface]
    const depth=(x:number,z:number)=>Math.min(...coords.map(([a,b],i)=>{
      const [u,v]=coords[(i+1)%coords.length],d=(u-a)**2+(v-b)**2,t=d&&Math.min(1,Math.max(0,((x-a)*(u-a)+(z-b)*(v-b))/d))
      return Math.hypot(x-a-t*(u-a),z-b-t*(v-b))
    }))
    for(let x=Math.min(...xs);x<Math.max(...xs);x+=3)for(let z=Math.min(...zs);z<Math.max(...zs);z+=3){
      let cell=coords as number[][]
      for(const [axis,limit,sign] of [[0,x,1],[0,x+3,-1],[1,z,1],[1,z+3,-1]]){
        const cut:number[][]=[]
        cell.forEach((a,i)=>{
          const b=cell[(i+1)%cell.length],p=(a[axis]-limit)*sign,q=(b[axis]-limit)*sign
          if(p>=0)cut.push(a)
          if(p*q<0)cut.push([a[0]+(b[0]-a[0])*p/(p-q),a[1]+(b[1]-a[1])*p/(p-q)])
        })
        cell=cut
      }
      if(cell.length<3)continue
      const ids=cell.map(([a,b])=>vertex(to,a,b,-.698,profile.tint,[0,depth(a,b),a,profile.ragged]))
      for(const t of T.ShapeUtils.triangulateShape(cell.map(([a,b])=>new T.Vector2(a,b)),[]))to.indices.push(...t.map(i=>ids[i]))
    }
  }

  const lane=attribute<'vec4'>('lane','vec4'),marks=attribute<'vec4'>('marks','vec4'),world=positionWorld.xz,tint=attribute<'vec3'>('color','vec3')
  const across=lane.x.abs(),margin=lane.y.sub(across),rag=lane.w
  const noise=mx_noise_float(world.mul(1.9)),fine=mx_noise_float(world.mul(7)),broad=mx_noise_float(world.mul(.11))
  // Distance from the wheel tracks, .78 m to each side of a lane's centre, or of the road's where it has one lane.
  const track=smoothstep(.12,.5,across.sub(lane.y.greaterThan(2.9).select(lane.y.mul(.5),0)).abs().sub(.78).abs()).oneMinus()
  const frayed=margin.sub(noise.mul(.6).add(fine.mul(.4)).add(.7).mul(rag))
  const material=(color:T.Node<'vec3'>,roughness:T.Node<'float'>,relief?:T.Texture,repeat=1,depth=.5)=>{
    const m=new T.MeshStandardNodeMaterial({side:T.DoubleSide,alphaTest:.5,alphaToCoverage:true})
    m.colorNode=color;m.roughnessNode=roughness;m.opacityNode=frayed.mul(30).add(.5).clamp()
    if(relief)m.normalNode=normalMap(texture(relief,uv().mul(repeat)),float(depth))
    return m
  }
  // Tints are relative to the main street's asphalt, so each texture is first scaled to its brightness.
  const grain=texture(worn,uv().mul(2)).rgb.div(vec3(.24,.222,.211)).mul(.1)
  const cracks=smoothstep(.012,.05,texture(stone,uv()).g)
  const dust=smoothstep(0,.16,margin.sub(noise.mul(.12)).sub(rag.mul(1.6))).oneMinus().mul(smoothstep(0,.02,rag)).mul(.7)
  const surface=grain.mul(tint).mul(broad.mul(.16).add(noise.mul(.07)).add(track.mul(.1)).add(1)).mul(mix(.5,1,cracks))
  const band=(d:T.Node<'float'>,width:number)=>{const f=d.fwidth().max(.004);return smoothstep(f.negate(),f,d.sub(width)).oneMinus().mul(float(width).div(f).clamp(0,1))}
  const dash=band(lane.x.abs(),.05).mul(lane.z.div(marks.y).fract().mul(marks.y).lessThan(marks.x).select(1,0)).mul(marks.w)
  const line=band(across.sub(marks.z).abs(),.05).mul(rag.greaterThan(0).select(1,0)).mul(marks.w)
  const wear=smoothstep(-.75,.25,noise.add(fine.mul(.7)))
  const asphalt=material(mix(mix(surface,vec3(.2,.17,.125),dust),vec3(.6,.585,.53),dash.max(line).mul(wear).clamp()),track.mul(-.08).add(.68),relief,1,.4)
  const stones=texture(loose,uv().mul(4.3)).rgb.div(vec3(.402,.381,.328)).mul(.1),bed=texture(packed,uv().mul(3.1)).rgb.div(vec3(.423,.366,.305)).mul(.118)
  const crown=smoothstep(.1,.5,across.add(noise.mul(.3))).oneMinus().mul(marks.w).mul(.45)
  const lanes=mix(stones,bed,track.mul(marks.w).mul(.8).add(noise.mul(.25)).clamp()).mul(tint).mul(broad.mul(.15).add(1))
  const gravel=material(mix(lanes,vec3(.085,.085,.035),crown),float(.95),grit,4.3,.8)
  const wood=material(texture(chips,uv().mul(5)).rgb.mul(2.6).mul(tint),float(1))
  const grass=texture(turf,uv().mul(1.35)).rgb.mul(broad.mul(.2).add(noise.mul(.12)).add(.86)).mul(vec3(.8,.95,.75))
  const verges=new T.MeshStandardNodeMaterial({roughness:1,side:T.DoubleSide})
  verges.colorNode=mix(grass,cover,smoothstep(.45,.98,lane.x.add(noise.mul(.18))))
  const materials={asphalt,gravel,chips:wood,verge:verges}
  for(const [key,b] of Object.entries(layers)){
    const geo=new T.BufferGeometry()
    for(const [name,data,n] of [['position',b.pos,3],['uv',b.uv,2],['color',b.colors,3],['lane',b.lane,4],['marks',b.marks,4]] as const)geo.setAttribute(name,new T.Float32BufferAttribute(data,n))
    geo.setIndex(b.indices);geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,materials[key as keyof typeof materials])
    mesh.receiveShadow=true;scene.add(mesh)
  }
  return Object.values(materials)
}
