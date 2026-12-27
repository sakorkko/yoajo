import * as T from 'three/webgpu'
import type {Vehicle} from '../rides/driving.js'
import {ditch,errands} from './errandPlaces.js'
import {begin,due,EGGS,leaving,step,suits,type Errand,type Lost,type Run,type Seen} from './errands.js'
import {lang,put,t,type Key} from '../page/i18n.js'
import type {RideModel} from '../rides/rideModel.js'
import {score} from './results.js'
import type {GarageName,Input,RideName} from '../rides/rides.js'
import {hold,type RunPanel} from '../ui/runPanel.js'
import {mode,whenPicked} from '../page/saves.js'
import {winter} from '../weather/season.js'
import {find,has} from '../secrets/secrets.js'
import {at as byTub,tub} from '../town/palju.js'
import {speedCameras} from '../traffic/speedCameras.js'
import {hay,letGo,strand,wreck} from './rope.js'
import {snowTop} from '../snow/snowpack.js'
import {paint} from '../render/stage.js'
import {groundHeight} from '../map/surfaces.js'
import {time as now} from '../weather/daytime.js'
import {cut,filming} from '../weather/timelapse.js'
import {towing} from '../rides/trailers.js'
import {lightBeam} from './trials.js'

// Runs the errands in the game: the rings of light at the open ones' starts, the panel, the marks on the way and the menu.
export type Tail={car:{mesh:{position:T.Vector3}},touched():boolean,end():void}
/** What main.ts does for a run. */
type Page={
  riding():RideName
  fetch(name:GarageName):Promise<void>
  /** Puts the player in a ride that `fetch` has built, until `giveBack` returns their own. */
  lend(name:GarageName):void
  giveBack():void
  /** Whether the player drives the pro way. */
  pro():boolean
  /** Puts the ride, repaired, exactly there, with the menu closed. */
  pose(at:Errand['start']):void
  toWinter(night:boolean):void
  /** Holds a weather over the player's until it is called without one. */
  weather(kind?:Errand['weather']):void
  /** Hangs the trailer of hay on the tractor. */
  hitch():void
  /** Sends so many police cars after the player, or calls them off. */
  police(cars:number):void
  /** The eggs in the basket of the ride one has, seen from above the rim until `giveBack`. */
  eggs():RideModel['eggs']
  /** Switches traffic on, whatever the player has chosen, with a car to follow that passes a place as the countdown ends. */
  tail(x:number,z:number):Tail
}
const RING=3.6,WHY=['errand1:late','errand7:late','errand8:late','errand9:late','errand10:late','errand11:late','errand12:late','errand12:away'] as const satisfies Key[]
// How long a win stays in the panel, in seconds.
const STAYS=15
// When the school bus sets out, in seconds of the day.
const MORNING=7*3600+40*60+25
const reason=(errand:Errand,why:Lost):Key=>WHY.find(key=>key===`${errand.id}:${why}`)??`lost:${why}`
const spaced=(n:number)=>n.toLocaleString('fi')

