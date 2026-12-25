// What a crash does to a car, free of models and the page: which of its parts give way to a hit, and how far. crash.ts
// shows it. A place is [right, up, back] in metres in the car's glb space, a direction likewise.

export type Place=readonly [x:number,y:number,z:number]
/** A hit in the car's own space: where, which way it pushes the car, the speed it took in m/s, and how high the thing it hit is. A `pole` is thin. */
export type Blow={at:Place,push:readonly [x:number,z:number],lost:number,tall:number,pole:boolean}
/** A car keeps this many blows at most for others to see, since the more it has had, the harder one must be to count. */
export const BLOWS=40
export const counts=({lost}:Blow,before:number)=>before<BLOWS&&lost>=1.2*1.08**before
/** What holds a part on: turning about `axis` at its pivot in the model, between the two angles. `far` moves the hinge to the end away from the hit. */
export type Hinge={axis:'x'|'y'|'z',from:number,to:number,far?:true}
/**
 * A part by the name of its group in the model. It sits within `reach` of `at`. The speeds are what it stands in all: from `loose`
 * it hangs on its hinge, or shows cracks if it is glass, and from `off` it is gone. One that is on another part goes with it.
 * A wheel, or a ski, is moved by the ride itself. Light hits do not wear it, and the ride only limps without it.
 */
export type Part={at:Place,reach:number,loose?:number,off?:number,hinge?:Hinge,mass?:number,kind?:'glass'|'lamp'|'wheel',on?:string}
/** A hit that takes this much, in m/s, wrecks a car: about 95 km/h into a tree. A sled, which has less to crumple, is wrecked at 70. */
export const WRECK=27,SLED_WRECK=19.5

