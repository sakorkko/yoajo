import {paint} from './stage.js'
import * as T from 'three/webgpu'
import town from './town.js'
import {altitude} from './elevation.js'
import {frost} from './season.js'
import {houses,type Look} from './houses.js'
import {bank,busShelter,healthcentre,jokikullero,kirppis,kmarket,kurkiareena,lampolaitos,liikekeskus,lukio,metsatalo,paivakodintie4a,paivakodintie4b,paivakodintie6,paivakodintieEast,paivakotiShed,paloasema,pharmacy,pikkupeikko,punamokki,rivitaloAhontieKeltainen,rivitaloAhontieTiili,rivitaloAhontieValkoinen,rivitaloEtela,rivitaloHakalantie,rivitaloHakalantieLansi,rivitaloKeski,rivitaloKolhikontie,rivitaloPiha,rivitalot,rivitalotLukiontie,sale,school,seo,seurantalo,tervolansahko,toimintakeskus,townhall,valkotalo,vanhaKauppa} from './models.js'

const {buildings,route}=town
// Modelled stores replace the generic box. Each model's origin is its footprint's first vertex, with Sculta +Y along the first edge.
const stores=new Map([['K-Market Tervola',kmarket],['Sale',sale],['Tervolan Osuuspankki',bank],['Tervolan Apteekki',pharmacy],['Tervolan kunnantalo',townhall],['Liikekeskus',liikekeskus],['Tervolan Sähkö',tervolansahko],['Pikku-Peikon Pesä',pikkupeikko],['Tervolan terveyskeskus',healthcentre],['Toimintakeskus',toimintakeskus],['Metsätalo',metsatalo],['Seurantalo Museotie',seurantalo],['Seurakunnan Kirppis',kirppis],['Jokikullero',jokikullero],['Lapinniemen koulu',school],['Rivitalo Keskustie, pohjoinen',rivitalot],['Punainen rivitalo, eteläinen',rivitaloEtela],['Punainen rivitalo, keskimmäinen',rivitaloKeski],['Punainen rivitalo, pihapiiri',rivitaloPiha],['Tervolan lukio',lukio],['Tervolan paloasema',paloasema],['Rivitalo Lukiontie, pohjoinen',rivitalotLukiontie],['Rivitalo Päiväkodintie 6, eteläinen',paivakodintie6],['Rivitalo Päiväkodintie 4 A',paivakodintie4a],['Rivitalo Päiväkodintie 4 B',paivakodintie4b],['Rivitalo Päiväkodintie, itäpää',paivakodintieEast]])
// The school's model on its main block includes these parts; their footprints stay in the map only to collide with.
for(const part of ['länsisiipi','eteläsiipi','katos','lämpökeskus'])stores.set(`Lapinniemen koulu, ${part}`,[])
// The court's model draws its outbuildings the same way.
for(const part of ['varastorivi','varasto','grillikatos'])stores.set(`Punainen rivitalo, ${part}`,[])
// Both brown row houses are one model too, placed by the north one's footprint.
stores.set('Rivitalo Keskustie, eteläinen',[])
// So are the two yellow terraces by Lukiontie.
stores.set('Rivitalo Lukiontie, eteläinen',[])
// Hakalantie's long terrace is two models end to end; the shorter one behind it repeats the eastern half. The cabin's model includes its shed.
for(const [name,model] of [['Rivitalo Hakalantie, länsiosa',rivitaloHakalantieLansi],['Rivitalo Hakalantie, itäosa',rivitaloHakalantie],['Rivitalo Hakalantie, takatalo',rivitaloHakalantie],['Punamökki Asevelitie',punamokki],['Punamökki Asevelitie, vaja',[]],['Valkoinen talo Hakalantie',valkotalo]] as const)stores.set(name,[...model])
stores.set('Rivitalo Ahontie, keltainen',rivitaloAhontieKeltainen).set('Rivitalo Ahontie, punatiili',rivitaloAhontieTiili).set('Rivitalo Ahontie, valkoinen',rivitaloAhontieValkoinen)
for(const house of ['etelätalo','pohjoistalo'])stores.set(`Rivitalo Kolhikontie, ${house}`,rivitaloKolhikontie)
// The two houses of Päiväkodintie 6 share one model, placed by the south one.
stores.set('Rivitalo Päiväkodintie 6, pohjoinen',[])
stores.set('Vanha kauppa, Saareksentie',vanhaKauppa)
stores.set('Viiantien lämpölaitos',lampolaitos)
stores.set('SEO Tervola',seo)
for(const part of ['mittarikenttä pohjoinen','mittarikenttä eteläinen','hintatolppa'])stores.set(`SEO Tervola, ${part}`,[])
stores.set('Kurkiareena',kurkiareena)
stores.set('Kurkiareena, huoltorakennus',[])
// The fire station's model includes its hose tower, which stands outside the mapped footprint.
stores.set('Tervolan paloasema, letkutorni',[])
stores.set('Lapinniemen päiväkoti, jätekatos',paivakotiShed)
stores.set('Bussipysäkki Kirkkokuja',busShelter).set('Bussipysäkki Hakalantie',busShelter)
const housing=[
  [0x9b4332,0x44484c,0xf2e5d0], [0xc6aa73,0x693e35,0xf4ead8],
  [0xbfc6bf,0x414951,0xf2efe2], [0xd6c6b3,0x555351,0xe6e1d4],
  [0x8c9a88,0x4a4b41,0xe1e0cf], [0xc28568,0x60443d,0xf2e7d8],
]
const area=(p:number[][])=>p.reduce((sum,[x,z],i)=>{
  const [u,v]=p[(i+1)%p.length]
  return sum+x*v-u*z
},0)/2

