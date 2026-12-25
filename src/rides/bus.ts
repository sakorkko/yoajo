import * as T from 'three/webgpu'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {fitCabin} from './cabin.js'
import {createDriver} from './driver.js'
import {batchTree} from '../render/models.js'
import {chase,followWheels,liftOf,turnWheels,tyres,type RideModel} from './rideModel.js'
import {paint} from '../render/stage.js'
import {createWipers,fitWipers,screens} from './wipers.js'

/** The wipers of the coaches in the traffic, which traffic.ts moves. */
export const busWipers=createWipers(screens.bus)

// Kutter coaches photographed in Tornio and Kemi. The lettering is redrawn.
// https://commons.wikimedia.org/wiki/Category:Veljekset_Salmela
export function coach(logo:HTMLImageElement,green:boolean){
  const ivory=green?'#f8f6df':'#f1d5a5',band=green?'#228754':'#804836'
  const trim=green?'#263339':'#b2212c',black='#141822'
  const bus=new T.Group()
  function panel(side:boolean,end:number){
    const w=side?2048:512
    const map=paint(w,512,c=>{
      function rect(x:number,y:number,width:number,height:number,color:string|CanvasGradient,r=0){
        c.fillStyle=color;c.beginPath();c.roundRect(x,y,width,height,r);c.fill()
      }
      rect(0,0,w,512,ivory)
      for(const [y,h,color] of [[0,14,green?band:'#bca481'],[213,17,trim],[235,61,band],[302,4,band],[311,5,trim],[405,6,band],[418,52,band],[470,42,green?band:trim]] as const)rect(0,y,w,h,color)
      function window(x:number,y:number,width:number,height:number){
        rect(x,y,width,height,'#aaa9a1',15)
        rect(x+3,y+3,width-6,height-6,black,13)
        const sky=c.createLinearGradient(0,y,0,y+height)
        sky.addColorStop(0,'#192131');sky.addColorStop(.52,'#41546a');sky.addColorStop(1,'#806751')
        rect(x+8,y+8,width-16,height-16,sky,10)
        rect(x+15,y+12,width-30,4,'#ecd49d',2)
      }
      if(side){
        for(let i=0;i<8;i++){
          const x=22+251*i
          window(x,26,244,184)
          for(let j=0;j<3;j++)rect(x+19+69*j,144+j%2*9,62,58-j%2*9,'#222630',13)
          c.fillStyle='#b9a585'
          c.beginPath();c.moveTo(x+8,34);c.lineTo(x+50,34);c.lineTo(x+24,139);c.lineTo(x+34,201);c.lineTo(x+8,201);c.fill()
          rect(x+10,205,230,3,'#ccc6b7')
          rect(x+25,325,204,75,'#7c735f',4)
          rect(x+27,327,200,71,ivory,3)
          rect(x+108,331,34,6,black,2)
        }
        if(end>0){
          rect(25,24,229,478,black,12)
          for(const x of [30,143]){
            rect(x,29,106,466,band,8)
            window(x+2,31,102,358)
            rect(x+5,406,96,60,trim)
          }
        }
        c.drawImage(logo,0,0,1536,216,end<0?520:624,227,904,78)
        for(const x of [45,690,1460,1990])rect(x,459,22,10,'#ffc251',3)
      }else{
        window(12,21,488,192)
        if(end<0){
          rect(253,26,6,181,black)
        }else{
          for(let i=0;i<6;i++)rect(32+i*76,157,63,46,black,8)
        }
        rect(135,29,242,49,black,4)
        c.textAlign='center';c.font='800 34px Barlow';c.fillStyle='#ffcf73'
        c.fillText('TERVOLA',256,65)
        c.drawImage(logo,0,green?216:0,1536,216,green?-45:6,227,green?602:500,77)
        rect(30,339,452,90,black,11)
        if(end<0)for(const x of [76,436])rect(x-29,355,58,58,'#abab9b',29)
        for(let y=347;y<426;y+=10)rect(123,y,266,3,'#888886')
        rect(5,451,502,31,'#a69d91',6)
        rect(202,447,108,32,ivory,4)
        c.fillStyle=black;c.font='800 22px Barlow';c.fillText(green?'LHS-208':'N3-609',256,471)
      }
    })
    const mesh=new T.Mesh(new T.PlaneGeometry(side?11.8:2.43,2.88),new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.31}))
    mesh.rotation.y=side?end*Math.PI/2:end<0?Math.PI:0
    mesh.position.set(side?end*1.252:0,1.82,side?0:end*6.002)
    bus.add(mesh)
  }
  const parts:T.BufferGeometry[]=[]
  // The painted panels lie 2 mm off the body and a centimetre under the wheels, less than the depth buffer can tell apart
  // down the road, so the body is pushed back in depth and the wheels are pulled forward.
  const shell=new T.MeshStandardMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:8})
  const metal=new T.MeshStandardMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-8})
  function part(geo:T.BufferGeometry,x:number,y:number,z:number,color:T.ColorRepresentation){
    geo.translate(x,y,z)
    const rgb=new T.Color(color)
    const attr=new T.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3)
    for(let i=0;i<attr.count;i++)attr.setXYZ(i,rgb.r,rgb.g,rgb.b)
    geo.setAttribute('color',attr)
    parts.push(geo.index?geo.toNonIndexed():geo)
  }
  part(new RoundedBoxGeometry(2.5,2.96,12,3,.14),0,1.82,0,ivory)
  for(const z of [-3,0,3])part(new T.BoxGeometry(1.34,.12,.87),0,3.35,z,'#73706a')
  for(const s of [-1,1]){
    panel(true,s);panel(false,s)
    part(new T.BoxGeometry(.35,.05,.06),s*1.38,2.44,-5.7,black)
    part(new T.BoxGeometry(.13,.41,.19),s*1.51,2.29,-5.74,black)
    for(const z of [-3.65,3.4]){
      const first=parts.length
      for(const [r,x,color] of [[.575,1.263,black],[.515,1.288,'#242327'],[.306,1.303,'#c7bab0'],[.2,1.313,'#827973'],[.105,1.322,ivory]] as const){
        part(new T.CylinderGeometry(r,r,.18,32).rotateZ(Math.PI/2),s*(x-.09),.52,z,color)
      }
      for(let i=0;i<10;i++)part(new T.CylinderGeometry(.023,.023,.02,8).rotateZ(Math.PI/2),s*1.314,.52+.247*Math.sin(i*Math.PI/5),z+.247*Math.cos(i*Math.PI/5),black)
      const wheel=new T.Mesh(mergeGeometries(parts.splice(first)).translate(-s*1.17,-.52,-z),metal)
      wheel.position.set(s*1.17,.52,z)
      wheel.rotation.order='YXZ'
      wheel.name='wheel'
      bus.add(wheel)
    }
  }
  const wipers=busWipers.mesh.clone()
  wipers.name='wipers'
  bus.add(wipers,new T.Mesh(mergeGeometries(parts),shell))
  return bus
}

