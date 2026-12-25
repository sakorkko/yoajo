import * as T from 'three/webgpu'
import type {Ride} from '../rides/rides.js'
import {paint} from '../render/stage.js'

// The blue lights of whoever chases online, on any ride. They light nothing: the lenses glow, with a halo that shows from afar and a sheen on the road.

const LIT=new T.Color(.1,.38,2),DARK=new T.Color(.01,.03,.12)

export function createBeacons(){
  const round=paint(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'#fff');g.addColorStop(.08,'#fff7');g.addColorStop(.2,'#ffffff24');g.addColorStop(.42,'#ffffff09');g.addColorStop(1,'#fff0')
    c.fillStyle=g;c.fillRect(0,0,64,64)
  })
  const light={map:round,color:new T.Color(.16,.5,2.2),transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false}
  // The two sides take turns.
  const sides=[-1,1].map(side=>({side,lens:new T.MeshBasicMaterial({color:DARK,toneMapped:false}),halo:new T.SpriteMaterial(light)})),sheen=new T.MeshBasicMaterial(light)
  const black=new T.MeshStandardMaterial({color:0x101216,roughness:.5})
  const bar=new T.BoxGeometry(.98,.05,.24),lens=new T.BoxGeometry(.4,.13,.2).translate(0,.09,0),pole=new T.CylinderGeometry(.02,.02,1,6).translate(0,-.5,0),floor=new T.PlaneGeometry(13,13).rotateX(-Math.PI/2)
  return {
    make(){
      const group=new T.Group(),top=new T.Group(),mast=new T.Mesh(pole,black),pool=new T.Mesh(floor,sheen)
      top.add(new T.Mesh(bar,black),mast)
      for(const {side,lens:material,halo} of sides){
        const lamp=new T.Mesh(lens,material),glow=new T.Sprite(halo)
        lamp.position.x=glow.position.x=side*.27;glow.position.y=.12;glow.scale.setScalar(2.1)
        top.add(lamp,glow)
      }
      pool.position.y=.09
      group.add(top,pool)
      return {group,
        /** Puts it on the roof, or on a pole at the back of a ride that has none. */
        fit({box:{tall,tail},words}:Ride){
          const roof=words.on==='getIn'
          mast.visible=!roof;top.scale.setScalar(roof?1:.6)
          top.position.set(0,roof?tall:1.3,roof?.15:tail*.85)
        }}
    },
    /** To be called every frame. */
    flash(now:number){
      const beat=now/1e3*2.2%1
      let sum=0
      for(const {side,lens,halo} of sides){
        // Two quick flashes on one side, then on the other.
        const at=(beat+(side>0?.5:0))%1,on=at<.17||at>.25&&at<.45?1:0
        lens.color.copy(on?LIT:DARK);halo.opacity=on;sum+=on
      }
      sheen.opacity=.45*sum
    },
  }
}
