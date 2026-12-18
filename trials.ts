import * as T from 'three/webgpu'
import {nearest,type Vehicle} from './driving.js'
import {paint} from './stage.js'
import {groundHeight} from './surfaces.js'

// Checkpoint races. Each gate is a rough road point that snaps to the nearest street; the last gate is the finish.
// Any path between gates counts, as long as they are passed in order.
export const routes:{name:string,start:[number,number],gates:[number,number][]}[]=[
  {name:'Keskusta loop',start:[1035,-60],gates:[[968,200],[918,365],[1055,357],[1198,208],[1095,36],[1010,-10]]},
  {name:'Bridge run',start:[850,287],gates:[[680,229],[120,50],[475,158],[862,291]]},
  {name:'Sawmill sprint',start:[1149,-370],gates:[[1166,-596],[1495,-665],[1578,-469],[1810,-392],[1962,-337]]},
]
type Gate={x:number,y:number,z:number,angle:number,half:number}
export const checkpoints=(gates:[number,number][])=>gates.map(([x,z]):Gate=>{
  const road=nearest(x,z)
  return {x:road.x,y:groundHeight(road.x,road.z),z:road.z,angle:road.street.angle,half:road.street.half+2}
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
  const pillar=new T.BoxGeometry(.3,7,.3).translate(0,3.5,0)
  const gate=new T.Group(),left=new T.Mesh(pillar,glow),right=new T.Mesh(pillar,glow)
  const bar=new T.Mesh(new T.BoxGeometry(1,.3,.3).translate(0,7,0),glow),wall=new T.Mesh(new T.PlaneGeometry(1,1).translate(0,.5,0),curtain)
  gate.add(left,right,bar,wall);gate.visible=false;scene.add(gate)
  const courses=routes.map(r=>checkpoints(r.gates))
  let ride='',route=-1,next=0,time=0,done=false,home:{pos:T.Vector3,angle:number}|undefined
  const key=(i:number)=>`yoajo.best.${routes[i].name}.${ride}`
  const best=(i:number)=>Number(localStorage.getItem(key(i)))||0
  function show(){
    const g=courses[route][next],finish=next===courses[route].length-1
    gate.position.set(g.x,g.y,g.z);gate.rotation.y=-g.angle
    left.position.x=-g.half;right.position.x=g.half
    bar.scale.x=wall.scale.x=g.half*2;wall.scale.y=7
    glow.color.set(finish?0xff438e:0x56fff0);curtain.color.copy(glow.color)
  }
  function menu(){
    el('trials').replaceChildren(...routes.map((r,i)=>{
      const b=document.createElement('button')
      b.innerHTML=`${r.name}<small>${best(i)?clock(best(i)):'No time yet'}</small>`
      b.onclick=()=>start(i)
      return b
    }))
  }
  function start(i:number){
    const [x,z]=routes[i].start,g=courses[i][0]
    begin(x,z,Math.cos(nearest(x,z).street.angle-Math.atan2(g.x-x,z-g.z))<0)
    route=i;next=0;time=-3;done=false;home=undefined
    show();gate.visible=true
    el('trial').hidden=false;el('trial').classList.remove('done')
    el('trialName').textContent=routes[i].name
    el('trialBest').textContent=best(i)?'Best '+clock(best(i)):'No best yet'
  }
  function quit(){
    route=-1;gate.visible=false
    el('trial').hidden=el('countdown').hidden=true
  }
  el('retry').onclick=()=>{if(route>=0)start(route)}
  el('quit').onclick=quit
  return {
    // Best times are kept per ride, so switching rides ends a run.
    ride(name:string){ride=name;quit();menu()},
    quit,
    target:()=>route>=0&&!done?courses[route][next]:undefined,
    update(dt:number,v:Vehicle){
      if(route<0)return
      time+=dt
      el('countdown').hidden=time>.8
      el('countdown').textContent=time<0?String(Math.ceil(-time)):'GO'
      if(done)return
      // Hold the vehicle on the start line through the countdown; it may still rev.
      if(time<0){
        home??={pos:v.pos.clone(),angle:v.angle}
        v.pos.copy(home.pos);v.angle=home.angle;v.speed=0
        return
      }
      curtain.opacity=.45+.2*Math.sin(time*5)
      const gates=courses[route],passed=advance(gates,next,v.pos)
      if(passed>next){
        next=passed
        if(next<gates.length)show()
        else{
          done=true;gate.visible=false
          const old=best(route),record=!old||time<old
          if(record)localStorage.setItem(key(route),String(time))
          el('trialBest').textContent=record?(old?`New best! ${(time-old).toFixed(2)} s`:'New best!'):`Best ${clock(old)} • +${(time-old).toFixed(2)} s`
          el('trial').classList.add('done');menu()
        }
      }
      el('trialName').textContent=done?'Finish • '+routes[route].name:routes[route].name
      el('trialTime').textContent=clock(time)
      el('trialGates').textContent=`${Math.min(next+1,gates.length)}/${gates.length}`
    },
  }
}
