import {beforeEach,expect,test} from 'vitest'
import {errands} from '../missions/errandPlaces.js'
import {results,score,scoring} from '../missions/results.js'
import {setWinter} from '../weather/season.js'
import {WAYS} from '../../server/boards.js'
import {courses} from '../missions/courses.js'

// The server's folder stands alone, so it has its own list of what can be driven. A new course or errand with a clock needs its line there, which this prints.
test('the server knows every course and every errand with a clock, and how long it is at least',()=>{
  const metres=(points:readonly (readonly [number,number])[])=>Math.floor(points.slice(1).reduce((sum,[x,z],i)=>sum+Math.hypot(x-points[i][0],z-points[i][1]),0))
  const ways=Object.fromEntries([...courses.map(({slug,gates})=>[slug,metres(gates.map(([x,z])=>[x,z] as const))]),
    // Whoever flies skips the points that only guide.
    ...errands.filter(({seconds})=>seconds).map(({id,start,stops})=>[id,metres([[start[0],start[1]],...stops.filter((stop,i)=>stop[2]||i===stops.length-1).map(([x,z])=>[x,z] as const)])])])
  expect(WAYS).toEqual(ways)
})

beforeEach(()=>localStorage.clear())
test('only a better result takes the place of the last, and a lap is better when it is shorter',()=>{
  setWinter(false)
  scoring.riding=()=>({ride:'coupe',pro:true})
  for(const value of [100,110,90])score('kylan-kierros',value)
  for(const value of [500,900,700])score('drift',value)
  expect(results()).toMatchObject({'kylan-kierros.summer':{value:90,ride:'coupe',pro:true},'drift.summer':{value:900}})
})
