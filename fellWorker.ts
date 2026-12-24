import {CELL,EDGE,NEAR,PACKED,PLOUGHED,RIM,WIDE,fell,fellRoads,fellYards,type Land} from './fellData.js'

// Unpacks the fell's land away from the page's thread, which would stop for it. public/fell.bin is gzipped: the heights near by and far
// away, each the step from what its neighbours to the west and north foretell, low bytes first and then the high ones, and the tree cover
// of both, each cell the step from the one to its west.
type Point=[x:number,z:number]
type Snow={base:string,tracks:[width:number,line:Point[]][],pistes:Point[][],yards:[x:number,z:number,r:number,left:number][]}
const post=postMessage as (land:Omit<Land,'play'>,moved:Transferable[])=>void
const smoothstep=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// To the 16 bits of a half float.
const float=new Float32Array(1),bits=new Uint32Array(float.buffer)
function half(v:number){
  float[0]=v
  const b=bits[0],e=(b>>>23&255)-112
  return b>>>16&0x8000|(e<=0?0:e<<10|b>>>13&1023)
}
async function unpack({base,tracks,pistes,yards}:Snow){
  const file=await fetch(new URL('./fell.bin',location.origin+base))
  if(!file.ok)throw Error('fell.bin '+file.status)
  const bytes=new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  let at=0
  function heights(n:number,unit:number){
    const steps=new Int32Array(n*n),out=new Float32Array(n*n)
    for(let k=0;k<n*n;k++){
      const step=(bytes[at+k]|bytes[at+n*n+k]<<8)<<16>>16,west=k%n?steps[k-1]:0,north=k>=n?steps[k-n]:0
      steps[k]=step+(k>=n&&k%n?west+north-steps[k-n-1]:west+north)
      out[k]=steps[k]*unit
    }
    at+=2*n*n
    return out
  }
  function cover(n:number){
    const out=new Uint8Array(n*n)
    for(let k=0;k<n*n;k++)out[k]=bytes[at+k]+(k%n?out[k-1]:0)
    at+=n*n
    return out
  }
  const near=heights(NEAR,.1),wide=heights(WIDE,.5),nearWoods=cover(EDGE),wideWoods=cover(WIDE)
  // Pallas Gate was built after the survey, which has a slope where it stands level, 58 m up.
  const turn=-38*Math.PI/180
  for(let j=1040;j<1075;j++)for(let i=795;i<835;i++){
    const dx=fell.x+(i-RIM)*CELL-7556.5,dz=fell.z+(j-RIM)*CELL-21516.7,a=dx*Math.cos(turn)-dz*Math.sin(turn),b=-dx*Math.sin(turn)-dz*Math.cos(turn)
    const k=j*NEAR+i;near[k]+=(57.9-near[k])*(1-smoothstep(Math.hypot(Math.max(0,-a,a-36),Math.max(0,b,-18-b)),5,16))
  }
  // Snow fills the small hollows of the open land, and evens out its bumps. Along its rows, then down its columns.
  for(const by of [1,NEAR]){
    const was=near.slice()
    for(let k=NEAR;k<near.length-NEAR;k++){const off=(was[k-by]+was[k+by])/2-was[k];near[k]+=off*(off>0?.5:.35)*smoothstep(was[k],70,110)}
  }
  // The splines' slope and height at a post.
  const slopes=(from:Float32Array,n:number,cell:number,k:number,j:number)=>{
    const a=j?k-n:k,b=j<n-1?k+n:k,i=k%n,w=i?1:0,e=i<n-1?1:0
    const dx=(from[a+e]-from[a-w]+4*(from[k+e]-from[k-w])+from[b+e]-from[b-w])/(12*cell),dz=(from[b-w]-from[a-w]+4*(from[b]-from[a])+from[b+e]-from[a+e])/(12*cell)
    return [dx,dz] as const
  }
  // How bare the wind blows a place: the tops and edges that stand over what is round them, above the woods.
  const coarse=new Float32Array(EDGE*EDGE)
  for(let j=0;j<EDGE;j++)for(let i=0;i<EDGE;i++)coarse[j*EDGE+i]=near[4*j*NEAR+4*i]
  const blur=(from:Float32Array,r:number)=>{
    for(const [along,over] of [[1,EDGE],[EDGE,1]]){
      const out=new Float32Array(from.length)
      for(let line=0;line<EDGE;line++){
        const p=(i:number)=>from[line*over+Math.min(EDGE-1,Math.max(0,i))*along]
        let sum=0
        for(let i=-r;i<=r;i++)sum+=p(i)
        for(let i=0;i<EDGE;i++){out[line*over+i*along]=sum/(2*r+1);sum+=p(i+r+1)-p(i-r)}
      }
      from=out
    }
    return from
  }
  const local=blur(blur(coarse,2),2),broad=blur(blur(coarse,9),9),wind=new Float32Array(EDGE*EDGE)
  // It sweeps some patches of the tops clean and leaves snow on the rest.
  const swept=blur(blur(Float32Array.from({length:EDGE*EDGE},(_,k)=>{const s=Math.sin(k*12.9898)*43758.5453;return s-Math.floor(s)}),1),1)
  for(let k=0;k<wind.length;k++)wind[k]=(.72+.28*smoothstep(swept[k],.44,.58))*smoothstep(coarse[k]+(coarse[k]-local[k])*20+(coarse[k]-broad[k])*4,110,330)*(1-smoothstep(nearWoods[k],2,8))
  const between=(from:ArrayLike<number>,u:number,v:number)=>{
    const i=Math.min(EDGE-2,Math.floor(u)),j=Math.min(EDGE-2,Math.floor(v)),s=u-i,t=v-j,k=j*EDGE+i
    return (from[k]*(1-s)+from[k+1]*s)*(1-t)+(from[k+EDGE]*(1-s)+from[k+EDGE+1]*s)*t
  }
  // What the shaders read: the slope towards the east and the south, the wind and the woods, 0 to 1.
  const nearLook=new Uint16Array(4*NEAR*NEAR),wideLook=new Uint16Array(4*WIDE*WIDE)
  for(let j=0,k=0;j<NEAR;j++)for(let i=0;i<NEAR;i++,k++){
    const [dx,dz]=slopes(near,NEAR,CELL,k,j)
    nearLook[4*k]=half(dx);nearLook[4*k+1]=half(dz);nearLook[4*k+2]=half(between(wind,i/4,j/4));nearLook[4*k+3]=half(between(nearWoods,i/4,j/4)*.04)
  }
  for(let j=0,k=0;j<WIDE;j++)for(let i=0;i<WIDE;i++,k++){
    const [dx,dz]=slopes(wide,WIDE,10*CELL,k,j),woods=wideWoods[k]*.1
    wideLook[4*k]=half(dx);wideLook[4*k+1]=half(dz);wideLook[4*k+2]=half(.86*smoothstep(wide[k],130,300)*(1-smoothstep(woods,.05,.2)));wideLook[4*k+3]=half(woods)
  }
  const {x,z,w,h}=PLOUGHED,roads=new Uint8Array(w*h),edge=(ax:number,az:number,[a,b]:readonly number[],[c,d]:readonly number[])=>{
    const t=Math.min(1,Math.max(0,((ax-a)*(c-a)+(az-b)*(d-b))/((c-a)**2+(d-b)**2)))
    return Math.sqrt((ax-a-t*(c-a))**2+(az-b-t*(d-b))**2)
  }
  const within=(outline:readonly (readonly number[])[],x:number,z:number)=>{
    let inside=false,d=Infinity
    outline.forEach((b,n)=>{
      const a=outline.at(n-1)!
      if(a[1]>z!==b[1]>z&&x<a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside
      d=Math.min(d,edge(x,z,a,b))
    })
    return inside?-d:d
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let away=8
    for(const {half,line} of fellRoads)for(let n=1;n<line.length;n++)away=Math.min(away,edge(x+i,z+j,line[n-1],line[n])-half)
    for(const yard of fellYards)away=Math.min(away,within(yard,x+i,z+j))
    roads[j*w+i]=Math.min(255,Math.max(0,128+16*away))
  }
  const packed=new Uint8Array(PACKED.w*PACKED.h).fill(255)
  // Presses down what `away` counts less than 8 m from, in the box round `points` and `room` metres beside them.
  const press=(points:readonly Point[],room:number,away:(x:number,z:number)=>number)=>{
    const [xs,zs]=[0,1].map(k=>points.map(p=>p[k])),from=(v:number,start:number)=>Math.max(0,Math.floor((v-start)/2))
    for(let j=from(Math.min(...zs)-room,PACKED.z);j<Math.min(PACKED.h,(Math.max(...zs)+room-PACKED.z)/2);j++)for(let i=from(Math.min(...xs)-room,PACKED.x);i<Math.min(PACKED.w,(Math.max(...xs)+room-PACKED.x)/2);i++){
      const k=j*PACKED.w+i;packed[k]=Math.min(packed[k],Math.max(0,128+16*away(PACKED.x+2*i,PACKED.z+2*j)))
    }
  }
  for(const [width,line] of tracks)for(let n=1;n<line.length;n++)press([line[n-1],line[n]],width/2+8,(x,z)=>edge(x,z,line[n-1],line[n])-width/2)
  for(const piste of pistes)press(piste,8,(x,z)=>within(piste,x,z))
  for(const [a,b,r] of yards)press([[a,b]],r+8,(x,z)=>Math.hypot(x-a,z-b)-r)
  // Contours on the posts 16 m apart. Each cell's side that a line crosses has a number of its own, and pieces that share one are joined.
  const lines:number[]=[],[lowest,highest]=coarse.reduce(([a,b],y)=>[Math.min(a,y),Math.max(b,y)],[999,-999])
  for(let level=Math.ceil(lowest/20)*20;level<highest;level+=20){
    const next=new Map<number,number[]>(),at=(side:number)=>{
      const k=side>>1,down=side&1,o=k+(down?EDGE:1),t=(level-coarse[k])/(coarse[o]-coarse[k])
      return [fell.x-CELL*RIM+4*CELL*(k%EDGE+(down?0:t)),fell.z-CELL*RIM+4*CELL*(Math.floor(k/EDGE)+(down?t:0))]
    }
    const join=(a:number,b:number)=>{for(const [from,to] of [[a,b],[b,a]])next.set(from,[...next.get(from)??[],to])}
    for(let j=0;j<EDGE-1;j++)for(let i=0;i<EDGE-1;i++){
      const k=j*EDGE+i,over=(n:number)=>coarse[n]>=level,cut:number[]=[]
      if(over(k)!==over(k+1))cut.push(2*k)
      if(over(k+1)!==over(k+1+EDGE))cut.push(2*k+3)
      if(over(k+EDGE)!==over(k+1+EDGE))cut.push(2*(k+EDGE))
      if(over(k)!==over(k+EDGE))cut.push(2*k+1)
      for(let n=1;n<cut.length;n+=2)join(cut[n-1],cut[n])
    }
    // The open lines first, from their ends.
    for(const start of [...[...next].filter(([,to])=>to.length===1).map(([from])=>from),...next.keys()]){
      if(!next.get(start)?.length)continue
      for(let side:number|undefined=start;side!==undefined;){
        lines.push(...at(side))
        const to:number|undefined=next.get(side)!.pop()
        if(to!==undefined)next.set(to,next.get(to)!.filter(s=>s!==side))
        side=to
      }
      lines.push(NaN,NaN)
    }
  }
  const contours=new Float32Array(lines)
  post({near,wide,wind,woods:nearWoods,nearLook,wideLook,roads,packed,contours},[packed.buffer,contours.buffer,roads.buffer,near.buffer,wide.buffer,wind.buffer,nearWoods.buffer,nearLook.buffer,wideLook.buffer])
}
onmessage=({data}:MessageEvent<Snow>)=>{unpack(data).catch(error=>setTimeout(()=>{throw error}))}
