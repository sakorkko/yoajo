import {Scene} from 'three/webgpu'
import {beforeEach,expect,test} from 'vitest'
import {clearing,coast,drive,mount,place,pull,rides,vehicle} from './driving.js'
import {advance} from './moving.js'
import type {Input} from './rides.js'
import {body} from './pro.js'
import {heading,kerbOffset,point,ring} from '../render/stage.js'
import {at,outlines} from '../map/sideroads.js'
import {blocked,cover,fence,footing,groundHeight,movableObstacle,obstacle,onGrass,onGravel,onStream,pointBlocked,region} from '../map/surfaces.js'
import '../town/placement.js'
import {onIceTrack} from '../map/iceTrack.js'
import {setThick,setWinter} from '../weather/season.js'
import {fallen,smoothOver} from '../snow/snowpack.js'
import {field} from '../town/sports.js'
import {TYRE,trails,type Contact} from '../snow/trails.js'
import {createWalker} from '../people/walking.js'
import town from '../map/town.js'

function run(seconds:number,input:Partial<Input>={}){
  let travelled=0
  for(let t=0;t<seconds;t+=1/120)travelled+=drive(1/120,{...coast,...input})
  return travelled
}

beforeEach(()=>{
  setWinter(true)
  mount(rides.coupe)
  const start=point(432)
  place(start.x,start.z)
})

test('accelerating follows the main road',()=>{
  expect(run(3,{gas:true})).toBeGreaterThan(10)
  expect(vehicle.speed).toBeGreaterThan(8)
  expect(vehicle.road?.street.name).toBe('Keskustie')
})

test('normal driving stays grounded along Keskustie',()=>{
  const start=point(200,2)
  vehicle.pos.set(start.x,groundHeight(start.x,start.z),start.z)
  for(let i=1;i<=5000;i++){
    const p=point(200+i/5,2)
    vehicle.angle=Math.atan2(p.x-vehicle.pos.x,vehicle.pos.z-p.z)
    vehicle.speed=24
    drive(1/120,coast)
    if(vehicle.airborne)throw Error('Airborne at '+p.x+', '+p.z)
  }
  expect(vehicle.pos.distanceTo(point(1200,2))).toBeLessThan(2)
})

test('speed carries a jump farther off the winter bank south of Siltatie',()=>{
  function jump(speed:number){
    place(730,420)
    vehicle.pos.set(730,groundHeight(730,420),420)
    vehicle.angle=-Math.PI/2
    vehicle.speed=speed
    let peak=0
    for(let i=0;i<600;i++){
      const flying=vehicle.airborne,before=vehicle.speed,heading=vehicle.angle
      drive(1/120,{...coast,gas:true,hand:flying,steer:flying?1:0})
      const {x,y,z}=vehicle.pos
      if(flying){
        expect(vehicle.speed).toBe(before)
        expect(vehicle.angle).toBe(heading)
      }
      if(vehicle.airborne)peak=Math.max(peak,y-groundHeight(x,z,y))
      if(flying&&!vehicle.airborne){
        expect(y).toBeCloseTo(groundHeight(x,z,y),4)
        break
      }
      if(!peak&&cover(x,z,y)==='ice')break
    }
    expect(vehicle.airborne).toBe(false)
    return {peak,distance:730-vehicle.pos.x}
  }
  const slow=jump(6),fast=jump(38)
  expect(fast.peak).toBeGreaterThan(1)
  expect(fast.distance).toBeGreaterThan(slow.distance+5)
})

test('the town hall kicker launches uphill and lands back on winter ice',()=>{
  vehicle.pos.set(800,groundHeight(800,-400),-400)
  vehicle.angle=-Math.PI/2
  vehicle.speed=32
  const ice=vehicle.pos.y
  let peak=ice
  for(let i=0;i<480;i++){
    drive(1/120,{...coast,gas:true})
    if(vehicle.airborne)peak=Math.max(peak,vehicle.pos.y)
  }
  expect(peak).toBeGreaterThan(ice+5)
  expect(vehicle.pos.y).toBeCloseTo(ice)
  expect(vehicle.airborne).toBe(false)
  expect(groundHeight(765,-400)).toBeCloseTo(ice+3.6)
  setWinter(false)
  expect(blocked(765,-400,vehicle.angle,vehicle)).toBe(true)
  expect(groundHeight(765,-400)).toBeLessThan(ice)
})

test('Siltatie holds the car across the full span',()=>{
  const [[x,z],[u,w]]=town.bridge
  vehicle.angle=Math.atan2(u-x,z-w)
  const start=x-28*Math.sin(vehicle.angle),north=z+28*Math.cos(vehicle.angle)
  vehicle.pos.set(start,groundHeight(start,north),north)
  for(let i=0;i<3000;i++){
    vehicle.speed=22
    drive(1/120,coast)
    if(vehicle.airborne||vehicle.pos.y<30)throw Error('Lost the deck at '+vehicle.pos.x)
  }
  expect(vehicle.pos.x).toBeGreaterThan(u+26)
})

// A pose on Siltatie's bridge, `s` metres from its west end and `o` to the right of the way east.
function siltatie(s:number,o:number,y=99){
  const [[x0,z0],[x1,z1]]=town.bridge,l=Math.hypot(x1-x0,z1-z0),ux=(x1-x0)/l,uz=(z1-z0)/l
  const x=x0+s*ux-o*uz,z=z0+s*uz+o*ux
  vehicle.pos.set(x,groundHeight(x,z,y),z)
  vehicle.angle=Math.atan2(ux,-uz)
  return {along:()=>(vehicle.pos.x-x0)*ux+(vehicle.pos.z-z0)*uz,across:()=>(vehicle.pos.z-z0)*ux-(vehicle.pos.x-x0)*uz}
}

test('the walkway on Siltatie carries a snowmobile both ways beside its railing',()=>{
  mount(rides.skidoo)
  for(const winter of [true,false])for(const back of [false,true]){
    setWinter(winter)
    const on=siltatie(back?484:-3,-4.95)
    if(back)vehicle.angle+=Math.PI
    vehicle.speed=20
    for(let i=0;i<3000;i++){vehicle.speed=20;drive(1/120,coast)}
    expect(back?-on.along():on.along()).toBeGreaterThan(back?10:490)
    // Steering into the outer railing does not lead off the edge.
    const edge=siltatie(200,-4.95)
    vehicle.angle-=.05;vehicle.speed=8
    run(1)
    expect(edge.across()).toBeGreaterThan(-5.88)
    expect(vehicle.pos.y).toBeGreaterThan(35)
  }
})

