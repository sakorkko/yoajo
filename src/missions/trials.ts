import * as T from 'three/webgpu'
import {copyPicture,createCard} from '../ui/card.js'
import {courses,nameOf,suits,type Course,type Gate as Place} from './courses.js'
import {nearest,type Vehicle} from '../rides/driving.js'
import {GHOST_STEP,createGhostMesh,createRecorder,decodeGhost,encodeGhost,formatSplit,keysAt,motionAt,sampleGhost,type Pose,type SavedGhost} from './ghost.js'
import {body as felt} from '../rides/pro.js'
import {coast,rides,type GarageName,type Input,type RideName} from '../rides/rides.js'
import {score} from './results.js'
import {climbRecord,hillName,wayUp,worth,type Climbs} from './climb.js'
import {hills} from '../../server/hills.js'
import {hold,type RunPanel} from '../ui/runPanel.js'
import {roads} from '../map/roads.js'
import {paint} from '../render/stage.js'
import {winter} from '../weather/season.js'
import {groundHeight,cover} from '../map/surfaces.js'
import {cut} from '../weather/timelapse.js'
import {decimal,put,t,type Key} from '../page/i18n.js'

// driving.nearest skips unnamed service roads, so fall back to town roads for snapping gates on service lanes.
function snapRoad(x:number,z:number){
  const r=nearest(x,z)
  if(r.distance<2)return {x:r.x,z:r.z,angle:r.street.angle,half:r.street.half}
  let best=Infinity,gx=x,gz=z,angle=0,half=2.5
  for(const {kind,coords,profile} of roads){
    if(['cycleway','footway','path','bridleway'].includes(kind))continue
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
/** A gate stands across the road nearest to it, or, where it says how wide it is itself, right there across the way. */
export const checkpoints=(gates:Place[])=>gates.map(([x,z,wide],i):Gate=>{
  const n=gates.length-1,p=gates[i===0?n-1:i-1],q=gates[(i%n)+1]
  const dir=Math.atan2(q[0]-p[0],-(q[1]-p[1]))
  if(wide)return {x,y:groundHeight(x,z),z,angle:dir,half:wide}
  const road=snapRoad(x,z),angle=Math.cos(road.angle-dir)<0?road.angle+Math.PI:road.angle
  return {x:road.x,y:groundHeight(road.x,road.z),z:road.z,angle,half:road.half}
})
// Only the next gate counts. Gates are 7 m tall, so the helicopter has to fly through them too.
export function advance(gates:Gate[],next:number,p:T.Vector3){
  const g=gates[next]
  return g&&(p.x-g.x)**2+(p.z-g.z)**2<(g.half+1.5)**2&&p.y-g.y<7?next+1:next
}
const clock=(s:number)=>Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0')

/** A beam that shows a place from afar: two sheets of light that cross. */
export function lightBeam(){
  const material=new T.MeshBasicMaterial({color:0x56fff0,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide,
    map:paint(32,128,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h)
      g.addColorStop(0,'#fff0');g.addColorStop(.4,'#fff4');g.addColorStop(.82,'#fffb');g.addColorStop(1,'#fff0')
      const x=c.createLinearGradient(0,0,w,0)
      x.addColorStop(0,'#fff0');x.addColorStop(.5,'#ffff');x.addColorStop(1,'#fff0')
      c.fillStyle=g;c.fillRect(0,0,w,h);c.globalCompositeOperation='destination-in';c.fillStyle=x;c.fillRect(0,0,w,h)
    })})
  const sheet=new T.PlaneGeometry(2.6,42).translate(0,21,0),sheets=[0,1].map(()=>new T.Mesh(sheet,material))
  sheets[1].rotation.y=Math.PI/2
  return {material,sheets}
}

/** What main.ts does for a run. */
type Page={
  /** Puts the vehicle, repaired, on the road there, or exactly there, with the menu closed. */
  begin(x:number,z:number,reverse:boolean):void
  pose(at:[x:number,z:number,angle:number]):void
  fetch(name:GarageName):Promise<void>
  /** Puts the player in a ride that `fetch` has built, until `giveBack` returns their own. */
  lend(name:GarageName):void
  giveBack():void
  /** What such a ride's times and ghosts are kept under besides its name, by how the player drives it. */
  handled(ride:RideName):string
  named(ride:RideName):string
  toWinter():void
  /** Shows all of a way on the menu's map. */
  look(way:Course['way']):void
  climb:Climbs
}
// Past this many metres a ghost takes a sample less often, so that it fits in the storage.
const LONG=1e4
const PICK='yoajo.course'

