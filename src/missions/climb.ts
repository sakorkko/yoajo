import * as T from 'three/webgpu'
import type {Vehicle} from '../rides/driving.js'
import {groundHeight} from '../map/surfaces.js'
import {fallen,press} from '../snow/snowpack.js'
import {winter} from '../weather/season.js'
import {decimal,put,t,type Key} from '../page/i18n.js'
import type {RunPanel} from '../ui/runPanel.js'
import {climbed,toTop} from '../../server/boards.js'
import {START,along,type Hill} from '../../server/hills.js'
import {results,score} from './results.js'
import data from '../fell/fellPlaces.json' with {type:'json'}

// The hill climb: how high up a steep hill can one get on a snowmobile? server/hills.ts lists the hills. A try begins from a standstill at the
// foot, goes on until the top, and the next one begins once the sled is back at the foot, by itself or with T. Alone it is started from the
// menu of the time trials, and online src/online/contest.ts runs it for all at once.

export const hillName=({slug}:Hill):Key=>`hill:${slug}`
const facing=({foot:[x,z],run:[u,w]}:Hill)=>Math.atan2(u-x,z-w)
/** The way cleared through the woods of each hill, by which of `gaps` in fellPlaces.json lead up it: the middle and half the width at each point. */
const ways:Record<Hill['slug'],[run:number,up:number]>={'stabben-easy':[3,4],'stabben-medium':[9,10],'stabben-hard':[0,1]}
export const wayUp=({slug,top}:Hill)=>[...ways[slug].flatMap(n=>data.gaps[n]),[...top,20]]
/** Where the `i`th stands at the foot, side by side with the others: x, z and the angle. */
export function footSpot(hill:Hill,i=0):[number,number,number]{
  const {foot:[x,z]}=hill,angle=facing(hill),side=Math.ceil(i/2)*(i%2?3:-3)
  return [x+side*Math.cos(angle),z+side*Math.sin(angle),angle]
}
/** Treads the snow at the foot, wide enough for all, and ever less for the first metres up: from a standstill in deep snow a sled digs itself in. */
export function tread(hill:Hill){
  const {foot:[x,z]}=hill,angle=facing(hill),u=x+45*Math.sin(angle),w=z-45*Math.cos(angle)
  press(x,z,u,w,2*START,fallen(u,w),undefined,0,.15)
}
const clock=(s:number)=>Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0')
const metres=(high:number)=>decimal(high,1)+' m'
/** A result on a hill's board, in words. */
export const worth=(value:number)=>{const took=toTop(value);return took===undefined?metres(value):clock(took)}
/** The player's record on a hill, as its board has it, or 0. */
export const climbRecord=({slug}:Hill)=>results()[slug+'.winter']?.value??0

/** Metres a second that count as standing, the metres that the ground may rise from one step to the next, and how far a sled gets in a step. */
const STILL=2,STEP=5,JUMP=8
/** The rules, without the page. `step` is told where the sled is, how fast it goes and how high the bare ground under it is. */
export function attempt(hill:Hill){
  const [x,z]=hill.foot
  // How high it has come without a leap: from the foot on, and never from above.
  let px:number=x,pz:number=z,reached=0
  const one={
    /** `lost` until it stands at the foot, `ready` there, then `up`, and `top` once it has got there. */
    state:'lost' as 'lost'|'ready'|'up'|'top',
    /** Metres above the foot now and at best in this try, the seconds since it left the foot, and those since it last got higher. */
    now:0,high:0,time:0,since:0,
    /** Beside the hill, or back on it higher up than one left it: it counts on from `high`. */
    off:false,
    get value(){return climbed(one.high,one.state==='top'?one.time:0)},
    step(dt:number,p:{x:number,z:number},speed:number,ground:number){
      const jumped=Math.hypot(p.x-px,p.z-pz)>JUMP
      px=p.x;pz=p.z;one.now=Math.max(0,ground-hill.low)
      if(Math.hypot(px-x,pz-z)<START){
        if(one.state!=='ready')one.state=Math.abs(speed)<STILL?'ready':'lost'
        if(one.state==='ready'){one.high=one.time=one.since=0;one.off=false;reached=one.now}
        return
      }
      if(one.state==='ready')one.state='up'
      if(one.state!=='up')return
      // Put back on its feet somewhere else.
      if(jumped){one.state='lost';return}
      one.time+=dt;one.since+=dt
      const {on,aside}=along(hill,px,pz)
      // Nobody gets higher by going round and coming back in from above.
      one.off=on< -30||Math.abs(aside)>hill.wide||one.now>reached+STEP
      if(one.off||one.now<=reached)return
      reached=one.now;one.high=Math.min(reached,hill.rise);one.since=0
      if(one.high===hill.rise)one.state='top'
    },
  }
  return one
}

