import * as T from 'three/webgpu'
import {time} from './daytime.js'
import {season,winter} from './season.js'
import {region} from './surfaces.js'
import {onFell,upland} from './fell.js'
import {fineness,phone} from './phone.js'
import {DARK,DUSK,HEIGHTS,SQUARE,lay,type Area,type Chart} from './startMap.js'

// Squares of satellite photo from all of southern Lapland to the river valley, `public/space/<season>-<time>-<n>.avif`,
// coloured like the game's own ground: pixels, west and north edge and width in metres, and the heights between which it fades in.
const [WIDE,MIDDLE,CLOSE]=[2048,2080,2560].map(px=>px*fineness)
const SQUARES=[[WIDE,-61000,-67000,130000,1,0],[MIDDLE,-18500,-27500,52000,45000,28000],[CLOSE,...SQUARE,22000,13000]] as const,FELL=[[WIDE,...HEIGHTS[0],1,0],[CLOSE,...HEIGHTS[1],24000,15000]] as const
// Aerial photo round the place one falls to, drawn from tiles: pixels, metres in each, and its heights as above.
const NEAR=[[WIDE,4/fineness,9000,6000],[phone?2048:3072,2,phone?3600:4000,2600]] as const
// The tiles are grey, brighter and darker than 128 as the ground is against its surroundings, for the satellite photo
// to colour. They are 2048 m squares: the first and last one in each row from the north.
export const TILE=2048
// The pixels across a canvas of clouds.
const BANK=1024*fineness
const ROWS=[[3,8],[1,8],[-1,8],[-2,5],[-2,2],[-2,4],[-2,6],[3,6],[4,5],[4,5]],TOP=-5
const CLOUDS=[24000,7000,2400]
const load=async(name:string,size?:ImageBitmapOptions)=>createImageBitmap(await (await fetch(`./space/${name}.avif`)).blob(),size)
/** The detail of the i-th square from the west and the j-th from the north, counted from the world's middle, if there is one. */
export const tile=(i:number,j:number)=>{const row=ROWS[j-TOP];return row&&i>=row[0]&&i<=row[1]?load(`${i}_${j}`):undefined}
// The picture gives way to the game's own land between these heights: in the town from high up, and along the roads
// out of it, where that land is a strip 640 m wide, once the strip fills the screen.
const TOWN=[800,430],STRIP=[400,240],HIGH=[1900,900]
// The view the fall is drawn for, which is the chase camera's at rest.
const FOV=54*Math.PI/180,END=8
// The frames in which the first fall is drawn once behind the map, and how long it waits for the land in all, in ms.
const STEPS=16,PATIENCE=8000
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

/** Softens a picture's edges into the coarser one under it. */
export function feather(c:CanvasRenderingContext2D,w:number,h:number){
  c.globalCompositeOperation='destination-in'
  for(const [x,y] of [[w,0],[0,h]]){
    const g=c.createLinearGradient(0,0,x,y);g.addColorStop(0,'#0000');g.addColorStop(.12,'#000');g.addColorStop(.88,'#000');g.addColorStop(1,'#0000')
    c.fillStyle=g;c.fillRect(0,0,w,h)
  }
  c.globalCompositeOperation='source-over'
}

type View={d:number,x:number,z:number,heading:number}
/** The share of the dive by which the map has given way to the pictures. */
const MAP=.34
/** The way down from a map that shows `area` to `to`, facing `turned`: the camera's place after each ms. The map glides so that `to` comes to the middle while the fall gathers speed. */
function flight({x,z,w,h}:Area,to:{x:number,z:number},turned:number){
  const focal=innerHeight/2/Math.tan(FOV/2),from:View={d:focal*w/innerWidth,x:x+w/2,z:z+h/2,heading:0},length=900+460*Math.log(from.d/END)
  return {focal,from,length,view(ms:number):View{
    const t=ms/length,k=smoothstep(t,0,1),near=(END/from.d)**k,off=(1-smoothstep(t,0,.42))*near
    return {d:from.d*near,x:to.x+(from.x-to.x)*off,z:to.z+(from.z-to.z)*off,heading:lerp(from.heading,turned,1-(1-k)**2)}
  }}
}
/** All the ground that a dive from `area` to `to` shows before the map is gone, whichever way it turns. */
export function reach(area:Area,to:{x:number,z:number}):Area{
  const {from,length,view}=flight(area,to,Math.PI),{w,h}=area
  let [left,top,right,bottom]=[area.x,area.z,area.x+w,area.z+h]
  for(let n=0;n<=24;n++){
    const {d,x,z,heading}=view(n/24*MAP*length),half=(a:number,b:number)=>{const turn=Math.min(heading,Math.atan2(b,a));return d/from.d*(a*Math.cos(turn)+b*Math.sin(turn))/2}
    left=Math.min(left,x-half(w,h));right=Math.max(right,x+half(w,h));top=Math.min(top,z-half(h,w));bottom=Math.max(bottom,z+half(h,w))
  }
  return {x:left,z:top,w:right-left,h:bottom-top}
}

