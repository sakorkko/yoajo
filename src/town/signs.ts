import * as T from 'three/webgpu'
import {cameraPosition,dot,faceDirection,mix,normalWorld,normalize,positionWorld,smoothstep,step,texture,vec3,vec4} from 'three/tsl'
import data from './signs.json' with {type:'json'}
import {bridgeHeight} from '../map/bridge.js'
import {lampAt,lampDir} from '../render/lights.js'
import {paint} from '../render/stage.js'
import {shovelled} from '../snow/snowpack.js'
import {groundHeight,onGrass} from '../map/surfaces.js'

// The road signs: the official drawings from signs.webp, and the boards with words painted here in the road signs' own lettering.
//
// signs.json holds a post per line, as [x, z, degrees, boards]. (x, z) lies on the road and `degrees` is the compass
// heading of the traffic that reads the boards, which stand to its right or, marked 'far', beyond the road ahead.
// The boards come from top to bottom, each as a drawing's name or as words after a mark:
//   >KEMI 43          arrow board, to the right or with < to the left; after ! a black one for a local place
//   #< 928 TERVOLA    row of a direction panel: arrow (^ < >), road numbers, place; [9231] is a blue number, + a red cross
//   =KEMI 50|LOUE 6   place names or distances, line by line; @ starts a line of road numbers
//   %^LOUE|4 E75      plate over a lane: arrow, place and road numbers
//   +^LOUE,926;>KEMI  map of a junction, or with o of a roundabout, with what lies each way
//   @4 E75            road numbers
//   -120:Louentie     street name on a plate that points that way
//   H:200 m, h:text   yellow or blue additional plate
//   ~LINE|LINE        brown board for a sight to the left
//   ~>LINE|800 m|9 km brown board for a sight off a road to the right: its name, how far the turning is and how far on from there
//   *LINE|LINE        warning of speed cameras, or with no lines just their symbol
type Post=[x:number,z:number,degrees:number,boards:string[],far?:string]

// The drawings in signs.webp, twelve to a row, with the width and height of each in metres.
const CELL=160,art:Record<string,[w:number,h:number]>={}
for(const [w,h,names] of [
  [.9,.79,'A1.1 A1.2 A4 A9 A15 A17 A18 A20.1 A27'],[.3,1,'A28.1 A28.2 A28.3'],[1.2,.76,'A29.1'],[.9,.79,'A33'],[.85,.85,'B1'],[.9,.79,'B5'],[.8,.8,'B6'],
  [.64,.64,'C2 C16 C17 C32-30 C32-40 C32-50 C32-60 C32-80 C32-100 C34-40 C35-40 C35-60 C39 D3.1'],[.5,.5,'D6 D9'],[.6,.6,'E1 E2 E5'],[.7,.39,'E6'],[1.2,.72,'E22 E23'],
  [.6,.6,'F52'],[.6,.49,'G9'],[.6,.4,'H1 H7 H8'],[.4,.4,'H9.1 H9.2 H10 H11'],[.6,.4,'H23.1'],[.5,.375,'H23.2'],
] as const)for(const name of names.split(' '))art[name]=[w,h]
const cells=Object.keys(art)

