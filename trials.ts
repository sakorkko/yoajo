import * as T from 'three/webgpu'
import {copyPicture,createCard} from './card.js'
import {nearest,type Vehicle} from './driving.js'
import {GHOST_STEP,createGhostMesh,createRecorder,decodeGhost,encodeGhost,formatSplit,keysAt,motionAt,sampleGhost,type Pose,type SavedGhost} from './ghost.js'
import {body as felt} from './pro.js'
import {coast,type Input} from './rides.js'
import {roads} from './roads.js'
import {paint} from './stage.js'
import {groundHeight,cover} from './surfaces.js'
import {put,t} from './i18n.js'

// Closed clockwise village loop (~3.58 km, ~44% small streets and lanes) starting and finishing on Keskustie
// north of Välikuja, passing Sale, Lapinniemen koulu, Kurkiareena, the roundabout, the churches, town hall and päiväkoti.
export const route:{name:string,slug:string,start:[number,number],gates:[number,number][]}={
  name:'Kylän kierros',
  slug:'kylan-kierros',
  start:[1170.7,-629.1],
  gates:[
    [1172.5,-645.2], // 0: Keskustie start/finish (between Liikekeskus and Osuuspankki)
    [1187.9,-741],   // 1: Kurjentie before Saareksentie
    [1194,-798],     // 2: Saareksentie north
    [1234.3,-824.8], // 3: Sale service road east
    [1281.9,-773.7], // 4: Kurjentie past Sale
    [1444.7,-734.2], // 5: Kurjentie before school rear
    [1445,-639],     // 6: School rear service straight south
    [1441.1,-504.3], // 7: Itäpuolentie past Viiantie
    [1346.2,-224.9], // 8: Itäpuolentie north of Jurvanoja
    [1254.3,41.8],   // 9: Itäpuolentie before Urheilukuja
    [1295,100.1],    // 10: Urheilukuja east
    [1358.3,177.9],  // 11: Kurkiareena east side south
    [1281.5,254.4],  // 12: Kurkiareena return bend
    [1059.8,358.8],  // 13: Siltatie approaching roundabout
    [954,212],       // 14: Keskustie north of roundabout
    [960,81.4],      // 15: Kirkkokuja west
    [900.2,53.5],    // 16: M.A. Castrenintie by churches
    [934.9,-8],      // 17: Kirkkotie behind churchyard
    [1062.3,-107.8], // 18: Keskustie north past Jurvantie
    [1145.7,-279.9], // 19: Keskustie before town hall
    [1094.5,-346],   // 20: Kunnantalonkuja behind town hall
    [1149.1,-416],   // 21: Keskustie before Päiväkodintie
    [1190.9,-432.7], // 22: Päiväkodintie east
    [1223.9,-470],   // 23: Keskustan pikkutie north
    [1192,-553.7],   // 24: Keskustan pikkutie west
    [1172.5,-645.2], // 25: Finish (same as start)
  ],
}
// driving.nearest skips unnamed service roads, so fall back to town roads for snapping gates on service lanes.
function snapRoad(x:number,z:number){
  const r=nearest(x,z)
  if(r.distance<2)return {x:r.x,z:r.z,angle:r.street.angle,half:r.street.half}
  let best=Infinity,gx=x,gz=z,angle=0,half=2.5
  for(const {kind,coords,profile} of roads){
    if(kind==='cycleway'||kind==='footway')continue
    for(let i=1;i<coords.length;i++){
      const [a,b]=coords[i-1],[u,v]=coords[i],dx=u-a,dz=v-b,d=dx*dx+dz*dz
      if(!d)continue
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/d))
      const px=a+dx*t,pz=b+dz*t,dist=(x-px)**2+(z-pz)**2
      if(dist<best){best=dist;gx=px;gz=pz;angle=Math.atan2(dx,-dz);half=profile.half}
    }
  }
  return {x:gx,z:gz,angle,half}
}
type Gate={x:number,y:number,z:number,angle:number,half:number}
export const checkpoints=(gates:[number,number][])=>gates.map(([x,z],i):Gate=>{
  const road=snapRoad(x,z),n=gates.length-1
  const p=gates[i===0?n-1:i-1],q=gates[(i%n)+1]
  const dir=Math.atan2(q[0]-p[0],-(q[1]-p[1]))
  const angle=Math.cos(road.angle-dir)<0?road.angle+Math.PI:road.angle
  return {x:road.x,y:groundHeight(road.x,road.z),z:road.z,angle,half:road.half}
})
// Only the next gate counts. Gates are 7 m tall, so the helicopter has to fly through them too.
export function advance(gates:Gate[],next:number,p:T.Vector3){
  const g=gates[next]
  return g&&(p.x-g.x)**2+(p.z-g.z)**2<(g.half+1.5)**2&&p.y-g.y<7?next+1:next
}
const clock=(s:number)=>Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0')