// Houses face their nearest street, and only those near one get windows and doors.
const streets:number[][][]=[route,...town.roads.filter(([kind])=>!['cycleway','footway','path','track'].includes(kind)).map(([,,line])=>line)]

function nearest(x:number,z:number){
  let distance=Infinity,position
  for(const line of streets)for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1],[u,v]=line[i]
    const dx=u-a,dz=v-b
    const t=T.MathUtils.clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1)
    const p=a+t*dx,q=b+t*dz,d=(x-p)**2+(z-q)**2
    if(d<distance){distance=d;position=[p,q]}
  }
  return {distance:Math.sqrt(distance),position}
}

function textures(){
  let seed=68
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function speckle(c:CanvasRenderingContext2D,w:number,h:number,n:number){
    for(let i=0;i<n;i++){
      c.fillStyle=rng()>.5?'#bca78b18':'#4c373121'
      const d=.5+rng()*2.5
      c.fillRect(rng()*w,rng()*h,d,d*rng())
    }
  }
  const plaster=paint(256,256,(c,w,h)=>{
    c.fillStyle='#eee9e4';c.fillRect(0,0,w,h);speckle(c,w,h,8700)
  })
  const siding=paint(256,256,(c,w,h)=>{
    for(let x=0;x<w;x+=16){
      const g=c.createLinearGradient(x,0,x+16,0)
      g.addColorStop(0,'#968f84');g.addColorStop(.15,'#e6e1d7')
      g.addColorStop(.7,'#f3ede1');g.addColorStop(.94,'#d7cfc2');g.addColorStop(1,'#a59b8f')
      c.fillStyle=g;c.fillRect(x,0,16,h)
      for(let i=0;i<38;i++){
        c.fillStyle=rng()<.5?'#50403415':'#ffffff21'
        c.fillRect(x+2+rng()*12,rng()*h,.6,3+rng()*26)
      }
    }
    speckle(c,w,h,1200)
  })
  const brick=paint(512,256,(c,w,h)=>{
    c.fillStyle='#bbad95';c.fillRect(0,0,w,h)
    for(let y=0;y<h;y+=16)for(let x=-32-(y/16%2)*32;x<w;x+=64){
      const a=184+Math.floor(rng()*42)
      c.fillStyle=`rgb(${a+12},${a},${a-10})`;c.fillRect(x+.6,y+.8,62.4,14)
      c.fillStyle='#ffffff25';c.fillRect(x+1,y+1,61,1.3)
      c.fillStyle='#412d2629';c.fillRect(x+1,y+13,61,1.2)
    }
    speckle(c,w,h,4300)
  })
  const metal=paint(256,256,(c,w,h)=>{
    c.fillStyle='#dbdce0';c.fillRect(0,0,w,h)
    for(let x=0;x<w;x+=32){
      c.fillStyle='#7d8184';c.fillRect(x,0,3,h)
      c.fillStyle='#f8fafc';c.fillRect(x+3,0,2,h)
      c.fillStyle='#9ca0a6';c.fillRect(x+5,0,1,h)
    }
    speckle(c,w,h,1400)
  })
  const glass=paint(256,256,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w*.19,h)
    g.addColorStop(0,'#9bafbe');g.addColorStop(.43,'#657c8b')
    g.addColorStop(.54,'#465961');g.addColorStop(1,'#26383a')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.fillStyle='#e7edf11f'
    c.beginPath();c.moveTo(0,9);c.lineTo(w,95);c.lineTo(w,124);c.lineTo(0,70);c.fill()
    c.fillStyle='#d3e2e920';c.fillRect(0,3,w,10)
    c.fillStyle='#23292325'
    for(let i=0;i<18;i++){
      const x=rng()*w,y=h*(.55+rng()*.27)
      c.beginPath();c.moveTo(x,y);c.lineTo(x-25,h);c.lineTo(x+31,h);c.fill()
    }
  })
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
  const signs=[...new Set(buildings.map(([,name])=>name).filter(name=>name&&!stores.has(name)))]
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
  return {plaster,siding,brick,metal,glass,signMap,signs,interiors,glow}
}