test('a car climbs the low kerb onto the walkway on Siltatie and stops at the outer railing',()=>{
  const on=siltatie(200,-1.5)
  vehicle.angle-=.15
  for(let i=0;i<480;i++){vehicle.speed=10;drive(1/120,coast)}
  expect(on.across()).toBeLessThan(-4)
  expect(on.across()).toBeGreaterThan(-5.75)
  expect(on.along()).toBeGreaterThan(225)
})

test('whoever is under Siltatie stays there: in a jump, up the bank and against a pier',()=>{
  siltatie(120,0,27)
  vehicle.pos.y=30
  vehicle.airborne=true
  run(1.5)
  expect(vehicle.pos.y).toBeLessThan(28)
  siltatie(30,0,27)
  vehicle.angle+=Math.PI
  run(5,{gas:true})
  expect(vehicle.pos.y).toBeLessThan(34)
  const by=siltatie(110,2.7,27)
  vehicle.angle+=Math.PI;vehicle.speed=8
  run(2)
  expect(by.along()).toBeGreaterThan(96.3+.8+2)
  mount(rides.heli)
  siltatie(120,-12,27)
  vehicle.pos.y=31;vehicle.angle+=Math.PI/2
  run(3,{gas:true})
  expect(vehicle.pos.y).toBeLessThan(32)
})

test.for([['Paakkolantie',-298,587.45,.395,-.9187,32],['its path',-310.1,581.25,.3952,-.9186,31],['Nelostie',-1275.65,1030.8,-.0898,-.996,34]] as const)('%s crosses Kaisajoki on a bridge that lets the ice through below',([name,x,z,ux,uz,top])=>{
  mount(name==='its path'?rides.skidoo:rides.bus)
  for(const way of [1,-1]){
    vehicle.pos.set(x-way*45*ux,groundHeight(x-way*45*ux,z-way*45*uz),z-way*45*uz)
    vehicle.angle=Math.atan2(way*ux,-way*uz)
    let low=Infinity
    for(let i=0;i<1100;i++){vehicle.speed=10;drive(1/120,coast);low=Math.min(low,vehicle.pos.y)}
    expect(way*((vehicle.pos.x-x)*ux+(vehicle.pos.z-z)*uz)).toBeGreaterThan(40)
    expect(low).toBeGreaterThan(top-1.6)
  }
  if(name==='Nelostie')return
  mount(rides.coupe)
  vehicle.pos.set(x+uz*30,27.1,z-ux*30)
  vehicle.angle=Math.atan2(-uz,-ux)
  for(let i=0;i<720;i++){vehicle.speed=10;drive(1/120,coast)}
  expect((vehicle.pos.x-x)*-uz+(vehicle.pos.z-z)*ux).toBeGreaterThan(20)
  expect(vehicle.pos.y).toBeLessThan(28)
})

test('holding the brake at a standstill reverses',()=>{
  run(1,{brake:true})
  expect(vehicle.speed).toBeLessThan(0)
})

test('a handbrake turn at speed slides the rear',()=>{
  run(3,{gas:true})
  run(.4,{gas:true,hand:true,steer:1})
  expect(Math.abs(vehicle.slip)).toBeGreaterThan(.05)
})

test('driving off the road stops at the first obstacle',()=>{
  // Here that is the river, which only freezes over in winter.
  setWinter(false)
  vehicle.angle+=Math.PI/2
  run(20,{gas:true})
  expect(vehicle.speed).toBe(0)
})

test('Jurvanoja freezes at the stream surface and opens only in winter',()=>{
  const x=1220,z=-57
  setWinter(false)
  expect(cover(x,z)).toBe('solid')
  expect(onStream(x,z)).toBe(false)
  expect(blocked(x,z,0,vehicle)).toBe(true)
  setWinter(true)
  expect(cover(x,z)).toBe('ice')
  expect(onStream(x,z)).toBe(true)
  vehicle.pos.set(x,groundHeight(x,z),z)
  vehicle.angle=Math.PI/2
  expect(run(2,{gas:true})).toBeGreaterThan(5)
  expect(vehicle.pos.y).toBeCloseTo(27.3)
})

test('the stream passes below both open decks but not through the culvert or bridge abutments',()=>{
  const a=Math.atan2(.95,-.31)
  vehicle.pos.set(1268,27.3,-56)
  vehicle.angle=a;vehicle.speed=12
  run(2.6)
  expect(vehicle.pos.x).toBeGreaterThan(1292)
  expect(vehicle.pos.y).toBeCloseTo(27.3)
  expect(groundHeight(1286.5,-50,30)).toBeGreaterThan(30)
  expect(blocked(1286.5,-50,a,{ride:rides.bus},27.3)).toBe(true)
  expect(blocked(1289.4,-59,a,vehicle,27.3)).toBe(true)
  expect(blocked(1077.6,-130.2,a,vehicle,27.3)).toBe(true)
  expect(groundHeight(1077.6,-130.2)).toBeGreaterThan(31)
})

test('a trunk between raster pixels stops a car but lets it reverse and turn away',()=>{
  obstacle(120,400,.46,.46,8)
  vehicle.pos.set(120,groundHeight(120,406),406)
  vehicle.angle=0;vehicle.speed=10
  run(1,{gas:true})
  const stop=vehicle.pos.z
  expect(stop).toBeGreaterThan(402)
  expect(vehicle.speed).toBe(0)
  run(1.5,{brake:true,steer:1})
  expect(vehicle.pos.z).toBeGreaterThan(stop+1)
  expect(vehicle.angle).toBeLessThan(0)
})

test('a shallow scrape keeps moving along the wall',()=>{
  obstacle(185,400,10,60,4)
  vehicle.pos.set(178,groundHeight(178,410),410)
  vehicle.angle=.18;vehicle.speed=12
  run(1,{gas:true})
  expect(vehicle.pos.x).toBeLessThan(180)
  expect(vehicle.pos.z).toBeLessThan(399)
  expect(vehicle.speed).toBeGreaterThan(11)
})

test('turning with the throttle held frees a stopped bumper from a trunk',()=>{
  obstacle(150,400,.46,.46,8)
  vehicle.pos.set(150,groundHeight(150,406),406)
  vehicle.angle=0;vehicle.speed=10
  run(1,{gas:true})
  run(2,{gas:true,steer:-1})
  expect(vehicle.pos.x).toBeLessThan(149)
  expect(vehicle.speed).toBeGreaterThan(1)
})