/** What main.ts does for a climb. */
type Page={
  /** Makes the hill's land ready, and the winter, and gives whoever has no sled one on loan until `giveBack`. */
  reach(hill:Hill):Promise<void>
  giveBack():void
  /** Puts the ride, repaired, exactly there, with the menu closed. */
  pose(at:[x:number,z:number,angle:number]):void
  /** Makes a thing's shaders. */
  warmUp(group:T.Object3D):Promise<void>
}
const EDGES=40,ACROSS=13

export function climbs(scene:T.Scene,panel:RunPanel,page:Page){
  let marks:T.InstancedMesh|undefined
  const dummy=new T.Object3D(),color=new T.Color()
  /** Stakes along both sides of the way up a hill, across its top, and across it as high as the record is. All are one draw. */
  function stake(hill:Hill,record:number){
    if(!marks)return
    const {foot:[x,z],low,rise,wide}=hill,{long}=along(hill,0,0),s=(hill.top[0]-x)/long,c=(hill.top[1]-z)/long
    const at=(on:number,aside:number)=>[x+on*s-aside*c,z+on*c+aside*s] as const,height=(on:number,aside:number)=>groundHeight(...at(on,aside))-low
    let k=0
    const put=(u:number,w:number,tint:number,shown=true)=>{
      dummy.position.set(u,groundHeight(u,w)+fallen(u,w)*.8,w);dummy.scale.setScalar(+shown);dummy.updateMatrix()
      marks!.setMatrixAt(k,dummy.matrix);marks!.setColorAt(k++,color.set(tint))
    }
    const way=wayUp(hill),run=[0]
    for(let i=1;i<way.length;i++)run.push(run[i-1]+Math.hypot(way[i][0]-way[i-1][0],way[i][1]-way[i-1][1]))
    for(let i=1;i<=EDGES;i++){
      const d=run.at(-1)!*i/(EDGES+1),n=run.findIndex(r=>r>=d),[a,b,f]=way[n-1],[u,w,g]=way[n],l=run[n]-run[n-1],q=(d-run[n-1])/l,half=f+(g-f)*q
      for(const side of [-half,half])put(a+(u-a)*q-side*(w-b)/l,b+(w-b)*q+side*(u-a)/l,0x56fff0)
    }
    for(const [high,tint] of [[rise,0xff438e],[record,0xffb547]])for(let i=0;i<ACROSS;i++){
      const aside=wide*(2*(i+.5)/ACROSS-1)
      let on=START
      while(on<long*1.3&&height(on,aside)<high)on+=2
      put(...at(on,aside),tint,high>1&&on<long*1.3)
    }
    marks.instanceMatrix.needsUpdate=true;marks.instanceColor!.needsUpdate=true
  }

  // The climb that is on, the place the player has at its foot, and what the panel shows.
  let hill:Hill|undefined,place=0,one:ReturnType<typeof attempt>|undefined,record=0,solo=false,turn=0,shown=''
  const line=document.createElement('div'),list=document.createElement('ol')
  function say(e:HTMLElement,text:string){if(e.textContent!==text){delete e.dataset.i18n;e.textContent=text}}
  /** Keeps the result of this try if it is the player's best. */
  function keep(){
    if(!hill||!one||!one.high||one.value<=record)return
    const before=toTop(record)===undefined
    score(hill.slug,one.value);record=Math.max(record,one.value)
    if(before)stake(hill,toTop(record)===undefined?record:0)
  }
  /** A new try, from the foot. */
  function again(){
    if(!hill)return
    tread(hill);keep();one=attempt(hill)
    page.pose(footSpot(hill,place))
  }
  /** Begins a hill for the `i`th of those at its foot, once `ready` has come. The panel must have been taken. */
  function begin(next:Hill,i=0){
    hill=next;place=i;record=climbRecord(hill);shown=''
    stake(hill,toTop(record)===undefined?record:0);marks!.visible=true
    list.replaceChildren();panel.note.replaceChildren(line,list);delete panel.note.dataset.i18n
    again()
    panel.box.className='errand';panel.nav.hidden=panel.note.hidden=false
  }
  function end(){keep();hill=one=undefined;solo=false;turn++;if(marks)marks.visible=false}
  async function ready(next:Hill){
    await page.reach(next)
    if(marks)return
    marks=new T.InstancedMesh(new T.BoxGeometry(.24,2.8,.24).translate(0,1.4,0),new T.MeshBasicMaterial(),2*EDGES+2*ACROSS)
    marks.frustumCulled=marks.visible=false
    stake(next,0);scene.add(marks)
    await page.warmUp(marks);marks.visible=false
  }
  const runner={
    retry:again,
    quit(){end();panel.free(runner);page.giveBack()},
  }
  return {
    begin,end,ready,again,giveBack:page.giveBack,
    /** Under the player's own line in the panel, for how the others do. */
    list,
    async start(next:Hill){
      // Whatever was on gives back what it has lent.
      panel.quit()
      const mine=++turn
      await ready(next)
      if(mine!==turn)return
      panel.take(runner);begin(next);solo=true
      put(panel.name,hillName(next))
    },
    /** Ends a climb alone when the player changes the ride. */
    stop(){end();panel.free(runner)},
    /** Ends one, or one that is about to begin, for something else in the menu, which starts with the player's own ride. */
    leave(){if(solo)runner.quit();else turn++},
    /** Whether it is on alone. */
    get solo(){return solo},
    get one(){return one},
    /** Where the arrow points while one climbs alone. */
    get target(){return solo?this.aim:undefined},
    /** Up, or back to the foot once this try is over. */
    get aim(){
      if(!hill||!one)return
      const [x,z]=one.state==='ready'||one.state==='up'?hill.top:hill.foot
      return {x,z}
    },
    /** To be called for each picture of the game, after the sled has moved. `left` takes the place of the climb's own clock. */
    update(dt:number,v:Vehicle,cam?:T.Camera,left?:string){
      if(!hill||!one)return
      if(!winter){panel.quit();return}
      one.step(dt,v.pos,v.speed,groundHeight(v.pos.x,v.pos.z))
      if(!v.ride.sled)one.state='lost'
      if(one.state==='top'||one.since>1)keep()
      const topped=one.state==='top',lost=one.state==='lost'
      say(panel.clock,topped?clock(one.time):Math.round(one.now)+' m')
      say(panel.count,left??(topped?t('atTop'):Math.floor(one.time/60)+':'+String(Math.floor(one.time%60)).padStart(2,'0')))
      const best=Math.max(record,one.value)
      say(line,lost?t('toFoot'):one.off?t('offHill',Math.round(one.high)):t('climbLine',worth(one.value),best?worth(best):'–'))
      panel.aim(v,cam,this.aim!)
    },
  }
}
export type Climbs=ReturnType<typeof climbs>
