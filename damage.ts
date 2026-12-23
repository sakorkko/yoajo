// What a crash does to a car, free of models and the page: which of its parts give way to a hit, and how far. crash.ts
// shows it. A place is [right, up, back] in metres in the car's glb space, a direction likewise.

export type Place=readonly [x:number,y:number,z:number]
/** A hit in the car's own space: where, which way it pushes the car, the speed it took in m/s, and how high the thing it hit is. A `pole` is thin. */
export type Blow={at:Place,push:readonly [x:number,z:number],lost:number,tall:number,pole:boolean}
/** What holds a part on: turning about `axis` at its pivot in the model, between the two angles. `far` moves the hinge to the end away from the hit. */
export type Hinge={axis:'x'|'y'|'z',from:number,to:number,far?:true}
/**
 * A part by the name of its group in the model. It sits within `reach` of `at`. The speeds are what it stands in all: from `loose`
 * it hangs on its hinge, or shows cracks if it is glass, and from `off` it is gone. One that is on another part goes with it.
 * Light hits do not wear a wheel.
 */
export type Part={at:Place,reach:number,loose?:number,off?:number,hinge?:Hinge,mass?:number,kind?:'glass'|'lamp'|'wheel',on?:string}
/** A hit that takes this much, in m/s, wrecks the car: about 95 km/h into a tree. */
export const WRECK=27

const both=(name:string,[x,y,z]:Place,part:(side:1|-1,letter:string)=>Omit<Part,'at'>)=>Object.fromEntries(([[-1,'l'],[1,'r']] as const).map(([side,letter])=>[name+letter,{at:[side*x,y,z],...part(side,letter)}] as const))
const door=(side:1|-1):Omit<Part,'at'>=>({reach:.62,loose:8.5,off:19,mass:24,hinge:{axis:'y',from:side>0?.06:-1.15,to:side>0?1.15:-.06}})
/** Another car gets a record here once its model has such groups. */
export const damaged:Record<string,Record<string,Part>>={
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
}

/** How hard a hit is on a part, in m/s. It fades to nothing 2.4 m off, sooner on the far side of the car, but one that wrecks the car goes through all of it. */
const felt=({at,reach}:Part,{at:p,lost}:Blow)=>lost*Math.max(0,1-Math.max(0,Math.hypot(at[0]-p[0],at[1]-p[1],at[2]-p[2])-reach+ +(at[0]*p[0]<-.1))/(lost<WRECK?2.4:5+(lost-WRECK)*.4))
export type Loss={name:string,off:boolean}
/**
 * Adds a hit to what each part has stood, `worn`, and returns the parts that give way to it, those that others are on first.
 * Until the physics engine is there, `hold` keeps what needs it in place.
 */
export function suffer(worn:Map<string,number>,parts:Record<string,Part>,blow:Blow,hold=false){
  const losses:Loss[]=[]
  for(const [name,part] of Object.entries(parts)){
    const {loose=Infinity,off=Infinity,kind,on}=part,before=worn.get(name)??0,force=felt(part,blow),now=before+force
    if(force<(kind==='wheel'?14:1)||hold&&kind!=='glass'&&kind!=='lamp'||on&&(worn.get(on)??0)>=(parts[on].off??Infinity))continue
    worn.set(name,now)
    if(before<off&&now>=off)losses.push({name,off:true})
    else if(before<loose&&now>=loose)losses.push({name,off:false})
  }
  return losses
}