// main.ts calls update every frame it renders, so the clock stops while the map is open.
export function trials(scene:T.Scene,panel:RunPanel,page:Page){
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
  const pillar=new T.BoxGeometry(.48,8.5,.48).translate(0,4.25,0),topBar=new T.BoxGeometry(1,.46,.46).translate(0,8.5,0),sheet=new T.PlaneGeometry(1,1).translate(0,.5,0)
  const headerGeo=new T.PlaneGeometry(1,1.15).translate(0,7.5,0),beam=lightBeam()
  const makeGate=(frame:T.MeshBasicMaterial,curtain:T.MeshBasicMaterial,full:boolean)=>{
    const group=new T.Group(),left=new T.Mesh(pillar,frame),right=new T.Mesh(pillar,frame)
    const bar=new T.Mesh(topBar,frame),wall=new T.Mesh(sheet,curtain)
    group.add(left,right,bar,wall)
    let banner:T.Mesh|undefined
    if(full){
      banner=new T.Mesh(headerGeo,headerMat)
      group.add(banner,...beam.sheets)
    }
    group.visible=false;scene.add(group)
    return {group,left,right,bar,wall,banner,frame,curtain}
  }
  const activeGate=makeGate(glow,curtain,true)
  const nextGlow=glow.clone(),nextCurtain=curtain.clone()
  nextGlow.opacity=.24;nextCurtain.opacity=.14
  const previewGate=makeGate(nextGlow,nextCurtain,false)
  // The course that is driven, and its gates, which are worked out as it starts: the ice lies there only in winter.
  let course=courses[0],gates:Gate[]=[],turnAngles:number[]=[]
  // One static instanced draw call for road-surface turn chevrons before corners (no per-frame uploads).
  const roadChevTex=paint(128,128,(c,w,h)=>{
    c.clearRect(0,0,w,h);c.fillStyle='#ffffff'
    for(const oy of [18,62]){
      c.beginPath();c.moveTo(14,oy+40);c.lineTo(w/2,oy);c.lineTo(w-14,oy+40);c.lineTo(w-14,oy+58);c.lineTo(w/2,oy+18);c.lineTo(14,oy+58);c.closePath();c.fill()
    }
  })
  const chevGeo=new T.PlaneGeometry(2.6,3.2).rotateX(-Math.PI/2)
  const chevMat=new T.MeshBasicMaterial({map:roadChevTex,transparent:true,opacity:.68,blending:T.AdditiveBlending,depthWrite:false,fog:true})
  const turnChevrons=new T.InstancedMesh(chevGeo,chevMat,3*Math.max(...courses.map(({gates})=>gates.length)))
  const dummy=new T.Object3D(),col=new T.Color()
  function layOut(){
    gates=checkpoints(course.gates)
    const n=gates.length-1
    turnAngles=gates.map((_,i)=>{
      if(i===n)return 0
      const p=gates[(i+n-1)%n],c=gates[i],q=gates[i+1]
      const u1x=c.x-p.x,u1z=c.z-p.z,u2x=q.x-c.x,u2z=q.z-c.z
      const l1=Math.hypot(u1x,u1z),l2=Math.hypot(u2x,u2z)
      if(!l1||!l2)return 0
      return Math.acos(Math.max(-1,Math.min(1,(u1x*u2x+u1z*u2z)/(l1*l2))))*180/Math.PI
    })
    let k=0
    for(let i=1;i<n;i++){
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
        dummy.position.set(s.x,groundHeight(s.x,s.z)+.05,s.z);dummy.rotation.set(0,-ang-delta*mix,0);dummy.scale.setScalar(1);dummy.updateMatrix()
        turnChevrons.setMatrixAt(k,dummy.matrix);turnChevrons.setColorAt(k++,col.set(color))
      }
    }
    // The shader is built for all of them, so those that this course does without shrink to nothing.
    for(dummy.scale.setScalar(0),dummy.updateMatrix();k<turnChevrons.count;k++)turnChevrons.setMatrixAt(k,dummy.matrix)
    turnChevrons.instanceMatrix.needsUpdate=true
    if(turnChevrons.instanceColor)turnChevrons.instanceColor.needsUpdate=true
  }
  layOut()
  turnChevrons.visible=false;turnChevrons.frustumCulled=false
  scene.add(turnChevrons)
  const ghost=createGhostMesh(scene),recorder=createRecorder(),ghostPose:Pose={x:0,y:0,z:0,angle:0}
  const card=createCard(),share=el('share')
  const splitEl=el('trialSplit'),ghostBox=el('ghost').querySelector('input')!
  // The hills to climb are picked in the same list, below the courses.
  const {climb}=page,choices=[...courses,...hills],wayOf=(c:typeof choices[number])=>'way' in c?c.way:wayUp(c).map(([x,z]):[number,number]=>[x,z])
  let picked=choices.find(({slug})=>slug===localStorage.getItem(PICK))??courses[0],turn=0
  let ride='',label=()=>'',body:T.Object3D|undefined,active=false,next=0,time=0,done=false,splitUntil=-1,home:{pos:T.Vector3,angle:number}|undefined
  let runSplits:number[]=[],saved:SavedGhost={}
  // A replay drives the player's vehicle along the best run, or the one before it. At the end it rolls to a stop before the player gets it back.
  let replay=false,watched='',rolling=false
  ghostBox.checked=localStorage.getItem('yoajo.ghost')!=='false'
  ghostBox.onchange=()=>{localStorage.setItem('yoajo.ghost',String(ghostBox.checked));if(!ghostBox.checked)ghost.mesh.visible=false}
  // The ride that a course's times are kept under: the one the player has, or the one they would be lent.
  const under=(c:Course)=>{const own=ride.split('.')[0] as RideName;return !ride||suits(c,own)?ride:c.lends+page.handled(c.lends)}
  // `run` is empty for the best run and '.old' for the one it beat.
  const key=(c:Course,run='')=>`yoajo.best.${c.slug}.${under(c)}${run}`
  const ghostKey=(c:Course,run='')=>`yoajo.ghost.${c.slug}.${under(c)}${run}`
  const best=(c:Course,run='')=>Number(localStorage.getItem(key(c,run)))||0
  const load=(c:Course,run=''):SavedGhost=>best(c,run)?decodeGhost(localStorage.getItem(ghostKey(c,run)),c.gates.length,best(c,run)):{}
  // Recordings of slow laps were once cut short.
  const watchable=(c:Course,run='')=>{const {samples,step=GHOST_STEP}=load(c,run);return !!best(c,run)&&(samples?.length??0)/4*step>=best(c,run)-1}
  function placeGate(m:ReturnType<typeof makeGate>,i:number){
    const g=gates[i]
    if(!g){m.group.visible=false;return}
    const finish=i===gates.length-1
    m.group.position.set(g.x,g.y,g.z);m.group.rotation.y=-g.angle
    m.left.position.x=-g.half;m.right.position.x=g.half
    m.bar.scale.x=m.wall.scale.x=g.half*2;m.wall.scale.y=8.5
    m.frame.color.set(finish?0xff438e:0x56fff0);m.curtain.color.copy(m.frame.color)
    if(m.banner){
      m.banner.scale.x=g.half*2
      headerMat.color.copy(m.frame.color);beam.material.color.copy(m.frame.color)
    }
    m.group.visible=true
  }
  function show(){
    placeGate(activeGate,next)
    placeGate(previewGate,next+1)
    panel.box.classList.toggle('finish',next===gates.length-1)
  }
  // A row for each course: its name, how long it is and what comes along with it, and the time to beat. A hill has its height and the player's record.
  const list=el('courses'),rows=choices.map(c=>{
    const row=document.createElement('label')
    row.innerHTML='<input type="radio" name="course"><span><b></b><small></small></span><i></i>'
    const [input]=row.getElementsByTagName('input')
    input.checked=c===picked
    // A tap on the one that is picked shows it on the map again.
    input.onclick=()=>{picked=c;localStorage.setItem(PICK,c.slug);menu();page.look(wayOf(c))}
    list.append(row)
    return row
  })
  function menu(){
    const own=ride.split('.')[0] as RideName
    choices.forEach((c,i)=>{
      const [name,facts,time]=rows[i].querySelectorAll<HTMLElement>('b,small,i'),said:[Key,...(string|number)[]][]=[],course='way' in c
      put(name,course?nameOf(c):hillName(c))
      if(course)said.push(['plain',decimal(c.length/1000,1)+' km']);else said.push(['climbing'],['plain',c.rise+' m'])
      if(course&&c.laps)said.push(['laps',c.laps])
      if((!course||c.season)&&!winter)said.push(['turnsWinter'])
      if(ride&&!(course?suits(c,own):rides[own].sled))said.push(['onLoan',page.named(course?c.lends:'skidoo')])
      facts.replaceChildren(...said.map(fact=>{const span=document.createElement('span');put(span,...fact);return span}))
      if(!course){const record=climbRecord(c);put(time,'plain',record?worth(record):'');return}
      const mine=best(c)
      time.classList.toggle('par',!mine)
      put(time,mine?'plain':'par',mine?clock(mine):clock(c.par).slice(0,-3))
    })
    const ran='way' in picked?picked:undefined
    el('replay').hidden=!ran||!watchable(ran)
    el('replayOld').hidden=!ran||!watchable(ran,'.old')
    if(ran)put(el('replayOld'),'replayOld',clock(best(ran,'.old')))
  }
  async function start(c:typeof choices[number],again=false,run=''){
    if(!('way' in c)){
      turn++;el('trialStart').setAttribute('aria-busy','true')
      try{await climb.start(c)}catch(error){console.error(error)}
      el('trialStart').removeAttribute('aria-busy')
      return
    }
    climb.leave()
    // Trying again keeps a ride that was lent, and another course starts from the player's own.
    if(c!==course)quit()
    panel.take(runner)
    course=c
    const mine=++turn
    if(!suits(c,ride.split('.')[0] as RideName)){
      try{await page.fetch(c.lends)}catch(error){console.error(error);if(mine===turn)quit();return}
      if(mine!==turn)return
      // Changing the ride ends a run.
      page.lend(c.lends);panel.take(runner)
    }
    if(c.season&&!winter)page.toWinter()
    cut();layOut()
    const [x,z,angle]=c.start,g=gates[0]
    if(angle===undefined)page.begin(x,z,Math.cos(nearest(x,z).street.angle-Math.atan2(g.x-x,z-g.z))<0)
    else page.pose([x,z,angle])
    const old=best(c,run)
    saved=load(c,run);replay=again;watched=run;rolling=false
    runSplits=[];recorder.reset(c.length>LONG?.3:GHOST_STEP);splitUntil=-1;splitEl.hidden=true;ghost.mesh.visible=false
    // Its shape takes a tenth of a second to make, so only for a run that has one.
    if(!replay&&saved.samples)ghost.setRide(body)
    active=true;next=0;time=replay?0:-3;done=false;home=undefined;turnChevrons.visible=true
    show()
    put(panel.name,replay?'replaying':nameOf(c))
    put(panel.line,run?'previous':old?'best':'noBest',clock(old))
  }
  function end(){
    active=rolling=false;activeGate.group.visible=previewGate.group.visible=ghost.mesh.visible=turnChevrons.visible=false
    splitEl.hidden=true;turn++
    panel.free(runner)
  }
  function quit(){end();page.giveBack()}
  const runner={retry(){if(active)start(course,replay,watched)},quit}
  el('trialStart').onclick=()=>start(picked)
  el('replay').onclick=()=>start(picked,true)
  el('replayOld').onclick=()=>start(picked,true,'.old')
  // The season may have changed since.
  document.querySelector('#dock [data-panel=race]')!.addEventListener('click',menu)
  const paths=new Map<typeof choices[number],Path2D>()
  share.onclick=()=>{
    const text=(id:string)=>el(id).textContent!
    copyPicture(card.draw({route:t(nameOf(course)),time:text('trialTime'),result:text('trialBest'),ride:label()}),share.querySelector('span')!)
  }
  return {
    // Best times are kept per ride, so switching rides ends a run.
    ride(name:string,shown:()=>string,group?:T.Object3D){ride=name;label=shown;body=group;end();if(climb.solo)climb.stop();menu()},
    target:()=>active&&!done?gates[next]:climb.target,
    /** The way for the maps to draw: that of the course which is driven, or in the menu the one that is picked. */
    path(menu:boolean){
      const c=menu?picked:active&&!done?course:undefined
      if(c&&!paths.has(c)){const path=new Path2D();for(const [x,z] of wayOf(c))path.lineTo(x,z);paths.set(c,path)}
      return c&&paths.get(c)
    },
    // What the driver holds in a replay, for main.ts to play instead of the keyboard; the drive it makes keeps the engine,
    // tyres and lamps going, and `update` then puts the vehicle where the recording has it.
    keys:():Input|undefined=>active&&replay&&!done?keysAt({samples:saved.samples!,keys:saved.keys,step:saved.step},time):rolling?coast:undefined,
    update(dt:number,v:Vehicle,input:Input,cam?:T.Camera){
      if(climb.solo)climb.update(dt,v,cam)
      if(!active)return
      // Whoever turns the world to summer has given up the snow.
      if(course.season&&!winter){quit();return}
      if(rolling){
        v.speed=T.MathUtils.damp(v.speed,0,1.6,dt)
        rolling=Math.abs(v.speed)>.4
      }
      time+=dt
      panel.counting(time,!replay&&time<=.8)
      if(done)return
      if(time<0){
        home??={pos:v.pos.clone(),angle:v.angle}
        hold(v,home)
        ghost.mesh.visible=false
      }else{
        const {samples,splits,step=GHOST_STEP}=saved,duration=samples?(samples.length/4-1)*step:-1
        if(replay){
          if(!home){home={pos:v.pos.clone(),angle:v.angle};v.bottle=1;v.dry=false}
          const m=motionAt(samples!,time,step)
          v.pos.set(m.x,m.y,m.z);v.angle=m.angle;v.speed=m.speed;v.vy=m.climb;felt.yaw=m.yaw
          if(!v.ride.flies)v.slip=m.slip
        }else recorder.push(time,v.pos.x,v.pos.y,v.pos.z,v.angle,input)
        if(!replay&&ghostBox.checked&&samples&&time<=duration&&sampleGhost(samples,time,ghostPose,step)){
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
      beam.material.opacity=.48+.2*Math.sin(time*4)
      headerMat.opacity=.78+.22*Math.sin(time*7)
      if(next===gates.length){
        done=true;activeGate.group.visible=previewGate.group.visible=ghost.mesh.visible=turnChevrons.visible=false;splitEl.hidden=true
        const old=best(course,watched),record=!replay&&(!old||time<old)
        if(replay){rolling=true;time=old}
        else{card.snap(el('world') as HTMLCanvasElement);score(course.slug,time)}
        share.hidden=replay
        if(record){
          const beaten=localStorage.getItem(ghostKey(course))
          localStorage.setItem(key(course),String(time))
          try{localStorage.setItem(ghostKey(course),encodeGhost(time,runSplits,recorder.samples(),recorder.keys(),course.length>LONG?.3:GHOST_STEP))}catch{}
          if(old&&beaten)try{localStorage.setItem(ghostKey(course,'.old'),beaten);localStorage.setItem(key(course,'.old'),String(old))}catch{}
        }
        if(!replay)put(panel.name,'finish',t(nameOf(course)))
        if(replay)put(panel.line,nameOf(course))
        else if(old){
          const s=formatSplit(time-old),diff=`<span class="${s.ahead?'ahead':'behind'}">${s.text} s</span>`
          put(panel.line,record?'newBestDiff':'bestDiff',clock(old),diff)
        }else put(panel.line,'newBest')
        panel.box.classList.remove('finish')
        panel.box.classList.add('done');panel.nav.classList.remove('turn','sharp','near');menu()
      }else{
        const g=gates[next],after=gates[next+1],dist=panel.aim(v,cam,g,after&&{...after,last:next+1===gates.length-1}),deg=turnAngles[next]
        panel.nav.classList.toggle('turn',deg>=30&&deg<70&&next!==gates.length-1)
        panel.nav.classList.toggle('sharp',deg>=70&&next!==gates.length-1)
        panel.nav.classList.toggle('near',deg>=30&&dist<95&&next!==gates.length-1)
      }
      panel.clock.textContent=clock(Math.max(0,time))
      panel.count.textContent=`${Math.min(next+1,gates.length)}/${gates.length}`
    },
  }
}