test('a stationary ride inside the sawmill office returns to clear ground',()=>{
  const p=vehicle.pos
  p.set(2079,groundHeight(2079,-444),-444)
  expect(blocked(p.x,p.z,vehicle.angle,vehicle,p.y)).toBe(true)
  run(.01)
  expect(blocked(p.x,p.z,vehicle.angle,vehicle,p.y)).toBe(false)
  expect(Math.hypot(p.x-2079,p.z+444)).toBeLessThan(8)
})

test.for([['Kuksa',-664,-170],['Kaisajoki school',-600,860],['the Kaisajoki crossing',-299,588],['Kaasilantie',2031,-1831],['Riiheläntie',2200,-2140],['Itäpuolentie north',1650,-2100]] as const)('a car can drive at %s',([,x,z])=>{
  vehicle.pos.set(x,groundHeight(x,z),z)
  expect(vehicle.pos.y).toBeGreaterThan(27)
  expect(vehicle.pos.y).toBeLessThan(45)
  expect(run(3,{gas:true})).toBeGreaterThan(5)
})

test('one long step cannot cross the thin fence on Viiantie',()=>{
  vehicle.pos.set(1992,groundHeight(1992,-320),-320)
  vehicle.angle=Math.PI/2;vehicle.speed=50
  advance(vehicle,.16,vehicle.angle,{left:0,sink:0,rise:0,firm:0})
  expect(vehicle.pos.x).toBeLessThan(1997)
})

test('Paakkolantie runs on south where the rest of the land ends, level and open',()=>{
  const [south]=town.roads.filter(([,name])=>name==='Paakkolantie').map(way=>way[2]).filter(c=>c[0][1]>1800)
  const spots=south.slice(1).flatMap(([x,z],i)=>{
    const [u,w]=south[i],n=Math.ceil(Math.hypot(x-u,z-w))
    return Array.from({length:n},(_,k)=>[u+(x-u)*k/n,w+(z-w)*k/n])
  }).filter(([,z])=>z>1350&&z<1875)
  expect(spots.filter(([x,z])=>cover(x,z)!=='road'||pointBlocked(x,z))).toEqual([])
  const heights=spots.map(([x,z])=>groundHeight(x,z))
  expect(Math.max(...heights.slice(1).map((y,i)=>Math.abs(y-heights[i])))).toBeLessThan(.12)
  place(-466,1370,true)
  run(5,{gas:true})
  expect(vehicle.pos.z).toBeGreaterThan(1405)
  expect([[-1216,1405],[1012,1405],[-710,1600],[-338,1885]].map(([x,z])=>pointBlocked(x,z))).toEqual([true,true,true,true])
})

// Steers the car through the points, off the gas in a bend, and fails if it leaves the road, flies or gets stuck.
function follow(route:number[][]){
  const p=vehicle.pos
  for(const [x,z] of route)for(let left=30;Math.hypot(x-p.x,z-p.z)>6;left-=.1){
    const off=Math.atan2(x-p.x,p.z-z)-vehicle.angle
    const near=Math.hypot(x-p.x,z-p.z)<60
    run(.1,{gas:vehicle.speed<(near||Math.abs(Math.sin(off))>.2?12:34),brake:near&&vehicle.speed>16,steer:Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(off),Math.cos(off))))})
    // A corner may be cut by one square of the map, half a metre.
    if(left<0||![0,-.5,.5].some(d=>cover(p.x+d,p.z)==='road')||vehicle.airborne)throw Error(`Off the road, stuck or in the air at ${p.x.toFixed()}, ${p.z.toFixed()} on the way to ${x}, ${z}`)
  }
}

test('one can drive from town along Lehmikummuntie and Kivalontie to the farmyard at its end',()=>{
  // Kivalontie also goes on north from the corner, which is not the way.
  const way=town.roads.filter(([,name,[[x]]])=>name==='Lehmikummuntie'||name==='Kivalontie'&&x<11300).flatMap(([,,coords])=>coords).filter(([x,z])=>x>2500&&z<8500)
  const p=vehicle.pos
  place(2466.5,992.3);vehicle.angle=2.25
  follow([...way,[10252,8541.7]])
  p.set(10244,groundHeight(10244,8549),8549);vehicle.angle=-Math.PI/2;vehicle.speed=5
  follow([[10212,8549]])
  expect(onGravel(p.x,p.z)).toBe(true)
  // The land is open beside the road, and closed 260 m from it.
  expect([[5130,1500],[5130,2050],[10950,7050],[10560,7050]].map(([x,z])=>pointBlocked(x,z))).toEqual([true,true,false,false])
  expect([[6000,2460],[10490,7050],[11060,7050]].map(([x,z])=>pointBlocked(x,z))).toEqual([false,true,true])
},45_000)

test('one can drive from town along Nelostie, over both rivers, to the shop in Loue',()=>{
  const way=town.roads.filter(([kind,name])=>kind==='trunk'&&name==='Nelostie').flatMap(([,,coords])=>coords).filter(([x,z])=>x>1110&&z<-2490&&x<7950)
  place(1101.4,-2481.3);vehicle.angle=.73
  follow([...way,[8010,-6846]])
  const p=vehicle.pos
  p.set(8017,groundHeight(8017,-6854),-6854);vehicle.angle=-.86;vehicle.speed=4
  follow([[8006,-6866],[8022,-6890]])
  expect(onGrass(p.x,p.z)).toBe(false)
  // Beside the first bridge the river stops a car, summer and winter; the land is open beside the road and closed 260 m from it.
  expect([[3078,-4314],[4600,-5170],[4600,-4700]].map(([x,z])=>pointBlocked(x,z))).toEqual([true,false,true])
})

test('one can drive the loop: up Itäpuolentie, over the dam and back down Nelostie to Loue',()=>{
  const way=(road:string)=>town.roads.filter(([kind,name])=>name===road&&kind!=='trunk_link').flatMap(([,,coords])=>coords)
  const up=way('Itäpuolentie').filter(([x,z])=>x>2690&&z<-2000),dam=way('Ossauksentie'),[x,z]=dam[0],end=dam[dam.length-1]
  const meet=up.findIndex(([a,b])=>Math.hypot(a-x,b-z)<1),back=way('Nelostie').filter(([a])=>a>8000&&a<end[0]).reverse()
  place(2680,-2370);vehicle.angle=1.95
  follow([...up.slice(0,meet+1),...dam.slice(0,-1)])
  // The turn onto Nelostie is sharp.
  vehicle.speed=5
  follow([end])
  vehicle.speed=3
  follow(back)
  // At the dam the river stands on one side and lies far below on the other.
  const deck=groundHeight(15350,-8031.4)
  expect(deck).toBeGreaterThan(41)
},45_000)

