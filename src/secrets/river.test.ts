import {expect,test} from 'vitest'
import {deckHit} from '../map/bridge.js'
import {onIceTrack} from '../map/iceTrack.js'
import {WATER_Y} from '../map/pier.js'
import '../town/placement.js'
import {course,createFisher,PATIENCE,seat} from './river.js'
import {rides} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {blocked,cover} from '../map/surfaces.js'

test('whoever waits quietly by the fisher sees the pike, and a horn starts the wait over',()=>{
  const fisher=createFisher()
  const wait=(seconds:number,now={away:15,speed:0,honking:false})=>{
    const did=[]
    for(let t=0;t<seconds;t+=.1)did.push(fisher.step(.1,now)??[])
    return did.flat()
  }
  expect(wait(PATIENCE*2,{away:15,speed:5,honking:false})).toEqual([])
  expect(wait(PATIENCE-1)).toEqual([])
  expect(wait(.1,{away:50,speed:0,honking:true})).toEqual(['fist'])
  expect(wait(PATIENCE)).toEqual(['jig'])
  expect(wait(12)).toEqual(['pull','show'])
})

test('the fisher sits on open ice that a car reaches, off the ice track',()=>{
  setWinter(true)
  const y=WATER_Y+.06
  for(let x=seat.x-60;x<=seat.x+20;x+=2)for(let z=seat.z-60;z<=seat.z+25;z+=2){
    expect(cover(x,z,y)).toBe('ice')
    expect(onIceTrack(x,z)).toBe(false)
    if(Math.hypot(x-seat.x,z-seat.z)>4)expect(blocked(x,z,0,{ride:rides.coupe},y)).toBe(false)
  }
  expect(blocked(seat.x,seat.z,0,{ride:rides.coupe},y)).toBe(true)
})

test('the monster swims in the river, clear of the bridge piers',()=>{
  for(let d=0;d<400;d++){
    const {x,z}=course(d)
    expect(cover(x,z,WATER_Y)).toBe('ice')
    expect(deckHit(x,z,8,WATER_Y,0)).toBeUndefined()
  }
})