const blue='#005eb8',red='#e4002b',yellow='#ffcd00',black='#101820',green='#009775',brown='#6b3529',white='#fff'
// Pixels to the metre on the painted boards.
const M=120
type Pen=CanvasRenderingContext2D
type Face={w:number,h:number,draw:(c:Pen)=>void}
const ruler=document.createElement('canvas').getContext('2d')!
const letters=(c:Pen,cap:number)=>{c.font=`${cap*M/.7}px Liikenne`}
const wide=(text:string,cap:number)=>{letters(ruler,cap);return ruler.measureText(text).width/M}
// The drawing functions take metres. `cap` is the height of a capital, whose foot stands on y.
function write(c:Pen,text:string,x:number,y:number,cap:number,ink=white){
  letters(c,cap);c.fillStyle=ink;c.fillText(text,x*M,y*M)
}
function shape(c:Pen,fill:string,points:number[][]){
  c.fillStyle=fill;c.beginPath()
  for(const [x,y] of points)c.lineTo(x*M,y*M)
  c.fill()
}
function plate(c:Pen,x:number,y:number,w:number,h:number,fill:string,rim:string,line=.018){
  for(const [color,inset] of [[rim,0],[fill,line]] as const){
    c.fillStyle=color;c.beginPath();c.roundRect((x+inset)*M,(y+inset)*M,(w-2*inset)*M,(h-2*inset)*M,(.045-inset)*M);c.fill()
  }
}
function line(c:Pen,width:number,points:number[][]){
  c.strokeStyle=white;c.lineWidth=width*M;c.lineJoin='miter';c.beginPath()
  for(const [x,y] of points)c.lineTo(x*M,y*M)
  c.stroke()
}
// An arrow's head: its tip at (x, y), pointing along (u, v).
const head=(c:Pen,x:number,y:number,u:number,v:number,size:number)=>shape(c,white,[[x,y],[x-size*(u+v),y-size*(v-u)],[x-size*(u-v),y-size*(v+u)]])
const isRoad=(word:string)=>/^(\[?\d+]?|E\d+|\+)$/.test(word)
const shieldWidth=(road:string,h:number)=>road==='+'?h:Math.max(h,wide(road.replace(/[[\]]/g,''),h*.62)+h*.42)
const shieldsWidth=(roads:string[],h:number)=>roads.reduce((sum,road)=>sum+shieldWidth(road,h)+.05,-.05)
function shields(c:Pen,roads:string[],x:number,y:number,h:number){
  for(const road of roads){
    const w=shieldWidth(road,h)
    if(road==='+'){
      plate(c,x,y,w,h,white,white)
      c.fillStyle=red;for(const [a,b] of [[.68,.24],[.24,.68]])c.fillRect((x+(w-a*h)/2)*M,(y+(1-b)*h/2)*M,a*h*M,b*h*M)
      x+=w+.05
      continue
    }
    const text=road.replace(/[[\]]/g,''),[fill,ink]=road[0]==='E'?[green,white]:road[0]==='['?[blue,white]:road.length<3?[red,white]:[white,black]
    plate(c,x,y,w,h,fill,ink,.014)
    write(c,text,x+(w-wide(text,h*.62))/2,y+h*.81,h*.62,ink)
    x+=w+.05
  }
}

function arrowBoards(rows:string[]):Face{
  const local=rows[0][0]==='!',cap=local?.13:.2,h=local?.3:.42,tip=h*.42,gap=cap*.7
  const boards=rows.map(row=>{
    const [,side,name,number='']=/^!?([<>])(.*?)(?: (\d+))?$/.exec(row)!
    return {left:side==='<',name,number,w:wide(name,cap)+(number?wide(number,cap)+gap*1.6:0)+tip+gap*2}
  })
  const w=Math.max(...boards.map(b=>b.w))
  return {w,h:rows.length*(h+.03)-.03,draw:c=>boards.forEach(({left,name,number},i)=>{
    const y=i*(h+.03),x=(at:number)=>left?w-at:at,r=.02,foot=y+(h+cap)/2
    shape(c,white,[[x(0),y],[x(w-tip),y],[x(w),y+h/2],[x(w-tip),y+h],[x(0),y+h]])
    shape(c,local?black:blue,[[x(r),y+r],[x(w-tip-.05),y+r],[x(w-.1),y+h/2],[x(w-tip-.05),y+h-r],[x(r),y+h-r]])
    const near=wide(number,cap)
    if(left){write(c,number,tip+gap*.7,foot,cap);write(c,name,w-gap-wide(name,cap),foot,cap)}
    else{write(c,name,gap,foot,cap);write(c,number,w-tip-gap*.7-near,foot,cap)}
  })}
}