/** `pack` is the twelve-pack that the first errand fetches and the seventh brings to the sauna, and `props` draws whatever else belongs to a run. */
export function errandRuns(scene:T.Scene,panel:RunPanel,pack:T.Group,props:(dt:number,v:Vehicle,run?:Run)=>void,page:Page){
  const el=(id:string)=>document.getElementById(id)!
  // All of it is made now, hidden, so that nothing compiles on the road.
  const sheen=paint(4,64,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    g.addColorStop(0,'#fff0');g.addColorStop(.7,'#fff6');g.addColorStop(.9,'#fffa');g.addColorStop(.91,'#ffff');g.addColorStop(1,'#ffff')
    c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  function mark(color:number,radius:number){
    // Brighter than white paint, so that it stands out from the lamps' shine on a wet road.
    const material=new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(2.5),map:sheen,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide}),group=new T.Group()
    group.add(new T.Mesh(new T.CylinderGeometry(radius,radius,1.8,56,1,true).translate(0,.9,0),material),
      new T.Mesh(new T.CylinderGeometry(radius-1,radius,.02,56,1,true).translate(0,.12,0),material))
    group.visible=false;scene.add(group)
    return {group,material}
  }
  const ring=mark(0xffb547,RING),rings=errands.map((_,i)=>i?ring.group.clone():ring.group),goal=mark(0xff438e,5),beam=lightBeam()
  beam.material.color.set(0xff438e);goal.group.add(...beam.sheets)
  scene.add(...rings)
  const [tubX,tubZ]=byTub(-1.35,1.15)
  pack.visible=false;scene.add(pack)
  const stand=(group:T.Group,x:number,z:number,near:boolean)=>group.position.set(x,near?snowTop(x,z):groundHeight(x,z),z)

  // A run is fetching until its ride is there, counts down, is on, and is over when it is won or lost.
  let run:Run|undefined,state:'fetching'|'counting'|'on'|'over'='over',home:{pos:T.Vector3,angle:number}|undefined,tail:Tail|undefined,basket:RideModel['eggs']
  // `patient` waits for the first touch of the gas, `shot` is the best speed pictured, and `turn` tells whether a run is still wanted when its ride arrives.
  let time=0,patient=false,won=false,shot=0,turn=0
  // A ring works once the player has been outside them all, and after a moment's stand in it.
  let armed=false,stood=0,pulse=0
  /** The errands still to be won. Free play has none. */
  const open=()=>mode==='free'?[]:errands.filter(({id})=>!has(id))
  /** Those that can be started where they begin, which is none during any run. */
  const offered=()=>busy()||panel.busy(runner)?[]:open()

  function menu(){
    const left=open()
    el('errands').hidden=!left.length;el('errandsDone').hidden=mode==='free'
    el('errands').querySelector('b')!.textContent=`${errands.length-left.length}/${errands.length}`
    for(const list of ['errands','errandsDone'])el(list).querySelector('div')!.replaceChildren(...errands.filter(errand=>left.includes(errand)===(list==='errands')).map(errand=>{
      const button=document.createElement('button')
      put(button,errand.id);button.onclick=()=>start(errand)
      return button
    }))
  }
  function release(){
    if(run?.errand.weather)page.weather()
    if(run?.errand.chase)page.police(0)
    letGo();tail?.end();basket?.clear();tail=basket=undefined;goal.group.visible=false
  }
  /** Takes the player to the start of an errand. `gentle` holds the countdown until they touch the gas. */
  async function start(errand:Errand,gentle=false){
    if(run&&run.errand!==errand)quit()
    release();panel.take(runner);panel.box.className=errand.leaves?'errand timed':'errand';cut()
    const mine=++turn,pose=()=>{page.pose(errand.start);home=undefined}
    run=begin(errand,winter||!!errand.season,page.pro());state='fetching';time=-3;shot=0;patient=gentle;armed=false
    put(panel.name,errand.id)
    put(panel.note,'plain','<span></span><b></b>');panel.note.hidden=false
    const [asks,wanted]=panel.note.children as unknown as HTMLElement[]
    put(asks,`${errand.id}:asks`,run.kmh);put(wanted,`${errand.id}:goal`)
    pose()
    if(!suits(errand,page.riding())){
      try{await page.fetch(errand.lends)}catch(error){console.error(error);if(mine===turn)quit();return}
      if(mine!==turn)return
      page.lend(errand.lends);pose()
    }
    // The film plays from here, and the new season may have moved the ride.
    if(errand.season&&(!winter||errand.night&&now!=='night')){page.toWinter(!!errand.night);pose()}
    page.weather(errand.weather)
    strand(errand.pulls==='car'?ditch:undefined)
    if(errand.pulls==='hay')page.hitch()
    if(errand.eggs){
      const eggs=page.eggs()
      try{await eggs?.load()}catch(error){console.error(error);if(mine===turn)quit();return}
      if(mine!==turn){eggs?.clear();return}
      basket=eggs
    }
    if(errand.tail)tail=page.tail(errand.start[0],errand.start[1])
    state='counting'
  }
  function quit(){
    turn++
    release();strand()
    run=undefined
    panel.free(runner)
    page.giveBack()
  }
  const runner={retry(){if(run)start(run.errand)},quit}
  whenPicked(menu)

  function finish({errand,time:took}:Run,end:'won'|Lost){
    state='over';time=0;won=end==='won'
    release();panel.counting(1)
    panel.nav.hidden=panel.bar.hidden=true;panel.note.hidden=false;put(panel.line,'plain','')
    put(panel.note,end==='won'?`${errand.id}:won`:reason(errand,end))
    if(won){if(errand.seconds)score(errand.id,took);find(errand.id);menu()}
  }
  /** Where the arrow points, which the radar shows too. There is none for whoever drifts for points and has come to the ice. */
  function target(from:{x:number,z:number}):{x:number,z:number}|undefined{
    if(!run||state==='over')return
    if(tail)return tail.car.mesh.position
    const {stops,photo,points}=run.errand,left=run.next===due(run)&&load(run)
    if(left)return left
    const far=(p:{x:number,z:number})=>Math.hypot(p.x-from.x,p.z-from.z)
    if(photo)return speedCameras.reduce((a,b)=>far(b)<far(a)?b:a)
    if(points&&!stops[run.next])return
    const [x,z]=stops[run.next]??stops.at(-1)!
    return {x,z}
  }
  /** What has to be pulled, while it does not hang on the tractor. */
  const load=({errand:{pulls}}:Run)=>pulls==='car'?wreck.rope?undefined:wreck.pos:pulls&&towing()!==hay()?hay().pos:undefined
  const two=(n:number)=>String(n).padStart(2,'0'),daily=(s:number)=>[Math.floor(s/3600),two(Math.floor(s/60%60)),two(Math.floor(s%60))].join(lang==='fi'?'.':':')
  // What is left of a clock. The first errand's is a time of day, which gets from 20.55 to 21.00 as the time runs out, and so is the school bus's.
  function clock({errand,limit,time,kmh}:Run){
    if(errand.leaves)return daily(MORNING+time)
    if(!limit)return kmh+' km/h'
    const left=Math.ceil(Math.max(0,limit-time))
    return errand.id==='errand1'?daily(20*3600+55*60+300*Math.min(1,time/limit)):Math.floor(left/60)+':'+two(left%60)
  }
  function count(r:Run,left:number,gap:number,pot:number){
    const {errand:{eggs,points,photo,stops,soft,chase}}=r,at=leaving(r),halts=stops.filter(stop=>stop[2])
    return at?t('leaves',daily(MORNING+at)):eggs?`${left}/${EGGS}`:points?`${spaced(r.points+pot)}/${spaced(points)}`:tail||chase&&gap<1e3?Math.round(gap)+' m':soft==='coffee'?Math.round(r.bar*100)+' %':
      photo?shot?shot+' km/h':'':halts.length>1?`${stops.slice(0,r.next).filter(stop=>stop[2]).length}/${halts.length}`:''
  }
  /** The pack waits in the first errand's goal, at the seventh's start until it is under way, and by the tub once that is won. */
  function lay({pos:{x,z}}:Vehicle){
    const [first,last]=[errands[0],errands[6]],on=busy()?run!.errand:undefined
    const [shop]=first.stops.slice(-1),[a,b,angle]=last.start
    const at=on===first?[shop[0],shop[1]]:(on?on===last&&state!=='on':offered().includes(last))?[a+2.3*Math.cos(angle),b+2.3*Math.sin(angle)]:has(last.id)&&on!==last?[tubX,tubZ]:undefined
    pack.visible=!!at&&Math.hypot(at[0]-x,at[1]-z)<150
    if(!at||!pack.visible)return
    stand(pack,at[0],at[1],true)
    if(at[0]===tubX)pack.position.y=tub.y
  }
  /** Shows the rings near the player, and starts the errand of the one they stop in. */
  function guard(dt:number,v:Vehicle,foot:boolean){
    const now=offered()
    let next:Errand|undefined,away=300
    for(const [i,group] of rings.entries()){
      const errand=errands[i],[x,z]=errand.start,far=Math.hypot(v.pos.x-x,v.pos.z-z)
      group.visible=far<300&&now.includes(errand)
      if(!group.visible)continue
      stand(group,x,z,far<150)
      if(far<away){away=far;next=errand}
    }
    if(!next)return
    ring.material.opacity=.7+.3*Math.sin(pulse*3)
    if(away>RING+2)armed=true
    stood=armed&&away<RING&&!foot&&!v.height&&Math.abs(v.speed)<.5?stood+dt:0
    if(stood>.4)start(next)
  }
  const busy=()=>!!run&&state!=='over'
  return {
    start,quit,target,
    /** Whether a run counts down or is on, when nothing may get in its way. */
    get busy(){return busy()},
    /** The errands whose starts the maps show. */
    get offered(){return offered()},
    /** An errand's name, for the street line, when one is near its ring. */
    near:({x,z}:{x:number,z:number}):Key|undefined=>offered().find(({start:[a,b]})=>Math.hypot(x-a,z-b)<15)?.id,
    /** Call it once a frame after the vehicle has moved. */
    update(dt:number,v:Vehicle,cam:T.Camera,input:Input,foot:boolean,seen:Omit<Seen,'eggs'|'touched'|'hooked'>){
      pulse+=dt
      guard(dt,v,foot);lay(v);props(dt,v,run)
      if(!run)return
      if(state==='over'){
        if((time+=dt)>STAYS&&won)quit()
        // A lent ride goes back once it stands, so that nothing changes under way.
        else if(Math.abs(v.speed)<1)page.giveBack()
        return
      }
      if(state!=='on'){
        hold(v,home??={pos:v.pos.clone(),angle:v.angle})
        if(input.gas)patient=false
        if(state==='counting'&&!patient&&!filming()&&(time+=dt)>=0){
          state='on';panel.note.hidden=true;put(panel.line,`${run.errand.id}:goal`)
          // The snow has fallen by now.
          if(wreck.there)strand(ditch)
          if(run.errand.chase)page.police(run.errand.chase)
        }
        panel.counting(time,time>-3&&time<=.8)
      }else{
        time+=dt
        panel.counting(time)
      }
      // Whoever turns the world to summer has given up the ice.
      if(state==='on'&&run.errand.season&&!winter){quit();return}
      const at=target(v.pos),gap=tail&&at?Math.hypot(at.x-v.pos.x,at.z-v.pos.z):seen.gap
      const left=basket?.left()??EGGS,end=state==='on'&&step(run,dt,{...seen,eggs:left,gap,touched:!!tail?.touched(),hooked:!load(run)})
      shot=Math.max(shot,seen.flash)
      panel.clock.textContent=clock(run);panel.count.textContent=count(run,left,gap,seen.pot)
      if(end){finish(run,end);return}
      // The arrow points at the next turn, and the distance is to where one has to get.
      const {stops}=run.errand,to=due(run)
      panel.nav.hidden=!at
      if(at)panel.aim(v,cam,at,undefined,run.errand.photo?0:stops.slice(run.next,to).reduce((sum,[x,z],i)=>sum+Math.hypot(stops[run!.next+i+1][0]-x,stops[run!.next+i+1][1]-z),0))
      panel.bar.hidden=!tail&&!run.errand.soft;panel.bar.style.setProperty('--left',run.bar.toFixed(3))
      // Only what has to be reached is marked in the world: the next halt or the goal. The traffic marks the car to follow.
      const loose=load(run),stop=run.errand.points?undefined:loose?[loose.x,loose.z]:stops[to]
      goal.group.visible=!!stop
      if(stop)stand(goal.group,stop[0],stop[1],Math.hypot(stop[0]-v.pos.x,stop[1]-v.pos.z)<150)
      goal.material.opacity=.7+.3*Math.sin(pulse*5);beam.material.opacity=.48+.2*Math.sin(pulse*4)
    },
  }
}