test('one can drive from Nelostie at Loue to the yard at the end of Kuurnantie, to Harjulantie, the beach and the island',()=>{
  const way=(road:string)=>town.roads.filter(([,name])=>name===road).flatMap(([,,coords])=>coords),p=vehicle.pos
  place(8064,-6830.8);vehicle.angle=Math.PI/2
  // Not at full speed: Louentie is short and uneven.
  follow([...way('Louentie').filter(([x])=>x>8064&&x<8437).flatMap(([x,z],i,all)=>i?[[(x+all[i-1][0])/2,(z+all[i-1][1])/2],[x,z]]:[[x,z]]),...way('Kuurnantie')])
  p.set(8574,groundHeight(8574,-6500),-6500);vehicle.angle=3.4;vehicle.speed=3
  follow([[8568,-6489.6],[8556,-6479.7]])
  p.set(8465,groundHeight(8465,-6573),-6573);vehicle.angle=-2;vehicle.speed=5
  follow(way('Harjulantie').slice(1))
  // The track runs over a dry neck between two arms of the river, whose water is at 28.2 m.
  p.set(8574,groundHeight(8574,-6507),-6507);vehicle.angle=2;vehicle.speed=5
  follow(town.roads.find(([,,c])=>c[0][0]===8571.4&&c.length===7)![2].slice(1))
  expect(p.x).toBeGreaterThan(8720)
  for(const [x,z] of [[8590,-6530],[8620,-6489.5],[8640,-6487],[8720,-6540]])expect([pointBlocked(x,z,groundHeight(x,z)),groundHeight(x,z)>29]).toEqual([false,true])
  expect(pointBlocked(8640,-6560,groundHeight(8640,-6560))).toBe(true)
})

test('one can drive from Nelostie up Löylyvaarantie, over Varejoki to the farms and on west',()=>{
  const way=(road:string)=>town.roads.filter(([,name])=>name===road).flatMap(([,,coords])=>coords)
  const up=way('Löylyvaarantie').filter(([x])=>x>-1500),down=way('Forssellintie')
  place(-175,-1250);vehicle.angle=-1.1
  follow(way('Varejoentie').filter(([x])=>x<-175&&x>-318))
  // The turn is sharp.
  vehicle.speed=3
  follow([...up.slice(2),[-1500,-4762]])
  expect(vehicle.pos.x).toBeLessThan(-1470)
  // Down over the small bridge into the yard of the farm on the other bank.
  place(...down[0]);vehicle.angle=-2.9
  follow(down.slice(1))
  expect(vehicle.pos.z).toBeGreaterThan(-4245)
  // The river stops a car beside both bridges, and the land is open round the farms.
  expect([[352,-3930],[-985,-4348],[-1015,-4468],[-1100,-4200],[-1015,-4800]].map(([x,z])=>pointBlocked(x,z))).toEqual([true,true,false,false,true])
})

test('a bus fits over both bridges over Varejoki, and a car on every drive of the two farms there',()=>{
  setWinter(false)
  mount(rides.bus)
  for(const [from,...route] of [[[317.8,-4022.8],[382.8,-3960.3],[388.1,-3952.1],[380.9,-3936.6],[367.4,-3921],[350,-3901]],[[-930.4,-4428.8],[-941,-4387.3],[-953.1,-4340.2],[-957.1,-4324.6],[-962.6,-4303.3]]]){
    const [[x,z]]=route
    place(from[0],from[1]);vehicle.angle=Math.atan2(x-from[0],from[1]-z)
    follow(route)
  }
  mount(rides.coupe)
  const shut=town.roads.flatMap(([,,way])=>way.slice(1).flatMap(([x,z],i)=>{
    const [u,w]=way[i],n=Math.ceil(Math.hypot(x-u,z-w)),angle=Math.atan2(x-u,w-z)
    return Array.from({length:n},(_,k)=>[u+(x-u)*k/n,w+(z-w)*k/n,angle])
  })).filter(([x,z,angle])=>x>-1110&&x<-930&&z>-4530&&z<-4200&&blocked(x,z,angle,vehicle,groundHeight(x,z)))
  expect(shut.map(([x,z])=>[Math.round(x),Math.round(z)])).toEqual([])
})

test("the dams' railings and walls keep a car on their decks",()=>{
  // From the middle of a deck at full throttle into its side, square on and at a slant: where the car ends up, and how high.
  const ram=(x:number,z:number,angle:number)=>{
    vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle;vehicle.speed=22
    const top=vehicle.pos.y
    run(3,{gas:true})
    expect(Math.abs(vehicle.pos.y-top)).toBeLessThan(1.2)
    return vehicle.pos
  }
  for(const cold of [false,true]){
    setWinter(cold)
    // The power station's deck: the river on the north, the railing, the forecourt or the machine hall's wall on the south.
    for(const x of [15300,15316,15350,15395,15425])for(const slant of [0,.6]){
      expect(ram(x,-8031.5,slant).z).toBeGreaterThan(-8036.6)
      expect(ram(x,-8031.5,Math.PI-slant).z).toBeLessThan(x<15320?-8005.5:-8026)
    }
    expect(ram(15315,-8015,-Math.PI/2).x).toBeGreaterThan(15309)
    // The flood dam's runs to the east-south-east.
    const off=()=>(vehicle.pos.z+8214.2)*.9862-(vehicle.pos.x-16161.7)*.1658
    for(const s of [8,50,94])for(const angle of [.17,.8,Math.PI+.17,Math.PI-.4]){
      ram(16161.7+.9862*s,-8214.2+.1658*s,angle)
      expect(Math.abs(off())).toBeLessThan(4.5)
    }
  }
  // Nothing goes on the water, frozen or not.
  expect([[15350,-8060],[15350,-7950],[16210,-8250],[16210,-8150]].map(([x,z])=>pointBlocked(x,z,groundHeight(x,z)))).toEqual([true,true,true,true])
})

