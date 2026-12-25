import {beforeEach,expect,test,vi} from 'vitest'
import {packed,replace,unpacked} from './transfer.js'

const mine={'yoajo.mode':'story','yoajo.story.secrets':'errand1,duck','yoajo.story.place':'{"x":1,"y":2,"z":3,"angle":0}','yoajo.paint.coupe':'Gold','yoajo.best.kylan-kierros.coupe.pro.old':'91.5',
  'yoajo.ghost.kylan-kierros.coupe.pro':'{"t":90,"s":[],"d":[]}','yoajo.drift.winter':'5000','yoajo.achievements':'{"won":["first"],"fresh":[],"sums":{"rides":["bus"],"km":3.5,"walked":0}}',
  'yoajo.results':'{"drift.winter":{"value":5000,"ride":"coupe","pro":true,"at":1,"sent":"Yö"}}','yoajo.plate':'HÖK-123','yoajo.nickname':'Yö ajaja','yoajo.player':'abcdefghijkmnpqrstuv'}
const stored=()=>({...localStorage})
beforeEach(()=>{localStorage.clear();for(const [key,value] of Object.entries(mine))localStorage.setItem(key,value)})

test('all that is the player’s moves, what belongs to the device stays, and the replaced save comes back once',()=>{
  const device={'yoajo.volume':'0.3','yoajo.ghost':'false','yoajo.guard':'{"deaths":0}'}
  for(const [key,value] of Object.entries(device))localStorage.setItem(key,value)
  const text=packed()
  expect(unpacked(text)).toEqual(mine)
  localStorage.clear();localStorage.setItem('yoajo.volume','1');localStorage.setItem('yoajo.mode','free');localStorage.setItem('yoajo.drift.summer','300')
  replace(unpacked(text)!)
  const {'yoajo.replaced':before,...now}=stored()
  expect(now).toEqual({...mine,'yoajo.volume':'1'})
  replace(unpacked(before)!,true)
  expect(stored()).toEqual({'yoajo.volume':'1','yoajo.mode':'free','yoajo.drift.summer':'300'})
})
test('what is no save is refused, and what does not belong in one is left out',()=>{
  for(const bad of ['','null','{}','[1]','{"yoajo":1}','{"yoajo":2,"items":{"yoajo.mode":"free"}}','{"yoajo":1,"items":{"yoajo.mode":"god"}}',JSON.stringify({yoajo:1,items:{...mine,'yoajo.ghost.x':'{'.repeat(6e6)}})])expect(unpacked(bad)).toBeUndefined()
  const odd={'yoajo.volume':'9','yoajo.story.place':'{"x":1}','yoajo.achievements':'{"won":null}','yoajo.results':'{"a":null}','yoajo.best.a':'<b>','yoajo.nickname':' ','yoajo.plate':'<i>',mode:'free','yoajo.drift.winter':5}
  expect(unpacked(JSON.stringify({yoajo:1,items:{'yoajo.mode':'free',...odd}}))).toEqual({'yoajo.mode':'free'})
})
test('a save that does not fit changes nothing',()=>{
  const before=stored(),set=Storage.prototype.setItem
  const full=vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key,value){if(key==='yoajo.replaced')throw Error('full');set.call(this,key,value)})
  expect(()=>replace({'yoajo.mode':'free'})).toThrow()
  full.mockRestore()
  expect(stored()).toEqual(before)
})
