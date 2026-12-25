import * as T from 'three/webgpu'
import {attribute,mix,vec3} from 'three/tsl'
import {burning} from '../weather/daytime.js'
import {altitude} from '../map/elevation.js'
import {drop} from '../map/levels.js'
import {frost} from '../weather/season.js'

// Veljekset Vaara Oy's sawmill and Vaaran Palkki's log plant, Viiantie 70b/72, at the east end of the map.
// Halls are the OpenStreetMap outlines; their heights, roofs and the yard's layout are read off the NLS
// orthophoto's shadows and patterns. The layout is plain data here: surfaces.ts stamps `sawmillSolids`,
// roads.ts paves the yards, and townProps.ts calls `addSawmill` to build one merged mesh per area.
type P=[number,number]
type Kind='saw'|'kiln'|'mill'|'plant'|'tent'|'boiler'|'office'|'shed'
const halls:[Kind,P[]][]=[
  ['plant',[[2140.8,170.6],[2170,162.7],[2235,400.2],[2205.4,408.7],[2163.2,252.8],[2151.6,256.3],[2145.8,232.5],[2156.6,229.1]]],
  ['office',[[2073.3,-450.1],[2088.5,-445.8],[2085.9,-436.4],[2070.7,-440.7]]],
  ['office',[[2073.7,-473.2],[2095.5,-466.3],[2092.8,-457.7],[2071,-464.5]]],
  ['shed',[[2152.6,-471.3],[2184.9,-473.2],[2184.7,-476.7],[2198.4,-477.5],[2199.8,-451.5],[2163.4,-449.4],[2163.1,-453.9],[2153.7,-453.4]]],
  ['shed',[[2225.2,-396.3],[2229.3,-355.2],[2212.6,-353.5],[2208.6,-394.7]]],
  ['shed',[[2108.8,-366.4],[2173.8,-345.6],[2169.4,-332],[2104.5,-352.9]]],
  ['tent',[[2289.3,-292.5],[2336.8,-276.4],[2328.7,-252.6],[2281.2,-268.7]]],
  ['kiln',[[2149,-172.9],[2217.1,-152.4],[2213.5,-140.5],[2145.4,-160.9]]],
  ['tent',[[2312.9,-197.5],[2302,-163.3],[2328.9,-154.7],[2339.9,-188.8]]],
  ['kiln',[[2171.7,-231.7],[2156.1,-185.6],[2177.8,-178.3],[2193.4,-224.3]]],
  ['kiln',[[2204.2,-221.1],[2190.6,-175.5],[2200.7,-172.5],[2214.4,-218.1]]],
  ['kiln',[[2228.1,-212.5],[2212.5,-167.2],[2230,-161.2],[2245.6,-206.5]]],
  ['shed',[[2279.6,-253.8],[2272.8,-234.4],[2290.8,-228.2],[2297.5,-247.6]]],
  ['shed',[[2157,-399.1],[2111.6,-395.3],[2112.7,-383.2],[2158,-387]]],
  ['shed',[[2146.9,-431.4],[2148,-413.1],[2132.9,-412.2],[2131.8,-430.4]]],
  ['kiln',[[2239.2,-315.4],[2280.1,-301.2],[2276.2,-289.7],[2235.2,-303.9]]],
  ['kiln',[[2230.8,-292],[2259.9,-282.2],[2255.5,-269],[2226.4,-278.7]]],
  ['shed',[[2186.5,-280],[2200.9,-275.9],[2196.4,-260],[2182,-264.1]]],
  // The planing mill.
  ['mill',[[2265.7,-213],[2237.5,-126.5],[2272.1,-115.2],[2298,-194.7],[2289.9,-197.3],[2292.2,-204.3]]],
  ['shed',[[2215.6,-284.1],[2212.3,-285.2],[2210.2,-278.9],[2204.5,-280.8],[2206.4,-286.7],[2202.5,-288],[2211.3,-314.5],[2224.2,-310.2]]],
  ['shed',[[2200.6,-238.1],[2204.6,-249.9],[2235.6,-239.3],[2231.6,-227.5]]],
  ['shed',[[2319.5,-213.6],[2310.6,-216.6],[2318.8,-240.9],[2327.7,-237.9]]],
  ['shed',[[2197,-331.4],[2200.3,-340.7],[2218.9,-334],[2215.6,-324.7]]],
  ['shed',[[2200.7,-414.9],[2207,-415.6],[2208.6,-401.6],[2202.3,-400.8]]],
  ['shed',[[2183.1,-426],[2182.4,-436.9],[2196.4,-437.7],[2197,-426.8]]],
  ['shed',[[2215.5,-453.6],[2226.5,-454.1],[2227.2,-439.3],[2216.3,-438.7]]],
  ['boiler',[[2174.6,-417.8],[2191.1,-419],[2195.3,-378.3],[2193.7,-378.1],[2194.4,-371.7],[2179,-370.1],[2178.2,-376.4],[2169.9,-375.6],[2167.3,-405.7],[2162.8,-405.1],[2161.9,-414],[2154.7,-413.5],[2154.1,-422.4],[2168.4,-423.5],[2168.3,-426.7],[2173.7,-427.1]]],
  ['boiler',[[2168.3,-351.2],[2167.5,-362.9],[2177.7,-363.6],[2177.8,-361.4],[2190.3,-362.3],[2191.5,-346.2],[2183.6,-345.7],[2184.3,-336.3],[2177.9,-335.8],[2176.8,-351.8]]],
  // The sawing hall, with the sorting line in its long northern arm.
  ['saw',[[2103,-296.3],[2105.9,-317.2],[2147.1,-308.3],[2150.5,-321.4],[2159.6,-320.6],[2159.5,-318.5],[2165.5,-316.5],[2163.1,-301.8],[2155.4,-278.7],[2174.8,-272.8],[2171.5,-261.7],[2146.7,-269.8],[2124.6,-199.6],[2122.8,-200.4],[2120.8,-194.9],[2112.8,-197.5],[2129.3,-253.5],[2125.7,-254.4],[2132.9,-276.8],[2136.3,-275.6],[2140.5,-288.6]]],
  ['saw',[[2078.3,-298.9],[2080,-308.2],[2090.4,-306.3],[2088.7,-297]]],
  // Log infeed and debarking.
  ['saw',[[2014,-306.8],[2017.3,-316.6],[2043.6,-307.7],[2037.6,-289.7],[2030.4,-292.1],[2033.2,-300.4]]],
  ['mill',[[2291.7,318.8],[2330.4,308.2],[2351.8,386.8],[2313.1,397.4]]],
  ['shed',[[2236.3,263.8],[2255.6,258.4],[2262.2,282.6],[2243,287.9]]],
  ['shed',[[2257.3,296.6],[2273.3,291.9],[2281,318.3],[2265,323]]],
  ['shed',[[2260.5,167.3],[2266.8,164.4],[2268.3,167.7],[2262,170.6]]],
  ['mill',[[2147.6,-120.7],[2156,-145.6],[2204.1,-129.5],[2195.8,-104.6]]],
  ['shed',[[2115.9,-494.8],[2135.7,-495.9],[2136.5,-482.3],[2116.7,-481.2]]],
  ['shed',[[2222.7,-429.7],[2228.8,-430.5],[2229.4,-426.2],[2223.3,-425.3]]],
  // The log sorting line's control cabin.
  ['office',[[2031.5,-100.7],[2034.4,-109.2],[2041.6,-106.7],[2038.7,-98.2]]],
  ['shed',[[2082.6,-487.7],[2085.1,-491.2],[2087.6,-489.4],[2085.2,-485.9]]],
  ['shed',[[2236.3,301.9],[2247.7,299.2],[2250.7,311.7],[2239.2,314.4]]],
  ['mill',[[2263.6,217.4],[2302,206.5],[2324.1,284.9],[2285.7,295.8]]],
  ['shed',[[2219.5,225.7],[2228.5,222.9],[2232.3,235.2],[2223.3,238]]],
  ['shed',[[2270.2,183.2],[2277.8,181.4],[2279,186.7],[2271.5,188.4]]],
  ['shed',[[2279.8,175.4],[2294.1,171.6],[2295.8,178.2],[2281.5,182]]],
  ['shed',[[2261.3,58.8],[2262.8,54.2],[2271.1,56.9],[2269.6,61.5]]],
  // The painting line, in the newest hall on what was the packages' asphalt.
  ['mill',[[2207.9,4.5],[2239.7,-91.7],[2292.7,-74.1],[2261,22.1]]],
  ['shed',[[2357.4,-248.1],[2357.6,-252.1],[2362.8,-251.8],[2362.6,-247.8]]],
  ['shed',[[2216.6,-257.9],[2221,-269.9],[2232.9,-265.6],[2231,-260.4],[2227.2,-261.8],[2224.7,-254.9]]],
  ['shed',[[2102.8,-408.7],[2109.9,-435],[2115.9,-433.4],[2108.8,-407.1]]],
  ['shed',[[2240.2,-423.8],[2245.8,-424.5],[2246.3,-420.3],[2240.7,-419.7]]],
  ['shed',[[2152,-496.1],[2171.6,-497.3],[2172.5,-484.1],[2152.8,-482.9]]],
  ['shed',[[2240.1,-432],[2240,-438.1],[2247.5,-438.3],[2247.6,-432.1]]],
  ['shed',[[2215.2,-480],[2226.2,-480.9],[2227.9,-461.2],[2216.9,-460.3]]],
  ['shed',[[2082.6,-387.5],[2086.5,-399.4],[2094.7,-396.8],[2090.8,-384.8]]],
]
// Eave height, roof pitch, wall and roof colour.
const looks:Record<Kind,[number,number,number,number]>={
  saw:[9,.12,0xc4c8c6,0x59626a],kiln:[7.5,.08,0xa9b0b4,0x8d959a],mill:[8.5,.1,0xb9bfc0,0x6b7379],plant:[9,.1,0x4b5359,0x8a9196],
  tent:[4.5,.5,0xe3e6e4,0xe8ebea],boiler:[8,.06,0xb3ab9e,0x4d5459],office:[3.3,.4,0xd9cfb5,0x3e4246],shed:[5,.18,0xc4c3bb,0x5d656b],
}

