import {beforeEach,expect,test} from 'vitest'
import {deaths,diedAt,forgive,mayLoad,reach,recall,lost,retry,survived,watch} from './guard.js'

beforeEach(()=>{localStorage.removeItem('yoajo.loading');recall()})
/** A loading whose page is killed at `step`, and the visit after it. */
const die=(step:string)=>{reach('downloading');reach(step);recall()}

test('two deaths make the next loadings lighter, and a third one stops the page and says where',()=>{
  expect([deaths,mayLoad()]).toEqual([0,true])
  die('planting')
  expect([deaths,diedAt,mayLoad()]).toEqual([1,'planting',true])
  die('warming')
  expect([deaths,diedAt,mayLoad()]).toEqual([2,'warming',true])
  die('drawing')
  expect([deaths,diedAt,mayLoad()]).toEqual([3,'drawing',false])
  // Loading the stopped page anew changes nothing; the button lets it try once.
  recall()
  expect([diedAt,mayLoad()]).toEqual(['drawing',false])
  retry();recall()
  expect([deaths,mayLoad()]).toEqual([2,true])
  die('placing')
  expect(mayLoad()).toBe(false)
})

test('a lost graphics card counts once and loads the page anew only while it loads',()=>{
  reach('drawing')
  expect(lost('gone')).toBe(true)
  expect(lost('gone')).toBe(false)
  watch(false);recall()
  expect([deaths,diedAt]).toEqual([1,'drawing · gone'])
  reach('drawing');survived(true)
  expect(lost('gone')).toBe(false)
  recall()
  expect(deaths).toBe(1)
})

test('a page that is closed, loaded anew or left for another app while it loads has not died',()=>{
  for(let n=0;n<3;n++){reach('planting');watch(false);recall()}
  expect(deaths).toBe(0)
  // Back from the other app it can.
  reach('planting');watch(false);watch(true);recall()
  expect(deaths).toBe(1)
})

test('once the game runs nothing counts, and only a phone stays light, until the player chooses the graphics',()=>{
  reach('warming');survived(false);watch(false);watch(true);recall()
  expect(deaths).toBe(0)
  die('warming');survived(true);recall()
  expect(deaths).toBe(1)
  survived(true);forgive();recall()
  expect(deaths).toBe(0)
  die('warming');survived(false);recall()
  expect(deaths).toBe(0)
})

test('what died in another build does not count',()=>{
  die('planting');die('planting')
  localStorage.setItem('yoajo.loading',JSON.stringify({...JSON.parse(localStorage.getItem('yoajo.loading')!),build:'older'}))
  recall()
  expect([deaths,diedAt,mayLoad()]).toEqual([0,undefined,true])
})
