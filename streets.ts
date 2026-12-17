import type {Town} from './town.js'
import * as T from 'three/webgpu'
import {addBridge,bridgeHeight} from './bridge.js'
import {addBuildings} from './buildings.js'
import {addChurches} from './churches.js'
import {townProps} from './townProps.js'
import {altitude} from './elevation.js'
import {roads,yard} from './roads.js'
import {arms,centre,centreSpan,crossings,heading,island,islands,junctions,kerbOffset,outer,paint,paved,point,polar,ringEnd,rural,splitterOutline} from './stage.js'

// Sample both edges of each road so that pavement follows the graded ground.
export function streets(scene:T.Scene,asphalt:T.Material,town:Town){
  addBuildings(scene)
  addChurches(scene)
  const lamps=townProps(scene)
  type Shade=number|number[]
  const buffer=()=>({pos:[] as number[],uv:[] as number[],colors:[] as number[],indices:[] as number[]})
  const road=buffer(),lawn=buffer(),apron=buffer()
  function vertex(x:number,y:number,z:number,u:number,v:number,shade:Shade,to=road){
    to.pos.push(x,y,z);to.uv.push(u,v);to.colors.push(...typeof shade==='number'?[shade,shade,shade]:shade)
  }
  function quad(to=road){
    const i=to.pos.length/3
    to.indices.push(i-4,i-3,i-2,i-2,i-3,i-1)
  }
  const mainLamps=lamps.length
  for(const {kind,name,coords,profile:{half,shoulder,tint}} of roads){
    const foot=kind==='footway'||kind==='cycleway'
    for(let i=1;i<coords.length;i++){
      const [x,z]=coords[i-1],[u,v]=coords[i]
      const d=Math.hypot(u-x,v-z)
      if(!d||d>500)continue
      if(!foot&&name&&d>21){
        for(let l=14;l<d;l+=38){
          const a=x+(u-x)*l/d+(half+shoulder+.9)*(v-z)/d,b=z+(v-z)*l/d-(half+shoulder+.9)*(u-x)/d
          const p=new T.Vector3(a,altitude(a,b)+5.7,b)
          if(name!=='Keskustie'&&bridgeHeight(a,b)===undefined&&!lamps.some(q=>q.distanceToSquared(p)<17**2))lamps.push(p)
        }
      }
      const count=Math.ceil(d/3)
      for(let j=0;j<=count;j++){
        for(const k of [-half,half]){
          const a=x+(u-x)*j/count+k*(v-z)/d,b=z+(v-z)*j/count-k*(u-x)/d
          vertex(a,altitude(a,b)-(foot?.716:.686),b,a/8,b/8,tint)
        }
        if(j)quad()
      }
    }
  }
  for(const ring of town.parking){
    const start=road.pos.length/3
    const polygon=ring.map(([x,z])=>new T.Vector2(x,z))
    for(const [x,z] of ring)vertex(x,altitude(x,z)-.702,z,x/8,z/8,yard.tint)
    for(const triangle of T.ShapeUtils.triangulateShape(polygon,[]))road.indices.push(...triangle.map(i=>start+i))
  }
  function strip(s:number,left:number,right:number,color:Shade,rise=0,end=s+1,l1=left,r1=right,to=road){
    for(const [d,l,r] of [[s,left,right],[end,l1,r1]])for(const offset of [l,r]){
      const p=point(d,offset)
      vertex(p.x,p.y+rise,p.z,offset/7.4+.5,d/7.4,color,to)
    }
    quad(to)
  }
  // Through the centre, outwards from the centreline: refuge island, carriageway, granite kerb,
  // grass verge (shade 0), gravel margin, then the shared path on the west and the footway on the east.
  // Elsewhere: carriageway, gutter, granite kerb and the path behind it; on the rural west edge a gravel
  // shoulder instead, and setts in the gutters over the last 50 m before the roundabout.
  const granite=2.2,brick=[1.05,.5,.4],gravel=[1.5,1.42,1.25],setts=[1.75,1.72,1.66],pavers=[1.5,1.47,1.42]
  // Bands at `s` laid out as at station `at`, so both ends of a strip have the same layout.
  function bands(s:number,side:number,at=s){
    const i=island(s),k=kerbOffset(s,side),wild=rural(at,side),out=wild?4.9:outer(s,side)
    const edges:[number,Shade][]=[[0,s>ringEnd-30?pavers:brick],[i-.15,granite],[i-.02,granite],[i+.02,1]]
    if(wild)edges.push([4,gravel])
    else if(centre(at))edges.push([k-.02,granite],[k+.02,granite],[k+.15,paved(s,side)?1:0],[side>0?7.6:7.25,gravel],[side>0?7.85:7.5,side>0?.6:.85],[out-.005,.8])
    else{
      const dropped=junctions.some(at=>Math.abs(s-at)<6)||crossings.some(at=>Math.abs(s-at)<3)
      edges.push([k-(s>ringEnd-50?.42:.18),s>ringEnd-50?setts:1.25],[k-.02,1.9],[k+.04,dropped?1:2.55],[k+.26,dropped?1:1.49],[out,1.4])
    }
    let last=0
    return [...edges.map(([o,c])=>[last=Math.max(last,Math.min(o,out)),c] as const),[wild?out:out+.1,0] as const]
  }
  for(let s=-70;s<ringEnd;s++){
    for(const side of [-1,1]){
      const a=bands(s,side),b=bands(s+1,side,s)
      for(let i=1;i<a.length;i++){
        if(a[i][0]>a[i-1][0]||b[i][0]>b[i-1][0])strip(s,side*a[i-1][0],side*a[i][0],a[i-1][1]||1,0,s+1,side*b[i-1][0],side*b[i][0],a[i-1][1]?road:lawn)
      }
    }
    if(centre(s))continue
    const crossing=junctions.some(at=>Math.abs(s-at)<6)||crossings.some(at=>Math.abs(s-at)<3)
    // Edge lines south of the centre and along the rural west edge; a broken centre line up to the splitter.
    for(const side of [-1,1])if(!crossing&&s<centreSpan[0])strip(s,side*3.35,side*3.46,6.8,.012)
    if(!crossing&&rural(s,1))strip(s,3.55,3.67,6.8,.012)
    if(!crossing&&s<1266&&!islands.some(c=>Math.abs(s-c)<8)&&s%9<3)strip(s,-.062,.062,7.3,.014)
  }
  // Centre line through the centre: 0.1 m wide, 1 m dashes every 4.5 m, broken at islands and zebras.
  for(let d=centreSpan[0];d<centreSpan[1]-1;d+=4.5){
    if(!islands.some(c=>Math.abs(d-c)<8)&&!crossings.some(c=>Math.abs(d+.5-c)<2.5))strip(d,-.05,.05,7.3,.014,d+1)
  }
  // The roundabout in rings about its centre: a mounded lawn island in a granite kerb, a red-brick band, the
  // sett apron 7 cm proud of the carriageway, the carriageway (out past the kerb line in the arms' mouths),
  // and between the mouths the outer kerb with a verge sloping down behind it.
  const level=(x:number,z:number)=>altitude(x,z)-.62
  function annulus(r0:number,r1:number,shade:Shade,rise:(r:number)=>number,from=0,to=360,b=road){
    const n=Math.ceil((to-from)/3)
    for(let i=0;i<n;i++){
      for(const bearing of [from+(to-from)*i/n,from+(to-from)*(i+1)/n])for(const r of [r0,r1]){
        const [x,z]=polar(bearing,r)
        vertex(x,level(x,z)+rise(r),z,x/8,z/8,shade,b)
      }
      quad(b)
    }
  }
  for(let r=0;r<7.6;r+=1.9)annulus(r,r+1.9,1,r=>.15+.35*(1-(r/7.6)**2),0,360,lawn)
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
    annulus(19.3,23,1,r=>.13-.26*(r-19.3)/3.7,from,to,lawn)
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
  function mesh(b:typeof road,material:T.Material){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
    geo.setAttribute('color',new T.Float32BufferAttribute(b.colors,3))
    geo.setIndex(b.indices);geo.computeVertexNormals()
    const m=new T.Mesh(geo,material)
    m.receiveShadow=true;scene.add(m)
  }
  mesh(road,asphalt)
  const turf=new T.TextureLoader().load('./grass_ground.webp')
  turf.colorSpace=T.SRGBColorSpace;turf.wrapS=turf.wrapT=T.RepeatWrapping;turf.anisotropy=8
  mesh(lawn,new T.MeshStandardMaterial({map:turf,roughness:1,side:T.DoubleSide,vertexColors:true}))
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
    const p=point(s-7,side*(rural(s-7,side)?5.5:Math.max(5.96,kerbOffset(s-7,side)+1.2)))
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
  const poles=new T.InstancedMesh(new T.CylinderGeometry(.055,.105,6.52,6),steel,lamps.length-mainLamps)
  const bulbs=new T.InstancedMesh(new T.SphereGeometry(.19,8,6),new T.MeshBasicMaterial({color:0xffefd0}),poles.count)
  for(let i=0;i<poles.count;i++){
    const p=lamps[i+mainLamps]
    poles.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y-3.26,p.z))
    bulbs.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y,p.z))
  }
  scene.add(poles,bulbs)
  addBridge(scene,lamps,asphalt)
  return lamps
}