test('every side road is paved out to its edges, flares included',()=>{
  const {x:left,z:top,w,h}=region
  const bare=outlines.flatMap(({line,rows})=>rows.filter(row=>row.w>1).flatMap(row=>[-1,1].map(side=>at(row,side*(row.w-.3)))
    .filter(([x,z])=>x>left&&z>top&&z<top+h&&x<left+w&&onGrass(x,z)).map(([x,z])=>`${line.id} at ${x.toFixed()}, ${z.toFixed()}`)))
  expect(bare).toEqual([])
})

test('driving east along Viiantie reaches the sawmill entrance',()=>{
  place(1740,-415)
  expect(vehicle.road?.street.name).toBe('Viiantie')
  expect(run(6,{gas:true})).toBeGreaterThan(25)
  expect(vehicle.pos.x).toBeGreaterThan(1760)
  place(1962.6,-337.3)
  expect(vehicle.road?.street.name).toBe('Viiantie')
  expect(onGrass(vehicle.pos.x,vehicle.pos.z)).toBe(false)
})

test('one can drive from Viiantie to Lehmikummuntie on asphalt',()=>{
  const viiantie=town.roads.find(([,name])=>name==='Viiantie')![2],end=String(viiantie.at(-1))
  const lehmikummuntie=town.roads.find(([,name,coords])=>name==='Lehmikummuntie'&&coords.some(p=>String(p)===end))![2]
  place(2051.3,357.1)
  const p=vehicle.pos
  for(const [x,z] of [...viiantie.filter(([,z])=>z>380),...lehmikummuntie.slice(0,lehmikummuntie.findIndex(p=>String(p)===end)).reverse()])
    for(let left=20;Math.hypot(x-p.x,z-p.z)>6;left-=.1){
      const off=Math.atan2(x-p.x,p.z-z)-vehicle.angle
      run(.1,{gas:vehicle.speed<12,steer:Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(off),Math.cos(off))))})
      if(left<0||onGrass(p.x,p.z))throw Error(`Off the road or stuck at ${p.x.toFixed()}, ${p.z.toFixed()} on the way to ${x}, ${z}`)
    }
  expect(vehicle.road?.street.name).toBe('Lehmikummuntie')
  expect(p.x).toBeLessThan(1570)
})

test.for([true,false])('a car crosses the timber bridge over Jurvanoja, winter %s',on=>{
  setWinter(on)
  const from=[1406.6,-224.1],to=[1416.2,-211.2]
  vehicle.pos.set(from[0],groundHeight(from[0],from[1]),from[1])
  vehicle.angle=Math.atan2(to[0]-from[0],from[1]-to[1])
  run(3.5,{gas:true})
  expect(vehicle.pos.z).toBeGreaterThan(to[1])
  expect(vehicle.airborne).toBe(false)
})

test('a snowmobile on the ice stops at the timber bridge instead of climbing its deck',()=>{
  mount(rides.lynx)
  vehicle.pos.set(1406,groundHeight(1406,-213.3),-213.3)
  expect(onStream(1406,-213.3)).toBe(true)
  vehicle.angle=Math.atan2(.76,.65)
  run(3,{gas:true})
  expect(vehicle.speed).toBe(0)
  expect(vehicle.pos.x).toBeGreaterThan(1406.5)
  expect(vehicle.pos.y).toBeCloseTo(27.3)
})

test('the fire station hose tower stops the car',()=>{
  vehicle.pos.set(1584,groundHeight(1584,-1119.8),-1119.8);vehicle.angle=-Math.PI/2
  run(12,{gas:true})
  expect(vehicle.speed).toBe(0)
  expect(vehicle.pos.x).toBeGreaterThan(1571)
})

test('the sawmill gate opens onto a paved yard that ends at the halls',()=>{
  place(1990,-338.5)
  run(10,{gas:true})
  expect(vehicle.pos.x).toBeGreaterThan(2030)
  expect(vehicle.pos.x).toBeLessThan(2140)
  expect(vehicle.speed).toBe(0)
  expect(onGrass(vehicle.pos.x,vehicle.pos.z)).toBe(false)
})

test('the frozen river is drivable in winter and solid in summer, under a bridge that stays a bridge',()=>{
  const [[x0,z0],[x1,z1]]=town.bridge,angle=Math.atan2(x1-x0,z0-z1)
  // 30 m downstream of the bridge's middle, heading across the river alongside it.
  const x=(x0+x1)/2-(z1-z0)/478*30,z=(z0+z1)/2+(x1-x0)/478*30
  setWinter(false)
  expect(blocked(x,z,angle,vehicle,groundHeight(x,z))).toBe(true)
  setWinter(true)
  vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle
  expect(run(4,{gas:true})).toBeGreaterThan(10)
  expect(cover(vehicle.pos.x,vehicle.pos.z,vehicle.pos.y)).toBe('ice')
  expect(onStream(vehicle.pos.x,vehicle.pos.z,vehicle.pos.y)).toBe(false)
  expect(onIceTrack(820,-400)).toBe(true)
  expect(onIceTrack(560,-330)).toBe(false)
  expect(groundHeight((x0+x1)/2,(z0+z1)/2,37)).toBeGreaterThan(35)
  expect(groundHeight((x0+x1)/2,(z0+z1)/2,vehicle.pos.y)).toBeLessThan(28)
})

test('the roundabout island is drivable over its mound and only the statue plinth blocks the centre',()=>{
  expect(blocked(ring.x,ring.z-5,Math.PI,vehicle)).toBe(false)
  expect(cover(ring.x,ring.z-5)).toBe('snow')
  setWinter(false)
  expect(cover(ring.x,ring.z-5)).toBe('grass')
  expect(groundHeight(ring.x,ring.z-5)).toBeGreaterThan(groundHeight(ring.x,ring.z-15)+.3)
  expect(pointBlocked(ring.x,ring.z)).toBe(true)
  expect(blocked(ring.x,ring.z,0,vehicle)).toBe(true)
  expect(cover(ring.x,ring.z)).toBe('solid')
  vehicle.pos.set(ring.x,groundHeight(ring.x,ring.z-14),ring.z-14)
  vehicle.angle=Math.PI;vehicle.speed=0
  run(3,{gas:true})
  expect(vehicle.speed).toBe(0)
  const dist=Math.hypot(vehicle.pos.x-ring.x,vehicle.pos.z-ring.z)
  expect(dist).toBeGreaterThan(3.3)
  expect(dist).toBeLessThan(3.6)
  expect(vehicle.pos.y).toBeCloseTo(groundHeight(vehicle.pos.x,vehicle.pos.z),4)
})