function style(kind:string,name:string,size:number,variant:number):Look{
  if(kind==='retail'||kind==='commercial'){
    return ['shop','brick',0xbca28a,0x525654,0xe6e2d9,3.45,.085]
  }
  if(['school','hospital','public','sports_hall','service','industrial'].includes(kind)||name==='Seurantalo'){
    const timber=name==='Seurantalo'
    const wall=timber?0xa64c38:kind==='hospital'?0xd1c4ad:variant%2?0xa66e55:0xc2b498
    const height=kind==='school'?6.25:kind==='hospital'?3.76:kind==='sports_hall'?6.9:4.15
    return ['civic',timber?'siding':'brick',wall,0x515453,0xe4e5e0,height,timber?.30:.10]
  }
  const [wall,roof,trim]=housing[variant%housing.length]
  if(size<32||['shed','garage','roof'].includes(kind))return ['shed','siding',wall,roof,trim,2.5,.24]
  const large=size>185&&kind!=='terrace'&&variant%4===0
  return ['home',variant%6===5?'plaster':'siding',wall,roof,trim,large?5.05:2.79,variant%4===0?.37:.55]
}

// Each mesh covers one material in one city block so frustum and shadow passes can cull it.
export function addBuildings(scene:T.Scene){
  const maps=textures(),chunks=new Map<string,typeof chunk>(),colors=new Map<number,number[]>()
  const materials={
    siding:new T.MeshStandardMaterial({map:maps.siding,vertexColors:true,roughness:.93}),
    brick:new T.MeshStandardMaterial({map:maps.brick,vertexColors:true,roughness:.94}),
    plaster:new T.MeshStandardMaterial({map:maps.plaster,vertexColors:true,roughness:1}),
    metal:new T.MeshStandardMaterial({map:maps.metal,vertexColors:true,roughness:.66,metalness:.20,side:T.DoubleSide}),
    glass:new T.MeshStandardMaterial({map:maps.glass,vertexColors:true,roughness:.39}),
    signs:new T.MeshBasicMaterial({map:maps.signMap,vertexColors:true}),
    rooms:new T.MeshBasicMaterial({map:maps.interiors,vertexColors:true}),
    glow:new T.MeshBasicMaterial({map:maps.glow,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.32}),
    solid:new T.MeshStandardMaterial({vertexColors:true,roughness:.85}),
  }
  for(const m of [materials.metal,materials.solid])frost(m)
  type Material=keyof typeof materials
  const batchColor=new T.Color()
  const trimGeometry=new T.BoxGeometry()
  const trimMaterial=new T.MeshStandardMaterial({roughness:.84})
  const dummy=new T.Object3D()
  let chunk:{surfaces:Map<Material,{p:number[],uv:number[],rgb:number[]}>,trim:[T.Matrix4,number][]}
  function polygon(material:Material,vertices:number[][],uv:number[][],color:number){
    if(!chunk.surfaces.has(material))chunk.surfaces.set(material,{p:[],uv:[],rgb:[]})
    const dest=chunk.surfaces.get(material)!
    if(!colors.has(color))colors.set(color,new T.Color(color).toArray())
    const tint=colors.get(color)!
    for(let i=1;i<vertices.length-1;i++)for(const j of [0,i,i+1]){
      dest.p.push(...vertices[j]);dest.uv.push(...uv[j]);dest.rgb.push(...tint)
    }
  }
  const fullUV=[[0,0],[0,1],[1,1],[1,0]]
  const lampUV=Array<number[]>(4).fill([.006,.994])
  function trimBox(position:number[],yaw:number,w:number,h:number,d:number,color:number){
    dummy.position.fromArray(position);dummy.rotation.set(0,yaw,0)
    dummy.scale.set(w,h,d);dummy.updateMatrix()
    chunk.trim.push([dummy.matrix.clone(),color])
  }
  for(const [index,[kind,name,raw]] of buildings.entries()){
    const model=stores.get(name)
    if(model){
      const [[x,z],[u,v]]=raw
      const yaw=Math.atan2(x-u,z-v),y0=altitude(x,z)-.66
      for(const {geometry,material} of model){
        const mesh=new T.Mesh(geometry,material)
        mesh.position.set(x,y0,z)
        mesh.rotation.y=yaw
        mesh.castShadow=mesh.receiveShadow=true
        scene.add(mesh)
      }
      if(name==='Vanha kauppa, Saareksentie'){
        const porchLight=new T.PointLight(0xffa84c,7.5,11,1.7)
        porchLight.position.set(10.35,2.45,-5.65).applyAxisAngle(new T.Vector3(0,1,0),yaw).add(new T.Vector3(x,y0,z))
        scene.add(porchLight)
      }
      if(name==='SEO Tervola'){
        for(const cx of [28.0,37.2]){
          const canopyLight=new T.PointLight(0xf2f7ff,125,34,1.6)
          canopyLight.position.set(cx,4.25,1.6).applyAxisAngle(new T.Vector3(0,1,0),yaw).add(new T.Vector3(x,y0,z))
          scene.add(canopyLight)
        }
      }
      continue
    }
    const points=raw.filter(([x,z],i)=>i===0||x!==raw[i-1][0]||z!==raw[i-1][1])
    if(kind==='church'||points.length<3||Math.abs(area(points))<1)continue
    if(area(points)<0)points.reverse()
    const size=area(points)
    const cx=points.reduce((sum,p)=>sum+p[0],0)/points.length
    const cz=points.reduce((sum,p)=>sum+p[1],0)/points.length
    const variation=Math.abs(Math.floor(cx*37+cz*123))
    const [use,wallMat,wall,roof,trim,height,pitch]=houses[index]??style(kind,name,size,variation)
    const road=nearest(cx,cz)
    const [rx,rz]=road.position!
    const close=road.distance<150
    const key=`${Math.floor(cx/150)}:${Math.floor(cz/150)}`
    if(!chunks.has(key))chunks.set(key,{surfaces:new Map(),trim:[]})
    chunk=chunks.get(key)!
    const groundMin=Math.min(...points.map(([x,z])=>altitude(x,z)-.78))
    const edges=points.map((a,i)=>{
      const b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1]
      const w=Math.hypot(dx,dz)
      return {a,b,w,dx:dx/w,dz:dz/w}
    }).filter(e=>e.w>.05)
    if(edges.length<3)continue
    const main=edges.reduce((a,b)=>a.w>b.w?a:b)
    const side=([x,z]:number[])=>(x-cx)*main.dz-(z-cz)*main.dx
    const cross=points.map(side)
    const ridge=(Math.min(...cross)+Math.max(...cross))/2
    const peak=Math.min(use==='shop'?1.0:3.72,(Math.max(...cross)-ridge)*pitch)
    const slope=peak/Math.max(.35,Math.max(...cross)-ridge)
    const roofY=(p:number[])=>base+height+Math.max(0,peak-Math.abs(side(p)-ridge)*slope)
    const overhang=1+(use==='shed'?.21:.35)/Math.max(3,Math.sqrt(size)*.5)
    const eave=([x,z]:number[])=>[cx+(x-cx)*overhang,roofY([x,z])+.045,cz+(z-cz)*overhang]
    const roadScore=(e:typeof main)=>{
      const x=rx-(e.a[0]+e.b[0])/2,z=rz-(e.a[1]+e.b[1])/2
      return (x*e.dz-z*e.dx)/Math.max(1,Math.hypot(x,z))*.91+Math.min(e.w/23,1)*.52
    }
    const front=edges.filter(e=>e.w>2.9).sort((a,b)=>roadScore(b)-roadScore(a))[0]??main
    const base=altitude((front.a[0]+front.b[0])/2,(front.a[1]+front.b[1])/2)-.76
    const cool=!name&&variation%2===0
    const shopLight=cool?0xc0f4ff:0xffcf94
    let seed=variation
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    for(const e of edges){
      const {a,b,w,dx,dz}=e
      const frame=(u:number,y:number,depth:number)=>[a[0]+dx*u+dz*depth,base+y,a[1]+dz*u-dx*depth]
      function face(x:number,y:number,width:number,tall:number,depth:number,material:Material,color:number,uv=fullUV){
        polygon(material,[frame(x,y,depth),frame(x,y+tall,depth),frame(x+width,y+tall,depth),frame(x+width,y,depth)],uv,color)
      }
      function box(x:number,y:number,w:number,h:number,depth:number,t:number,color:number){
        trimBox(frame(x,y,depth),-Math.atan2(dz,dx),w,h,t,color)
      }
      const split=(ridge-side(a))/(side(b)-side(a))
      const top=(u:number)=>roofY([a[0]+dx*u,a[1]+dz*u])-base
      const limits=split>0&&split<1?[0,w*split,w]:[0,w]
      for(let i=1;i<limits.length;i++){
        const l=limits[i-1],r=limits[i],h1=top(l),h2=top(r)
        const bottom=Math.min(-.20,groundMin-base-.33)
        const period=wallMat==='brick'?1.56:wallMat==='siding'?1.92:2.1
        polygon(wallMat,[frame(l,bottom,0),frame(l,h1+.025,0),frame(r,h2+.025,0),frame(r,bottom,0)],
          [[l/period,bottom/period],[l/period,h1/period],[r/period,h2/period],[r/period,bottom/period]],wall)
        face(l,bottom,r-l,.27-bottom,.007,'plaster',0x757675)
        const left=eave([a[0]+dx*l,a[1]+dz*l]),right=eave([a[0]+dx*r,a[1]+dz*r])
        polygon('solid',[[left[0],left[1]-.17,left[2]],left,right,[right[0],right[1]-.17,right[2]]],fullUV,use==='home'?trim:roof)
      }
      if(!close||w<2.1)continue
      const frontFace=e===front
      const storefront=use==='shop'&&frontFace
      const civic=use==='civic'
      function interior(x:number,y:number,width:number,tall:number,tile:number,color:number){
        const u=(tile%4)/4+.003,v=.75-Math.floor(tile/4)/4+.003
        face(x,y,width,tall,.046,'rooms',color,[[u,v],[u,v+.244],[u+.244,v+.244],[u+.244,v]])
        face(x-width*.56,y-tall*.55,width*2.12,tall*2.1,.105,'glow',color)
      }
      if(use==='home'&&road.distance<90){
        for(const x of [.07,w-.07])box(x,(top(x)+.1)/2,.135,top(x)-.3,.018,.065,trim)
      }
      const bayWidth=storefront?2.45:civic?2.9:3.6
      const bays=use==='shed'?1:Math.max(1,Math.round((w-.65)/bayWidth))
      const spacing=(w-.5)/bays
      const floors=height>4.7?2:1
      const doorBay=Math.floor(bays/2)
      if(frontFace&&road.distance<80&&w>4){
        const x=variation%2===0?.21:w-.21
        const pipe=top(x)-.19
        box(x,pipe*.50+.13,.070,pipe,.052,.059,0x706f68)
        box(x,pipe+.12,.077,.106,.114,.092,0x706f68)
      }
      for(let k=0;k<bays;k++){
        const centre=.25+(k+.5)*spacing
        if(use==='shed'&&!frontFace)continue
        const hasDoor=frontFace&&k===doorBay
        if(hasDoor){
          const dw=use==='shed'?Math.min(w-.35,2.65):storefront?Math.min(spacing-.11,1.63):1.03
          face(centre-dw/2-.078,.12,dw+.156,2.16,.031,'solid',trim)
          if(storefront){
            interior(centre-dw/2,.12,dw,2.08,13,shopLight)
            face(centre-.04,.15,.08,2.03,.070,'solid',trim)
            face(centre-dw/2,.48,dw,.052,.072,'solid',trim)
          }else{
            face(centre-dw/2,.12,dw,2.08,.051,'siding',0x575955)
            if(use==='home'){
              face(centre-.33,1.31,.66,.64,.065,'glass',0xa6c0cd)
              box(centre,2.36,1.72,.12,.49,1.02,roof)
              if(variation%3){
                box(centre-.71,1.88,.18,.32,.1,.18,0x443d3c)
                face(centre-.78,1.77,.14,.22,.2,'rooms',0xffca80,lampUV)
                face(centre-1.94,.64,2.46,2.48,.21,'glow',0xffab50)
              }
            }
          }
          if(use!=='shed'){
            box(centre,.085,.99,.17,.23,.49,0x99978c)
            box(centre+dw*.34,1.08,.13,.031,.081,.043,0xcac1aa)
          }
        }
        if(use==='shed')continue
        for(let floor=0;floor<2;floor++){
          if(hasDoor&&!floor)continue
          const ww=Math.min(spacing-.31,storefront?2.21:civic?1.84:1.26)
          if(ww<.43)continue
          const y=(storefront?.66:1.04)+floor*2.59, tall=storefront?1.66:civic?1.27:1.06
          const x=centre-ww/2
          // A one-storey home gets an upper window only in a gable tall enough to fit it under the roof.
          if(floor>=floors&&(use!=='home'||y+tall+.15>Math.min(top(x),top(x+ww))))continue
          face(x-.092,y-.067,ww+.184,tall+.146,.018,'solid',0x72695f)
          face(x-.064,y-.041,ww+.128,tall+.103,.032,'solid',trim)
          if(storefront){
            interior(x,y,ww,tall,12+Math.floor(random()*4),shopLight)
          }else if(random()<(civic?.14:use==='shop'?.09:.23+variation%5*.055)){
            const light=[0xffbf76,0xffdb9c,0xf09b54,0xadceec,0xffe6c6,0xda8b51][Math.floor(random()*6)]
            interior(x,y,ww,tall,Math.floor(random()*12),light)
          }else face(x,y,ww,tall,.042,'glass',variation%3===0?0xcad3cd:0xe6e7dc)
          face(centre-.023,y,.046,tall,.063,'solid',trim)
          if(!storefront)face(x,y+tall*.72,ww,.038,.057,'solid',trim)
          if(road.distance<68)box(centre,y-.071,ww+.193,.066,.053,.088,trim)
          if(storefront)face(x,.44,ww,.16,.026,'solid',0x707877)
        }
      }
      if(frontFace&&(storefront||civic)){
        const awning=Math.min(w-.28,storefront?14:4.2)
        box(w/2,2.48,awning,.135,.54,1.08,storefront?trim:roof)
        box(w/2,2.39,awning,.055,.56,.11,0x30363c)
        if(storefront){
          const accent=cool?0x84f3ef:0xffbb60
          face((w-awning)/2,2.435,awning,.07,1.09,'rooms',accent,lampUV)
          face((w-awning)/2,1.99,awning,.96,1.1,'glow',accent)
          // A half ellipse starting at the wall follows the parking apron in short strips.
          const span=Math.min(w+5,28),cols=Math.ceil(span/2)
          function pavement(i:number,j:number){
            const [x,,z]=frame(w/2+span*(i/cols-.5),0,j*1.6)
            return [x,altitude(x,z)-.625,z]
          }
          for(let i=0;i<cols;i++)for(let j=0;j<5;j++){
            const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]]
            polygon('glow',corners.map(([u,v])=>pavement(u,v)),corners.map(([u,v])=>[u/cols,.5+v*.1]),shopLight)
          }
        }
      }
      if(name&&frontFace){
        const id=maps.signs.indexOf(name)
        const sw=Math.min(w-.28,storefront?Math.max(5,name.length*.45):Math.max(2.2,name.length*.24))
        const sh=storefront?.78:.48, y=storefront?Math.min(height-sh-.13,2.65):Math.min(height-sh-.15,2.78)
        const rows=maps.signs.length, v=1-(id+1)/rows, top=1-id/rows
        box(w/2,y+sh*.5,sw+.068,sh+.056,.057,.092,0x66615a)
        face((w-sw)/2,y,sw,sh,.111,'signs',storefront?0xffffff:0x928982,[[.999,v+.004],[.999,top-.004],[.001,top-.004],[.001,v+.004]])
        if(storefront)face(w/2-sw*.82,y-sh,sw*1.64,sh*3,.13,'glow',shopLight)
      }
    }
    const shape=points.map(([x,z])=>new T.Vector2(x,z))
    const roofTriangles=T.ShapeUtils.triangulateShape(shape,[])
    if(close&&use==='home'&&points.length===4&&variation%3!==0){
      const x=cx+main.dx*.7,z=cz+main.dz*.7,y=roofY([x,z])
      const yaw=-Math.atan2(main.dz,main.dx)
      trimBox([x,y+.29,z],yaw,.48,.86,.54,variation%2===0?0x8b6558:0x858580)
      trimBox([x,y+.73,z],yaw,.62,.105,.69,0x4e4b46)
    }
    function addRoof(vertices:number[][]){
      if(vertices.length<3)return
      const expanded=vertices.map(eave)
      if(area(vertices)>0)expanded.reverse()
      const uv=expanded.map(([x,,z])=>[(x*main.dx+z*main.dz)/2.62,(x*main.dz-z*main.dx)/2.8])
      polygon('metal',expanded,uv,roof)
    }
    // Intersect each roof triangle with the ridge so both roof pitches remain planar.
    for(const ids of roofTriangles){
      const triangle=ids.map(i=>points[i])
      for(const sign of [-1,1]){
        const face=[]
        for(let i=0;i<3;i++){
          const a=triangle[i],b=triangle[(i+1)%3]
          const u=sign*(side(a)-ridge),v=sign*(side(b)-ridge)
          if(u>=0)face.push(a)
          if((u>=0)!==(v>=0)){
            const t=u/(u-v)
            face.push([T.MathUtils.lerp(a[0],b[0],t),T.MathUtils.lerp(a[1],b[1],t)])
          }
        }
        addRoof(face)
      }
    }
  }
  const group=new T.Group()
  group.name='Tervola buildings'
  scene.add(group)
  for(const [key,chunk] of chunks){
    for(const [material,data] of chunk.surfaces){
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(data.p,3))
      geometry.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
      geometry.setAttribute('color',new T.Float32BufferAttribute(data.rgb,3))
      geometry.computeVertexNormals()
      const mesh=new T.Mesh(geometry,materials[material])
      mesh.name=`${key} ${material}`
      mesh.castShadow=['siding','brick','plaster','metal'].includes(material);mesh.receiveShadow=true
      group.add(mesh)
    }
    if(!chunk.trim.length)continue
    const mesh=new T.InstancedMesh(trimGeometry,trimMaterial,chunk.trim.length)
    chunk.trim.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,batchColor.setHex(color))
    })
    mesh.computeBoundingSphere();mesh.receiveShadow=true;group.add(mesh)
  }
}