// Everything below is generated once from a fixed seed, so the meshes and the collision raster agree.
let seed=70
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const rect=(x:number,z:number,ux:number,uz:number,length:number,width:number)=>
  [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]):P=>[x+(ux*length*a-uz*width*b)/2,z+(uz*length*a+ux*width*b)/2])
type Item={x:number,z:number,ux:number,uz:number,length:number}
// Rows of things between two lines: row i runs from a+i·da to b+i·db.
function rows(a:P,b:P,da:P,db:P,n:number,lay:(from:P,to:P)=>void){
  for(let i=0;i<n;i++)lay([a[0]+da[0]*i,a[1]+da[1]*i],[b[0]+db[0]*i,b[1]+db[1]*i])
}
// Log piles: logs lie across the row, so a pile is a row's length long and a log's length (4.8 m) wide.
const piles:(Item&{height:number})[]=[]
const pile=([ax,az]:P,[bx,bz]:P)=>{
  const trim=random()*5,length=Math.hypot(bx-ax,bz-az)-trim,ux=(bx-ax)/(length+trim),uz=(bz-az)/(length+trim)
  piles.push({x:(ax+bx)/2+ux*trim/2,z:(az+bz)/2+uz*trim/2,ux,uz,length,height:3+random()*1.4})
}
rows([2014,-262],[2060,-253],[-.3,6.4],[-.7,6.4],16,pile)
rows([2086,-236],[2108,-232],[-1.8,6.2],[-.3,6.2],14,pile)
rows([2018,-84],[2062,-75],[0,7],[0,7],4,pile)
rows([2027,12],[2066,18],[.6,5.5],[.6,5.5],6,pile)
rows([2044,92],[2088,98],[0,4.8],[0,4.8],11,pile)
rows([2070,190],[2112,196],[.1,4.8],[.1,4.8],20,pile)
// Sawn timber in strapped packages, 2.4 × 5.4 m stacks of 1–3: fresh yellow beside the sawing hall, wrapped white further out.
const stacks:(Item&{layers:number,color:number})[]=[]
const line=(color:number,across:boolean,pitch:number)=>([ax,az]:P,[bx,bz]:P)=>{
  const d=Math.hypot(bx-ax,bz-az),ux=(bx-ax)/d,uz=(bz-az)/d
  for(let s=0;s<d;s+=pitch)if(random()>.2)stacks.push({x:ax+ux*s,z:az+uz*s,ux:across?-uz:ux,uz:across?ux:uz,length:5.4,layers:1+Math.floor(random()*3),color:color+(random()<.3?0x0a0a0a:0)})
}
const fresh=0xd2b072,wrapped=0xe4e7e3
line(fresh,true,3.2)([2100,-150],[2086,-72])
line(fresh,true,3.2)([2146,-245],[2140,-190])
line(fresh,true,3.2)([2128,-185],[2112,-90])
rows([2092,-46],[2165,-34],[0,20],[0,20],7,line(wrapped,false,6.2))
rows([2180,50],[2220,62],[0,22],[-5,20],2,line(wrapped,false,6.2))
rows([2140,100],[2185,112],[0,16],[0,16],3,line(wrapped,false,6.2))
// The log sorting line runs down the log yard from the infeed to its cabin, with log bunks on either side.
const sorter:[P,P]=[[2081,-250],[2041,-112]]
// Chain-link fence along Viiantie, with gates at the main entrance and at Viiantie 72's northern drive.
export const sawmillFences:P[][]=[
  [[1996,-333.8],[1997.9,-306.7],[2004.1,-291.9],[2008.4,-272.1],[2008.4,-251.9],[1994.4,-155.4],[1993.2,-135.6],[1995.1,-105.3],[2000.9,-69.6],[2014.2,-6.6],[2051.7,155]],
  [[2054.2,168],[2058.6,191.4],[2063.7,233.2],[2065.9,265.3],[2066.1,297.8],[2064.7,326.7],[2061.2,358.2],[2054.1,398]],
]
const gates:[P,P][]=[[[1996,-344.6],[1996,-333.8]],[[2051.7,155],[2054.2,168]]]
const poles:P[]=[
  [2100,-425],[2150,-440],[2205,-460],[2120,-375],[2200,-365],[2240,-335],[2290,-320],[2185,-300],[2255,-255],[2300,-215],[2150,-190],[2230,-150],[2265,-105],
  [2020,-330],[2070,-270],[2105,-40],[2172,-20],[2178,35],[2110,85],[2200,110],[2115,180],[2120,250],[2125,330],[2130,410],[2200,440],[2250,200],[2240,345],
]

