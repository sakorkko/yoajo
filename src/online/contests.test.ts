import {expect,test} from 'vitest'
import {hills} from '../../server/hills.js'
import {ARENA,CLIMB,FRESH,LEAD,LINE,OFFER,ROUND,SHORT,STRAY,readAsk,readNews,type Pose,type Rules} from '../../server/protocol.js'
import {openContest} from '../../server/contests.js'

const gates:[number,number][]=[[0,0],[0,-200],[200,-200],[0,0]]
const at=(x:number,z:number,speed=0)=>({x,z,speed}) as Pose
const seat=(id:number)=>({id,name:'P'+id,key:'key'+id})
/** A contest that `n` players are in, and the time of its start. */
function begun(ask:Parameters<typeof openContest>[0],n:number,random=()=>0){
  const c=openContest(ask,0,random)
  for(let id=1;id<=n;id++){c.seen(id,at(0,0),0);c.join(seat(id),n,1e3)}
  return {c,go:c.view().go}
}
const race=(n:number)=>begun({is:'race',course:'kyla',gates},n),chase=(n:number)=>begun({is:'chase',x:0,z:0},n)
/** Passes gate `i` of the race at `time`, from right there. */
const pass=({c,go}:ReturnType<typeof race>,id:number,i:number,time:number)=>{c.seen(id,at(...gates[i]),go+time);return c.gate(id,i,time,go+time+80)}
const free=(c:ReturnType<typeof chase>['c'])=>c.view().players.filter(p=>!p.chases&&!p.out).map(p=>p.id)

