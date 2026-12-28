import * as T from 'three/webgpu'
import {courses as all,nameOf,suits} from '../missions/courses.js'
import {footSpot,hillName,worth,type Climbs} from '../missions/climb.js'
import {score,scoring} from '../missions/results.js'
import {hills,type Hill} from '../../server/hills.js'
import {climbed} from '../../server/boards.js'
import {nearest,type Vehicle} from '../rides/driving.js'
import {onFell} from '../fell/fell.js'
import {formatSplit} from '../missions/ghost.js'
import {apply,decimal,put,t,type Key} from '../page/i18n.js'
import {hold,type RunPanel} from '../ui/runPanel.js'
import {ARENA,CLIMB,LEAD,LINE,ROUND,STRAY,FRESH,type Ask,type Contest,type Contestant,type Rules} from '../../server/protocol.js'
import {winter} from '../weather/season.js'
import {gridSpot,meets} from './spots.js'
import {drafting,type Own} from './draft.js'
import {planRoute,type Route} from '../map/routes.js'
import {rides,type GarageName} from '../rides/rides.js'
import {tint,type others} from './others.js'
import {paint} from '../render/stage.js'
import {advance,checkpoints,lightBeam} from '../missions/trials.js'

// Races, cops and robbers and hill climbs with the others online. The server decides who is in, when it starts and how it ends (server/contests.ts). This has
// the offer, the buttons in the menu, the gates, the panel and the results, and tells the server which gates the player passed,
// whom they caught and how high they climbed. missions/climb.ts runs the climb itself.
// A race that a player makes up in draft.ts has `rules` and only one gate, its finish, to which everybody finds their own way. The pages hold to the rules:
// what they forbid is switched off here or asks `rules` in main.ts, and `freeze` keeps the world still.

/** The courses one can race on: those that any ride can drive. */
const courses=all.filter(({fit})=>fit!=='sled')

export type Field={
  scene:T.Scene
  panel:RunPanel
  vehicle():Vehicle
  /** Puts the ride, repaired, exactly there, with the menu closed. */
  pose(at:[x:number,z:number,angle:number]):void
  close():void
  /** Makes it winter, for everybody, for a course on the ice. */
  toWinter():void
  climb:Climbs
  garage:readonly GarageName[]
  named(name:GarageName):string
  /** Builds a ride, which `lend` then puts the player in until `giveBack`. */
  fetch(name:GarageName):Promise<void>
  lend(name:GarageName):void
  giveBack():void
  /** Has the player drive the pro way or not, whatever they have chosen, or with nothing as they have. */
  force(pro?:boolean):void
  redraw():void
}
type Kit=Field&{company:ReturnType<typeof others>,say(ask:Ask):void,id():number,
  /** Tells the server at once what the player has changed of the world. */
  tell():void
  /** Keeps the weather and the time of day from changing by themselves, or lets them again. */
  freeze(on:boolean):void
  warmUp(group:T.Object3D):Promise<void>}
const COP='#6fa8ff',ROBBER='#ffc56e'
/** Milliseconds that a race goes on alone when the connection is lost, as long as the server keeps the place. */
const AWAY=2e4
const timed=(ms:number)=>`${Math.floor(ms/6e4)}:${(ms/1e3%60).toFixed(2).padStart(5,'0')}`
const left=(ms:number)=>{const s=Math.ceil(Math.max(0,ms)/1e3);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}
/** The order in a race: by the gates passed, and then by who passed the last one first. */
const ahead=(a:Contestant,b:Contestant)=>+a.out-+b.out||b.gate-a.gate||a.time-b.time
/** What somebody's best climb is worth, which also orders them: whoever left keeps it. */
const climbOf=({high,gate,time}:Contestant)=>climbed(high,gate?time/1e3:0)
const higher=(a:Contestant,b:Contestant)=>climbOf(b)-climbOf(a)