const segments=(points:P[])=>points.slice(1).map((b,i)=>[points[i],b] as const)
const sorterLength=Math.hypot(sorter[1][0]-sorter[0][0],sorter[1][1]-sorter[0][1])
/** Outlines to collide with and their heights: halls to their eaves. */
export const sawmillSolids:[outline:P[],height:number][]=[
  ...halls.map(([kind,poly]):[P[],number]=>[poly,looks[kind][0]]),
  ...piles.map(({x,z,ux,uz,length,height}):[P[],number]=>[rect(x,z,ux,uz,length,4.8),height]),
  ...stacks.map(({x,z,ux,uz,length,layers}):[P[],number]=>[rect(x,z,ux,uz,length,2.4),1.15*layers]),
  ...gates.flat().map(([x,z]):[P[],number]=>[rect(x,z,1,0,.4,.4),2.4]),
  ...poles.map(([x,z]):[P[],number]=>[rect(x,z,1,0,.5,.5),12]),
  [rect((sorter[0][0]+sorter[1][0])/2,(sorter[0][1]+sorter[1][1])/2,(sorter[1][0]-sorter[0][0])/sorterLength,(sorter[1][1]-sorter[0][1])/sorterLength,sorterLength,2.6),1.6],
  // The silo, the bark heap and the infeed conveyor's low end.
  [rect(2180,-326,1,0,8,8),19],[rect(2112,-262,1,0,15,15),6],[rect(2050,-300.5,1,0,18,2.4),3],
]