test('real snow lies on the verges in winter, and none on the carriageways, islands or paths',()=>{
  setWinter(false)
  const verge=point(240,5.2),middle=point(432,0),side=[995.6,254.43] as const,summer=groundHeight(...side)
  expect([fallen(verge.x,verge.z),fallen(...side)]).toEqual([0,0])
  setWinter(true)
  expect(groundHeight(...side)).toBe(summer)
  expect(cover(verge.x,verge.z)).toBe('snow')
  expect(fallen(verge.x,verge.z)).toBeGreaterThan(.3)
  expect(fallen(...side)).toBeGreaterThan(.3)
  expect(fallen(middle.x,middle.z)).toBe(0)
  const usual=fallen(...side)
  setThick(true)
  expect(fallen(...side)).toBeCloseTo(3*usual,5)
  setThick(false)
})

test('clipping the snow beside a road slows the car and nudges yaw toward it',()=>{
  const sample=(winter:boolean)=>{
    setWinter(winter)
    const ko=kerbOffset(230,1),p=point(230,ko-.25),a=heading(230)
    vehicle.pos.set(p.x,groundHeight(p.x,p.z),p.z)
    vehicle.angle=a;vehicle.speed=18;vehicle.steer=vehicle.slip=vehicle.vy=0;vehicle.airborne=false
    let peakRight=0
    for(let i=0;i<30;i++){drive(1/120,coast);peakRight=Math.max(peakRight,vehicle.clip.right)}
    return {speed:vehicle.speed,dAngle:vehicle.angle-a,peakRight,left:vehicle.clip.left}
  }
  const cold=sample(true),warm=sample(false)
  expect(warm.peakRight).toBe(0)
  expect(cold.left).toBe(0)
  expect(cold.peakRight).toBeGreaterThan(.05)
  expect(cold.speed).toBeLessThan(warm.speed-.05)
  expect(cold.dAngle).toBeGreaterThan(warm.dAngle+.005)
})

test.for([false,true])('a car ploughs into the snow beside a road, sinks to its floor and backs out along its ruts, three times as much %s',much=>{
  setThick(much);smoothOver()
  const tracks=trails(new Scene),walker=createWalker(),wheels=[-1.3,1.3].flatMap(z=>[-.75,.75].map((x):Contact=>[x,z,.2,TYRE])),p=vehicle.pos,over=()=>p.y-groundHeight(p.x,p.z,p.y)
  p.set(2717.2,groundHeight(2717.2,1113.7),1113.7);vehicle.angle=2.37;vehicle.speed=20
  let hardest=0
  const step=(input:Partial<Input>)=>{
    const {speed}=vehicle,y=over()
    run(1/60,input);tracks.update(vehicle,wheels,walker,false)
    if(!vehicle.airborne)expect(Math.abs(over()-y)).toBeLessThan(.12)
    if(input.gas)hardest=Math.max(hardest,(speed-vehicle.speed)*60)
  }
  for(let t=0;t<5;t+=1/60)step({gas:true})
  expect(hardest).toBeLessThan(14)
  expect(vehicle.crash).toBeUndefined()
  expect(vehicle.speed).toBeGreaterThan(1);expect(vehicle.speed).toBeLessThan(6)
  const full=fallen(p.x,p.z)
  expect(full-over()).toBeGreaterThan(full*.3);expect(full-over()).toBeLessThan(.75)
  let t=0
  for(;t<15&&cover(p.x,p.z)!=='road';t+=1/60)step({brake:true})
  expect(t).toBeLessThan(9)
  run(.3)
  expect(over()).toBeCloseTo(0,3)
  setThick(false)
})

test('switching to a snowmobile or the helicopter off the snow beside a road forgets the clip',()=>{
  const p=point(230,kerbOffset(230,1)-.25)
  for(const ride of [rides.skidoo,rides.heli]){
    mount(rides.coupe)
    vehicle.pos.set(p.x,groundHeight(p.x,p.z),p.z)
    vehicle.angle=heading(230);vehicle.speed=18
    run(.1)
    expect(vehicle.clip.right).toBeGreaterThan(.05)
    mount(ride)
    run(.1,{gas:true})
    expect(vehicle.clip).toEqual({left:0,right:0})
  }
})

test('a snowmobile accelerates off the road, carves both ways and revs with the throttle',()=>{
  mount(rides.skidoo)
  const start=()=>{vehicle.pos.set(820,groundHeight(820,-330),-330);vehicle.angle=vehicle.speed=vehicle.steer=vehicle.slip=0}
  start()
  expect(run(2,{gas:true})).toBeGreaterThan(15)
  expect(vehicle.rpm).toBeGreaterThan(.8)
  start()
  run(1.5,{gas:true,steer:1})
  const right=vehicle.angle
  start()
  run(1.5,{gas:true,steer:-1})
  expect(right).toBeGreaterThan(.5)
  expect(vehicle.angle).toBeCloseTo(-right)
})

test('a pro car drives the same map and stops, spin and all, at the hose tower',()=>{
  vehicle.pro=rides.coupe.pro
  expect(run(3,{gas:true})).toBeGreaterThan(8)
  place(1584,-1119.8)
  vehicle.pos.set(1584,groundHeight(1584,-1119.8),-1119.8);vehicle.angle=-Math.PI/2
  run(6,{gas:true})
  expect(Math.abs(vehicle.speed)).toBeLessThan(.5)
  expect(Math.abs(body.yaw)).toBeLessThan(.2)
  expect(vehicle.pos.x).toBeGreaterThan(1571)
  run(2,{brake:true})
  expect(vehicle.speed).toBeLessThan(-1)
})

test('a pro drift on the river ice is held by the countersteer and straightens on release',()=>{
  vehicle.pro=rides.coupe.pro
  vehicle.pos.set(620,groundHeight(620,-300),-300);vehicle.angle=0
  run(3.5,{gas:true})
  run(2.4,{gas:true,steer:1})
  expect(vehicle.slip).toBeGreaterThan(.5)
  expect(vehicle.slip).toBeLessThan(.85)
  run(2.5)
  expect(Math.abs(vehicle.slip)).toBeLessThan(.1)
})