function directionPanel(rows:string[]):Face{
  const cap=.2,h=.42,pad=.12,arrow=.46,shield=.29
  const lines=rows.map(row=>{
    const words=row.slice(2).trim().split(' '),at=words.findIndex(word=>!isRoad(word)),roads=at<0?words:words.slice(0,at)
    return {way:row[1],roads,name:words.slice(roads.length).join(' ')}
  })
  // The places line up behind the widest numbers; a place without one follows its arrow.
  const middle=Math.max(...lines.map(l=>l.roads.length?shieldsWidth(l.roads,shield)+2*pad:0)),place=Math.max(...lines.map(l=>l.name?wide(l.name,cap)+2*pad:0))
  const from=(roads:string[])=>arrow+(roads.length?middle:0),widths=lines.map(({roads,name})=>from(roads)+(name?place:0))
  return {w:Math.max(...widths),h:rows.length*h,draw:c=>lines.forEach(({way,roads,name},i)=>{
    const y=i*h,w=widths[i]
    plate(c,0,y,w,h,blue,white)
    for(const x of [arrow,...roads.length&&name?[arrow+middle]:[]])line(c,.014,[[x,y],[x,y+h]])
    if(way==='^'){line(c,.05,[[arrow/2,y+h-.07],[arrow/2,y+.15]]);head(c,arrow/2,y+.06,0,-1,.11)}
    else{
      const s=way==='>'?1:-1,x=arrow/2
      line(c,.05,[[x-s*.1,y+h-.07],[x-s*.1,y+.17],[x+s*.08,y+.17]]);head(c,x+s*.17,y+.17,s,0,.1)
    }
    shields(c,roads,arrow+(middle-shieldsWidth(roads,shield))/2,y+(h-shield)/2,shield)
    write(c,name,from(roads)+pad,y+(h+cap)/2,cap)
  })}
}

function placePanel(text:string,fill=blue):Face{
  const cap=.2,pitch=.34,pad=.13
  const lines=text.split('|').map(line=>{
    if(line[0]==='@')return {roads:line.slice(1).split(' '),name:'',number:''}
    const [,name,number='']=/^(.*?)(?: (\d+))?$/.exec(line)!
    return {roads:[],name,number}
  })
  const w=2*pad+Math.max(...lines.map(({roads,name,number})=>roads.length?shieldsWidth(roads,.27):wide(name,cap)+(number?.25+wide(number,cap):0)))
  return {w,h:lines.length*pitch+pad*.9,draw:c=>{
    plate(c,0,0,w,lines.length*pitch+pad*.9,fill,white)
    lines.forEach(({roads,name,number},i)=>{
      const foot=pad*.45+i*pitch+(pitch+cap)/2
      if(roads.length)shields(c,roads,(w-shieldsWidth(roads,.27))/2,foot-cap/2-.135,.27)
      write(c,name,pad,foot,cap);write(c,number,w-pad-wide(number,cap),foot,cap)
    })
  }}
}

// Arms run from the middle to what lies each way; the reader comes from below.
function junctionMap(text:string):Face{
  const cap=.18,pitch=.29,pad=.15,arm=.42,round=text[0]==='o'
  const ways=text.slice(1).split(';').map(way=>{
    const lines=way.slice(1).split(/,(?! )/).map(words=>({words,roads:words.split(' ').every(isRoad)?words.split(' '):[]}))
    return {way:way[0],lines,w:Math.max(...lines.map(({words,roads})=>roads.length?shieldsWidth(roads,.25):wide(words,cap))),h:lines.length*pitch}
  })
  const of=(way:string)=>ways.find(w=>w.way===way),ahead=of('^'),sides=Math.max(of('<')?.h??0,of('>')?.h??0,.5)
  const half=Math.max((ahead?.w??0)/2,...ways.filter(w=>w!==ahead).map(w=>w.w+arm+.1))+pad
  const w=2*half,top=ahead?ahead.h+arm*.75+pad:pad,y=top+sides/2-(ahead?.1:0),h=Math.max(y+sides/2,y+arm)+pad
  return {w,h,draw:c=>{
    plate(c,0,0,w,h,blue,white,.022)
    if(round){
      c.strokeStyle=white;c.lineWidth=.065*M;c.beginPath();c.arc(half*M,y*M,.15*M,Math.PI*.62,Math.PI*2.38);c.stroke()
    }
    const from=round?.15:0
    line(c,.07,[[half,h-pad*.6],[half,y+from]])
    for(const {way,lines,w:width,h:tall} of ways){
      const [u,v]=way==='^'?[0,-1]:way==='<'?[-1,0]:[1,0]
      line(c,.07,[[half+u*from,y+v*from],[half+u*(arm-.09),y+v*(arm-.09)]]);head(c,half+u*arm,y+v*arm,u,v,.12)
      const x=way==='^'?half-width/2:way==='<'?half-arm-.1-width:half+arm+.1,first=way==='^'?pad*.7:y-tall/2
      lines.forEach(({words,roads},i)=>{
        const foot=first+i*pitch+(pitch+cap)/2
        if(roads.length)shields(c,roads,x+(width-shieldsWidth(roads,.25))/2,foot-cap/2-.125,.25)
        else write(c,words,x+(width-wide(words,cap))/2,foot,cap)
      })
    }
  }}
}

