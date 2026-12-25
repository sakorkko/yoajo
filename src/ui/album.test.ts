import {expect,test} from 'vitest'
import {KEEP,keepShots,type Shot} from './album.js'

const shot=(at:number):Shot=>({at,blob:new Blob([String(at)])})
// What a visit to the page finds kept.
async function visit(){
  let seen:readonly Shot[]=[]
  const album=keepShots(shots=>{seen=shots})
  await album.loaded
  return {album,at:()=>seen.map(({at})=>at),first:()=>seen[0].blob.text()}
}

test('the newest pictures of the speed cameras survive a reload, newest first, and a deleted one is gone',async()=>{
  const now=await visit()
  expect(now.at()).toEqual([])
  await Promise.all(Array.from({length:KEEP+3},(_,i)=>now.album.add(shot(i+1))))
  const newest=Array.from({length:KEEP},(_,i)=>KEEP+3-i)
  expect(now.at()).toEqual(newest)
  const later=await visit()
  expect(later.at()).toEqual(newest)
  expect(await later.first()).toBe(String(KEEP+3))
  await later.album.remove(KEEP+3)
  await later.album.add(shot(99))
  expect((await visit()).at()).toEqual([99,...newest.slice(1)])
})

test('a picture taken before the kept ones have loaded comes first',async()=>{
  let seen:readonly Shot[]=[]
  const album=keepShots(shots=>{seen=shots})
  album.add(shot(100))
  await album.loaded
  expect(seen.filter(({at})=>at===100)).toHaveLength(1)
  expect(seen[0].at).toBe(100)
  expect(seen).toHaveLength(KEEP)
})
