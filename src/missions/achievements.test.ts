import {beforeEach,expect,test,vi} from 'vitest'
import type {Vehicle} from '../rides/driving.js'

// The state is read once, so each test loads the modules anew over what is stored.
beforeEach(()=>{localStorage.clear();vi.resetModules()})
const load=()=>import('./achievements.js')
const drive=(change:Partial<Vehicle>)=>({ride:{},pos:{x:0,y:0,z:0},speed:0,km:0,height:0,airborne:false,...change}) as Vehicle
const no=()=>false

test('what was found before is won at once and is no news, and stays won when it is taken back',async()=>{
  localStorage.setItem('yoajo.secrets','duck,gnome1,errand1');localStorage.setItem('yoajo.best.kylan-kierros.coupe','90')
  const a=await load(),{find}=await import('../secrets/secrets.js')
  expect(a.achievements.map(([id])=>id).filter(a.won)).toEqual(['first','trial','duck'])
  expect(a.anyFresh()).toBe(false)
  find('lynx');a.check()
  expect(a.fresh('lynx')).toBe(true)
  localStorage.setItem('yoajo.secrets','')
  vi.resetModules()
  const later=await load()
  expect([later.won('duck'),later.fresh('lynx')]).toEqual([true,true])
  later.seen()
  expect([later.won('lynx'),later.anyFresh()]).toEqual([true,false])
})

test('driving adds up over visits, and places, speed and flight win theirs',async()=>{
  let a=await load()
  a.watch(1,drive({km:5,speed:20}),'felicia',false,0,no);a.watch(1,drive({km:65,speed:20}),'felicia',false,0,no)
  expect(a.won('far')).toBe(false)
  vi.resetModules();a=await load()
  a.watch(1,drive({}),'bus',false,0,no);a.watch(1,drive({km:41,speed:56}),'bus',false,0,()=>true)
  expect(['far','fast','ice','dam','air'].map(id=>a.won(id as 'far'))).toEqual([true,true,true,false,false])
  expect(JSON.parse(localStorage.getItem('yoajo.achievements')!).sums.rides).toEqual(['felicia','bus'])
  const over={x:15366,y:0,z:-8031} as Vehicle['pos']
  a.watch(1,drive({pos:over,height:30}),'heli',false,0,no)
  expect(a.won('dam')).toBe(false)
  a.watch(1,drive({pos:over}),'bus',false,0,no)
  expect(a.won('dam')).toBe(true)
  for(const airborne of [true,true,false,true,true])a.watch(.4,drive({airborne}),'bus',false,0,no)
  expect(a.won('air')).toBe(false)
  a.watch(.4,drive({airborne:true}),'bus',false,0,no)
  expect(a.won('air')).toBe(true)
})

// The browser keeps the modules, and so what the tests above won: this one wins all but three itself.
test('there is always one to get, round the list, but none that free play has no way to win',async()=>{
  const {pick}=await import('../page/saves.js'),a=await load(),ids=a.achievements.map(([id])=>id)
  const after=(id:typeof ids[number])=>a.toWin(ids.indexOf(id)+1)?.[0]
  for(const id of ids)if(!['errands','courses','worksled'].includes(id))a.win(id)
  pick('free')
  expect([after('first'),after('courses'),after('worksled')]).toEqual(['courses','worksled','courses'])
  a.win('courses');a.win('worksled')
  expect(after('first')).toBeUndefined()
  pick('story')
  expect(after('worksled')).toBe('errands')
})