test('it waits for others, starts at once when all are in, and is called off if nobody comes',()=>{
  const c=openContest({is:'race',course:'kyla',gates},0)
  c.join(seat(1),3,0);c.join(seat(2),3,2e3)
  expect(c.view()).toMatchObject({stage:'open',go:OFFER+LINE})
  expect(c.tick(OFFER-1)).toBe(false)
  c.join(seat(3),3,4e3)
  expect(c.view()).toMatchObject({stage:'on',go:4e3+LINE})
  expect(c.join(seat(4),4,5e3)).toBe(false)
  const alone=openContest({is:'chase',x:0,z:0},0)
  alone.join(seat(1),2,0);alone.tick(OFFER)
  expect(alone.view().stage).toBe('over')
})
test('gates count in order, near where one is, and no faster than anything drives',()=>{
  const r=race(2)
  expect(r.c.gate(1,0,-50,r.go-50)).toBe(false)
  expect(pass(r,1,1,3e3)).toBe(false)
  expect(pass(r,1,0,1e3)).toBe(true)
  expect(pass(r,1,0,1500)).toBe(false)
  // 200 m in a second, one from the future, and one from far away.
  expect(pass(r,1,1,2e3)).toBe(false)
  expect(r.c.gate(1,1,9e3,r.go+5e3)).toBe(false)
  r.c.seen(1,at(900,900),r.go+9e3)
  expect(r.c.gate(1,1,9e3,r.go+9e3)).toBe(false)
  expect(pass(r,1,1,9e3)).toBe(true)
  expect(r.c.view().players[0]).toMatchObject({gate:2,time:9e3})
})
test('a race ends when all are in, or some time after the first, whoever else stops, leaves or loses the connection',()=>{
  const finish=(r:ReturnType<typeof race>,id:number)=>gates.forEach((_,i)=>expect(pass(r,id,i,(i+1)*1e4)).toBe(true))
  const all=race(2);finish(all,1);expect(all.c.view().stage).toBe('on');finish(all,2);expect(all.c.view().stage).toBe('over')
  const left=race(2);finish(left,1);left.c.quit(2,left.go+5e4);expect(left.c.view().stage).toBe('over')
  const stands=race(2);finish(stands,1);stands.c.tick(stands.go+4e4+9e4+100);expect(stands.c.view().stage).toBe('over')
  const gone=race(2);finish(gone,1);gone.c.lost('key2',gone.go+4e4);gone.c.tick(gone.go+6e4+1);expect(gone.c.view().stage).toBe('over')
  const nobody=race(2);nobody.c.tick(nobody.go+241e3);expect(nobody.c.view().stage).toBe('over')
})
test('whoever comes back goes on from the gate they had, with the gates they passed meanwhile',()=>{
  const r=race(2);pass(r,1,0,1e3)
  r.c.lost('key1',r.go+2e3)
  expect(r.c.view().players[0].id).toBe(0)
  expect(r.c.back({...seat(3),key:'key1'})).toBe(true)
  r.c.seen(3,at(...gates[2]),r.go+14e3)
  expect(r.c.gate(3,1,8e3,r.go+14e3)).toBe(true)
  expect(r.c.gate(3,2,13e3,r.go+14e3)).toBe(true)
})
test('whoever is touched chases too after a moment, and the last one free wins',()=>{
  const {c,go}=chase(4),t=go+LEAD
  expect(free(c)).toEqual([2,3,4])
  expect(c.touch(1,2,t-1)).toBe(false)
  c.seen(2,at(80,0),t);expect(c.touch(1,2,t)).toBe(false)
  c.seen(2,at(5,0),t);expect(c.touch(3,2,t)).toBe(false);expect(c.touch(1,2,t)).toBe(true)
  expect(c.touch(2,3,t+100)).toBe(false)
  expect(c.touch(2,3,t+FRESH)).toBe(true)
  expect(c.view().stage).toBe('over');expect(free(c)).toEqual([4])
})
test('two play it until the one is caught or the time is up',()=>{
  const caught=chase(2);caught.c.touch(1,2,caught.go+LEAD);expect(caught.c.view().stage).toBe('over');expect(free(caught.c)).toEqual([])
  const late=chase(2);late.c.tick(late.go+LEAD+ROUND);expect(late.c.view().stage).toBe('over');expect(free(late.c)).toEqual([2])
})
test('whoever stays outside the arena chases, and another is drawn if the only chaser leaves',()=>{
  const {c,go}=chase(4)
  c.seen(2,at(ARENA+10,0),go);c.tick(go);expect(c.tick(go+STRAY)).toBe(false);expect(c.tick(go+STRAY+1)).toBe(true)
  expect(free(c)).toEqual([3,4])
  const other=chase(4);other.c.quit(1,other.go);expect(free(other.c)).toEqual([3,4]);expect(other.c.view().stage).toBe('on')
})
const [hill]=hills
/** Tells of `high` metres up the hill, `after` ms after the start, from `on` of the way there, or as if it had `took` that long to the top. */
const climb=({c,go}:ReturnType<typeof begun>,id:number,high:number,after:number,{took=0,on=high/hill.rise,y=high,aside=0}={})=>{
  const [x,z]=[0,1].map(i=>hill.foot[i]+(hill.top[i]-hill.foot[i])*on)
  c.seen(id,{...at(x+aside,z-aside),y:hill.low+y},go+after);return c.high(id,high,after,took,go+after+80)
}
test('in a climb the best try counts, the top comes with the time it took, and others have a while after it',()=>{
  const r=begun({is:'climb',hill:hill.slug},3),{c,go}=r,one=(i:number)=>c.view().players[i]
  expect(c.view()).toMatchObject({kind:'climb',course:hill.slug,gates:1})
  expect([climb(r,1,60,9e3),climb(r,1,40,2e4),climb(r,1,80,3e4)]).toEqual([true,false,true])
  expect(one(0)).toMatchObject({high:80,gate:0,time:0})
  // Not from the foot, from beside the hill, above its top, or in no time.
  expect([climb(r,2,90,3e4,{y:0}),climb(r,2,50,3e4,{aside:300}),climb(r,2,hill.rise+9,3e4),climb(r,2,hill.rise,3e4,{took:900}),climb(r,2,hill.rise,3e4,{took:4e4}),climb(r,2,50,3e4,{took:2e4})]).toEqual(Array(6).fill(false))
  expect([climb(r,2,hill.rise,4e4,{took:3e4}),climb(r,2,hill.rise,8e4,{took:35e3}),climb(r,2,hill.rise,9e4,{took:2e4})]).toEqual([true,false,true])
  expect(one(1)).toMatchObject({high:hill.rise,gate:1,time:2e4})
  c.quit(1,go+9e4);expect(one(0)).toMatchObject({high:80,out:true})
  expect([c.tick(go+129e3),c.tick(go+131e3)]).toEqual([false,true]);expect(c.view().stage).toBe('over')
})
test('a climb ends when its time is up, or once all have left',()=>{
  const r=begun({is:'climb',hill:hill.slug},2)
  expect([r.c.tick(r.go+CLIMB-1),r.c.tick(r.go+CLIMB)]).toEqual([false,true]);expect(r.c.view().stage).toBe('over')
  const {c,go}=begun({is:'climb',hill:hill.slug},2)
  c.quit(1,go);expect(c.view().stage).toBe('on');c.quit(2,go);expect(c.view().stage).toBe('over')
})
test('what the pages and the server say of it is read only in its own form',()=>{
  const {c}=race(8),news={is:'contest',now:5,contest:c.view()},text=JSON.stringify(news)
  expect(readNews(text)).toEqual(news)
  expect(readNews(JSON.stringify({is:'contest',now:5,contest:null}))).toEqual({is:'contest',now:5,contest:null})
  expect(readNews(JSON.stringify({...news,contest:{...news.contest,stage:'x'}}))).toBeUndefined()
  for(const ask of [{is:'climb',hill:hill.slug},{is:'high',high:80.5,time:3e4,took:0}])expect(readAsk(JSON.stringify(ask))).toEqual(ask)
  const ask={is:'race',course:'kyla',gates}
  expect(readAsk(JSON.stringify({...ask,x:1}))).toEqual(ask)
  for(const bad of [{...ask,course:'<b>'},{...ask,gates:[[0,0]]},{...ask,gates:[[0,0],[1,null]]},{is:'gate',n:1},{is:'climb',hill:'<b>'},{is:'high',high:'5',time:1,took:0},{is:'catch',id:9},{is:'chase',x:1e9,z:0}])expect(readAsk(JSON.stringify(bad))).toBeUndefined()
})
const rules:Rules={to:[1000,0],ride:'felicia',pro:true,mend:false,back:false,still:true},ask={is:'own',x:0,z:0,rules} as const
test('a race that somebody makes up goes from its start to its finish by any way, in the ride that is set, and lasts while anybody moves',()=>{
  const {c,go}=begun(ask,2),pose=(x:number,ride:Pose['ride'],speed=20)=>({...at(x,0,speed),ride})
  expect(c.view()).toMatchObject({kind:'race',course:'',gates:1,x:0,z:0,rules})
  expect(c.still).toBe(true)
  // In another ride, sooner than anything drives, and from the middle of the way.
  c.seen(1,pose(1000,'coupe'),go+6e4);expect(c.gate(1,0,6e4,go+6e4)).toBe(false)
  c.seen(1,pose(1000,'felicia'),go+5e3);expect(c.gate(1,0,5e3,go+5e3)).toBe(false)
  c.seen(1,pose(500,'felicia'),go+6e4);expect(c.gate(1,0,6e4,go+6e4)).toBe(false)
  for(let t=0;t<=6e5;t+=1e4){c.seen(2,pose(t/1e3,'felicia'),go+t);expect(c.tick(go+t)).toBe(false)}
  c.seen(1,pose(1000,'felicia'),go+6e5);expect(c.gate(1,0,6e5,go+6e5)).toBe(true)
  // The others have half of the winner's time to come in.
  c.seen(2,pose(700,'felicia'),go+8e5)
  expect([c.tick(go+9e5-1),c.tick(go+9e5)]).toEqual([false,true])
  expect(c.still).toBe(false)
  const stands=begun(ask,2);stands.c.seen(1,pose(0,'felicia',0),stands.go+2e5)
  expect([stands.c.tick(stands.go+239e3),stands.c.tick(stands.go+241e3)]).toEqual([false,true])
})
test('its rules are read only whole, and not with the finish at the start',()=>{
  const read=(change:object)=>readAsk(JSON.stringify({...ask,rules:{...rules,...change}}))
  expect([read({}),read({ride:null,pro:null})]).toEqual([ask,{...ask,rules:{...rules,ride:null,pro:null}}])
  for(const bad of [{to:[SHORT-1,0]},{to:[1]},{ride:'tank'},{ride:undefined},{pro:'yes'},{mend:1},{still:undefined}])expect(read(bad)).toBeUndefined()
  const news={is:'contest',now:5,contest:begun(ask,2).c.view()}
  expect(readNews(JSON.stringify(news))).toEqual(news)
})
