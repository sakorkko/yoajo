import * as T from 'three/webgpu'
import {addIceTrack} from './iceTrack.js'
import {addBridge} from './bridge.js'
import {addCrossings} from './crossings.js'
import {addBuildings} from './buildings.js'
import {addChurches} from './churches.js'
import {townProps} from './townProps.js'
import {altitude} from './elevation.js'
import {arms,bankGrid,centre,centreSpan,crossings,heading,island,islands,junctions,kerbOffset,kerbed,outer,paint,paved,point,polar,ringEnd,routeStart,rural,splitterOutline,widening} from './stage.js'

const lawnBanks=bankGrid()
export const mainBankHeight=(x:number,z:number)=>lawnBanks.height(x,z)

// The main route and the roundabout, sampled densely enough to follow the graded ground, with the buildings,
// street furniture and bridge along them. Returns the street lamps' positions.
export function streets(scene:T.Scene,asphalt:T.Material,grass:T.Material,sideAsphalt:T.Material){
  lawnBanks.clear()
  addBuildings(scene)
  addChurches(scene)
  const lamps=townProps(scene)
  type Shade=number|number[]
  const buffer=()=>({pos:[] as number[],uv:[] as number[],colors:[] as number[],bank:[] as number[],indices:[] as number[]})
  const road=buffer(),lawn=buffer(),apron=buffer()
  function vertex(x:number,y:number,z:number,u:number,v:number,shade:Shade,to=road,bank=0){
    to.pos.push(x,y,z);to.uv.push(u,v);to.colors.push(...typeof shade==='number'?[shade,shade,shade]:shade);to.bank.push(bank)
  }
  function quad(to=road){
    const i=to.pos.length/3
    to.indices.push(i-4,i-3,i-2,i-2,i-3,i-1)
  }
  // Ploughed snow height on a main-route grass verge at station `s`, tapering to 0 across paved spots and openings.
  const vergeBank=(s:number,side:number)=>{
    if(!kerbed(s)||paved(s,side))return 0
    const open=kerbOffset(s,side)
    if(!Number.isFinite(open))return 0
    const next=Math.min(
      ...[-1,1].flatMap(d=>!Number.isFinite(kerbOffset(s+d*2,side))||paved(s+d*2,side)?[1]:[])
    )
    return .25*widening(s)*(next===1?.4:1)
  }
  // The texture's long crack falls along the kerbs, but not on their granite.
  function strip(s:number,left:number,right:number,color:Shade,rise=0,end=s+1,l1=left,r1=right,to=road,b0=0,b1=b0){
    for(const [d,l,r,b] of [[s,left,right,b0],[end,l1,r1,b1]])for(const offset of [l,r]){
      const p=point(d,offset)
      vertex(p.x,p.y+rise,p.z,offset/7.4+(color===granite?.9:.6),d/7.4,color,to,b)
    }
    quad(to)
  }
  // Up to the stream, outwards from the centreline: refuge island, carriageway, granite kerb, grass verge
  // (shade 0), gravel margin, then the path; along Kurjentie the path comes first and the gravel outside it.
  // Elsewhere: carriageway, gutter, granite kerb and the path behind it; on the rural west edge a gravel
  // shoulder instead, and setts in the gutters over the last 50 m before the roundabout.
  const granite=2.2,brick=[1.05,.5,.4],gravel=[1.5,1.42,1.25],setts=[1.75,1.72,1.66],pavers=[1.5,1.47,1.42]
  // Bands at `s` laid out as at station `at`, so both ends of a strip have the same layout.
  function bands(s:number,side:number,at=s){
    const i=island(s),k=Math.min(99,kerbOffset(s,side)),wild=rural(at,side),out=wild?4.9:outer(s,side)
    const edges:[number,Shade][]=[[0,s>ringEnd-30?pavers:brick],[i-.15,granite],[i-.02,granite],[i+.02,1]]
    if(wild)edges.push([4,gravel])
    else if(kerbed(at)){
      const t=widening(s),verge=T.MathUtils.lerp(k+.15,side>0?7.6:7.25,t),margin=T.MathUtils.lerp(k+.15,side>0?7.85:7.5,t)
      edges.push([k-.02,granite],[k+.02,granite],[k+.15,paved(s,side)?1:0],[verge,gravel],[margin,side>0?.6:.85],[out-.3+.295*t,t<1?gravel:.8],[out-.005,.8])
    }
    else{
      const dropped=junctions.some(at=>Math.abs(s-at)<6)||crossings.some(at=>Math.abs(s-at)<3)
      edges.push([k-(s>ringEnd-50?.42:.18),s>ringEnd-50?setts:1.25],[k-.02,1.9],[k+.04,dropped?1:2.55],[k+.26,dropped?1:1.49],[out,1.4])
    }
    let last=0
    return [...edges.map(([o,c])=>[last=Math.max(last,Math.min(o,out)),c] as const),[wild?out:out+.1,0] as const]
  }
  for(let s=routeStart;s<ringEnd;s++){
    for(const side of [-1,1]){
      const a=bands(s,side),b=bands(s+1,side,s)
      for(let i=1;i<a.length;i++){
        const isLawn=!a[i-1][1],innerVerge=isLawn&&i<a.length-1
        if(a[i][0]>a[i-1][0]||b[i][0]>b[i-1][0])strip(s,side*a[i-1][0],side*a[i][0],a[i-1][1]||1,0,s+1,side*b[i-1][0],side*b[i][0],isLawn?lawn:road,innerVerge?vergeBank(s,side):0,innerVerge?vergeBank(s+1,side):0)
      }
    }
    if(kerbed(s))continue
    const crossing=junctions.some(at=>Math.abs(s-at)<6)||crossings.some(at=>Math.abs(s-at)<3)
    // An edge line along the rural west edge and a broken centre line up to the splitter.
    if(!crossing&&rural(s,1))strip(s,3.55,3.67,6.8,.012)
    if(!crossing&&s<1266&&!islands.some(c=>Math.abs(s-c)<8)&&s%9<3)strip(s,-.062,.062,7.3,.014)
  }
  // Centre line up to the stream: 0.1 m wide, 1 m dashes every 4.5 m, broken at islands and zebras.
  for(let d=centreSpan[0]-4.5*63;d<centreSpan[1]-1;d+=4.5){
    if(!islands.some(c=>Math.abs(d-c)<8)&&!crossings.some(c=>Math.abs(d+.5-c)<2.5))strip(d,-.05,.05,7.3,.014,d+1)
  }
  // The roundabout in rings about its centre: a mounded lawn island in a granite kerb, a red-brick band, the
  // sett apron 7 cm proud of the carriageway, the carriageway (out past the kerb line in the arms' mouths),
  // and between the mouths the outer kerb with a verge sloping down behind it.
  const level=(x:number,z:number)=>altitude(x,z)-.62
  function annulus(r0:number,r1:number,shade:Shade,rise:(r:number)=>number,from=0,to=360,b=road,bank?:(bearing:number,r:number)=>number){
    const n=Math.ceil((to-from)/3)
    for(let i=0;i<n;i++){
      for(const bearing of [from+(to-from)*i/n,from+(to-from)*(i+1)/n])for(const r of [r0,r1]){
        const [x,z]=polar(bearing,r)
        vertex(x,level(x,z)+rise(r),z,x/8,z/8,shade,b,bank?bank(bearing,r):0)
      }
      quad(b)
    }
  }
  for(let r=0;r<7.6;r+=1.9)annulus(r,r+1.9,1,r=>.15+.35*(1-(r/7.6)**2),0,360,lawn,(_,r)=>.15*(1-(r/7.6)**2))
  annulus(7.6,7.8,granite,()=>.15)
  annulus(7.8,7.82,granite,r=>r<7.81?.15:.07)
  annulus(7.82,8.3,brick,()=>.07)
  annulus(8.3,12,1,()=>.07,0,360,apron)
  annulus(12,12.2,granite,r=>r<12.1?.07:0)
  annulus(12.2,19,1,()=>0)
  arms.forEach(([,,mouth,half],i)=>{
    annulus(19,21.5,1,()=>0,mouth-half,mouth+half)
    const [,,next,gap]=arms[(i+1)%arms.length],from=mouth+half,to=next-gap+(i+1<arms.length?0:360)
    annulus(19,19.06,1.9,r=>r<19.03?0:.13,from,to)
    annulus(19.06,19.3,2.55,()=>.13,from,to)
    annulus(19.3,23,1,r=>.13-.26*(r-19.3)/3.7,from,to,lawn,(deg,r)=>.22*T.MathUtils.smoothstep(r,19.3,20.5)*T.MathUtils.smoothstep(Math.min(deg-from,to-deg),0,8))
  })
  // The side arms' splitters: pavers on top of a granite kerb face.
  for(const [bearing,nose] of arms.slice(1)){
    const outline=splitterOutline(bearing,nose),start=road.pos.length/3
    for(const [x,z] of outline)vertex(x,level(x,z)+.12,z,x/8,z/8,pavers)
    for(const t of T.ShapeUtils.triangulateShape(outline.map(([x,z])=>new T.Vector2(x,z)),[]))road.indices.push(...t.map(i=>start+i))
    outline.forEach(([x,z],i)=>{
      for(const [a,b] of [[x,z],outline[(i+1)%outline.length]])for(const h of [0,.12])vertex(a,level(a,b)+h,b,a/8,b/8,granite)
      quad()
    })
  }
  function mesh(b:typeof road,material:T.Material,banked=false){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
    geo.setAttribute('color',new T.Float32BufferAttribute(b.colors,3))
    if(banked){
      geo.setAttribute('bank',new T.Float32BufferAttribute(b.bank,1))
      for(let i=0;i<b.indices.length;i+=3){
        const a=b.indices[i],c=b.indices[i+1],d=b.indices[i+2]
        if(Math.max(b.bank[a],b.bank[c],b.bank[d])>.001)lawnBanks.add(
          b.pos[a*3],b.pos[a*3+1]+b.bank[a],b.pos[a*3+2],
          b.pos[c*3],b.pos[c*3+1]+b.bank[c],b.pos[c*3+2],
          b.pos[d*3],b.pos[d*3+1]+b.bank[d],b.pos[d*3+2])
      }
    }
    geo.setIndex(b.indices);geo.computeVertexNormals()
    const m=new T.Mesh(geo,material)
    m.receiveShadow=true;scene.add(m)
  }
  mesh(road,asphalt)
  mesh(lawn,grass,true)
  // Grey granite setts, 20 cm on the apron's 8 m texture repeat.
  let seed=7
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  mesh(apron,new T.MeshStandardMaterial({roughness:.85,side:T.DoubleSide,vertexColors:true,map:paint(1024,1024,(c,w,h)=>{
    c.fillStyle='#3d3e40';c.fillRect(0,0,w,h)
    for(let j=0;j<40;j++)for(let i=-1;i<40;i++){
      const g=105+random()*55|0
      c.fillStyle=`rgb(${g},${g},${g+5})`;c.fillRect(i*25.6+(j%2)*12.8+1.6,j*25.6+1.6,22.4,22.4)
    }
  })}))

  const steel=new T.MeshStandardMaterial({color:0x90979b,metalness:.4})
  const parts=[]
  const piece=new T.Object3D()
  // Guard rails behind the paths along the embankment over the stream, which runs through a culvert.
  for(const [side,from] of [[1,750],[-1,800]])for(let s=from;s<865;s++){
    piece.rotation.y=-heading(s)
    for(const [h,width,height] of [[.53,.11,1.15],[1.1,.14,.12],[.55,.13,.22],[.04,.4,.24]]){
      piece.position.copy(point(s+.5,side*6.2))
      piece.position.y+=h
      piece.scale.set(width,height,h===.53?.1:1.04)
      piece.updateMatrix()
      parts.push(piece.matrix.clone())
    }
  }
  const span=new T.InstancedMesh(new T.BoxGeometry(),steel,parts.length)
  parts.forEach((matrix,i)=>span.setMatrixAt(i,matrix))
  span.receiveShadow=true
  scene.add(span)
  const pole=new T.CylinderGeometry(.036,.045,2.52,8)
  for(const [s,side,name] of [[29,1,'Löökintie'],[92,-1,'Seurantie'],[184,1,'Keskustie'],[211,1,'Ahontie'],[356,1,'Välikuja'],[525,-1,'Päiväkodintie'],[666,-1,'Hakalantie'],[1000,-1,'Jurvantie'],[1088,1,'Kirkkokuja'],[1197,-1,'Lapinniementie']] as const){
    const p=point(s-7,side*(rural(s-7,side)?5.5:centre(s-7)?Math.max(5.96,kerbOffset(s-7,side)+1.2):outer(s-7,side)+.5))
    const post=new T.Mesh(pole,steel)
    post.position.copy(p);post.position.y+=1.26
    post.castShadow=true;scene.add(post)
    const label=paint(640,110,(c,w,h)=>{
      c.fillStyle='#153969';c.fillRect(0,0,w,h)
      c.strokeStyle='white';c.lineWidth=5;c.strokeRect(5,5,w-10,h-10)
      c.fillStyle='white';c.font='600 74px Barlow';c.textAlign='center'
      c.fillText(name,w/2,80,w-46)
    })
    const plate=new T.Mesh(new T.PlaneGeometry(2.15,.37),new T.MeshStandardMaterial({map:label,side:T.DoubleSide}))
    plate.position.copy(p);plate.position.y+=2.45
    plate.rotation.y=-heading(s-7);scene.add(plate)
  }
  addBridge(scene,lamps,asphalt)
  addIceTrack(scene)
  addCrossings(scene,lamps,sideAsphalt,grass)
  return lamps
}
