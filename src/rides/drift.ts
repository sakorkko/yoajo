import {MathUtils} from 'three/webgpu'
import type {Vehicle} from './driving.js'

// The drift score, free of the page: points for the angle, the speed and the length of a slide. They wait in a pot until
// the vehicle has rolled straight for a moment, which banks them times the multiplier; a crash or a spin loses them.
const {smoothstep}=MathUtils
// The multiplier's ceiling, and the seconds a vehicle may roll between two slides before the pot is banked.
const TOP=5,GRACE=1.3
// The least angle that counts, in radians, and how long a slide lasts before it raises the multiplier.
const LEAST=.2,HELD=.5
/** What the pot is worth once banked. */
export const worth=({pot,times}:{pot:number,times:number})=>Math.round(pot*times/10)*10

export function createDrift(){
  // `side` is the way of the last slide, `held` its length, `worn` how much of it the vehicle has had since it changed
  // sides and `link` what it will add to the multiplier. `vx`, `vz` and `course` are from the step before.
  let side=0,held=0,worn=0,link=0,vx=0,vz=0,course=0
  const drift={
    pot:0,times:1,
    /** The angle that scores now, positive with the nose to the right of the course, and how much of the grace is left (1–0). */
    angle:0,left:0,
    reset(){drift.pot=drift.angle=drift.left=side=held=worn=link=0;drift.times=1},
    /** Call after the vehicle has moved. Says when the pot was banked, which leaves it to be read until the next `reset`, or lost. */
    step(v:Vehicle,dt:number){
      if(!dt)return
      const speed=v.speed,dir=v.angle-v.slip,x=speed*Math.sin(dir),z=-speed*Math.cos(dir)
      // No tyre changes the speed or the course as suddenly as a wall, another car or being put elsewhere.
      const crashed=Math.hypot(x-vx,z-vz)>1.5+35*dt
      const bend=Math.atan2(Math.sin(dir-course),Math.cos(dir-course))
      vx=x;vz=z;course=dir
      // Sliding tyres and a body off its course: a car that corners on its tyres has only one of them.
      const angle=Math.min(Math.abs(v.slip),v.skid),sliding=angle>LEAST&&speed>5&&!v.airborne&&!v.knocked&&!v.ride.skis
      drift.angle=sliding?Math.sign(v.slip)*angle:0
      if(crashed||speed<-2)return side?'lost':undefined
      if(sliding){
        const way=Math.sign(v.slip)
        if(way!==side||drift.left<.8){
          link=side?way!==side?1:.5:0
          held=0
          if(way!==side)worn=0
          side=way
        }
        drift.left=1
        if(held<HELD&&(held+=dt)>=HELD)drift.times=Math.min(TOP,drift.times+link)
        // Going on the same way is worth less and less by the lap and the second: circles on open ground come to nothing.
        worn+=Math.abs(bend)/(6*Math.PI)+dt/30
        drift.pot+=dt*28*Math.min(angle,1)*speed*smoothstep(speed,5,9)*Math.exp(-worn*worn)
      }else if(side&&((drift.left-=dt/GRACE)<=0||Math.abs(speed)<1))return 'banked'
      return
    },
  }
  return drift
}
