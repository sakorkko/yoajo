import {expect,test,vi} from 'vitest'
import {nearest} from '../rides/driving.js'
import {gnomes} from './gnomes.js'
import {pick} from '../page/saves.js'
import {setWinter} from '../weather/season.js'
import {find,GNOMES,gnomesFound,whenFound} from './secrets.js'
import '../town/placement.js'
import {groundHeight,region} from '../map/surfaces.js'
import {FOOT_RADIUS,footBlocked} from '../people/walking.js'


// Whether someone walks from a gnome's side to a road, by flooding half-metre steps around obstacles.
// Looking up the road is the slow part, and whole metres are enough to find a strip four metres wide.
function reachable(x:number,z:number){
  const seen=new Set(['0,0']),queue:[number,number][]=[[0,0]]
  for(const [i,j] of queue){
    const a=x+i/2,b=z+j/2,y=groundHeight(a,b)
    if(i%2===0&&j%2===0&&nearest(a,b).distance<2)return true
    for(const [u,w] of [[i+1,j],[i-1,j],[i,j+1],[i,j-1]]){
      const key=`${u},${w}`,c=x+u/2,d=z+w/2
      if(seen.has(key)||Math.hypot(u,w)>240||footBlocked(c,d,y)||Math.abs(groundHeight(c,d,y)-y)>.6)continue
      seen.add(key);queue.push([u,w])
    }
  }
  return false
}

test('every gnome stands in the open where one can walk from a road, in both seasons, and well off the churchyard',()=>{
  expect(gnomes).toHaveLength(GNOMES)
  for(const winter of [true,false]){
    setWinter(winter)
    expect(gnomes.filter(([x,z])=>footBlocked(x,z,groundHeight(x,z))||!reachable(x,z))).toEqual([])
  }
  for(const [x,z] of gnomes){
    expect(x>region.x&&x<region.x+region.w&&z>region.z&&z<region.z+region.h).toBe(true)
    expect(nearest(x,z).distance).toBeGreaterThan(4+FOOT_RADIUS)
    expect(Math.hypot(x-798,z-120)).toBeGreaterThan(250)
  }
},60000)

test('the gold paint waits for the last gnome',()=>{
  pick('story')
  const unlock=vi.fn()
  whenFound('gnomes',unlock)
  for(let i=0;i<GNOMES;i++)find(`gnome${i}`)
  expect(gnomesFound()).toBe(GNOMES)
  expect(unlock).not.toHaveBeenCalled()
  find('gnomes')
  expect(unlock).toHaveBeenCalledOnce()
  expect(localStorage.getItem('yoajo.story.secrets')).toContain('gnomes')
})
