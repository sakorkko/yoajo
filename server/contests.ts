import {ARENA,FRESH,GATES,LEAD,LINE,OFFER,ROUND,STRAY,type Contest,type Contestant,type Move,type Pose} from './protocol.ts'

// The rules of a race and of cops and robbers, without the net: the server calls these with what the pages say and its own clock, in ms. All that
// can change how it stands returns whether it did. The pages say which gates they passed and whom they caught, and here it is held against
// their latest poses.

/** Metres a millisecond that nothing drives faster than. */
const FASTEST=.13
/** How long a place is kept for whoever loses the connection, how long the others may drive on after the first is in, and how long nobody passes a gate before a race is given up. */
const AWAY=2e4,GRACE=9e4,IDLE=24e4

type Seat={id:number,name:string,key:string}
type Entry=Contestant&{key:string,lost?:number,strayed?:number}
type Seen=Pick<Pose,'x'|'z'|'speed'>&{at:number}
export type Running=ReturnType<typeof openContest>

export function openContest(ask:Extract<Move,{is:'race'|'chase'}>,opened:number,random=Math.random){
  const race=ask.is==='race',gates=race?ask.gates.slice(0,GATES):[],[x,z]=race?gates[0]:[ask.x,ask.z]
  let entries:Entry[]=[],stage:Contest['stage']='open',go=opened+OFFER+LINE,ends=Infinity,moved=go,many=false
  const seen=new Map<number,Seen>()
  const find=(id:number)=>entries.find(e=>e.id===id&&!e.out)
  const inside=()=>entries.filter(e=>!e.out),home=(e:Entry)=>e.gate===gates.length

  /** Ends it once there is nothing left to drive for, and draws another chaser if the last one left. */
  function settle(now:number){
    if(stage!=='on')return true
    const all=inside(),free=all.filter(e=>!e.chases)
    if(race){if(all.every(home)||now>=ends||now>moved+IDLE)stage='over';return true}
    if(all.length<2||!free.length||many&&free.length<2||now>=go+LEAD+ROUND)stage='over'
    else if(free.length===all.length)capture(free[Math.floor(random()*free.length)],now)
    return true
  }
  function capture(e:Entry,now:number){e.chases=true;e.time=Math.max(0,now-go)}
  function start(now:number){
    go=now+LINE;moved=go
    entries=entries.filter(e=>e.lost===undefined)
    // Nobody races or hides alone.
    if(entries.length<2){stage='over';return true}
    stage='on';many=entries.length>2
    if(!race)entries[Math.floor(random()*entries.length)].chases=true
    return true
  }
  return {
    view:():Contest=>({kind:race?'race':'chase',stage,go,course:race?ask.course:'',gates:gates.length,x,z,players:entries.map(({id,name,gate,time,chases,out})=>({id,name,gate,time,chases,out}))}),
    /** Takes one more in while it is open. Once all who are `online` are in, nobody has to wait. */
    join({id,name,key}:Seat,online:number,now:number){
      if(stage!=='open'||entries.some(e=>e.key===key))return false
      entries.push({id,name,key,gate:0,time:0,chases:false,out:false})
      return entries.length>1&&entries.length>=online?start(now):true
    },
    quit(id:number,now:number){
      const one=find(id)
      // Whoever is in the finish only stops watching.
      if(!one||race&&stage==='on'&&home(one))return false
      if(stage==='open'){entries=entries.filter(e=>e!==one);if(!entries.length)stage='over'}else one.out=true
      return settle(now)
    },
    /** Someone's connection is gone. They may come `back` with the same key. */
    lost(key:string,now:number){
      const one=entries.find(e=>e.key===key&&!e.out)
      if(!one)return false
      seen.delete(one.id);one.id=0;one.lost=now
      return true
    },
    back({id,name,key}:Seat){
      const one=entries.find(e=>e.key===key&&!e.out)
      if(!one)return false
      Object.assign(one,{id,name,lost:undefined})
      return true
    },
    seen(id:number,{x,z,speed}:Pose,at:number){seen.set(id,{x,z,speed,at})},
    /** Someone passed gate `n` at `time`, in ms after the start. It may be told late, but in order, from near there, and no faster than anything drives. */
    gate(id:number,n:number,time:number,now:number){
      const one=find(id),at=seen.get(id)
      if(!race||stage!=='on'||!one||!at||n!==one.gate||n>=gates.length)return false
      const [x,z]=gates[n],[px,pz]=gates[n-1]??gates[0],age=now-go-time
      if(age< -500||age>AWAY+3e3||time<=one.time||Math.hypot(x-px,z-pz)>(time-one.time)*FASTEST)return false
      if(Math.hypot(at.x-x,at.z-z)>40+FASTEST*(Math.max(0,age)+now-at.at))return false
      one.gate++;one.time=Math.round(time);moved=now
      if(home(one))ends=Math.min(ends,now+GRACE)
      return settle(now)
    },
    /** A chaser says that they touched someone. */
    touch(id:number,whom:number,now:number){
      const one=find(id),other=find(whom),a=seen.get(id),b=seen.get(whom)
      if(race||stage!=='on'||!one?.chases||!other||other.chases||!a||!b)return false
      // Whoever was just caught does not catch at once whom they drove beside.
      if(now<go+LEAD||one.time&&now<go+one.time+FRESH)return false
      // Both poses are some tenths of a second old.
      if(Math.hypot(a.x-b.x,a.z-b.z)>12+.5*(Math.abs(a.speed)+Math.abs(b.speed)))return false
      capture(other,now)
      return settle(now)
    },
    /** To be called a few times a second. */
    tick(now:number){
      if(stage==='open')return now>=go-LINE?start(now):false
      if(stage!=='on')return false
      let changed=false
      for(const e of inside()){
        if(e.lost!==undefined&&now>e.lost+AWAY){e.out=true;changed=true}
        const at=seen.get(e.id)
        if(race||e.chases||!at||now<go||Math.hypot(at.x-x,at.z-z)<=ARENA){e.strayed=undefined;continue}
        e.strayed??=now
        if(now>e.strayed+STRAY){capture(e,now);changed=true}
      }
      return changed||race&&(now>=ends||now>moved+IDLE)||!race&&now>=go+LEAD+ROUND?settle(now):false
    },
  }
}
