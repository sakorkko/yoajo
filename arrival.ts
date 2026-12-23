import * as T from 'three/webgpu'
import {day,onDay} from './daytime.js'
import {winter} from './season.js'
import {region} from './surfaces.js'

// Squares of satellite photo from all of southern Lapland to the river valley, `public/space/<season>-<time>-<n>.avif`,
// coloured like the game's own ground: pixels, west and north edge and width in metres, and the heights between which it fades in.
const SQUARES=[[2048,-61000,-67000,130000,1,0],[2080,-18500,-27500,52000,45000,28000],[2560,-5300,-14300,25600,22000,13000]] as const
// Aerial photo round the place one falls to, drawn from tiles: pixels, metres in each, and its heights as above.
const NEAR=[[2048,4,9000,6000],[3072,2,4000,2600]] as const
// The tiles are grey, brighter and darker than 128 as the ground is against its surroundings, for the satellite photo
// to colour. They are 2048 m squares: the first and last one in each row from the north.
const TILE=2048,ROWS=[[3,8],[1,8],[0,8],[-2,5],[-2,2],[-2,4],[-2,6],[3,6],[4,5],[4,5]],TOP=-5
const CLOUDS=[24000,7000,2400]
// The picture gives way to the game's own land between these heights: in the town from high up, and along the roads
// out of it, where that land is a strip 640 m wide, once the strip fills the screen.
const TOWN=[800,430],STRIP=[400,240]
// The view the fall is drawn for, which is the chase camera's at rest, and how long the map takes to fill the screen.
const FOV=54*Math.PI/180,GROW=650,END=8
const {lerp,smoothstep,clamp}=T.MathUtils

// A ragged bank of clouds: patches of noise in five sizes, each thinning out towards its edge.
function drawClouds(){
  const cloud=document.createElement('canvas'),c=cloud.getContext('2d')!,n=512,image=c.createImageData(n,n)
  const noise=Float32Array.from({length:4096},Math.random),at=(x:number,y:number)=>noise[(y&63)*64+(x&63)]
  const value=(x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y),u=smoothstep(x-i,0,1),v=smoothstep(y-j,0,1)
    return lerp(lerp(at(i,j),at(i+1,j),u),lerp(at(i,j+1),at(i+1,j+1),u),v)
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let sum=0
    for(let o=0;o<5;o++)sum+=value(x/n*6*2**o+o*17,y/n*9*2**o+o*31)/2**(o+1)
    const edge=smoothstep(Math.hypot(x/n-.5,y/n-.5),.12,.5)
    image.data.set([255,255,255,235*smoothstep(sum-.4*edge,.33,.72)],(y*n+x)*4)
  }
  cloud.width=cloud.height=n
  c.putImageData(image,0,0)
  return cloud
}

/** The map as it lies on the screen when the player picks a place: its picture, where it is and what it shows in metres. */
export type Chart={picture:HTMLCanvasElement,box:DOMRect,area:{x:number,z:number,w:number,h:number}}
type View={d:number,x:number,z:number,heading:number,left:number,top:number}