// Share coach geometry and lettering with traffic, keeping the player lights independent. `cab` is a copy of models/bus-cab.sculta.
export function playableBus(coaches:T.Group[],brakes:T.Material,cab:T.Group):RideModel&{livery(green:boolean):void}{
  const group=new T.Group()
  const body=coaches[0].clone()
  group.add(body)
  const wheels=body.children.filter(m=>m.name==='wheel').sort((a,b)=>a.position.z-b.position.z)
  // Its own wipers take the place of those that all coaches in the traffic share.
  body.getObjectByName('wipers')!.visible=false
  const wipe=fitWipers(body,screens.bus,mergeGeometries([Math.PI,0].map(turn=>new T.PlaneGeometry(2.3,.9).rotateY(turn).translate(0,2.6,-6.002))))
  const struts:T.Mesh[]=[]
  const head=new T.MeshBasicMaterial({color:0xffffed,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-8})
  for(const s of [-1,1]){
    const lamp=new T.SpotLight(0xffeed2,240,65,.48,.78,1.35)
    lamp.position.set(s*.88,.94,-6.06)
    lamp.target.position.set(s*1.55,-.4,-20)
    const lens=new T.Mesh(new T.CircleGeometry(.115,24),head)
    lens.rotation.y=Math.PI
    lens.position.set(s*.88,.94,-6.012)
    const tail=new T.Mesh(new T.BoxGeometry(.24,.21,.046),brakes)
    tail.position.set(s*.88,.94,6.01)
    const strut=new T.Mesh(new T.BoxGeometry(.22,1,.29),new T.MeshStandardMaterial({color:0x393e47}))
    struts.push(strut)
    body.add(lamp,lamp.target,lens,tail,strut)
  }
  const driver=createDriver(cab,{hips:[-.7,1.82,-4.9],wheel:[-.7,2.13,-5.33]})
  batchTree(cab,{},new Set([driver.group]));body.add(cab)
  const cabin=fitCabin(body,[-.7,2.43,-4.82],{at:[-.7,2.162,-5.432],tilt:.2,size:[.42,.128],mirror:[-.15,2.72,-5.769,.396,.128],ink:'#f2f2ee',glow:'#ffb45e',needle:'#ff5a2a',
    speed:{at:[.075,0],r:.058,to:120,step:20,text:'km/h'},revs:{at:[-.075,0],r:.058,to:30,step:5,full:.8,red:25,text:'x100'},small:[[-.175,.026,.024,'08',.7],[-.175,-.034,.024,'08',.65],[.175,.026,.024,'CH',.5],[.175,-.034,.024,'EF',.75]]},driver,[],[cab])
  function livery(green:boolean){
    const source=coaches[Number(green)]
    source.children.forEach((m,i)=>{(body.children[i] as T.Mesh).material=(m as T.Mesh).material})
    ;(body.children[source.children.length-1] as T.Mesh).geometry=(source.children.at(-1) as T.Mesh).geometry
  }
  function wheelie(lift:number){
    const angle=lift*.61
    // Extend the suspension so the long rear overhang clears the road.
    const extra=Math.max(0,2.6*Math.sin(angle)+.18*Math.cos(angle)-.49)
    body.rotation.x=angle
    body.position.set(0,.52,3.4).applyQuaternion(body.quaternion).negate()
    body.position.y+=.52+extra
    body.position.z+=3.4
    struts.forEach((strut,i)=>{
      const p=wheels[i+2].position
      p.y=.52-extra*Math.cos(angle)
      p.z=3.4+extra*Math.sin(angle)
      strut.scale.y=extra+.24
      strut.rotation.x=-angle
      strut.position.set(p.x*.8,(p.y+.52)/2,(p.z+3.4)/2)
    })
  }
  return {
    group,livery,cabin:true,contacts:tyres(wheels,.3),
    animate(v,frame){
      turnWheels(wheels,v,frame,.52)
      wheelie(liftOf(v))
      wipe(frame.dt,frame.mounted)
      driver.update(v.steer,frame.mounted);cabin.update(v,frame)
    },
    camera(camera,v,view){
      if(view.mode===3&&!view.tuning)return cabin.camera(camera,v,view)
      const {tuning,mode}=view,hood=!tuning&&mode===2,lift=liftOf(v)
      const back=hood?-6.24:(tuning?15:mode?20:14)+Math.max(0,1-camera.aspect)*10
      const height=hood?2.54+lift*6:tuning?3.5:mode?8:4.85
      chase(camera,v,view,followWheels(v,view),back,height,tuning?0:hood?17:5.5,hood?1.7+lift*7:1.75)
    },
  }
}