/** Two gates of light, the next and a faint one after it, hidden until they are placed. */
function createGates(scene:T.Scene){
  const all=new T.Group(),beam=lightBeam(),pillar=new T.BoxGeometry(.48,8.5,.48).translate(0,4.25,0),beamAcross=new T.BoxGeometry(1,.46,.46).translate(0,8.5,0),sheet=new T.PlaneGeometry(1,8.5).translate(0,4.25,0)
  const fading=paint(4,64,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    g.addColorStop(0,'#0000');g.addColorStop(.35,'#fff5');g.addColorStop(1,'#ffff')
    c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  const gates=[1,.24].map((strength,i)=>{
    const light={transparent:true,opacity:strength,blending:T.AdditiveBlending,depthWrite:false,fog:false},frame=new T.MeshBasicMaterial(light),curtain=new T.MeshBasicMaterial({...light,opacity:.6*strength,map:fading,side:T.DoubleSide})
    const group=new T.Group(),posts=[-1,1].map(()=>new T.Mesh(pillar,frame)),wide=[new T.Mesh(beamAcross,frame),new T.Mesh(sheet,curtain)]
    group.add(...posts,...wide,...i?[]:beam.sheets);all.add(group)
    return {group,to(gate:ReturnType<typeof checkpoints>[number]|undefined,last:boolean){
      group.visible=!!gate
      if(!gate)return
      group.position.set(gate.x,gate.y,gate.z);group.rotation.y=-gate.angle
      posts.forEach((post,n)=>{post.position.x=(n?1:-1)*gate.half})
      for(const mesh of wide)mesh.scale.x=2*gate.half
      frame.color.set(last?0xff438e:0x56fff0);curtain.color.copy(frame.color)
      if(!i)beam.material.color.copy(frame.color)
    }}
  })
  all.visible=false;scene.add(all)
  return {all,gates}
}

export function contests({scene,panel,climb,vehicle,pose,close,toWinter,garage,named,fetch,lend,giveBack,force,redraw,company,say,id,tell,freeze,warmUp}:Kit){
  const el=(name:string)=>document.getElementById(name)!
  const offer=el('offer'),split=el('trialSplit'),box=document.createElement('div'),marks=createGates(scene)
  box.id='contests'
  /** The one that is open or on, whoever is in it. */
  let contest:Contest|undefined
  // The player's own part in one, until its panel is closed: how it stood last, where in its list they are, the gates with the times at which each player passed them,
  // where they are held at the start, and whether they are done. In a race `riding` is what they started with, for the leaderboards, and in a climb `hill` is the one,
  // `ready` whether its land is there, and `best` what the server is to hear of. In a race with rules `ready` is whether the ride that all drive is there, `fresh` whether
  // the player still has to come to the start, and `drawn` when the bar was drawn last.
  type Part={contest:Contest,at:number,gates:ReturnType<typeof checkpoints>,passed:number[],splits:number[][],home?:{pos:T.Vector3,angle:number},done:boolean,strayed?:number,caught?:number,told:number,tries:number,riding?:string,hill?:Hill,ready?:boolean,fresh:boolean,drawn?:number,best?:{value:number,high:number,time:number,took:number}}
  let part:Part|undefined,lost:number|undefined
  // How far the server's clock is ahead of the page's, by the quickest answer so far.
  let offset=0,trip=Infinity,asked=-Infinity
  const clock=()=>performance.now()+offset
  const course=(slug:string)=>courses.find(c=>c.slug===slug)
  const hillOf=({kind,course}:Contest)=>kind==='climb'?hills.find(({slug})=>slug===course):undefined
  /** Whether this page knows what is raced on. */
  const knows=(c:Contest)=>c.kind==='chase'||!!hillOf(c)||c.kind==='race'&&(c.rules?!c.rules.ride||!!given(c.rules):!!course(c.course))
  const given=({ride}:Rules)=>garage.find(name=>name===ride)
  const title=({kind,course:slug,rules}:Contest)=>rules?t('ownRace'):kind==='climb'?t(hillName(hills.find(h=>h.slug===slug)!)):kind==='chase'?t('chase'):t(nameOf(course(slug)!))
  const button=(key:Key,press:()=>void)=>{const b=document.createElement('button');put(b,key);b.onclick=press;return b}
  /** Writes a text that may have a player's name in it. */
  function write(e:HTMLElement,text:string){delete e.dataset.i18n;e.textContent=text}

  const pick=document.createElement('select')
  pick.dataset.i18nAria='course'
  pick.append(...courses.map(c=>{const o=new Option('',c.slug);put(o,nameOf(c));return o}))
  function startRace(slug:string){
    // The others must have the ice before they are put on it.
    if(course(slug)!.season&&!winter){toWinter();say({is:'world',world:{season:'winter'}})}
    const gates=checkpoints(course(slug)!.gates).map(({x,z}):[number,number]=>[Math.round(x),Math.round(z)])
    say({is:'race',course:slug,gates});close()
  }
  function startChase(){
    const {x,z}=vehicle().pos
    // The fell has no streets to hide in, so there it is in the town.
    say(onFell(x,z)?{is:'chase',x:1150,z:-393}:{is:'chase',x:Math.round(x),z:Math.round(z)});close()
  }
  function startClimb(hill:string){
    if(!winter){toWinter();say({is:'world',world:{season:'winter'}})}
    say({is:'climb',hill});close()
  }
  const draft=drafting({garage,named,redraw,riding:()=>vehicle().ride,
    open(ask){tell();startOwn(ask)},
    cancel(){drafts=false;refresh();redraw()}})
  let drafts=false
  function startOwn(ask:Own){drafts=false;say(ask);close()}
  let planned:{of:string,route:Route}|undefined
  /** The way of a race with rules, worked out once. */
  function routeOf({x,z,rules}:Contest){
    if(!rules)return
    const of=JSON.stringify([x,z,rules]),name=given(rules)
    if(planned?.of!==of)planned={of,route:planRoute([x,z],rules.to,name?rides[name]:vehicle().ride)}
    return planned.route
  }
  /** How long such a race is, what one drives, and what one may not do. */
  function terms(c:Contest){
    const {rules}=c,name=rules&&given(rules)
    return rules?[decimal(routeOf(c)!.long/1000,1)+' km',name?named(name):t('ownRide'),...rules.pro===null?[]:[t(rules.pro?'pro':'easy')],...rules.mend?[]:[t('noMending')],...rules.back?[]:[t('noReturning')],...rules.still?[t('worldIsStill')]:[]].join(' • '):''
  }
  /** Switches off what the rules leave no use for: the garage and the ways back to the road for whoever is in the race, and the weather for all. */
  function bind(){
    const off=(ids:string[],is:boolean)=>{for(const id of ids)document.querySelector(id)!.toggleAttribute('disabled',is)},mine=binding(),still=!!contest?.rules?.still
    off(['#tune','#swap'],!!mine);off(['#reset','#retry'],!!mine&&!mine.back)
    off(['#season','#daytime','#weather','#moreSnow input'],still);freeze(still)
  }
  const binding=()=>part?.contest.stage==='on'&&!part.done?part.contest.rules:undefined
  const slope=document.createElement('select')
  slope.dataset.i18nAria='climbing';slope.hidden=hills.length<2
  slope.append(...hills.map(h=>{const o=new Option('',h.slug);put(o,hillName(h));return o}))
  const join=()=>{say({is:'in'});close()}
  const mine=(c:Contest)=>c.players.findIndex(p=>p.id===id()&&!p.out)
  /** Draws the offer and the part of the menu's panel. */
  function refresh(){
    const known=contest&&knows(contest)?contest:undefined,open=known?.stage==='open'&&mine(known)<0
    offer.hidden=!open||!id()
    if(known&&open)write(offer.querySelector('span')!,t('offered',known.players[0].name,title(known)))
    box.hidden=!id()||!company.players.size
    bind()
    if(!contest&&drafts){if(!draft.form.isConnected){box.replaceChildren(draft.form);draft.ready()}}
    else if(!contest){
      const race=button('race',()=>startRace(pick.value)),row=document.createElement('div')
      row.append(pick,race,slope,button('climbing',()=>startClimb(slope.value)),button('chase',startChase),button('ownRace',()=>{drafts=true;refresh();redraw()}));box.replaceChildren(row);apply(box)
    }else if(known){
      const says=document.createElement('p')
      write(says,`${title(known)}: ${known.players.filter(p=>!p.out).map(p=>p.name).join(', ')}`)
      const set=document.createElement('p')
      write(set,terms(known));set.hidden=!known.rules
      box.replaceChildren(says,set,...open?[button('joinIn',join)]:[])
    }else box.replaceChildren()
  }
  offer.onclick=()=>{if(!offer.hidden)join()}

  // One that the player left before it was over, by its start.
  let closed=0
  function clean(){marks.all.visible=false;split.hidden=track.hidden=true;el('retry').hidden=false}
  /** Takes the climb away, and the sled that was lent for it. */
  function leaveHill(){climb.end();climb.giveBack()}
  // What a race has lent the player, which they keep until they close its panel or the next one gives them something else.
  let lent:GarageName|undefined
  function handBack(){force();if(lent){lent=undefined;giveBack()}}
  /** Takes the player out of theirs, and gives back what they came with. */
  function drop(){
    const hill=part?.hill
    part=undefined;clean();panel.free(runner);bind()
    if(hill)leaveHill()
    handBack()
  }
  // How far everybody is, from the start on the left to the flag on the right, each with their colour and first letter.
  const track=document.createElement('div')
  track.id='track';track.hidden=true;panel.box.append(track)
  const runner={
    retry(){
      if(!part)return
      const {contest:{stage,kind,course,x,z,rules},passed,gates}=part,gate=gates[passed.length-1]
      if(stage==='over'){if(!contest&&company.players.size)rules?startOwn({is:'own',x,z,rules}):kind==='race'?startRace(course):kind==='climb'?startClimb(course):startChase()}
      else if(stage!=='on'||clock()<part.contest.go||part.done)return
      else if(part.hill){if(part.ready)climb.again()}
      // Back to the last gate, or to the road.
      else if(gate)pose([gate.x,gate.z,gate.angle])
      else el('reset').click()
    },
    quit(){
      if(!part)return
      const {stage,go}=part.contest
      closed=go
      if(stage!=='over')say({is:'out'})
      drop()
    },
  }
  function note(key:Key,...params:number[]){put(panel.note,key,...params);panel.note.hidden=false}

  /** The gate at the finish of a race with rules, across its road, or 16 m wide where there is none. */
  function finishOf({x,z,rules}:Contest&{rules:Rules}){
    const [u,w]=rules.to
    return checkpoints([[x,z],nearest(u,w).distance>2?[u,w,8]:[u,w]]).slice(1)
  }
  function enter(next:Contest,at:number){
    const {rules}=next,name=rules&&given(rules)
    if(lent!==name)handBack();else force()
    panel.take(runner);panel.box.className='errand'
    part={contest:next,at,fresh:next.stage==='open',gates:rules?finishOf({...next,rules}):next.kind==='race'?checkpoints(course(next.course)!.gates):[],passed:[],splits:[],done:false,told:-1,tries:0,hill:hillOf(next)}
    // After the page was loaded anew it goes on from the gate that the server knows of.
    part.passed.length=next.players[at].gate
    write(panel.name,title(next))
    if(part.hill)gather(part,part.hill)
    if(rules){write(panel.note,terms(next));panel.note.hidden=false;equip(part,name)}
  }
  /** Builds the ride that all drive while the others still come in. It may take longer than that. */
  async function equip(p:Part,name?:GarageName){
    if(name)try{await fetch(name)}catch(error){console.error(error);if(part===p)runner.quit();return}
    if(part!==p||p.done)return
    p.ready=true
    if(p.contest.stage==='on')line(p)
  }
  /** Brings the player to the hill while the others still come in. The first visit to the fell takes a while, and it may not have come by the start. */
  async function gather(p:Part,hill:Hill){
    try{await climb.ready(hill)}catch(error){console.error(error);if(part===p)runner.quit();return}
    if(part!==p||p.done){if(!part?.hill||p.done)climb.giveBack();return}
    p.ready=true
    if(p.contest.stage==='on')line(p)
  }
  /** Stands at the start until it goes. */
  function line(p:Part){
    const {contest:{kind,players,course:slug,go,rules},at,hill}=p,cop=players[at].chases
    bind()
    if(hill){
      if(!p.ready)return
      climb.begin(hill,at);p.home=undefined;standings(p)
      return
    }
    const name=rules&&given(rules)
    if(rules&&!p.ready)return
    if(rules)force(rules.pro??undefined)
    if(name&&vehicle().ride!==rides[name]){lend(name);lent=name}
    // Whoever's ride came late starts later than the others.
    if(clock()<go||rules&&p.fresh){
      p.fresh=false;p.home=undefined
      const [x,z,set]=rules||kind!=='race'?[p.contest.x,p.contest.z]:course(slug)!.start,{street,distance}=nearest(x,z),[u,w]=routeOf(p.contest)?.ahead(vehicle().ride,[x,z],30)??[],to=u===undefined?p.gates[0]:{x:u,z:w!}
      const facing=set??(rules&&distance>12?Math.atan2(to.x-x,z-to.z):undefined)
      const back=facing===undefined&&to&&Math.cos(street.angle-Math.atan2(to.x-x,z-to.z))<0,robbers=players.filter(p=>!p.chases)
      // The first chaser stands well behind all the others.
      pose(gridSpot(x,z,(facing??street.angle)+(back?Math.PI:0),kind==='race'?at:cop?robbers.length+3:robbers.indexOf(players[at]),vehicle()))
      if(kind==='chase')note(cop?'cop':'robber')
      else panel.note.hidden=true
    }else panel.note.hidden=true
    panel.nav.hidden=false
  }
  /** How high everybody is, under the climber's own line: the best three and the player. */
  function standings({contest:{players},at}:Part){
    const order=players.toSorted(higher)
    climb.list.replaceChildren(...order.flatMap((p,i)=>{
      if(i>2&&p!==players[at])return []
      const row=document.createElement('li'),b=document.createElement('b')
      row.value=i+1;row.textContent=p.name;b.textContent=p.high?worth(climbOf(p)):'–';row.append(b)
      return [row]
    }))
  }
  /** The list at the end, or for whoever is in first, as it fills. */
  function results({contest:{kind,stage,players}}:Part){
    const list=document.createElement('ol'),over=stage==='over'
    const order=kind==='race'?players.toSorted(ahead):kind==='climb'?players.toSorted(higher):players.toSorted((a,b)=>+a.out-+b.out||+a.chases-+b.chases||b.time-a.time)
    for(const p of order){
      const row=document.createElement('li'),b=document.createElement('b'),home=p.gate===part!.gates.length
      row.textContent=p.name
      b.textContent=kind==='climb'&&p.high?worth(climbOf(p)):p.out?t('dropped'):kind==='race'?home?timed(p.time):over?'–':'…':kind==='climb'?'–':!p.chases?t('gotAway'):p.time?left(p.time):t('wasCop')
      row.append(b);list.append(row)
    }
    delete panel.note.dataset.i18n
    panel.note.replaceChildren(list);panel.note.hidden=false
  }
  function finish(p:Part){
    const {contest:{kind,stage,players,go},at}=p,me=players[at],over=stage==='over'
    // The last try ends where it is, and what it came to counts for the record.
    if(p.hill)leaveHill()
    p.done=true;clean();bind();panel.counting(1,false)
    panel.nav.hidden=true;panel.box.className='errand contest done'
    el('retry').hidden=!over
    panel.clock.textContent=panel.count.textContent='';put(panel.line,'plain','')
    if(over&&go>clock()){panel.note.hidden=true;put(panel.line,'nobodyCame');return}
    if(kind==='race'&&p.passed.length===p.gates.length){
      panel.clock.textContent=timed(p.passed.at(-1)!)
      put(panel.line,'rank',players.toSorted(ahead).indexOf(me)+1,players.length)
    }else if(kind==='climb'){
      panel.clock.textContent=me.high?worth(climbOf(me)):'–'
      put(panel.line,'rank',players.toSorted(higher).indexOf(me)+1,players.length)
    }else if(kind==='chase')put(panel.line,players.some(p=>!p.chases&&!p.out)?me.chases?'robbersWon':'youGotAway':'copsWon')
    results(p)
  }
  function hear(next:Contest|null,now:number){
    if(trip===Infinity)offset=now-performance.now()
    if(next&&performance.now()-asked>6e4){asked=performance.now();for(let i=0;i<4;i++)setTimeout(()=>say({is:'clock',t:performance.now()}),i*250)}
    lost=undefined
    contest=next&&next.stage!=='over'?next:undefined
    company.mark(new Set(contest?.stage==='on'?contest.players.filter(p=>p.chases&&!p.out).map(p=>p.id):[]),contest?.stage==='on'&&contest.players[mine(contest)]?.chases?vehicle().ride:undefined)
    const at=next?mine(next):-1
    if(part&&part.contest.stage!=='over'){
      if(!next||at<0){part.contest.stage='over';if(!part.done)drop()}
      else{
        const before=part.contest,was=before.players[part.at]
        part.contest=next;part.at=at
        if(next.stage==='on')next.players.forEach((p,i)=>{if(p.gate)(part!.splits[i]??=[])[p.gate-1]=p.time})
        if(next.stage==='over'||part.done)finish(part)
        else if(before.stage==='open'&&next.stage==='on')line(part)
        else if(part.hill)standings(part)
        else if(next.stage==='on'&&next.players[at].chases&&!was.chases){part.caught=clock();part.strayed=undefined;note('caught')}
        gap(part)
      }
    }else if(next&&next.stage!=='over'&&at>=0&&next.go!==closed&&knows(next)){enter(next,at);if(next.stage==='on')line(part!)}
    refresh()
  }
  /** Shows how far behind the one in front the player is, or for the first how far the next one is. */
  function gap({contest:{kind,players},at,splits,passed,done}:Part){
    if(kind!=='race'||done)return
    const order=players.toSorted(ahead),place=order.indexOf(players[at]),other=order[place?place-1:1]
    const theirs=splits[players.indexOf(other)]??[],k=(place?passed.length:other?.gate??0)-1,by=passed[k]-theirs[k]
    split.hidden=Number.isNaN(by)||!!other?.out
    if(split.hidden)return
    split.textContent=`${formatSplit(by/1e3).text} ${other.name}`;split.className=by<0?'ahead':'behind'
  }

  /** Draws how far everybody is, some times a second. Returns the player's place by that. */
  function follow(p:Part,v:Vehicle,route:Route){
    const {contest:{players,gates},at}=p,now=performance.now()
    if(p.drawn&&now-p.drawn<200)return
    p.drawn=now;track.hidden=false
    while(track.children.length<players.length)track.append(document.createElement('i'))
    while(track.children.length>players.length)track.lastChild!.remove()
    const done=players.map((o,i)=>{
      const dot=track.children[i] as HTMLElement,other=company.players.get(o.id),me=i===at
      // Whoever is out of reach stays where they were.
      const far=o.gate===gates||me&&p.passed.length?1:me?route.done(v.ride,[v.pos.x,v.pos.z]):other?.placed&&other.ride?route.done(other.ride,[other.pos.x,other.pos.z]):Number(dot.style.getPropertyValue('--at'))
      dot.hidden=o.out;dot.classList.toggle('me',me);dot.style.setProperty('--at',far.toFixed(4))
      if(o.id)dot.style.setProperty('--tint',tint(o.id))
      const letter=[...o.name][0].toUpperCase()
      if(dot.textContent!==letter)dot.textContent=letter
      return o.out?-1:far+(o.gate?1e9-o.time:0)
    })
    panel.count.textContent=t('rank',done.filter(d=>d>done[at]).length+1,players.length)
  }
  function race(p:Part,v:Vehicle,time:number){
    // The ice has melted.
    if(course(p.contest.course)?.season&&!winter){runner.quit();return}
    const {gates,passed,contest:{players},at}=p,me=players[at]
    // Whoever changes the ride or how it handles on the way, or comes back to a race on a page loaded anew, has no time for the leaderboards.
    const has=scoring.riding!(),riding=`${has.ride}.${has.pro}.${!!v.body}`
    if(time<=0)p.riding=riding;else if(p.riding!==riding)p.riding=undefined
    if(time>0&&!p.done&&advance(gates,passed.length,v.pos)>passed.length){
      passed.push(time);gap(p)
      const ran=course(p.contest.course)
      if(ran&&p.riding&&passed.length===gates.length&&suits(ran,has.ride))score(ran.slug,time/1e3)
    }
    // Told again until the server has heard it, since a message may get lost with the connection.
    const now=performance.now()
    if(id()&&me.gate<passed.length&&(p.told!==me.gate||now-p.tries>1e3)){p.told=me.gate;p.tries=now;say({is:'gate',n:me.gate,time:passed[me.gate]})}
    if(p.done)return
    const next=passed.length
    if(next===gates.length){finish(p);return}
    marks.all.visible=true
    marks.gates.forEach((gate,i)=>gate.to(gates[next+i],next+i===gates.length-1))
    panel.clock.textContent=timed(Math.max(0,time))
    const route=routeOf(p.contest)
    if(route){
      follow(p,v,route)
      const here:[number,number]=[v.pos.x,v.pos.z],[x,z]=route.ahead(v.ride,here,60)
      return {to:{x,z},after:undefined,on:route.left(v.ride,here)-Math.hypot(x-here[0],z-here[1])}
    }
    // The player's own gates count before the server has answered.
    panel.count.textContent=t('rank',players.filter((o,i)=>i!==at&&ahead(o,{...me,gate:next,time:passed[next-1]??0})<0).length+1,players.length)
    return {to:gates[next],after:gates[next+1]&&{...gates[next+1],last:next+1===gates.length-1},on:0}
  }
  function climbUp(p:Part,v:Vehicle,cam:T.Camera,dt:number,time:number){
    // Whoever's land is still coming starts later than the others.
    if(!p.ready||!climb.one)return
    climb.update(time<0?0:dt,v,cam,left(CLIMB-Math.max(0,time)))
    const {one}=climb,me=p.contest.players[p.at],now=performance.now()
    if(!one||p!==part)return
    if(one.value>(p.best?.value??0))p.best={value:one.value,high:one.high,time,took:one.state==='top'?one.time*1e3:0}
    // As with the gates, until the server has it.
    if(id()&&p.best&&p.best.value>climbOf(me)+.05&&now-p.tries>700){p.tries=now;const {high,time,took}=p.best;say({is:'high',high,time,took})}
  }
  function chase(p:Part,v:Vehicle,time:number){
    const {contest:{x,z,players},at}=p,me=players[at],away=Math.hypot(v.pos.x-x,v.pos.z-z)
    const others=players.flatMap(o=>{const c=company.players.get(o.id);return !o.out&&c?.placed&&c.ride&&o.chases!==me.chases?[{id:o.id,ride:c.ride,pos:c.pos,angle:c.angle}]:[]})
    panel.clock.textContent=left(LEAD+ROUND-Math.max(0,time))
    panel.count.textContent=t('stillFree',players.filter(o=>!o.chases&&!o.out).length)
    if(me.chases&&time>=LEAD&&(!me.time||time>me.time+FRESH)&&performance.now()-p.tries>300){
      const hit=others.find(o=>Math.abs(o.pos.y-v.pos.y)<3&&meets(v,o,.5))
      if(hit){p.tries=performance.now();say({is:'catch',id:hit.id})}
    }
    p.strayed=!me.chases&&time>0&&away>ARENA?p.strayed??time:undefined
    if(p.strayed!==undefined)note('comeBack',Math.max(0,Math.ceil((p.strayed+STRAY-time)/1e3)))
    else if(time>0&&(!p.caught||clock()>p.caught+4e3)&&!(me.chases&&time<LEAD))panel.note.hidden=true
    if(p.strayed!==undefined)return {to:{x,z},after:undefined,on:0}
    const far=(o:{pos:T.Vector3})=>o.pos.distanceTo(v.pos),near=others.sort((a,b)=>far(a)-far(b))[0]
    return near&&{to:near.pos,after:undefined,on:0}
  }
  let aim:{x:number,z:number}|undefined
  /** To be called for each picture of the game, after the vehicle has moved. */
  function update(v:Vehicle,cam:T.Camera,dt:number){
    aim=undefined
    if(!part||part.contest.stage==='over')return
    const {contest:{stage,go,kind,players},at}=part,time=clock()-go
    if(lost!==undefined&&performance.now()-lost>AWAY){drop();return}
    if(stage==='open'){
      panel.nav.hidden=true
      panel.clock.textContent=left(-time-LINE);panel.count.textContent=t('areIn',players.length)
      return
    }
    // The first chaser has no time of being caught.
    const wait=kind==='chase'&&players[at].chases&&!players[at].time?LEAD:0
    if(!part.done){
      panel.counting((time-wait)/1e3,time-wait> -3e3&&time-wait<=800)
      if(time<wait)hold(v,part.home??={pos:v.pos.clone(),angle:v.angle})
    }
    if(kind==='climb'){climbUp(part,v,cam,dt,time);aim=climb.aim;return}
    const way=kind==='race'?race(part,v,time):chase(part,v,time)
    // The finish of a race with rules is on the maps anyway.
    aim=part.contest.rules?undefined:way?.to
    panel.nav.style.visibility=way?'':'hidden'
    if(way)panel.aim(v,cam,way.to,way.after,way.on)
  }
  let warm=false
  return {
    box,hear,refresh,update,
    /** What the server's clock showed when it answered a question asked at `asked`. */
    timed(asked:number,now:number){const at=performance.now(),took=at-asked;if(took<trip){trip=took;offset=now-(asked+at)/2}},
    /** The connection is gone. The player drives on, and the gates are told once it is back. */
    gone(){lost??=performance.now();trip=Infinity;asked=-Infinity;contest=undefined;company.mark(new Set());refresh()},
    /** Makes the shaders of the gates and the blue lights before any contest. */
    prepare(){if(!warm){warm=true;warmUp(marks.all).then(()=>warmUp(company.lamp)).catch(console.error)}},
    quit:()=>runner.quit(),
    /** Whether the player is in one that has started, when nothing may get in its way. */
    get racing(){return !!part&&part.contest.stage==='on'&&!part.done},
    /** Whether vehicles go through the player's, from the start of a race or a climb, where they stand close, until it is over for all. */
    get through(){return !!part&&part.contest.kind!=='chase'&&part.contest.stage==='on'},
    /** What the race that the player drives in sets, if it sets anything. */
    get rules(){return binding()},
    draft,
    /** The start, the finish and the way of the race that somebody makes up, for the maps. */
    get route():{ends:Route['ends']|typeof draft.ends,path?:Path2D}|undefined{return draft.asks?draft.route??{ends:draft.ends}:contest?.rules&&knows(contest)?routeOf(contest):undefined},
    /** Where the arrow points. */
    get target(){return aim},
    /** The circle that a chase stays in. */
    get arena(){return contest?.kind==='chase'&&contest.stage==='on'?{x:contest.x,z:contest.z,r:ARENA}:undefined},
    /** The colour of a player on the maps while a chase is on. */
    color(of:number){const p=contest?.kind==='chase'&&contest.stage==='on'?contest.players.find(p=>p.id===of&&!p.out):undefined;return p&&(p.chases?COP:ROBBER)},
  }
}