// The camera's fall to the vehicle, from space or from the map, which first grows to fill the screen. start() begins it,
// and draw() then shows each frame in place of the game's own draw, given the camera where the game wants it. hurry() is
// for a player who already drives. The pictures are layers that the browser moves by itself (Web Animations), so
// they glide on while the game is busy loading the new place.
export function createArrival(space:HTMLElement,lamps:{x:number,z:number}[]){
  const layer=<K extends 'div'|'canvas'>(parent:Element,tag:K,name='')=>{
    const el=parent.appendChild(document.createElement(tag));el.className=name
    return el
  }
  const dusk=layer(space,'div','veil'),photo=layer(space,'div'),ground=layer(photo,'div')
  // Puts a canvas where it belongs in the world, whose unit is a metre.
  const lay=(canvas:HTMLCanvasElement,x:number,z:number,metres:number)=>{canvas.style.transform=`translate(${x}px,${z}px) scale(${metres})`}
  const squares=SQUARES.map(([px,x,z,w])=>{const el=layer(ground,'canvas');el.width=el.height=px;lay(el,x,z,w/px);return el})
  const near=NEAR.map(()=>layer(ground,'canvas'))
  const clouds=CLOUDS.map(()=>{const world=layer(photo,'div'),bank=layer(world,'canvas');bank.width=bank.height=1024;return {world,bank}})
  const rim=layer(photo,'div','veil rim'),table=layer(space,'div')
  const cloud=drawClouds(),offset=new T.Vector3(),ahead=new T.Vector3(),rest=new T.Vector3(),up=new T.Vector3(0,1,0),settled=new T.Quaternion(),spot=new T.Vector3()
  let films:Animation[]=[],view=(_:number):View=>({d:0,x:0,z:0,heading:0,left:0,top:0}),grow=0,length=0,high=0,low=0,run=0,aimed='',shown=''

  // Softens a canvas's edges into the coarser picture under it.
  function feather(c:CanvasRenderingContext2D,n:number){
    c.globalCompositeOperation='destination-in'
    for(const [x,y] of [[n,0],[0,n]]){
      const g=c.createLinearGradient(0,0,x,y);g.addColorStop(0,'#0000');g.addColorStop(.12,'#000');g.addColorStop(.88,'#000');g.addColorStop(1,'#0000')
      c.fillStyle=g;c.fillRect(0,0,n,n)
    }
    c.globalCompositeOperation='source-over'
  }
  // Street lamps at night, on a canvas with (x, z) in its corner.
  function light(c:CanvasRenderingContext2D,x:number,z:number,metres:number){
    if(day)return
    const size=Math.max(9/metres,1.2)
    c.fillStyle='#ffb566';c.globalAlpha=metres>5?.35:.8
    for(const lamp of lamps)c.fillRect((lamp.x-x)/metres-size/2,(lamp.z-z)/metres-size/2,size,size)
    c.globalAlpha=1
  }
  const load=async(name:string)=>createImageBitmap(await (await fetch(`./space/${name}.avif`)).blob())
  // Gets the pictures of the season and the time of day ready. Until they are, there is no fall.
  async function picture(){
    const look=`${winter?'winter':'summer'}-${day?'day':'night'}`
    if(look===aimed)return
    aimed=look
    const images=await Promise.all(SQUARES.map((_,n)=>load(`${look}-${n}`)))
    if(look!==aimed)return
    for(const [n,[px,x,z,w]] of SQUARES.entries()){
      const c=squares[n].getContext('2d')!
      c.clearRect(0,0,px,px);c.drawImage(images[n],0,0);images[n].close()
      if(n){light(c,x,z,w/px);feather(c,px)}
    }
    for(const [n,{bank}] of clouds.entries()){
      const c=bank.getContext('2d')!
      c.globalCompositeOperation='source-over';c.clearRect(0,0,1024,1024)
      // The canvas is four times the clouds' height across.
      for(let i=0;i<5;i++){const a=n*2+i*2.5,r=256*(.35+i*.22);c.drawImage(cloud,320+Math.cos(a)*r,320+Math.sin(a)*r,384,384)}
      c.globalCompositeOperation='source-atop';c.fillStyle=day?'#fff0':'#7690c4d8';c.fillRect(0,0,1024,1024)
    }
    shown=look
  }
  onDay(()=>void picture())
  // Draws the aerial photo round (x, z), a tile a frame, and shows it when all of it is there.
  async function sharpen(x:number,z:number){
    const own=++run,[,bx,bz,bw]=SQUARES[2],scale=bw/SQUARES[2][0],tiles:[number,number,Promise<ImageBitmap>][]=[]
    const sheets=NEAR.map(([px,m],n)=>{
      const left=Math.round(x/m-px/2)*m,top=Math.round(z/m-px/2)*m,el=near[n],c=el.getContext('2d')!
      el.width=el.height=px;el.style.visibility='hidden';lay(el,left,top,m)
      c.drawImage(squares[2],(left-bx)/scale,(top-bz)/scale,px*m/scale,px*m/scale,0,0,px,px)
      return {el,c,px,m,left,top}
    })
    const [{left,top,px,m}]=sheets
    for(let j=Math.floor(top/TILE);j*TILE<top+px*m;j++)for(let i=Math.floor(left/TILE);i*TILE<left+px*m;i++){
      const row=ROWS[j-TOP]
      if(row&&i>=row[0]&&i<=row[1])tiles.push([i,j,load(`${i}_${j}`)])
    }
    for(const [i,j,tile] of tiles){
      const image=await tile
      if(own!==run)return
      for(const {c,m,left,top} of sheets){c.globalCompositeOperation='overlay';c.drawImage(image,(i*TILE-left)/m,(j*TILE-top)/m,TILE/m,TILE/m)}
      image.close()
      await new Promise(requestAnimationFrame)
    }
    if(own!==run)return
    for(const {el,c,px,m,left,top} of sheets){c.globalCompositeOperation='source-over';light(c,left,top,m);feather(c,px);el.style.visibility=''}
  }
  function stop(){
    for(const film of films)film.cancel()
    films=[];run++;space.hidden=true;table.replaceChildren()
    for(const el of near)el.width=el.height=0
    document.body.classList.remove('arriving')
  }
  return {
    stop,picture,
    get on(){return films.length>0},
    /** Falls to `to`, where the vehicle faces `angle`: from space, or from the `chart` the player clicked on. */
    start(to:{x:number,z:number},angle:number,chart?:Chart){
      stop()
      if(!shown||shown!==aimed||matchMedia('(prefers-reduced-motion:reduce)').matches)return
      const w=innerWidth,h=innerHeight,focal=h/2/Math.tan(FOV/2),turned=-Math.atan2(Math.sin(angle),Math.cos(angle))
      let from:View={d:100000*focal/Math.max(w,h),x:to.x,z:to.z,heading:turned+.9,left:w/2,top:h/2}
      let first=from
      grow=0;[high,low]=Math.max(Math.abs(to.x-region.x-region.w/2)-region.w/2,Math.abs(to.z-region.z-region.h/2)-region.h/2)<-500?TOWN:STRIP
      if(chart){
        const {box,area}=chart,full=Math.max(w/area.w,h/area.h),centre=(v:number,at:number,size:number,seen:number)=>clamp(v,at+seen/2,at+size-seen/2)
        first={d:focal*area.w/box.width,x:area.x+area.w/2,z:area.z+area.h/2,heading:0,left:box.left+box.width/2,top:box.top+box.height/2}
        from={d:focal/full,x:centre(to.x,area.x,area.w,w/full),z:centre(to.z,area.z,area.h,h/full),heading:0,left:w/2,top:h/2}
        grow=GROW
        const {picture}=chart
        picture.style.width=area.w+'px';picture.style.height=area.h+'px';picture.style.transform=`translate(${area.x}px,${area.z}px)`
        table.append(picture)
      }
      const fall=900+285*Math.log(from.d/END)
      length=grow+fall
      view=ms=>{
        if(ms<grow){
          const k=smoothstep(ms/grow,0,1)
          return {d:first.d**(1-k)*from.d**k,x:lerp(first.x,from.x,k),z:lerp(first.z,from.z,k),heading:0,left:lerp(first.left,w/2,k),top:lerp(first.top,h/2,k)}
        }
        const k=smoothstep((ms-grow)/fall,0,1),d=from.d*(END/from.d)**k,off=(1-smoothstep(k,0,.6))*d/from.d
        return {d,x:to.x+(from.x-to.x)*off,z:to.z+(from.z-to.z)*off,heading:lerp(from.heading,turned,1-(1-k)**2),left:w/2,top:h/2}
      }
      const times=Array.from({length:181},(_,n)=>n/180*length),views=times.map(view)
      const play=(el:Element,step:number,frame:(v:View,ms:number)=>Keyframe)=>{films.push(el.animate(views.filter((_,n)=>n%step===0).map((v,n)=>frame(v,times[n*step])),{duration:length,fill:'both'}))}
      const fade=(el:Element,opacity:(d:number,ms:number)=>number)=>play(el,4,(v,ms)=>({opacity:opacity(v.d,ms)}))
      const world=(el:Element,height=0)=>play(el,1,v=>({transform:`translate(${v.left}px,${v.top}px) rotate(${-v.heading}rad) scale(${focal/Math.max(v.d-height,1)}) translate(${-v.x}px,${-v.z}px)`}))
      world(ground);world(table)
      fade(dusk,(_,ms)=>ms<grow?lerp(.6,1,smoothstep(ms/grow,0,.3)):0)
      fade(photo,(d,ms)=>ms<grow?0:smoothstep(d,low,high))
      fade(rim,d=>smoothstep(d,8000,60000))
      if(chart)fade(table,(_,ms)=>1-smoothstep((ms-grow)/fall,.06,.34))
      for(const [n,el] of squares.entries())if(n)fade(el,d=>1-smoothstep(d,SQUARES[n][5],SQUARES[n][4]))
      for(const [n,el] of near.entries())fade(el,d=>1-smoothstep(d,NEAR[n][3],NEAR[n][2]))
      for(const [n,{world:sky,bank}] of clouds.entries()){
        const height=CLOUDS[n],above=(d:number)=>d/height-1
        world(sky,height);lay(bank,to.x-2*height,to.z-2*height,4*height/1024)
        fade(bank,d=>smoothstep(above(d),.02,.5)*(1-smoothstep(above(d),2,9))*.9)
      }
      space.hidden=false;document.body.classList.add('arriving')
      void sharpen(to.x,to.z)
    },
    hurry(){for(const film of films)film.updatePlaybackRate(6)},
    draw(camera:T.PerspectiveCamera,p:T.Vector3,fog:T.FogExp2,draw:()=>void){
      const ms=Number(films[0]?.currentTime??0)
      if(films.length&&ms>=length)stop()
      if(!films.length){draw();return}
      // The new place is first drawn when the pictures cover the screen.
      if(ms<=grow*.35)return
      const {d,x,z,heading}=view(Math.max(ms,grow)),upright=Math.min(300,view(grow).d*.6)
      rest.copy(camera.position);settled.copy(camera.quaternion);offset.subVectors(rest,p)
      const close=offset.length(),left=clamp(Math.log(d/END)/Math.log(upright/END),0,1),tilt=1-smoothstep(left,0,1)
      // The last part, on which the camera tilts up, ends where the chase camera is, however far that is behind this vehicle.
      const height=d>upright?Math.min(d,high):close*(upright/close)**left
      // Straight down at first, with the way the vehicle faces at the top of the screen.
      spot.set(x,p.y,z).lerp(p,tilt)
      camera.position.copy(offset.divideScalar(close).lerp(up,1-tilt).setLength(height)).add(spot)
      camera.up.set(Math.sin(heading),0,-Math.cos(heading)).lerp(up,tilt)
      camera.lookAt(spot);camera.quaternion.slerp(settled,tilt**4);camera.up.copy(up)
      const {far:reach}=camera
      camera.far=Math.max(reach,1.5*height);camera.updateProjectionMatrix()
      fog.density*=Math.min(1,60/height)
      draw()
      camera.position.copy(rest);camera.far=reach
    },
  }
}