// The camera's dive to the vehicle from a map: the one the game loads behind, or the menu's. start() begins it,
// and draw() then shows each frame in place of the game's own draw, given the camera where the game wants it. hurry() is
// for a player who already drives. The pictures are layers that the browser moves by itself (Web Animations), so
// they glide on while the game is busy loading the new place.
export function createArrival(space:HTMLElement,lamps:{x:number,z:number}[]){
  const layer=<K extends 'div'|'canvas'>(parent:Element,tag:K,name='')=>{
    const el=parent.appendChild(document.createElement(tag));el.className=name
    return el
  }
  const photo=layer(space,'div'),ground=layer(photo,'div')
  // The town's pictures and the fell's, which have no size until they are painted.
  const sets=[SQUARES,FELL].map(list=>({list,squares:list.map(([px,x,z,w])=>{const el=layer(ground,'canvas');el.width=el.height=0;lay(el,x,z,w/px);return el}),aimed:'',shown:'',ready:Promise.resolve()})),[{squares}]=sets
  const near=NEAR.map(()=>layer(ground,'canvas'))
  const clouds=CLOUDS.map(()=>{const world=layer(photo,'div'),bank=layer(world,'canvas');bank.width=bank.height=BANK;return {world,bank}})
  const rim=layer(photo,'div','rim'),table=layer(space,'div')
  // The game loads behind a map in the same place, which these would cover.
  photo.hidden=true
  const cloud=drawClouds(),offset=new T.Vector3(),aim=new T.Vector3(),rest=new T.Vector3(),up=new T.Vector3(0,1,0),spot=new T.Vector3()
  let films:Animation[]=[],view=(_:number):View=>({d:0,x:0,z:0,heading:0}),length=0,top=0,low=0,run=0,left=0
  // The first fall holds still until it has been drawn once unseen, since what is new to the GPU stops the screen: what to call when it goes, since when it waits, and the frames drawn.
  let begin:(()=>void)|undefined,since=0,step=0,sharp=false

  // Street lamps at night and in the evening, on a canvas with (x, z) in its corner.
  function light(c:CanvasRenderingContext2D,x:number,z:number,metres:number){
    if(time==='day')return
    const size=Math.max(9/metres,1.2)
    c.fillStyle='#ffb566';c.globalAlpha=(metres>5?.35:.8)*(time==='night'?1:.6)
    for(const lamp of lamps)c.fillRect((lamp.x-x)/metres-size/2,(lamp.z-z)/metres-size/2,size,size)
    c.globalAlpha=1
  }
  // Gets the pictures of the season and the time of day ready. Until they are, there is no fall.
  function picture(high=false){
    const look=`${season}-${time}`,set=sets[+high]
    if(look!==set.aimed)set.ready=paint(set,set.aimed=look)
    return set.ready
  }
  async function paint(set:typeof sets[number],look:string){
    const of=season,high=set.list===FELL
    const images=await Promise.all(set.list.map(([px],n)=>load(high?`fell-${n?'near':'far'}`:`${of}-${time==='night'?'night':'day'}-${n}`,{resizeWidth:px,resizeHeight:px,resizeQuality:'high'})))
    if(look!==set.aimed)return
    for(const [n,[px,x,z,w]] of set.list.entries()){
      const el=set.squares[n],c=el.getContext('2d')!
      if(el.width!==px)el.width=el.height=px
      c.clearRect(0,0,px,px);c.drawImage(images[n],0,0,px,px);images[n].close()
      if(high&&time==='night'){c.globalCompositeOperation='multiply';c.fillStyle=DARK;c.fillRect(0,0,px,px);c.globalCompositeOperation='source-over'}
      if(time==='evening'){c.fillStyle=DUSK[of];c.fillRect(0,0,px,px)}
      if(n&&!high)light(c,x,z,w/px)
      if(n||high)feather(c,px,px)
    }
    for(const [n,{bank}] of clouds.entries()){
      const c=bank.getContext('2d')!
      c.setTransform(fineness,0,0,fineness,0,0)
      c.globalCompositeOperation='source-over';c.clearRect(0,0,1024,1024)
      // The canvas is four times the clouds' height across.
      for(let i=0;i<5;i++){const a=n*2+i*2.5,r=256*(.35+i*.22);c.drawImage(cloud,320+Math.cos(a)*r,320+Math.sin(a)*r,384,384)}
      c.globalCompositeOperation='source-atop';c.fillStyle=time==='day'?'#fff0':time==='night'?'#7690c4d8':winter?'#b7a6c8c0':'#f0c8a4b0';c.fillRect(0,0,1024,1024)
    }
    set.shown=look
  }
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
      const image=tile(i,j)
      if(image)tiles.push([i,j,image])
    }
    for(const [i,j,loading] of tiles){
      const image=await loading
      if(own!==run)return
      for(const {c,m,left,top} of sheets){c.globalCompositeOperation='overlay';c.drawImage(image,(i*TILE-left)/m,(j*TILE-top)/m,TILE/m,TILE/m)}
      image.close()
      if(!begin)await new Promise(requestAnimationFrame)
    }
    if(own!==run)return
    for(const {el,c,px,m,left,top} of sheets){
      c.globalCompositeOperation='source-over'
      // The night's pictures have the light that a map needs, and the land below has none but its lamps.
      if(time==='night'){c.fillStyle='#01030ae0';c.fillRect(0,0,px,px)}
      light(c,left,top,m);feather(c,px,px);el.style.visibility=''
    }
  }
  const begun=()=>{begin?.();begin=undefined}
  function stop(){
    begun()
    for(const film of films)film.cancel()
    films=[];run++;space.hidden=true;table.replaceChildren()
    for(const el of near)el.width=el.height=0
    document.body.classList.remove('arriving')
  }
  return {
    stop,picture,
    /** Draws the satellite photo on a map whose unit is a metre. */
    under(c:CanvasRenderingContext2D,high=false){
      const {list,squares}=sets[+high]
      for(const [n,[,x,z,w]] of list.entries())if(squares[n].width)c.drawImage(squares[n],x,z,w,w)
    },
    get on(){return films.length>0},
    /** Whether the first fall still waits. */
    get held(){return !!begin},
    /** How far the fall has come from where the pictures give way, 0, to the vehicle, 1. */
    get landed(){return films.length?1-left:1},
    /** Dives to `to`, where the vehicle faces `angle`, from the `chart` on the screen. Without a dive the chart fades away.
     *  With `off` it waits until all is ready to be drawn without a stop, and calls that as it goes. */
    start(to:{x:number,z:number},angle:number,{picture,area}:Chart,off?:()=>void){
      const high=onFell(to.x,to.z),{shown,aimed}=sets[+high]
      // From one place to the other there is no dive: the map fades.
      if(!shown||shown!==aimed||high!==upland(area.z+area.h/2)||matchMedia('(prefers-reduced-motion:reduce)').matches){
        space.animate({opacity:[1,0]},500).onfinish=()=>{stop();picture.remove()}
        off?.()
        return
      }
      stop()
      const w=innerWidth,h=innerHeight,way=flight(area,to,Math.atan2(Math.sin(angle),Math.cos(angle))),{focal}=way
      ;[top,low]=high?HIGH:Math.max(Math.abs(to.x-region.x-region.w/2)-region.w/2,Math.abs(to.z-region.z-region.h/2)-region.h/2)<-500?TOWN:STRIP
      // From here on the dive moves it, and no longer the start's own drift.
      for(const drift of picture.getAnimations())drift.cancel()
      table.append(picture)
      ;({length,view}=way)
      const times=Array.from({length:181},(_,n)=>n/180*length),views=times.map(view)
      const play=(el:Element,step:number,frame:(v:View,ms:number)=>Keyframe)=>{films.push(el.animate(views.filter((_,n)=>n%step===0).map((v,n)=>frame(v,times[n*step])),{duration:length,fill:'both'}))}
      const fade=(el:Element,opacity:(d:number,ms:number)=>number)=>play(el,4,(v,ms)=>({opacity:opacity(v.d,ms)}))
      const world=(el:Element,height=0)=>play(el,1,v=>({transform:`translate(${w/2}px,${h/2}px) rotate(${-v.heading}rad) scale(${focal/Math.max(v.d-height,1)}) translate(${-v.x}px,${-v.z}px)`}))
      world(ground);world(table)
      fade(photo,d=>smoothstep(d,low,top))
      fade(rim,d=>smoothstep(d,8000,60000))
      fade(table,(_,ms)=>1-smoothstep(ms/length,.06,MAP))
      for(const [n,{list,squares}] of sets.entries())for(const [i,el] of squares.entries()){
        el.hidden=n!==+high
        if(i&&!el.hidden)fade(el,d=>1-smoothstep(d,list[i][5],list[i][4]))
      }
      for(const [n,el] of near.entries())fade(el,d=>1-smoothstep(d,NEAR[n][3],NEAR[n][2]))
      for(const [n,{world:sky,bank}] of clouds.entries()){
        const height=CLOUDS[n],above=(d:number)=>d/height-1
        world(sky,height);lay(bank,to.x-2*height,to.z-2*height,4*height/BANK)
        fade(bank,d=>smoothstep(above(d),.02,.5)*(1-smoothstep(above(d),2,9))*.9)
      }
      space.hidden=photo.hidden=false;document.body.classList.add('arriving')
      sharp=high;if(!high)void sharpen(to.x,to.z).finally(()=>{sharp=true})
      if(off){begin=off;since=performance.now();step=0;for(const film of films)film.pause()}
    },
    hurry(){for(const film of films)film.updatePlaybackRate(6)},
    draw(camera:T.PerspectiveCamera,p:T.Vector3,fog:T.FogExp2,draw:()=>boolean){
      const ms=begin?step/STEPS*length:Number(films[0]?.currentTime??0)
      if(films.length&&!begin&&ms>=length)stop()
      if(!films.length){draw();return}
      // The new place is first drawn when the pictures cover the screen.
      if(ms<=0&&!begin)return
      const {d,x,z,heading}=view(ms),upright=Math.min(low,view(0).d*.6)
      rest.copy(camera.position);offset.subVectors(rest,p)
      camera.getWorldDirection(aim).multiplyScalar(12).add(offset)
      // The whole way the camera stands behind the vehicle as seen on the turning map, so it never rolls.
      for(const o of [offset,aim])o.applyAxisAngle(up,view(length).heading-heading)
      left=clamp(Math.log(d/END)/Math.log(upright/END),0,1)
      const close=offset.length(),tilt=1-smoothstep(left,0,1)
      // The last part, on which the camera tilts up, ends where the chase camera is, however far that is behind this vehicle.
      const height=d>upright?Math.min(d,top):close*(upright/close)**left
      // Straight down at first, with the way the vehicle faces at the top of the screen.
      spot.set(x,p.y,z).lerp(p,tilt)
      camera.position.copy(offset.divideScalar(close).lerp(up,1-tilt).setLength(height)).add(spot)
      camera.up.set(Math.sin(heading),0,-Math.cos(heading)).lerp(up,tilt)
      camera.lookAt(spot.addScaledVector(aim,tilt));camera.up.copy(up)
      const {far:reach}=camera
      camera.far=Math.max(reach,1.5*height);camera.updateProjectionMatrix()
      fog.density*=Math.min(1,60/height)
      const settled=draw()
      camera.position.copy(rest);camera.far=reach
      if(!begin)return
      if(settled&&sharp)step++
      if(step>STEPS||performance.now()-since>PATIENCE){for(const film of films)film.play();begun()}
    },
  }
}
