import * as T from 'three/webgpu'
import {nearest,type Vehicle} from './driving.js'
import {paint} from './stage.js'
import {groundHeight} from './surfaces.js'

// Closed lap on paved main roads, starting and finishing outside K-Market on Keskustie.
export const route:{name:string,start:[number,number],gates:[number,number][]}={
  name:'Tervolan kierros',
  start:[1150,-454.7],
  gates:[
    [1151.2,-470.7], // Keskustie (start/finish, K-Market)
    [1176.2,-674.1], // Keskustie north straight
    [1272.9,-775],   // Kurjentie corner exit
    [1438.2,-736.3], // Kurjentie straight
    [1490.4,-647.9], // Itäpuolentie corner exit
    [1416.4,-429.9], // Itäpuolentie past Viiantie
    [1346.2,-224.9], // Itäpuolentie north of Jurvanoja
    [1269.1,0],      // Itäpuolentie south of Jurvanoja
    [1209.6,174.8],  // Itäpuolentie past Hakkauksentie
    [1082,366.1],    // Siltatie corner exit
    [952.9,216.9],   // Keskustie north of roundabout
    [992.2,46.3],    // Keskustie past Seitasaarentie
    [1053.8,-94.9],  // Keskustie past Jurvantie
    [1145.9,-281],   // Keskustie north of Jurvanoja bridge
    [1151.2,-470.7], // Finish (same as start)
  ],
}
type Gate={x:number,y:number,z:number,angle:number,half:number}
export const checkpoints=(gates:[number,number][])=>gates.map(([x,z]):Gate=>{
  const road=nearest(x,z)
  return {x:road.x,y:groundHeight(road.x,road.z),z:road.z,angle:road.street.angle,half:road.street.half}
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
      g.addColorStop(0,'#0000');g.addColorStop(1,'#fffc')
      c.fillStyle=g;c.fillRect(0,0,w,h)
    })})
  const pillar=new T.BoxGeometry(.3,7,.3).translate(0,3.5,0),topBar=new T.BoxGeometry(1,.3,.3).translate(0,7,0),panel=new T.PlaneGeometry(1,1).translate(0,.5,0)
  const makeGate=(frame:T.MeshBasicMaterial,sheet:T.MeshBasicMaterial)=>{
    const group=new T.Group(),left=new T.Mesh(pillar,frame),right=new T.Mesh(pillar,frame)
    const bar=new T.Mesh(topBar,frame),wall=new T.Mesh(panel,sheet)
    group.add(left,right,bar,wall);group.visible=false;scene.add(group)
    return {group,left,right,bar,wall,frame,sheet}
  }
  const activeGate=makeGate(glow,curtain)
  const nextGlow=glow.clone(),nextCurtain=curtain.clone()
  nextGlow.opacity=.28;nextCurtain.opacity=.18
  const previewGate=makeGate(nextGlow,nextCurtain)
  const look=new T.Vector3()
  const gates=checkpoints(route.gates)
  let ride='',active=false,next=0,time=0,done=false,home:{pos:T.Vector3,angle:number}|undefined
  const key=()=>`yoajo.best.tervolan-kierros.${ride}`
  const best=()=>Number(localStorage.getItem(key()))||0
  function placeGate(m:ReturnType<typeof makeGate>,i:number){
    const g=gates[i]
    if(!g){m.group.visible=false;return}
    const finish=i===gates.length-1
    m.group.position.set(g.x,g.y,g.z);m.group.rotation.y=-g.angle
    m.left.position.x=-g.half;m.right.position.x=g.half
    m.bar.scale.x=m.wall.scale.x=g.half*2;m.wall.scale.y=7
    m.frame.color.set(finish?0xff438e:0x56fff0);m.sheet.color.copy(m.frame.color)
    m.group.visible=true
  }
  function show(){
    placeGate(activeGate,next)
    placeGate(previewGate,next+1)
    el('trial').classList.toggle('finish',next===gates.length-1)
  }
  function menu(){
    el('trialStart').innerHTML=`${route.name}<small>${best()?clock(best()):'No time yet'}</small>`
  }
  function start(){
    const [x,z]=route.start,g=gates[0]
    begin(x,z,Math.cos(nearest(x,z).street.angle-Math.atan2(g.x-x,z-g.z))<0)
    active=true;next=0;time=-3;done=false;home=undefined
    show()
    el('trial').hidden=false;el('trial').classList.remove('done')
    el('trialName').textContent=route.name
    el('trialBest').textContent=best()?'Best '+clock(best()):'No best yet'
  }
  function quit(){
    active=false;activeGate.group.visible=previewGate.group.visible=false
    el('trial').hidden=el('countdown').hidden=true
    el('trial').classList.remove('finish')
  }
  el('trialStart').onclick=start
  el('retry').onclick=()=>{if(active)start()}
  el('quit').onclick=quit
  return {
    // Best times are kept per ride, so switching rides ends a run.
    ride(name:string){ride=name;quit();menu()},
    quit,
    target:()=>active&&!done?gates[next]:undefined,
    update(dt:number,v:Vehicle,cam?:T.Camera){
      if(!active)return
      time+=dt
      el('countdown').hidden=time>.8
      el('countdown').textContent=time<0?String(Math.ceil(-time)):'GO'
      if(done)return
      // Hold the vehicle on the start line through the countdown; it may still rev.
      if(time<0){
        home??={pos:v.pos.clone(),angle:v.angle}
        v.pos.copy(home.pos);v.angle=home.angle;v.speed=0
      }else if(advance(gates,next,v.pos)>next&&++next<gates.length)show()
      curtain.opacity=.6+.25*Math.sin(time*5)
      if(next===gates.length){
        done=true;activeGate.group.visible=previewGate.group.visible=false
        const old=best(),record=!old||time<old
        if(record)localStorage.setItem(key(),String(time))
        el('trialName').textContent='Finish • '+route.name
        el('trialBest').textContent=record?(old?`New best! ${(time-old).toFixed(2)} s`:'New best!'):`Best ${clock(old)} • +${(time-old).toFixed(2)} s`
        el('trial').classList.remove('finish')
        el('trial').classList.add('done');menu()
      }else{
        let fx=Math.sin(v.angle),fz=-Math.cos(v.angle)
        if(cam){
          cam.getWorldDirection(look)
          const len=Math.hypot(look.x,look.z)
          if(len>.05){fx=look.x/len;fz=look.z/len}
        }
        const bear=(g:Gate)=>Math.atan2(-fz*(g.x-v.pos.x)+fx*(g.z-v.pos.z),fx*(g.x-v.pos.x)+fz*(g.z-v.pos.z))*180/Math.PI
        const g=gates[next],after=gates[next+1]
        el('trialArrow').setAttribute('transform',`rotate(${bear(g).toFixed(1)} 12 12)`)
        el('trialDist').textContent=Math.round(Math.hypot(g.x-v.pos.x,g.z-v.pos.z))+' m'
        const tick=el('trialAfter')
        tick.style.display=after?'':'none'
        if(after){
          tick.setAttribute('transform',`rotate(${bear(after).toFixed(1)} 12 12)`)
          tick.setAttribute('fill',next+1===gates.length-1?'#ff438e':'#56fff0')
        }
      }
      el('trialTime').textContent=clock(Math.max(0,time))
      el('trialGates').textContent=`${Math.min(next+1,gates.length)}/${gates.length}`
    },
  }
}