// A plate that hangs over a lane.
function lanePlate(text:string):Face{
  const [place,numbers]=text.slice(1).split('|'),roads=numbers.split(' '),cap=.26,w=2.6,s=text[0]==='<'?-1:1
  return {w,h:1.2,draw:c=>{
    plate(c,0,0,w,1.2,blue,white,.025)
    write(c,place,(w-wide(place,cap))/2,.46,cap)
    if(text[0]==='^'){line(c,.08,[[w/2,1.1],[w/2,.8]]);head(c,w/2,.62,0,-1,.19)}
    else{const x=w/2-s*.55;line(c,.08,[[x-s*.18,1.1],[x-s*.18,.8],[x+s*.08,.8]]);head(c,x+s*.28,.8,s,0,.19)}
    if(text[0]==='^')roads.forEach((road,i)=>shields(c,[road],[.62,w-.62][i]-shieldWidth(road,.36)/2,.7,.36))
    else shields(c,roads,w/2+s*.45-shieldsWidth(roads,.36)/2,.66,.36)
  }}
}

function label(text:string,cap:number,h:number,fill:string,rim:string,ink:string,least=0,edge=.018):Face{
  const w=Math.max(least,wide(text,cap)+cap*1.5)
  return {w,h,draw:c=>{plate(c,0,0,w,h,fill,rim,edge);write(c,text,(w-wide(text,cap))/2,(h+cap)/2,cap,ink)}}
}

function sightBoard(text:string):Face{
  const lines=text.split('|'),cap=.16,w=Math.max(...lines.map(l=>wide(l,cap)))+.75,h=lines.length*.27+.12
  return {w,h,draw:c=>{
    plate(c,0,0,w,h,brown,white)
    line(c,.06,[[.5,h/2],[.2,h/2]]);head(c,.12,h/2,-1,0,.14)
    lines.forEach((l,i)=>write(c,l,.62,.06+i*.27+(.27+cap)/2,cap))
  }}
}

function turnBoard(text:string):Face{
  const words=text.split('|'),lines=words.slice(0,-2),[near,far]=words.slice(-2),cap=.16,w=Math.max(...lines.map(l=>wide(l,cap)))+.3,top=lines.length*.27+.14,h=top+.62
  return {w,h,draw:c=>{
    plate(c,0,0,w,h,brown,white)
    lines.forEach((l,i)=>write(c,l,(w-wide(l,cap))/2,.07+i*.27+(.27+cap)/2,cap))
    line(c,.02,[[0,top],[w,top]])
    const x=w/2+.12
    line(c,.06,[[x,h-.05],[x,top+.4],[x+.3,top+.4]]);head(c,x+.4,top+.4,1,0,.12)
    write(c,near,x-.1-wide(near,cap),h-.09,cap);write(c,far,x,top+.26,cap)
  }}
}

