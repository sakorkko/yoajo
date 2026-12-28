import {expect,test} from 'vitest'
import {nearest,rides} from '../rides/driving.js'
import {planRoute,routeTo,type Spot} from './routes.js'
import {roads} from './roads.js'

const far=([x,z]:Spot,[u,w]:Spot)=>Math.hypot(x-u,z-w)
const hall:Spot=[1150,-393],church:Spot=[960,81.4],kuksa:Spot=[-830,-40],loue:Spot=[8020,-6860]
test('there is a way by road between any two places, without gaps, as long as it says',()=>{
  for(const [a,b] of [[hall,church],[church,hall],[hall,kuksa],[hall,loue],[loue,kuksa]]){
    const to=routeTo(b),way=to.way(a),long=way.slice(1).reduce((sum,p,i)=>sum+far(p,way[i]),0)
    expect(way[0]).toEqual(a);expect(way.at(-1)).toEqual(b)
    expect(Math.abs(long-to.left(a))).toBeLessThan(10+long*.01)
    expect(long/far(a,b)).toBeLessThan(2)
    // Every point of it lies on a road, but for the ends.
    for(const p of way.slice(1,-1))expect(nearest(...p).distance).toBeLessThan(.1)
  }
  const to=routeTo(hall)
  for(const {coords} of roads)expect(to.left(coords[0])).toBeLessThan(5e4)
})
test('what is left shrinks all the way to 0, on the road and over a field at its end',()=>{
  for(const goal of [church,[1700,-900] as Spot]){
    const {way,left}=routeTo(goal)
    let last=Infinity
    for(const p of way(hall)){const now=left(p);expect(now).toBeLessThan(last+1);last=now}
    expect(last).toBe(0)
  }
})
test('a car goes by road, and a sled or the helicopter straight',()=>{
  const {done,long}=planRoute(hall,kuksa,rides.w124),between:Spot=[(hall[0]+kuksa[0])/2,(hall[1]+kuksa[1])/2]
  expect(long).toBeGreaterThan(far(hall,kuksa)*1.05)
  expect([done(rides.w124,hall),done(rides.w124,kuksa),done(rides.heli,hall),done(rides.skidoo,between)].map(n=>+n.toFixed(3))).toEqual([0,1,0,.5])
  expect(planRoute(hall,kuksa,rides.heli).long).toBeCloseTo(far(hall,kuksa))
})