type V=[number,number,number]
const sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const along=(o:V,u:V,s:number):V=>[o[0]+u[0]*s,o[1]+u[1]*s,o[2]+u[2]*s]
const unit=(a:V):V=>along([0,0,0],a,1/Math.hypot(...a))
const ground=(x:number,z:number)=>altitude(x,z)-drop.land

export function addSawmill(scene:T.Scene,lamps:T.Vector3[]){
  // Bands across a picture that repeats every 2.4 m sideways, from their upper edge to the lower. They are drawn a little past both, for the mipmaps.
  const canvas=Object.assign(document.createElement('canvas'),{width:256,height:1024}),c=canvas.getContext('2d')!
  const bands={logs:[8,504],ends:[528,640],sides:[656,768],wrap:[784,848],sheet:[864,952],plain:[968,1016]} as const
  type Band=keyof typeof bands
  const fill=(style:string,x:number,y:number,w:number,h:number)=>{c.fillStyle=style;c.fillRect(x,y,w,h)}
  const back=(band:Band,style:string)=>fill(style,0,bands[band][0]-8,256,bands[band][1]-bands[band][0]+16)
  back('logs','#2b2119')
  for(let y=16;y<512;y+=32)for(let x=16;x<256;x+=32){
    const r=11+random()*3,cx=x+random()*4-2,cy=y+random()*4-2
    c.fillStyle='#6b5238';c.beginPath();c.arc(cx,cy,r,0,7);c.fill()
    c.fillStyle='#dcc196';c.beginPath();c.arc(cx,cy,r-2.2,0,7);c.fill()
    c.strokeStyle='#bf9c69';c.beginPath();c.arc(cx,cy,r*.5,0,7);c.stroke()
  }
  // Boards 5 by 15 cm from their ends and from the side, where two straps hold a package.
  const tone=(low:number)=>{const v=Math.round(255*(low+random()*(1-low)));return `rgb(${v},${v},${v})`}
  back('ends','#6a6052');back('sides','#6a6052');back('wrap','#fff')
  for(let y=bands.ends[0];y<bands.ends[1];y+=5.6)for(let x=0;x<256;x+=16)fill(tone(.78),x+.6,y,14.8,4.6)
  for(let y=bands.sides[0];y<bands.sides[1];y+=5.6)fill(tone(.8),0,y,256,4.7)
  for(const band of ['sides','wrap'] as const)fill('#3c3f42',124,bands[band][0]-8,3,bands[band][1]-bands[band][0]+16)
  // Profiled sheet, a rib every 20 cm.
  back('sheet','#dedede')
  for(let i=0;i<12;i++){const x=i*256/12;fill('#a6a6a6',x+9,856,2.5,104);fill('#fff',x+11.5,856,8.5,104)}
  fill('#8f8f8f',0,856,1.5,104)
  back('plain','#fff')
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.anisotropy=8
  /** The place in the picture `u` metres along a band and `v` of the way up it. */
  const on=(band:Band,u:number,v=.5)=>[u/2.4,1-(bands[band][1]+(bands[band][0]-bands[band][1])*v)/1024]
  // By day the lamps are off, and the windows only dark glass.
  const glowing=new T.MeshBasicNodeMaterial()
  glowing.colorNode=mix(vec3(.05,.07,.08),attribute<'vec3'>('color','vec3'),burning())
  const materials=[new T.MeshStandardMaterial({map,vertexColors:true,roughness:.82,metalness:.08}),glowing]
  frost(materials[0])
  const plain=on('plain',0)
  // One buffer per material and 250 m band, so frustum and shadow passes can cull the far end of the site.
  const buffers=new Map<string,{p:number[],c:number[],uv:number[]}>()
  const color=new T.Color()
  // A planar polygon facing `out`, fan-triangulated. `uvs` default to the plain texel.
  function face(vs:V[],hex:number,out:V,lit=0,uvs?:number[][]){
    const n=cross(sub(vs[1],vs[0]),sub(vs[2],vs[0]))
    if(dot(n,out)<0){vs=[...vs].reverse();uvs=uvs&&[...uvs].reverse()}
    const key=lit+':'+Math.floor(vs[0][2]/250)
    if(!buffers.has(key))buffers.set(key,{p:[],c:[],uv:[]})
    const b=buffers.get(key)!
    color.setHex(hex)
    for(let i=1;i<vs.length-1;i++)for(const j of [0,i,i+1]){
      b.p.push(...vs[j]);b.c.push(color.r,color.g,color.b);b.uv.push(...(uvs?.[j]??plain))
    }
  }
  // A box centred on `o`, `length` along `u` (which may slope), `height` up from it and `width` across.
  function cuboid(o:V,u:V,length:number,height:number,width:number,hex:number,lit=0){
    const w=unit(cross(u,[0,1,0])),v=cross(w,u)
    // Corner index bits: 4 along u, 2 along v, 1 along w.
    const k=[-1,1].flatMap(a=>[-1,1].flatMap(b=>[-1,1].map(d=>along(along(along(o,u,a*length/2),v,b*height/2),w,d*width/2))))
    for(const [ids,axis,s] of [[[0,1,3,2],u,-1],[[4,5,7,6],u,1],[[0,1,5,4],v,-1],[[2,3,7,6],v,1],[[0,2,6,4],w,-1],[[1,3,7,5],w,1]] as const)
      face(ids.map(i=>k[i]),hex,along([0,0,0],axis,s),lit)
  }
  const post=(x:number,z:number,height:number,size:number,hex:number,y=ground(x,z))=>cuboid([x,y+height/2,z],[1,0,0],size,height,size,hex)
  function span(a:V,b:V,height:number,width:number,hex:number){
    const d=sub(b,a),length=Math.hypot(...d)
    cuboid(along(a,d,.5),unit(d),length,height,width,hex)
  }
  function cylinder(x:number,z:number,y:number,r0:number,r1:number,height:number,hex:number){
    const ring=(r:number,h:number)=>Array.from({length:13},(_,i):V=>[x+r*Math.cos(i*Math.PI/6),y+h,z+r*Math.sin(i*Math.PI/6)])
    const lo=ring(r0,0),hi=ring(r1,height)
    for(let i=0;i<12;i++)face([lo[i],lo[i+1],hi[i+1],hi[i]],hex,[Math.cos((i+.5)*Math.PI/6),0,Math.sin((i+.5)*Math.PI/6)])
    if(r1)face(hi.slice(0,12),hex,[0,1,0])
  }
  function lamp(x:number,y:number,z:number,facing:V){
    cuboid([x,y,z],facing,.5,.22,.9,0x3a4045)
    cuboid([x+facing[0]*.05,y-.12,z+facing[2]*.05],facing,.42,.02,.8,0xfff1d6,1)
    lamps.push(new T.Vector3(x,y-.4,z))
  }

  for(const [kind,raw] of halls){
    const [height,pitch,wall,roof]=looks[kind]
    const n=raw.length,cx=raw.reduce((s,p)=>s+p[0],0)/n,cz=raw.reduce((s,p)=>s+p[1],0)/n
    const base=Math.min(...raw.map(([x,z])=>ground(x,z)))+.1
    const turn=Math.sign(raw.reduce((s,[x,z],i)=>s+x*raw[(i+1)%n][1]-raw[(i+1)%n][0]*z,0))
    const edges=raw.map((a,i)=>{const b=raw[(i+1)%n],w=Math.hypot(b[0]-a[0],b[1]-a[1]);return {a,b,w,dx:(b[0]-a[0])/w,dz:(b[1]-a[1])/w}})
    const main=edges.reduce((a,b)=>a.w>b.w?a:b)
    // A gable roof with its ridge along the longest wall.
    const side=([x,z]:P)=>(x-cx)*main.dz-(z-cz)*main.dx,offsets=raw.map(side)
    const ridge=(Math.min(...offsets)+Math.max(...offsets))/2,half=(Math.max(...offsets)-Math.min(...offsets))/2
    const top=(p:P)=>base+height+(half-Math.abs(side(p)-ridge))*pitch
    let lit=Math.floor(cx*31+cz*17),ladders=height>6?1:0
    const skin=kind==='tent'?'plain':'sheet',big=height>=8&&kind!=='kiln'
    for(const {a,b,w,dx,dz} of edges){
      const out:V=[dz*turn,0,-dx*turn],at=(u:number):P=>[a[0]+dx*u,a[1]+dz*u]
      const split=(ridge-side(a))/(side(b)-side(a))
      const cuts=split>0&&split<1?[0,w*split,w]:[0,w]
      for(let i=1;i<cuts.length;i++){
        const [p,q]=[at(cuts[i-1]),at(cuts[i])]
        face([[p[0],base-2,p[1]],[q[0],base-2,q[1]],[q[0],top(q),q[1]],[p[0],top(p),p[1]]],wall,out,0,[cuts[i-1],cuts[i],cuts[i],cuts[i-1]].map(u=>on(skin,u)))
        // The roof's edge stands out over the wall.
        const edge=([x,z]:P,s:number):V=>[x+out[0]*.2+dx*s,top([x,z])-.12,z+out[2]*.2+dz*s]
        span(edge(p,i===1?-.4:0),edge(q,i===cuts.length-1?.4:0),.34,.5,roof)
      }
      const panel=(u0:number,u1:number,y0:number,y1:number,hex:number,glow=0,depth=.05)=>
        face([[...at(u0),y0],[...at(u1),y0],[...at(u1),y1],[...at(u0),y1]].map(([x,z,y]):V=>[x+out[0]*depth,base+y,z+out[2]*depth]),hex,out,glow)
      // A box on the wall, standing `d` out from it.
      const box=(u0:number,u1:number,y0:number,y1:number,hex:number,d=.12)=>{
        const [x,z]=at((u0+u1)/2)
        cuboid([x+out[0]*d/2,base+(y0+y1)/2,z+out[2]*d/2],[dx,0,dz],u1-u0,y1-y0,d,hex)
      }
      const frame=(u0:number,u1:number,y0:number,y1:number,hex:number,t=.1)=>{
        for(const [a,b] of [[u0-t,u0],[u1,u1+t]])box(a,b,y0,y1,hex)
        box(u0-t,u1+t,y1,y1+t,hex)
      }
      const window=(u0:number,u1:number,y0:number,y1:number,on:boolean)=>{
        panel(u0,u1,y0,y1,on?0xffd49a:0x33424a,on?1:0)
        frame(u0,u1,y0,y1,0xdfe2e0);box(u0-.15,u1+.15,y0-.1,y0,0xdfe2e0,.18);box((u0+u1)/2-.04,(u0+u1)/2+.04,y0,y1,0xdfe2e0,.09)
      }
      // A folding door with its joints, and a door for people under a hood.
      const gate=(u0:number,u1:number,y1:number)=>{
        panel(u0,u1,.05,y1,0x7b8287,0,.06)
        for(let y=.75;y<y1;y+=.7)box(u0,u1,y,y+.04,0x565d62,.08)
        frame(u0,u1,.05,y1,0x3f474d,.18);box(u0-.3,u1+.3,y1+.3,y1+.4,roof,.9)
        for(const u of [u0-.45,u1+.45])box(u-.1,u+.1,0,1.1,0xd0a73c,.5)
      }
      const door=(u:number)=>{panel(u,u+1,.05,2.15,0x4b5a62,0,.06);frame(u,u+1,.05,2.15,0xdfe2e0);box(u-.3,u+1.3,2.45,2.53,roof,.9);box(u-.2,u+1.2,0,.12,0x8a8a84,1)}
      const louvre=(u:number,y:number)=>{panel(u,u+1.4,y,y+.9,0x23282b,0,.03);frame(u,u+1.4,y,y+.9,0x9aa1a5,.08);for(let k=0;k<5;k++)box(u,u+1.4,y+k*.18,y+k*.18+.1,0x9aa1a5,.08)}
      box(0,w,-.5,.6,0x8a8a84,.06)
      // Gutters and downpipes along the eaves, which run with the ridge.
      const eave=Math.abs(dx*main.dx+dz*main.dz)>.95&&w>5
      const spots:number[]=[],pipes:number[]=[]
      if(w>25&&kind!=='tent'&&kind!=='office')for(let u=w/(w>60?3:2);u<w-1;u+=w/(w>60?3:2))spots.push(u)
      if(eave&&kind!=='tent')for(let u=.5;u<w;u+=w>30?(w-1)/Math.round(w/22):w-1)pipes.push(spots.some(s=>Math.abs(s-u)<1)?u+1.5:u)
      if(pipes.length){
        const y=top(a)-base,[x,z]=at(w/2)
        cuboid([x+out[0]*.52,base+y-.12,z+out[2]*.52],[dx,0,dz],w+.6,.16,.16,0xc9cdcc)
        for(const u of pipes)box(u-.06,u+.06,.15,y-.3,0xc9cdcc,.18)
      }else if(ladders&&w>8){
        ladders=0
        const u=w*.3,y=top(at(u))-base+.8
        for(const s of [0,.5])box(u+s,u+s+.05,.8,y,0x9aa1a5,.3)
        for(let k=1.1;k<y;k+=.35)box(u,u+.5,k,k+.04,0x9aa1a5,.3)
      }
      if(kind==='kiln'){
        // Chamber doors along the long walls, big end doors on the short ones.
        if(w>25){
          for(let u=3;u<w-6;u+=6.5){panel(u,u+5.6,.1,height-1.1,0xc3c9cc,0,.09);for(const k of [.33,.66])box(u,u+5.6,(height-1)*k,(height-1)*k+.08,0x8d959a,.14);for(const k of [0,5.52])box(u+k,u+k+.08,.1,height-1.1,0x8d959a,.14)}
          box(2,w-2,height-1,height-.75,0x59626a,.35)
        }else{panel(w*.12,w*.88,.1,height-.9,0xc3c9cc,0,.09);frame(w*.12,w*.88,.1,height-.9,0x59626a,.2);for(const k of [.33,.66])box(w*.12,w*.88,height*k,height*k+.08,0x8d959a,.14)}
      }else if(w>12&&kind!=='tent'){
        const doors=kind==='office'?[]:w>60?[w*.2,w*.5,w*.8]:[w/2]
        for(let u=4;u<w-4;u+=4.5){
          lit=(Math.imul(lit,1664525)+1013904223)>>>0
          if([...doors.map(d=>[d-3.3,d+5]),...pipes.map(p=>[p-.4,p+.4])].every(([from,to])=>u+2<from||u>to)&&(kind!=='shed'||lit%3===0))kind==='office'?window(u,u+1.4,1,2.2,lit%5<3):window(u,u+1.8,2.4,3.4,lit%5<3)
          if(big&&lit%4===1&&[...spots,...pipes].every(s=>Math.abs(s-u-.9)>1.5))louvre(u+.2,height-2)
        }
        if(kind==='office')door(w/2-.5)
        else for(const [i,d] of doors.entries()){gate(d-2.5,d+2.5,Math.min(4.5,height-.9));if(!i&&w>16)door(d+3.4)}
      }
      for(const u of spots){
        const [x,z]=at(u)
        lamp(x+out[0]*.6,base+Math.min(height-.6,7),z+out[2]*.6,[out[0],-.35,out[2]])
      }
    }
    // Roof: each triangle of the outline split along the ridge so both pitches stay planar.
    for(const ids of T.ShapeUtils.triangulateShape(raw.map(([x,z])=>new T.Vector2(x,z)),[])){
      const triangle=ids.map(i=>raw[i])
      for(const sign of [-1,1]){
        const part:P[]=[]
        for(let i=0;i<3;i++){
          const a=triangle[i],b=triangle[(i+1)%3],u=sign*(side(a)-ridge),v=sign*(side(b)-ridge)
          if(u>=0)part.push(a)
          if((u>=0)!==(v>=0)){const t=u/(u-v);part.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}
        }
        if(part.length>2)face(part.map((p):V=>[p[0],top(p)+.05,p[1]]),roof,[0,1,0],0,part.map(([x,z])=>on(skin,x*main.dx+z*main.dz)))
      }
    }
    if(kind==='kiln'||big)for(let s=big?9:4;s<main.w-3;s+=big?17:7){
      // Fan housings along a kiln's ridge, ventilators on a hall's.
      const x=main.a[0]+main.dx*s,z=main.a[1]+main.dz*s,off=ridge-side([x,z])
      const px=x+main.dz*off,pz=z-main.dx*off
      if(big){cylinder(px,pz,top([px,pz])-.2,.5,.5,1.4,0x9aa1a5);cylinder(px,pz,top([px,pz])+1.3,.85,.2,.4,0x7b8287)}
      else cuboid([px,top([px,pz])+.6,pz],[main.dx,0,main.dz],2.4,1.2,2.2,0x9aa1a5)
    }
  }
  // The heat plant's chimney, the sawdust silo fed from the sawing hall, and the bark and sawdust heap beside it.
  cylinder(2185,-396,ground(2185,-396),1.3,.9,28,0x8e8f8b)
  cylinder(2180,-326,ground(2180,-326),4,4,17,0xb4b9bb)
  cylinder(2180,-326,ground(2180,-326)+17,4,.6,2.4,0x8d959a)
  span([2160,ground(2160,-300)+8,-300],[2177,ground(2177,-323)+17.5,-323],1.4,1.6,0x9aa1a5)
  cylinder(2112,-262,ground(2112,-262)-.5,9,1.5,6,0x8f7656)
  // Log infeed: the debarking line's conveyors into the sawing hall.
  span([2041,ground(2041,-300)+1.5,-300],[2079,ground(2079,-303)+4.5,-303],1.2,2,0x6f777c)
  span([2089,ground(2089,-302)+5,-302],[2104,ground(2104,-301)+6,-301],1.4,2.2,0x6f777c)
  for(const x of [2050,2060,2070])post(x,-301,.9+(x-2041)*.08,.35,0x5d656b)
  // The sorting line: a low deck with log pockets either side and lamps on its gantries.
  const [[ax,az],[bx,bz]]=sorter,ux=(bx-ax)/sorterLength,uz=(bz-az)/sorterLength
  for(let s=0;s<sorterLength;s+=6){
    const x=ax+ux*s,z=az+uz*s,y=ground(x,z)
    cuboid([x+ux*3,y+.7,z+uz*3],[ux,0,uz],6,1.4,2.2,0x5d656b)
    cuboid([x+ux*3,y+1.5,z+uz*3],[ux,0,uz],6,.2,2.6,0xd0a73c)
    for(const side of [-1,1])post(x-uz*side*1.4,z+ux*side*1.4,2.4,.18,0x5d656b,y)
    if(s%36===0){
      post(x,z,9,.3,0x6f777c,y)
      lamp(x,y+9.2,z,[-uz,-.4,ux])
    }
  }
  for(const {x,z,ux,uz,length,height} of piles){
    // Trapezoid sides where the log ends show, sloped bark ends.
    const y=ground(x,z)+.05,w=2.4,s=Math.min(height*.75,length/3)
    const corner=(a:number,top:boolean,d:number):V=>{const l=a*(length/2-(top?s:0)),r=d*(top?w*.92:w);return [x+ux*l-uz*r,y+(top?height:0),z+uz*l+ux*r]}
    const tex=(a:number,top:boolean)=>on('logs',a*(length/2-(top?s:0)),top?height/4.65:0)
    for(const d of [-1,1])face([corner(-1,false,d),corner(1,false,d),corner(1,true,d),corner(-1,true,d)],0xf2efe8,[-uz*d,0,ux*d],0,[tex(-1,false),tex(1,false),tex(1,true),tex(-1,true)])
    face([corner(-1,true,-1),corner(1,true,-1),corner(1,true,1),corner(-1,true,1)],0x8c7356,[0,1,0])
    for(const a of [-1,1])face([corner(a,false,-1),corner(a,false,1),corner(a,true,1),corner(a,true,-1)],0x7a634a,[ux*a,1,uz*a])
  }
  for(const {x,z,ux,uz,length,layers,color:hex} of stacks){
    const y=ground(x,z)+.08
    const [side,end]:Band[]=hex===fresh||hex===fresh+0x0a0a0a?['sides','ends']:['wrap','wrap']
    for(let k=0;k<layers;k++){
      const corner=(a:number,b:number,d:number):V=>[x+ux*a*length/2-uz*d*1.2,y+.55+k*1.15+b*.525,z+uz*a*length/2+ux*d*1.2]
      for(const s of [-1,1]){
        face([corner(-1,-1,s),corner(1,-1,s),corner(1,1,s),corner(-1,1,s)],hex,[-uz*s,0,ux*s],0,[on(side,-1.4,0),on(side,length-1.4,0),on(side,length-1.4,1),on(side,-1.4,1)])
        face([corner(s,-1,-1),corner(s,-1,1),corner(s,1,1),corner(s,1,-1)],hex,[ux*s,0,uz*s],0,[on(end,0,0),on(end,2.4,0),on(end,2.4,1),on(end,0,1)])
      }
      face([corner(-1,1,-1),corner(1,1,-1),corner(1,1,1),corner(-1,1,1)],hex,[0,1,0],0,[on(side,-1.4,0),on(side,length-1.4,0),on(side,length-1.4,1),on(side,-1.4,1)])
      // The battens it lies on.
      for(const a of [-.7,0,.7])cuboid([x+ux*a*length/2,y+k*1.15-.025,z+uz*a*length/2],[-uz,0,ux],2.3,.1,.1,0x6b5a45)
    }
  }
  // Fences: posts every 3 m with a top, bottom and two middle rails of the chain-link.
  for(const fence of sawmillFences)for(const [[ax,az],[bx,bz]] of segments(fence)){
    const d=Math.hypot(bx-ax,bz-az),k=Math.ceil(d/3)
    for(let i=0;i<k;i++){
      const x=ax+(bx-ax)*i/k,z=az+(bz-az)*i/k,u=ax+(bx-ax)*(i+1)/k,v=az+(bz-az)*(i+1)/k
      post(x,z,2.1,.07,0x7a8185)
      for(const h of [.15,.8,1.45,2.05])span([x,ground(x,z)+h,z],[u,ground(u,v)+h,v],.035,.035,0x8d9497)
    }
  }
  // Gates: posts either side of the drive and two leaves swung open into the yard.
  for(const [[ax,az],[bx,bz]] of gates){
    const d=Math.hypot(bx-ax,bz-az),ux=(bx-ax)/d,uz=(bz-az)/d,ix=uz,iz=-ux
    for(const [x,z,s] of [[ax,az,1],[bx,bz,-1]]){
      post(x,z,2.4,.2,0x55626b)
      const leaf=d/2-.2,ex=x+ix*leaf,ez=z+iz*leaf,y=ground(x,z)
      for(const h of [.2,1.1,2])span([x+ux*s*.15,y+h,z+uz*s*.15],[ex+ux*s*.15,y+h,ez+uz*s*.15],.06,.06,0x55626b)
      post(ex,ez,2.1,.06,0x55626b,y)
    }
  }
  for(const [x,z] of poles){
    post(x,z,12,.26,0x8b9396)
    for(const a of [0,Math.PI*2/3,Math.PI*4/3])lamp(x+Math.cos(a)*.7,ground(x,z)+12.1,z+Math.sin(a)*.7,[Math.cos(a),-.6,Math.sin(a)])
  }
  for(const [key,{p,c,uv}] of buffers){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(c,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.computeVertexNormals()
    const lit=key.startsWith('1'),mesh=new T.Mesh(geometry,materials[+lit])
    mesh.castShadow=!lit;mesh.receiveShadow=!lit
    scene.add(mesh)
  }
}