// main.ts calls update every frame it renders, so the clock stops while the map is open. begin teleports the vehicle.
export function trials(scene:T.Scene,begin:(x:number,z:number,reverse:boolean)=>void){
  const el=(id:string)=>document.getElementById(id)!
  const glow=new T.MeshBasicMaterial({color:0x56fff0,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false})
  const curtain=new T.MeshBasicMaterial({color:0x56fff0,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide,
    map:paint(4,64,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h)
      g.addColorStop(0,'#0000');g.addColorStop(.35,'#fff5');g.addColorStop(1,'#ffff')
      c.fillStyle=g;c.fillRect(0,0,w,h)
    })})
  // Overhead chevron strip pointing down/into the gate so driving direction reads from far away at night.
  const chevTex=paint(256,64,(c,w,h)=>{
    c.clearRect(0,0,w,h);c.fillStyle='#ffffff'
    for(const ox of [32,96,160,224]){
      c.beginPath();c.moveTo(ox-22,8);c.lineTo(ox,40);c.lineTo(ox+22,8);c.lineTo(ox+22,26);c.lineTo(ox,58);c.lineTo(ox-22,26);c.closePath();c.fill()
    }
  })
  const headerMat=new T.MeshBasicMaterial({color:0x56fff0,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide,map:chevTex})
  const beamMat=new T.MeshBasicMaterial({color:0x56fff0,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide,
    map:paint(32,128,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h)
      g.addColorStop(0,'#fff0');g.addColorStop(.4,'#fff4');g.addColorStop(.82,'#fffb');g.addColorStop(1,'#fff0')
      const x=c.createLinearGradient(0,0,w,0)
      x.addColorStop(0,'#fff0');x.addColorStop(.5,'#ffff');x.addColorStop(1,'#fff0')
      c.fillStyle=g;c.fillRect(0,0,w,h);c.globalCompositeOperation='destination-in';c.fillStyle=x;c.fillRect(0,0,w,h)
    })})
  const pillar=new T.BoxGeometry(.48,8.5,.48).translate(0,4.25,0),topBar=new T.BoxGeometry(1,.46,.46).translate(0,8.5,0),panel=new T.PlaneGeometry(1,1).translate(0,.5,0)
  const headerGeo=new T.PlaneGeometry(1,1.15).translate(0,7.5,0),beamGeo=new T.PlaneGeometry(2.6,42).translate(0,21,0)
  const makeGate=(frame:T.MeshBasicMaterial,sheet:T.MeshBasicMaterial,full:boolean)=>{
    const group=new T.Group(),left=new T.Mesh(pillar,frame),right=new T.Mesh(pillar,frame)
    const bar=new T.Mesh(topBar,frame),wall=new T.Mesh(panel,sheet)
    group.add(left,right,bar,wall)
    let banner:T.Mesh|undefined,beamA:T.Mesh|undefined,beamB:T.Mesh|undefined
    if(full){
      banner=new T.Mesh(headerGeo,headerMat)
      beamA=new T.Mesh(beamGeo,beamMat);beamB=new T.Mesh(beamGeo,beamMat);beamB.rotation.y=Math.PI/2
      group.add(banner,beamA,beamB)
    }
    group.visible=false;scene.add(group)
    return {group,left,right,bar,wall,banner,beamA,beamB,frame,sheet}
  }
  const activeGate=makeGate(glow,curtain,true)
  const nextGlow=glow.clone(),nextCurtain=curtain.clone()
  nextGlow.opacity=.24;nextCurtain.opacity=.14
  const previewGate=makeGate(nextGlow,nextCurtain,false)
  const look=new T.Vector3()
  const gates=checkpoints(route.gates)
  const nUnique=gates.length-1
  const turnAngles=gates.map((_,i)=>{
    if(i===nUnique)return 0
    const p=gates[(i+nUnique-1)%nUnique],c=gates[i],q=gates[i+1]
    const u1x=c.x-p.x,u1z=c.z-p.z,u2x=q.x-c.x,u2z=q.z-c.z
    const l1=Math.hypot(u1x,u1z),l2=Math.hypot(u2x,u2z)
    if(!l1||!l2)return 0
    return Math.acos(Math.max(-1,Math.min(1,(u1x*u2x+u1z*u2z)/(l1*l2))))*180/Math.PI
  })
  // One static instanced draw call for road-surface turn chevrons before corners (no per-frame uploads).
  const roadChevTex=paint(128,128,(c,w,h)=>{
    c.clearRect(0,0,w,h);c.fillStyle='#ffffff'
    for(const oy of [18,62]){
      c.beginPath();c.moveTo(14,oy+40);c.lineTo(w/2,oy);c.lineTo(w-14,oy+40);c.lineTo(w-14,oy+58);c.lineTo(w/2,oy+18);c.lineTo(14,oy+58);c.closePath();c.fill()
    }
  })
  const chevSpots:{x:number,y:number,z:number,angle:number,color:number}[]=[]
  for(let i=1;i<nUnique;i++){
    const deg=turnAngles[i]
    if(deg<28)continue
    const p=gates[i-1],c=gates[i],q=gates[i+1]
    const len=Math.hypot(c.x-p.x,c.z-p.z)
    if(len<20)continue
    const color=deg>=70?0xff6b35:deg>=50?0xffd166:0x56fff0
    const fx=Math.sin(c.angle),fz=-Math.cos(c.angle)
    for(const back of [10,22,34]){
      if(back>=len-6)continue
      const s=snapRoad(c.x-fx*back,c.z-fz*back)
      if(Math.hypot(s.x-(c.x-fx*back),s.z-(c.z-fz*back))>3.5||cover(s.x,s.z)!=='road')continue
      const ang=Math.cos(s.angle-c.angle)<0?s.angle+Math.PI:s.angle
      const outAng=Math.atan2(q.x-c.x,-(q.z-c.z))
      const delta=Math.atan2(Math.sin(outAng-ang),Math.cos(outAng-ang))
      const mix=back===10?.24:back===22?.1:0
      chevSpots.push({x:s.x,y:groundHeight(s.x,s.z)+.05,z:s.z,angle:ang+delta*mix,color})
    }
  }
  const chevGeo=new T.PlaneGeometry(2.6,3.2).rotateX(-Math.PI/2)
  const chevMat=new T.MeshBasicMaterial({map:roadChevTex,transparent:true,opacity:.68,blending:T.AdditiveBlending,depthWrite:false,fog:true})
  const turnChevrons=new T.InstancedMesh(chevGeo,chevMat,Math.max(1,chevSpots.length))
  turnChevrons.visible=false;turnChevrons.count=chevSpots.length
  const dummy=new T.Object3D(),col=new T.Color()
  chevSpots.forEach((s,i)=>{
    dummy.position.set(s.x,s.y,s.z);dummy.rotation.set(0,-s.angle,0);dummy.updateMatrix()
    turnChevrons.setMatrixAt(i,dummy.matrix);turnChevrons.setColorAt(i,col.set(s.color))
  })
  turnChevrons.instanceMatrix.needsUpdate=true
  if(turnChevrons.instanceColor)turnChevrons.instanceColor.needsUpdate=true
  scene.add(turnChevrons)
  const ghost=createGhostMesh(scene),recorder=createRecorder(),ghostPose:Pose={x:0,y:0,z:0,angle:0}
  const card=createCard(),share=el('share')
  const splitEl=el('trialSplit'),ghostBox=el('ghost').querySelector('input')!,navEl=el('trialNav')
  let ride='',label=()=>'',body:T.Object3D|undefined,active=false,next=0,time=0,done=false,splitUntil=-1,home:{pos:T.Vector3,angle:number}|undefined
  let runSplits:number[]=[],saved:SavedGhost={}
  // A replay drives the player's vehicle along the best run, or the one before it. At the end it rolls to a stop before the player gets it back.
  let replay=false,watched='',rolling=false
  ghostBox.checked=localStorage.getItem('yoajo.ghost')!=='false'
  ghostBox.onchange=()=>{localStorage.setItem('yoajo.ghost',String(ghostBox.checked));if(!ghostBox.checked)ghost.mesh.visible=false}
  // `run` is empty for the best run and '.old' for the one it beat.
  const key=(run='')=>`yoajo.best.${route.slug}.${ride}${run}`
  const ghostKey=(run='')=>`yoajo.ghost.${route.slug}.${ride}${run}`
  const best=(run='')=>Number(localStorage.getItem(key(run)))||0
  const load=(run=''):SavedGhost=>best(run)?decodeGhost(localStorage.getItem(ghostKey(run)),gates.length,best(run)):{}
  // Recordings of slow laps were once cut short.
  const watchable=(run='')=>!!best(run)&&(load(run).samples?.length??0)/4*GHOST_STEP>=best(run)-1
  function placeGate(m:ReturnType<typeof makeGate>,i:number){
    const g=gates[i]
    if(!g){m.group.visible=false;return}
    const finish=i===gates.length-1
    m.group.position.set(g.x,g.y,g.z);m.group.rotation.y=-g.angle
    m.left.position.x=-g.half;m.right.position.x=g.half
    m.bar.scale.x=m.wall.scale.x=g.half*2;m.wall.scale.y=8.5
    m.frame.color.set(finish?0xff438e:0x56fff0);m.sheet.color.copy(m.frame.color)
    if(m.banner){
      m.banner.scale.x=g.half*2
      headerMat.color.copy(m.frame.color);beamMat.color.copy(m.frame.color)
    }
    m.group.visible=true
  }
  function show(){
    placeGate(activeGate,next)
    placeGate(previewGate,next+1)
    el('trial').classList.toggle('finish',next===gates.length-1)
  }
  function menu(){
    put(el('trialStart'),best()?'trialMenu':'trialMenuEmpty',route.name,clock(best()))
    el('replay').hidden=!watchable()
    el('replayOld').hidden=!watchable('.old')
    put(el('replayOld'),'replayOld',clock(best('.old')))
  }
  function start(again=false,run=''){
    const [x,z]=route.start,g=gates[0]
    begin(x,z,Math.cos(nearest(x,z).street.angle-Math.atan2(g.x-x,z-g.z))<0)
    const old=best(run)
    saved=load(run);replay=again;watched=run;rolling=false
    runSplits=[];recorder.reset();splitUntil=-1;splitEl.hidden=true;ghost.mesh.visible=false
    // Its shape takes a tenth of a second to make, so only for a run that has one.
    if(!replay&&saved.samples)ghost.setRide(body)
    active=true;next=0;time=replay?0:-3;done=false;home=undefined;turnChevrons.visible=true
    show()
    el('trial').hidden=false;el('trial').classList.remove('done')
    el('countdown').hidden=true
    if(replay)put(el('trialName'),'replaying')
    else put(el('trialName'),'plain',route.name)
    put(el('trialBest'),run?'previous':old?'best':'noBest',clock(old))
  }
  function quit(){
    active=rolling=false;activeGate.group.visible=previewGate.group.visible=ghost.mesh.visible=turnChevrons.visible=false
    el('trial').hidden=el('countdown').hidden=splitEl.hidden=true
    el('trial').classList.remove('finish')
    navEl.classList.remove('turn','sharp','near')
  }
  el('trialStart').onclick=()=>start()
  el('replay').onclick=()=>start(true)
  el('replayOld').onclick=()=>start(true,'.old')
  el('retry').onclick=()=>{if(active)start(replay,watched)}
  el('quit').onclick=quit
  share.onclick=async()=>{
    const text=(id:string)=>el(id).textContent!
    const outcome=await copyPicture(card.draw({route:route.name,time:text('trialTime'),result:text('trialBest'),ride:label()}))
    const words=share.querySelector('span')!
    put(words,outcome);setTimeout(()=>put(words,'share'),1500)
  }
  return {
    // Best times are kept per ride, so switching rides ends a run.
    ride(name:string,shown:()=>string,group?:T.Object3D){ride=name;label=shown;body=group;quit();menu()},
    quit,
    target:()=>active&&!done?gates[next]:undefined,
    // What the driver holds in a replay, for main.ts to play instead of the keyboard; the drive it makes keeps the engine,
    // tyres and lamps going, and `update` then puts the vehicle where the recording has it.
    keys:():Input|undefined=>active&&replay&&!done?keysAt({samples:saved.samples!,keys:saved.keys},time):rolling?coast:undefined,
    update(dt:number,v:Vehicle,input:Input,cam?:T.Camera){
      if(!active)return
      if(rolling){
        v.speed=T.MathUtils.damp(v.speed,0,1.6,dt)
        rolling=Math.abs(v.speed)>.4
      }
      time+=dt
      el('countdown').hidden=replay||time>.8
      el('countdown').textContent=time<0?String(Math.ceil(-time)):t('go')
      if(done)return
      // Hold the vehicle on the start line through the countdown, with a full bottle of nitrous; it may still rev.
      if(time<0){
        home??={pos:v.pos.clone(),angle:v.angle}
        v.pos.copy(home.pos);v.angle=home.angle;v.speed=0;v.bottle=1;v.dry=false
        ghost.mesh.visible=false
      }else{
        const {samples,splits}=saved,duration=samples?(samples.length/4-1)*GHOST_STEP:-1
        if(replay){
          if(!home){home={pos:v.pos.clone(),angle:v.angle};v.bottle=1;v.dry=false}
          const m=motionAt(samples!,time)
          v.pos.set(m.x,m.y,m.z);v.angle=m.angle;v.speed=m.speed;v.vy=m.climb;felt.yaw=m.yaw
          if(!v.ride.flies)v.slip=m.slip
        }else recorder.push(time,v.pos.x,v.pos.y,v.pos.z,v.angle,input)
        if(!replay&&ghostBox.checked&&samples&&time<=duration&&sampleGhost(samples,time,ghostPose)){
          ghost.mesh.position.set(ghostPose.x,ghostPose.y+.028,ghostPose.z)
          ghost.mesh.rotation.y=-ghostPose.angle
          ghost.mesh.visible=true
        }else ghost.mesh.visible=false
        if(advance(gates,next,v.pos)>next){
          runSplits[next]=time
          if(!replay&&splits?.[next]!==undefined){
            const s=formatSplit(time-splits[next])
            splitEl.textContent=s.text
            splitEl.className=s.ahead?'ahead':'behind'
            splitEl.hidden=false
            splitUntil=time+2
          }
          if(++next<gates.length)show()
        }
        if(replay&&time>=duration)next=gates.length
        if(time>splitUntil)splitEl.hidden=true
      }
      curtain.opacity=.55+.25*Math.sin(time*5)
      beamMat.opacity=.48+.2*Math.sin(time*4)
      headerMat.opacity=.78+.22*Math.sin(time*7)
      if(next===gates.length){
        done=true;activeGate.group.visible=previewGate.group.visible=ghost.mesh.visible=turnChevrons.visible=false;splitEl.hidden=true
        const old=best(watched),record=!replay&&(!old||time<old)
        if(replay){rolling=true;time=old}
        else card.snap(el('world') as HTMLCanvasElement)
        share.hidden=replay
        if(record){
          const beaten=localStorage.getItem(ghostKey())
          localStorage.setItem(key(),String(time))
          try{localStorage.setItem(ghostKey(),encodeGhost(time,runSplits,recorder.samples(),recorder.keys()))}catch{}
          if(old&&beaten)try{localStorage.setItem(ghostKey('.old'),beaten);localStorage.setItem(key('.old'),String(old))}catch{}
        }
        if(!replay)put(el('trialName'),'finish',route.name)
        if(replay)put(el('trialBest'),'plain',route.name)
        else if(old){
          const s=formatSplit(time-old),diff=`<span class="${s.ahead?'ahead':'behind'}">${s.text} s</span>`
          put(el('trialBest'),record?'newBestDiff':'bestDiff',clock(old),diff)
        }else put(el('trialBest'),'newBest')
        el('trial').classList.remove('finish')
        el('trial').classList.add('done');navEl.classList.remove('turn','sharp','near');menu()
      }else{
        let fx=Math.sin(v.angle),fz=-Math.cos(v.angle)
        if(cam){
          cam.getWorldDirection(look)
          const len=Math.hypot(look.x,look.z)
          if(len>.05){fx=look.x/len;fz=look.z/len}
        }
        const bear=(g:Gate)=>Math.atan2(-fz*(g.x-v.pos.x)+fx*(g.z-v.pos.z),fx*(g.x-v.pos.x)+fz*(g.z-v.pos.z))*180/Math.PI
        const g=gates[next],after=gates[next+1],dist=Math.hypot(g.x-v.pos.x,g.z-v.pos.z),deg=turnAngles[next]
        el('trialArrow').setAttribute('transform',`rotate(${bear(g).toFixed(1)} 24 24)`)
        el('trialDist').textContent=Math.round(dist)+' m'
        navEl.classList.toggle('turn',deg>=30&&deg<70&&next!==gates.length-1)
        navEl.classList.toggle('sharp',deg>=70&&next!==gates.length-1)
        navEl.classList.toggle('near',deg>=30&&dist<95&&next!==gates.length-1)
        const tick=el('trialAfter')
        tick.style.display=after?'':'none'
        if(after){
          tick.setAttribute('transform',`rotate(${bear(after).toFixed(1)} 24 24)`)
          tick.setAttribute('fill',next+1===gates.length-1?'#ff438e':'#56fff0')
        }
      }
      el('trialTime').textContent=clock(Math.max(0,time))
      el('trialGates').textContent=`${Math.min(next+1,gates.length)}/${gates.length}`
    },
  }
}