test('one can drive from town to Kuksa, the school, Kaasilantie, Riiheläntie and Tervolahovi without leaving the road',()=>{
  const from=new Map<string,number[]>(),links=new Map<string,number[][]>(),open=[town.bridge[1]]
  for(const way of [town.bridge,...town.roads.filter(([kind])=>!['cycleway','footway','path'].includes(kind)).map(([,,coords])=>coords)])for(let i=1;i<way.length;i++)
    for(const [a,b] of [[way[i-1],way[i]],[way[i],way[i-1]]])links.set(String(a),[...links.get(String(a))??[],b])
  for(const a of open)for(const b of links.get(String(a))??[])if(!from.has(String(b))){from.set(String(b),a);open.push(b)}
  for(const name of ['Neste Tervakuksa','Motelli Tervakuksa','Kaisajoen koulu, itätalo','Kaasilantie, talo','Riiheläntie, keltainen talo','Tervolahovi','Tervolahovi, rantarakennus','Keskustie, eteläinen halli']){
    const [x,z]=town.buildings.find(b=>b[1]===name)![2][0],away=([a,b]:number[])=>Math.hypot(a-x,b-z)
    let at=open.reduce((best,p)=>away(p)<away(best)?p:best)
    expect(away(at),name).toBeLessThan(60)
    while(String(at)!==String(town.bridge[1])){
      const to=from.get(String(at))!,n=Math.ceil(Math.hypot(to[0]-at[0],to[1]-at[1])/2)
      for(let i=0;i<=n;i++){
        const u=at[0]+(to[0]-at[0])*i/n,w=at[1]+(to[1]-at[1])*i/n
        if(cover(u,w)!=='road'||pointBlocked(u,w))throw Error(`${name}: no road at ${u.toFixed()}, ${w.toFixed()}`)
      }
      at=to
    }
  }
})

test('the R32 pulls up to 250 km/h and no further, and fifth gear lasts until there',()=>{
  setWinter(false)
  const after=(kmh:number)=>{
    mount(rides.coupe);place(1185,-395);vehicle.speed=kmh/3.6
    drive(1/120,{...coast,gas:true})
    return vehicle.speed*3.6
  }
  expect(after(240)).toBeGreaterThan(240)
  expect(after(256)).toBeLessThan(256)
  const {rpm,gear}=rides.coupe.engine({...vehicle,speed:245/3.6},coast)
  expect(gear).toBe(5)
  expect(rpm).toBeLessThan(1)
})

test('only a slide skids: not a turn on the ice, a tight slow turn, reversing or a scrape along a wall',()=>{
  const [[x0,z0],[x1,z1]]=town.bridge,x=(x0+x1)/2-(z1-z0)/478*30,z=(z0+z1)/2+(x1-x0)/478*30
  const go=(input:Partial<Input>,seconds=1.5)=>{
    let most=0
    for(let t=0;t<seconds;t+=1/120){drive(1/120,{...coast,...input});most=Math.max(most,vehicle.skid)}
    return most
  }
  const river=(speed:number,pro=false)=>{
    mount(rides.coupe);if(pro)vehicle.pro=rides.coupe.pro
    vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=Math.atan2(x1-x0,z0-z1)
    // A step at a standstill stops the last run's spin.
    drive(1/120,coast);vehicle.speed=speed
  }
  const wall=(pro=false)=>{
    mount(rides.coupe);if(pro)vehicle.pro=rides.coupe.pro
    vehicle.pos.set(178,groundHeight(178,410),410);vehicle.angle=.32
    drive(1/120,coast);vehicle.speed=15
  }
  obstacle(185,400,10,60,4)
  river(18);expect(go({gas:true,steer:1})).toBe(0)
  expect(Math.abs(vehicle.slip)).toBeGreaterThan(.3)
  river(18);expect(go({hand:true,steer:1})).toBeGreaterThan(.5)
  // The slide ends with the slip, though the ice keeps some in the turn.
  go({gas:true,steer:1},3);expect(vehicle.skid).toBe(0)
  // Steered the other way it still has to slide all the way over.
  river(20);go({hand:true,steer:1},1);const slip=vehicle.slip
  while(vehicle.slip*slip>0){go({gas:true,steer:-1},.02);expect(vehicle.skid).toBeGreaterThan(0)}
  wall();expect(go({gas:true})).toBe(0)
  river(2.5,true);expect(go({gas:true,steer:1},.5)).toBeLessThan(.2)
  river(-4,true);expect(go({brake:true,steer:1},.5)).toBeLessThan(.2)
  // Spun past sideways the car travels backwards, and still slides.
  river(24,true);for(let t=0;t<4&&vehicle.speed>0;t+=.1)go({hand:true,steer:1},.1)
  expect(vehicle.speed).toBeLessThan(0)
  expect(vehicle.skid).toBeGreaterThan(.3)
  // Scraping along the wall turns the pro car's tyres aside as well, but unheard until they roll again.
  wall(true)
  let hit=false,slid=0
  for(let t=0;t<4;t+=1/120){
    drive(1/120,{...coast,gas:true});hit||=vehicle.knocked;slid=Math.max(slid,vehicle.skid)
    if(!vehicle.knocked)expect(vehicle.skid).toBeLessThanOrEqual(.2)
  }
  expect(hit).toBe(true);expect(slid).toBeGreaterThan(.2)
  // A wall met in the air is a knock too, even for a car that took off sliding.
  wall(true);vehicle.pos.y++;vehicle.airborne=true;vehicle.skid=.35
  for(let t=0;t<.4&&!vehicle.knocked;t+=1/120)drive(1/120,coast)
  expect(vehicle.airborne&&vehicle.knocked).toBe(true)
})

test('gravel lanes are loose and streets are not',()=>{
  const loose=(name:string)=>{const [x,z]=town.roads.find(way=>way[1]===name)![2][1];return onGravel(x,z)}
  expect(['Romsinvaara','Kaasilantie'].map(loose)).toEqual([true,true])
  expect(['Hakalantie','Konepajantie'].map(loose)).toEqual([false,false])
  // Paakkolantie where a gravel lane joins it.
  expect(onGravel(-377.6,775.5)).toBe(false)
  // A service road hidden under the sawmill's gravel yard, a gravel path hidden under a car park, and the main street's verge
  // beside its asphalt path.
  expect([[2039,-341],[1214,-508]].map(([x,z])=>onGravel(x,z))).toEqual([true,false])
  expect([5.6,9].map(o=>{const {x,z}=point(700,o);return onGravel(x,z)})).toEqual([true,false])
  setWinter(false)
  // For the tyres' sound that verge is grass, and a gravel road is asphalt on a bridge.
  expect([0,5.6].map(o=>{const {x,z}=point(700,o);return footing(x,z)})).toEqual(['asphalt','grass'])
  expect(footing(2039,-341)).toBe('gravel')
  setWinter(true)
  expect([footing(2039,-341),...[0,5.6].map(o=>{const {x,z}=point(700,o);return footing(x,z)})]).toEqual(['packed','packed','snow'])
  // The school's gravel field and the turf beside it.
  expect([-25,25].map(n=>{const [x,z]=field.at(20,n);return onGravel(x,z)})).toEqual([true,false])
})

