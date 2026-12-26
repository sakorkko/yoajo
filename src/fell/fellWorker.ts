import {CELL,EDGE,NEAR,PACKED,PLOUGHED,RIM,WIDE,fell,fellRoads,fellYards,spline,type Land} from './fellData.js'

// Unpacks the fell's land away from the page's thread, which would stop for it. public/fell.bin is gzipped: the heights near by and far
// away, each the step from what its neighbours to the west and north foretell, low bytes first and then the high ones, and the tree cover
// of both, each cell the step from the one to its west. public/fell-fine.bin has what posts half as far apart add to the near heights, FINE metres a step.
const FINE=.2
type Point=[x:number,z:number]
type Snow={fine:boolean,base:string,tracks:[width:number,line:Point[]][],pistes:Point[][],yards:[x:number,z:number,r:number,left:number][]}
const post=postMessage as (land:Omit<Land,'play'>,moved:Transferable[])=>void
const smoothstep=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// To the 16 bits of a half float.
const float=new Float32Array(1),bits=new Uint32Array(float.buffer)
function half(v:number){
  float[0]=v
  const b=bits[0],e=(b>>>23&255)-112
  return b>>>16&0x8000|(e<=0?0:e<<10|b>>>13&1023)
}
// Splits every step between posts in two, along rows and then down columns, which leaves the splines' surface as it is.
function halved(from:Float32Array){
  const side=2*NEAR-1,rows=new Float32Array(side*NEAR),out=new Float32Array(side*side)
  for(let j=0;j<NEAR;j++)for(let i=0;i<side;i++){
    const k=j*NEAR+(i>>1);rows[j*side+i]=i&1?(from[k]+from[k+1])/2:(from[i?k-1:k]+6*from[k]+from[i<side-1?k+1:k])/8
  }
  for(let j=0;j<side;j++)for(let i=0,k=(j>>1)*side;i<side;i++,k++)out[j*side+i]=j&1?(rows[k]+rows[k+side])/2:(rows[j?k-side:k]+6*rows[k]+rows[j<side-1?k+side:k])/8
  return out
}
async function unpack({fine,base,tracks,pistes,yards}:Snow){
  const load=async(name:string)=>{
    const file=await fetch(new URL(name,location.origin+base))
    if(!file.ok)throw Error(name+' '+file.status)
    return new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }
  const [bytes,more]=await Promise.all([load('./fell.bin'),fine?load('./fell-fine.bin'):undefined])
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
  let near=heights(NEAR,.1),cell=CELL,side=NEAR
  const wide=heights(WIDE,1),nearWoods=cover(EDGE),wideWoods=cover(WIDE)
  if(more){
    near=halved(near);cell/=2;side=2*NEAR-1
    for(let k=0;k<near.length;k++)near[k]+=(more[k]<<24>>24)*FINE
  }
  // The splines' slope at a post.
  const slopes=(from:Float32Array,n:number,cell:number,k:number,j:number)=>{
    const a=j?k-n:k,b=j<n-1?k+n:k,i=k%n,w=i?1:0,e=i<n-1?1:0
    const dx=(from[a+e]-from[a-w]+4*(from[k+e]-from[k-w])+from[b+e]-from[b-w])/(12*cell),dz=(from[b-w]-from[a-w]+4*(from[b]-from[a])+from[b+e]-from[a+e])/(12*cell)
    return [dx,dz] as const
  }
  // How bare the wind blows a place: the open walls halfway, less in their gullies, and all the way the tops that stand over what is round them.
  const coarse=new Float32Array(EDGE*EDGE),step=4*CELL/cell
  for(let j=0;j<EDGE;j++)for(let i=0;i<EDGE;i++)coarse[j*EDGE+i]=near[step*(j*side+i)]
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
  for(let k=0;k<wind.length;k++){
    const over=coarse[k]-local[k]+(coarse[k]-broad[k])*.25,open=smoothstep(over,-5,1),top=smoothstep(coarse[k]+over*12,560,760)
    wind[k]=(.5*open+.5*top*(.72+.28*smoothstep(swept[k],.44,.58)))*(1-smoothstep(nearWoods[k],2,10))
  }
  // From the posts 16 m apart to the near ones, along rows and then down columns, as `cell` in fell.ts.
  const weights=Array.from({length:step},(_,n)=>spline(n/step))
  const spread=(from:ArrayLike<number>)=>{
    const rows=new Float32Array(side*EDGE),out=new Float32Array(side*side),taps=(i:number)=>{const k=Math.min(EDGE-3,Math.max(1,Math.floor(i/step)));return [k,weights[Math.min(step-1,Math.max(0,i-k*step))]] as const}
    for(let i=0;i<side;i++){const [k,[a,b,c,d]]=taps(i);for(let j=0;j<EDGE;j++){const o=j*EDGE+k;rows[j*side+i]=from[o-1]*a+from[o]*b+from[o+1]*c+from[o+2]*d}}
    for(let j=0;j<side;j++){const [k,[a,b,c,d]]=taps(j);for(let i=0,o=k*side;i<side;i++,o++)out[j*side+i]=rows[o-side]*a+rows[o]*b+rows[o+side]*c+rows[o+2*side]*d}
    return out
  }
  const winds=spread(wind),covers=spread(nearWoods)
  // What the shaders read: the slope towards the east and the south, the wind and the woods, 0 to 1.
  const nearLook=new Uint16Array(4*side*side),wideLook=new Uint16Array(4*WIDE*WIDE)
  for(let j=0,k=0;j<side;j++)for(let i=0;i<side;i++,k++){
    const [dx,dz]=slopes(near,side,cell,k,j)
    nearLook[4*k]=half(dx);nearLook[4*k+1]=half(dz);nearLook[4*k+2]=half(winds[k]);nearLook[4*k+3]=half(covers[k]*.04)
  }
  for(let j=0,k=0;j<WIDE;j++)for(let i=0;i<WIDE;i++,k++){
    const [dx,dz]=slopes(wide,WIDE,10*CELL,k,j),woods=wideWoods[k]*.1
    wideLook[4*k]=half(dx);wideLook[4*k+1]=half(dz);wideLook[4*k+2]=half((.45+.41*smoothstep(wide[k],400,700))*(1-smoothstep(woods,.08,.4)));wideLook[4*k+3]=half(woods)
  }
  const edge=(ax:number,az:number,[a,b]:readonly number[],[c,d]:readonly number[])=>{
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
  // Clears the box round `points` and `room` metres beside them of the snow that `away` counts less than 8 m from, in a raster whose posts are `step` metres apart.
  const presses=({x:west,z:north,w,h}:typeof PACKED,step:number)=>{
    const raster=new Uint8Array(w*h).fill(255)
    return [raster,(points:readonly Point[],room:number,away:(x:number,z:number)=>number)=>{
      const [xs,zs]=[0,1].map(k=>points.map(p=>p[k])),from=(v:number,start:number)=>Math.max(0,Math.floor((v-start)/step))
      for(let j=from(Math.min(...zs)-room,north);j<Math.min(h,(Math.max(...zs)+room-north)/step);j++)for(let i=from(Math.min(...xs)-room,west);i<Math.min(w,(Math.max(...xs)+room-west)/step);i++){
        const k=j*w+i;raster[k]=Math.min(raster[k],Math.max(0,128+16*away(west+step*i,north+step*j)))
      }
    }] as const
  }
  const [roads,clear]=presses(PLOUGHED,1),[packed,press]=presses(PACKED,2)
  for(const {half,line} of fellRoads)for(let n=1;n<line.length;n++)clear([line[n-1],line[n]],half+8,(x,z)=>edge(x,z,line[n-1],line[n])-half)
  for(const yard of fellYards)clear(yard,8,(x,z)=>within(yard,x,z))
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
  post({cell,side,near,wide,wind,woods:nearWoods,nearLook,wideLook,roads,packed,contours},[packed.buffer,contours.buffer,roads.buffer,near.buffer,wide.buffer,wind.buffer,nearWoods.buffer,nearLook.buffer,wideLook.buffer])
}
onmessage=({data}:MessageEvent<Snow>)=>{unpack(data).catch(error=>setTimeout(()=>{throw error}))}