const bend:Face={w:1.5,h:.5,draw:c=>{
  plate(c,0,0,1.5,.5,black,yellow)
  for(const x of [.1,.55,1])shape(c,yellow,[[x,.25],[x+.2,.04],[x+.4,.04],[x+.2,.25],[x+.4,.46],[x+.2,.46]])
}}

// The symbol on the warnings of speed cameras: a camera seen from its front corner, `h` high.
function camera(c:Pen,x:number,y:number,h:number){
  const at=(points:number[][])=>points.map(([a,b])=>[x+a*h,y+b*h])
  shape(c,black,at([[0,0],[.78,0],[.78,1],[0,1]]));shape(c,black,at([[.84,.3],[1.2,.18],[1.2,.82],[.84,.7]]))
  for(const [fill,r] of [[yellow,.26],[black,.17]] as const){c.fillStyle=fill;c.beginPath();c.arc((x+.36*h)*M,(y+.56*h)*M,r*h*M,0,7);c.fill()}
  shape(c,yellow,at([[.12,.09],[.34,.09],[.34,.2],[.12,.2]]))
}
function cameraBoard(text:string):Face{
  if(!text)return {w:1.15,h:1,draw:c=>{plate(c,0,0,1.15,1,yellow,black,.03);camera(c,.2,.18,.64)}}
  const lines=text.split('|'),cap=.16,w=Math.max(...lines.map(l=>wide(l,cap)))+.2,h=lines.length*.29+.36
  return {w,h,draw:c=>{
    plate(c,0,0,w,h,yellow,black,.025)
    lines.forEach((l,i)=>write(c,l,.1,.1+cap+i*.29,cap,black))
    write(c,'Poliisi',.1,h-.12,.085,black);camera(c,w-.46,h-.36,.27)
  }}
}

/** The face of a board, or of rows that share a panel, one to a line. */
function face(text:string):Face{
  const rest=text.slice(text.indexOf(':')+1)
  switch(text[0]){
    case '!':case '<':case '>':return arrowBoards(text.split('\n'))
    case '#':return directionPanel(text.split('\n'))
    case '=':return placePanel(text.slice(1))
    case '%':return lanePlate(text.slice(1))
    case '+':case 'o':return junctionMap(text)
    case '@':{
      const roads=text.slice(1).split(' '),w=shieldsWidth(roads,.36)
      return {w,h:.36,draw:c=>shields(c,roads,0,0,.36)}
    }
    case '-':return label(rest,.13,.22,'#f4f2e6','#f4f2e6',black)
    case 'h':return label(rest,.075,.2,blue,white,white,.5)
    case '~':return text[1]==='>'?turnBoard(text.slice(2)):sightBoard(text.slice(1))
    case '*':return cameraBoard(text.slice(1))
    case '«':return bend
    // The town's name continues the sign of the built-up area above it.
    case 'H':return rest==='TERVOLA'?label(rest,.17,.34,yellow,black,black,1.2,.025):label(rest,.12,.27,yellow,red,black,.6,.025)
  }
  throw new Error('No such sign: '+text)
}

type Standing={foot:T.Vector3,yaw:number,boards:string[],hung?:boolean,road?:number}
const standing:Standing[]=[]
/** Has `addSigns` draw a post of boards, written as in signs.json, that faces local +z when turned by `yaw`. Boards that are `hung` have no post, and `foot` is their lower edge. */
export function signpost(foot:T.Vector3,yaw:number,boards:string[],hung=false){standing.push({foot:foot.clone(),yaw,boards,hung})}

// Where a post from signs.json stands: on the first open grass outward from the road, further in the wider its boards are.
// Where paving is in the way it moves back along the road, or a street name to the other side.
function site([x,z,degrees,boards,far]:Post,width:number){
  const ahead=degrees*Math.PI/180,places=far?[[0,0]]:boards[0][0]==='-'?[[0,90],[0,-90]]:[[0,90],[6,90],[12,90],[18,90],[24,90],[0,-90]]
  for(const [back,turn] of places){
    const a=ahead+turn*Math.PI/180,u=Math.sin(a),w=-Math.cos(a),px=x-Math.sin(ahead)*back,pz=z+Math.cos(ahead)*back
    const free=(d:number)=>onGrass(px+u*d,pz+w*d)&&bridgeHeight(px+u*d,pz+w*d)===undefined
    for(let d=1;d<(far?18:8);d+=.25)if(free(d)){
      const out=d+([.6+(far?0:width/2),.6,.2].find(more=>free(d+more))??0)
      return {foot:new T.Vector3(px+u*out,groundHeight(px+u*out,pz+w*out),pz+w*out),road:groundHeight(px,pz)}
    }
  }
}