test('nitrous pushes until its bottle is empty, then waits for the key to come up and fills again',()=>{
  run(2,{gas:true,shift:true})
  const boosted=vehicle.speed
  expect(vehicle.boost).toBe(true)
  run(1.5,{gas:true,shift:true})
  expect([vehicle.boost,vehicle.dry]).toEqual([false,true])
  place(vehicle.pos.x,vehicle.pos.z)
  run(2,{gas:true})
  expect(boosted).toBeGreaterThan(vehicle.speed+4)
  run(8)
  expect(vehicle.bottle).toBe(1)
})

test('a bottle of nitrous takes the R32 from 250 km/h far beyond 300, with either handling and on snow too',()=>{
  for(const snowy of [false,true])for(const pro of [undefined,rides.coupe.pro]){
    setWinter(snowy);mount(rides.coupe);place(1185,-395);Object.assign(vehicle,{pro,bottle:1,dry:false,speed:245/3.6});body.wheel=vehicle.speed
    // On the same spot all the while, as on an endless straight.
    const at=vehicle.pos.clone(),{angle}=vehicle
    for(let t=0;t<2.9;t+=1/120){drive(1/120,{...coast,gas:true,shift:true});vehicle.pos.copy(at);Object.assign(vehicle,{angle,slip:0,vy:0,airborne:false})}
    expect(vehicle.speed*3.6).toBeGreaterThan(315)
  }
})

// Throws the car north from 3 m south of z, `up` above the ground there and rising at 1 m/s, and gives where it is a second later.
function leap(x:number,z:number,up:number){
  vehicle.pos.set(x,groundHeight(x,z)+up,z+3)
  vehicle.angle=0;vehicle.speed=16;vehicle.vy=1;vehicle.airborne=true
  run(1)
  return vehicle.pos.z-z
}

test('a jump clears a fence and a hedge above their tops and no lower',()=>{
  fence([[210,400],[230,400]],1.4,.1)
  obstacle(220,370,20,1.2,1.8)
  for(const [z,height] of [[400,1.4],[370,1.8]]){
    expect(leap(220,z,height+.2)).toBeLessThan(-5)
    expect(leap(220,z,height-.4)).toBeGreaterThan(2)
    expect(vehicle.speed).toBeLessThan(2)
  }
})

test('a tree stops a car at the bumper and in the air, up to its top',()=>{
  obstacle(250,400,.46,.46,8)
  const ground=groundHeight(250,400)
  expect([0,3,7.5,8.2].map(up=>blocked(250,402,0,vehicle,ground+up))).toEqual([true,true,true,false])
})

test('a car that comes down on a fence slides off beside it and drives on',()=>{
  fence([[270,400],[290,400]],1.4,.1)
  for(const [angle,off] of [[0,.3],[0,-1.5],[Math.PI/2,.1],[.7,.6]]){
    vehicle.pos.set(280,groundHeight(280,400)+2.5,400+off)
    vehicle.angle=angle;vehicle.speed=0;vehicle.vy=-2;vehicle.airborne=true
    run(4)
    const {x,y,z}=vehicle.pos
    expect(Math.hypot(x-280,z-400-off)).toBeLessThan(3.2)
    expect(y).toBeCloseTo(groundHeight(x,z),1)
    expect(blocked(x,z,angle,vehicle,y)).toBe(false)
    const free=Math.max(run(1.5,{gas:true}),-run(2.5,{brake:true}))
    expect(free).toBeGreaterThan(2)
  }
})

test('a car stands on a wide roof and slides off a parked one',()=>{
  obstacle(310,400,7,7,2.6)
  const drop=(x:number)=>{
    vehicle.pos.set(x,groundHeight(x,400)+3.5,400);vehicle.angle=0;vehicle.speed=0;vehicle.vy=0;vehicle.airborne=true
    run(4)
    return vehicle.pos.y-groundHeight(vehicle.pos.x,vehicle.pos.z)
  }
  expect(drop(310)).toBeGreaterThan(2.4)
  expect(vehicle.airborne).toBe(false)
  expect(run(2,{gas:true})).toBeGreaterThan(5)
  movableObstacle()([340.4,400,1.8,4.4,1.5])
  expect(drop(340)).toBeCloseTo(0,1)
  expect(Math.abs(vehicle.pos.x-340)).toBeLessThan(3)
})
test('a wrecked car only limps, with either handling and whatever the nitrous',()=>{
  for(const spec of [undefined,rides.w124.pro]){
    mount(rides.w124);vehicle.pro=spec;place(1190,-355);vehicle.broken=true;vehicle.speed=20
    for(let i=0;i<300;i++)drive(1/60,{...coast,gas:true,shift:true})
    expect(vehicle.speed).toBeGreaterThan(1);expect(vehicle.speed).toBeLessThan(8)
  }
  mount(rides.w124);expect(vehicle.broken).toBe(false)
})
test('a pick on the map stays by the pointer: roads draw it in smoothly, and woods and houses do not send it off',()=>{
  setWinter(false)
  let last=pull(600,-900,20),blockedOnes=0
  for(let x=600;x<1900;x++){
    const to=pull(x,-900,20),spot=clearing(to.x,to.z,to.road.street.angle,vehicle)
    expect(Math.hypot(to.x-x,to.z+900)).toBeLessThanOrEqual(20.01)
    if(to.road.street===last.road.street)expect(Math.hypot(to.x-last.x,to.z-last.z)).toBeLessThan(3.1)
    if(blocked(to.x,to.z,to.road.street.angle,vehicle))blockedOnes++
    if(spot){
      expect(Math.hypot(spot.x-to.x,spot.z-to.z)).toBeLessThanOrEqual(30.01)
      expect(blocked(spot.x,spot.z,to.road.street.angle,vehicle)).toBe(false)
    }
    last=to
  }
  expect(blockedOnes).toBeGreaterThan(50)
})