const both=(name:string,[x,y,z]:Place,part:(side:1|-1,letter:string)=>Omit<Part,'at'>)=>Object.fromEntries(([[-1,'l'],[1,'r']] as const).map(([side,letter])=>[name+letter,{at:[side*x,y,z],...part(side,letter)}] as const))
const door=(side:1|-1):Omit<Part,'at'>=>({reach:.62,loose:8.5,off:19,mass:24,hinge:{axis:'y',from:side>0?.06:-1.15,to:side>0?1.15:-.06}})
/** What the sleds have in common, by where the skis are and how far forward the bodywork reaches. A ski takes along the leg that it is bolted to. */
const sled=(ski:number,own:Record<string,Part>):Record<string,Part>=>({
  bonnet:{at:[0,.8,-1],reach:.45,loose:7,off:14,mass:5,hinge:{axis:'x',from:-1.1,to:-.22}},
  screen_f:{at:[0,.95,-.85],reach:.4,loose:5,off:9.5,kind:'glass',on:'bonnet'},
  ...both('panel_',[.33,.62,-.6],side=>({...door(side),reach:.45,loose:7.5,off:13,mass:4})),
  bumper_f:{at:[0,.57,-1.2],reach:.4,loose:6,off:11,mass:2,hinge:{axis:'z',from:-.3,to:.3,far:true}},
  bumper_r:{at:[0,.68,1.35],reach:.4,off:12,mass:3},
  snowflap:{at:[0,.62,1.5],reach:.35,loose:5,off:10,mass:1.5,hinge:{axis:'x',from:.05,to:.8}},
  ...both('lamp_f',[.11,.87,-1.03],()=>({reach:.3,off:5.5,kind:'lamp'})),
  ...both('lamp_r',[.13,.68,1.39],()=>({reach:.25,off:5.5,kind:'lamp'})),
  ski_L:{at:[-ski,.1,-.95],reach:.5,off:15.5,mass:9,kind:'wheel'},
  ski_R:{at:[ski,.1,-.95],reach:.5,off:15.5,mass:9,kind:'wheel'},
  ...own,
})
const legs=(x:number):Record<string,Part>=>({leg_L:{at:[-x,.23,-.87],reach:.3,kind:'wheel',on:'ski_L'},leg_R:{at:[x,.23,-.87],reach:.3,kind:'wheel',on:'ski_R'}})
/** The parts of each ride that breaks, by the names of the groups in its model. It must have a bonnet, where the smoke of a wreck comes from, and four lamps, and a car both screens and four wheels too. */
export const damaged:Record<string,Record<string,Part>>={
  skidoo:sled(.41,legs(.41)),
  lynx:sled(.46,legs(.46)),
  'parked-snowmobile':sled(.45,{
    // Its screen stands on the dash, and a box in place of the rear bumper.
    screen_f:{at:[0,1.15,-.65],reach:.45,loose:5.5,off:10.5,kind:'glass'},
    bumper_r:{at:[0,.75,1.25],reach:.45,off:13,mass:9},
    snowflap:{at:[0,.35,1.57],reach:.35,loose:5,off:10,mass:2.5,hinge:{axis:'x',from:-.9,to:.25}},
  }),
  w124:{
    bonnet:{at:[0,.86,-1.35],reach:.75,loose:10,off:19,mass:18,hinge:{axis:'x',from:.08,to:1.05}},
    boot:{at:[0,.88,2.15],reach:.6,loose:9.5,off:21,mass:16,hinge:{axis:'x',from:-1.25,to:-.07}},
    ...both('door_f',[.82,.75,-.24],side=>door(side)),
    ...both('door_r',[.82,.75,.75],side=>door(side)),
    ...both('mirror_',[.93,.97,-.6],(_,l)=>({reach:.15,off:9,mass:1,on:'door_f'+l})),
    ...both('pane_f',[.7,1.12,-.1],(_,l)=>({reach:.35,loose:6,off:9.5,kind:'glass',on:'door_f'+l})),
    ...both('pane_r',[.7,1.12,.75],(_,l)=>({reach:.35,loose:6,off:9.5,kind:'glass',on:'door_r'+l})),
    bumper_f:{at:[0,.38,-2],reach:.75,loose:8,off:15,mass:11,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    bumper_r:{at:[0,.39,2.4],reach:.75,loose:8,off:15,mass:11,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    plate_f:{at:[0,.43,-2.17],reach:.25,off:6,mass:.4,on:'bumper_f'},
    plate_r:{at:[0,.73,2.48],reach:.25,off:6,mass:.4,on:'boot'},
    grille:{at:[0,.66,-2.04],reach:.35,off:9,mass:2.5},
    ...both('lamp_f',[.6,.69,-1.95],()=>({reach:.25,off:5.5,kind:'lamp'})),
    ...both('lamp_r',[.65,.71,2.4],()=>({reach:.22,off:5.5,kind:'lamp'})),
    screen_f:{at:[0,1.12,-.6],reach:.6,loose:9,off:23,kind:'glass'},
    screen_r:{at:[0,1.15,1.5],reach:.55,loose:9,off:19,kind:'glass'},
    ...both('wheel_f',[.75,.31,-1.4],()=>({reach:.35,off:23,mass:19,kind:'wheel'})),
    ...both('wheel_r',[.75,.31,1.4],()=>({reach:.35,off:23,mass:19,kind:'wheel'})),
  },
  r32:{
    bonnet:{at:[0,.83,-1.5],reach:.75,loose:10,off:19,mass:15,hinge:{axis:'x',from:.08,to:1.05}},
    boot:{at:[0,.88,1.95],reach:.6,loose:9.5,off:21,mass:14,hinge:{axis:'x',from:-1.25,to:-.07}},
    wing:{at:[0,1.05,2],reach:.6,off:14,mass:4,on:'boot'},
    ...both('door_f',[.8,.72,-.06],side=>({...door(side),reach:.7,mass:28})),
    ...both('mirror_',[.85,.96,-.4],(_,l)=>({reach:.15,off:9,mass:1,on:'door_f'+l})),
    ...both('pane_f',[.65,1.08,-.05],(_,l)=>({reach:.4,loose:6,off:9.5,kind:'glass',on:'door_f'+l})),
    ...both('pane_r',[.64,1.08,.8],()=>({reach:.3,loose:6,off:9.5,kind:'glass'})),
    bumper_f:{at:[0,.42,-2.1],reach:.75,loose:8,off:15,mass:10,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    bumper_r:{at:[0,.5,2.15],reach:.75,loose:8,off:15,mass:9,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    plate_r:{at:[0,.48,2.24],reach:.25,off:6,mass:.4,on:'bumper_r'},
    grille:{at:[0,.63,-2.1],reach:.3,off:8,mass:1.5},
    exhaust:{at:[-.45,.28,2.1],reach:.4,loose:9,off:18,mass:12,hinge:{axis:'x',from:.05,to:.2}},
    ...both('lamp_f',[.56,.63,-2.06],()=>({reach:.27,off:5.5,kind:'lamp'})),
    ...both('lamp_r',[.56,.76,2.17],()=>({reach:.22,off:5.5,kind:'lamp'})),
    screen_f:{at:[0,1.1,-.6],reach:.6,loose:9,off:23,kind:'glass'},
    screen_r:{at:[0,1.13,1.35],reach:.55,loose:9,off:19,kind:'glass'},
    ...both('wheel_f',[.74,.32,-1.31],()=>({reach:.35,off:23,mass:20,kind:'wheel'})),
    ...both('wheel_r',[.74,.32,1.31],()=>({reach:.35,off:23,mass:20,kind:'wheel'})),
  },
  // Its tailgate stays on its hinge, a little open once the lock is broken.
  felicia:{
    bonnet:{at:[0,.8,-1.35],reach:.7,loose:10,off:19,mass:13,hinge:{axis:'x',from:.08,to:1.05}},
    tailgate:{at:[0,.95,1.65],reach:.65,loose:9.5,mass:15,hinge:{axis:'x',from:-1.2,to:-.32}},
    ...both('door_f',[.78,.72,-.32],side=>door(side)),
    ...both('door_r',[.78,.72,.6],side=>door(side)),
    ...both('mirror_',[.86,.96,-.62],(_,l)=>({reach:.15,off:9,mass:.8,on:'door_f'+l})),
    ...both('pane_f',[.67,1.1,-.2],(_,l)=>({reach:.35,loose:6,off:9.5,kind:'glass',on:'door_f'+l})),
    ...both('pane_r',[.67,1.1,.6],(_,l)=>({reach:.35,loose:6,off:9.5,kind:'glass',on:'door_r'+l})),
    bumper_f:{at:[0,.37,-1.85],reach:.7,loose:8,off:15,mass:7,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    bumper_r:{at:[0,.41,1.78],reach:.7,loose:8,off:15,mass:7,hinge:{axis:'z',from:-.13,to:.13,far:true}},
    plate_f:{at:[0,.43,-1.99],reach:.25,off:6,mass:.4,on:'bumper_f'},
    plate_r:{at:[0,.71,1.86],reach:.25,off:6,mass:.4,on:'tailgate'},
    grille:{at:[0,.65,-1.93],reach:.35,off:9,mass:1},
    ...both('lamp_f',[.6,.64,-1.86],()=>({reach:.25,off:5.5,kind:'lamp'})),
    ...both('lamp_r',[.64,.75,1.77],()=>({reach:.22,off:5.5,kind:'lamp'})),
    screen_f:{at:[0,1.12,-.62],reach:.6,loose:9,off:23,kind:'glass'},
    screen_r:{at:[0,1.15,1.4],reach:.5,loose:9,off:19,kind:'glass',on:'tailgate'},
    ...both('wheel_f',[.7,.28,-1.225],()=>({reach:.35,off:23,mass:14,kind:'wheel'})),
    ...both('wheel_r',[.7,.28,1.225],()=>({reach:.35,off:23,mass:14,kind:'wheel'})),
  },
}

/** How hard a hit is on a part, in m/s. It fades to nothing 2.4 m off, sooner on the far side of the car, but one of `wreck` or more, which wrecks it, goes through all of it. */
const felt=({at,reach}:Part,{at:p,lost}:Blow,wreck:number)=>lost*Math.max(0,1-Math.max(0,Math.hypot(at[0]-p[0],at[1]-p[1],at[2]-p[2])-reach+ +(at[0]*p[0]<-.1))/(lost<wreck?2.4:5+(lost-wreck)*.4))
export type Loss={name:string,off:boolean}
/**
 * Adds a hit to what each part has stood, `worn`, and returns the parts that give way to it, those that others are on first.
 * Until the physics engine is there, `hold` keeps what needs it in place. `wreck` is the speed that wrecks the whole.
 */
export function suffer(worn:Map<string,number>,parts:Record<string,Part>,blow:Blow,hold=false,wreck=WRECK){
  const losses:Loss[]=[]
  for(const [name,part] of Object.entries(parts)){
    const {loose=Infinity,off=Infinity,kind,on}=part,before=worn.get(name)??0,force=felt(part,blow,wreck),now=before+force
    if(force<(kind==='wheel'?wreck/2:1)||hold&&kind!=='glass'&&kind!=='lamp'||on&&(worn.get(on)??0)>=(parts[on].off??Infinity))continue
    worn.set(name,now)
    if(before<off&&now>=off)losses.push({name,off:true})
    else if(before<loose&&now>=loose)losses.push({name,off:false})
  }
  return losses
}