const panels='#<>!=+o~*'
/** Draws every sign, those that `signpost` collected included, as one mesh of boards and one of posts. */
export function addSigns(scene:T.Scene,drawings:HTMLImageElement){
  // Rows of one panel, and arrow boards on the same posts, are one face.
  const joined=(boards:string[])=>boards.reduce<string[]>((all,b)=>{
    const last=all.at(-1)
    if(last&&(b[0]==='#'&&last[0]==='#'||'<>!'.includes(b[0])&&'<>!'.includes(last[0])))all[all.length-1]=last+'\n'+b
    else all.push(b)
    return all
  },[])
  const faces=new Map<string,Face&{x:number,y:number}>()
  const size=(name:string)=>{
    const known=art[name]
    if(known)return known
    let f=faces.get(name)
    if(!f)faces.set(name,f={...face(name),x:0,y:0})
    return [f.w,f.h]
  }
  const own=standing.flatMap(s=>s.boards.includes('E1')?[s.foot]:[])
  for(const [x,z,degrees,boards,far] of data as Post[]){
    // The town's own crossings carry their signs already.
    const kept=own.some(p=>Math.hypot(p.x-x,p.z-z)<14)?boards.filter(b=>b!=='E1'):boards
    if(!kept.length)continue
    const list=joined(kept),place=site([x,z,degrees,list,far],Math.max(...list.map(b=>size(b)[0])))
    if(place)standing.push({...place,yaw:-degrees*Math.PI/180,boards:list})
  }
  for(const s of standing)for(const b of s.boards)size(b)
  // Pack the painted faces in shelves under the drawings.
  const width=2048,gap=6
  let x=0,y=drawings.height+gap,shelf=0
  for(const f of [...faces.values()].sort((a,b)=>b.h-a.h)){
    const w=Math.ceil(f.w*M)+gap,h=Math.ceil(f.h*M)+gap
    if(x+w>width){x=0;y+=shelf;shelf=0}
    f.x=x;f.y=y;x+=w;shelf=Math.max(shelf,h)
  }
  const height=y+shelf
  const map=paint(width,height,c=>{
    c.drawImage(drawings,0,0)
    for(const f of faces.values()){c.save();c.translate(f.x,f.y);f.draw(c);c.restore()}
  })

  const board={at:[] as number[],normal:[] as number[],uv:[] as number[],index:[] as number[]},poles:T.Matrix4[]=[]
  // One board: its middle, the way it faces, and the side its face is drawn on.
  function quad(name:string,middle:T.Vector3,yaw:number){
    const cell=cells.indexOf(name),f=faces.get(name),[w,h]=size(name),side=Math.max(w,h)
    // A drawing fills its square cell from edge to edge the longer way.
    const [bw,bh,u,v,uw,uh]=f?[w,h,f.x,f.y,w*M,h*M]:[side,side,cell%12*CELL,Math.floor(cell/12)*CELL,CELL,CELL]
    const i=board.at.length/3,rx=Math.cos(yaw),rz=-Math.sin(yaw)
    for(const [a,b] of [[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]]){
      board.at.push(middle.x+rx*a*bw,middle.y+b*bh,middle.z+rz*a*bw)
      board.normal.push(Math.sin(yaw),0,Math.cos(yaw))
      board.uv.push((u+(a+.5)*uw)/width,1-(v+(.5-b)*uh)/height)
    }
    board.index.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  const pole=(x:number,y:number,z:number,tall:number)=>poles.push(new T.Matrix4().makeScale(1,tall+.5,1).setPosition(x,y+tall/2-.25,z))
  for(const {foot,yaw,boards,hung,road=foot.y} of standing){
    // The plough's bank is cut low before the boards, towards whoever reads them, but not so low that a verge or an island shows.
    if(!hung)shovelled.push([foot.x,foot.z,1.2,foot.x+Math.sin(yaw)*9,foot.z+Math.cos(yaw)*9,.4])
    const facing=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw)),right=new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw))
    if(boards[0][0]==='-'){
      // Street names stick out from the top of their post like flags and read from both sides.
      boards.forEach((name,i)=>{
        const a=parseInt(name.slice(1))*Math.PI/180,way=new T.Vector3(Math.sin(a),0,-Math.cos(a)),out=new T.Vector3(Math.cos(a),0,Math.sin(a))
        const middle=foot.clone().addScaledVector(way,size(name)[0]/2+.03).setY(foot.y+2.86-.24*i)
        for(const s of [1,-1])quad(name,middle.clone().addScaledVector(out,s*.008),Math.atan2(s*out.x,s*out.z))
      })
      pole(foot.x,foot.y,foot.z,3)
      continue
    }
    const first=boards[0],low=hung?0:panels.includes(first[0])?1.4:first==='D3.1'?1.52:first==='«'||first.startsWith('A28')?.9:1.9
    const w=Math.max(...boards.map(b=>size(b)[0]))
    // Down a bank the boards still show over the road's edge.
    let y=Math.max(foot.y,road-.2)+low
    for(const b of [...boards].reverse()){
      const h=size(b)[1]
      quad(b,foot.clone().setY(y+h/2).addScaledVector(facing,.045),yaw)
      y+=h+.02
    }
    if(hung)continue
    const count=w>3?4:w>2?3:w>1.05?2:1
    for(let i=0;i<count;i++){
      const at=foot.clone().addScaledVector(right,count<2?0:(i/(count-1)-.5)*w*.78)
      pole(at.x,Math.min(foot.y,groundHeight(at.x,at.z)),at.z,y-foot.y-.08)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(board.at,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(board.normal,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(board.uv,2))
  geometry.setIndex(board.index)
  const material=new T.MeshStandardNodeMaterial({alphaTest:.5,side:T.DoubleSide,roughness:.6}),front=step(0,faceDirection),drawn=texture(map)
  // The backs are bare metal. The faces throw the headlights straight back, so they glare at a camera near the car.
  const ray=positionWorld.sub(lampAt),far=ray.length(),to=ray.div(far)
  const glint=smoothstep(.86,.97,dot(to,lampDir)).mul(smoothstep(170,25,far)).mul(smoothstep(.93,.995,dot(normalize(positionWorld.sub(cameraPosition)),to)))
  material.colorNode=vec4(mix(vec3(.34,.36,.38),drawn.rgb,front),drawn.a)
  material.emissiveNode=drawn.rgb.mul(front).mul(glint.mul(.75).add(.015))
  const steel=new T.MeshStandardMaterial({color:0x929da2,roughness:.6,metalness:.2})
  const tube=new T.CylinderGeometry(.03,.03,1,8,1,true),posts=new T.BufferGeometry(),count=tube.attributes.position.count
  const at=new Float32Array(poles.length*count*3),normal=new Float32Array(at.length),index:number[]=[]
  poles.forEach((matrix,i)=>{
    at.set(tube.attributes.position.clone().applyMatrix4(matrix).array,i*count*3)
    normal.set(tube.attributes.normal.array,i*count*3)
    for(const k of tube.index!.array)index.push(k+i*count)
  })
  posts.setAttribute('position',new T.BufferAttribute(at,3));posts.setAttribute('normal',new T.BufferAttribute(normal,3));posts.setIndex(index)
  // A thin board would streak itself with its own shadow.
  material.receivedShadowPositionNode=positionWorld.add(normalWorld.mul(.12))
  for(const mesh of [new T.Mesh(geometry,material),new T.Mesh(posts,steel)]){
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
  }
}
