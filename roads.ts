import town,{type Way} from './town.js'

// Every road's real cross-section, surveyed from Street View and the NLS orthophoto, in metres and
// daylight albedo. This is the one place widths live: the road mesh, the collision raster, the terrain
// grading, tree clearing and the traffic lanes all read a way's profile through `roads` or `profile(way)`.
export type Rgb=[r:number,g:number,b:number]
export type Profile={
  // Carriageway edge, and the width of the gravel shoulder (or worn edge) and the grass verge outside it.
  half:number,shoulder:number,verge:number,
  // The surface's material, and the tints of the surface and the shoulder, where 1 is the main street's asphalt.
  surface:'asphalt'|'gravel'|'chips',tint:Rgb,edge:Rgb,
  // How far the asphalt's edge wanders, metres either way.
  ragged:number,
  // Where two roads overlap, the higher rank lies on top; 9 is the ring, drawn as the roundabout instead.
  rank:number,
  // Painted centre dashes as [length, pitch], edge lines' offset per side of the way (0 for none) and the paint's strength.
  dashes?:[number,number],lines?:[left:number,right:number],paint:number,
  // Width of a raised path behind a .2 m kerb along the left of the way.
  walk?:number,
}
const make=(base:Profile,change:Partial<Profile>):Profile=>({...base,...change})

const gritted:Rgb=[1.6,1.42,1.25],worn:Rgb=[1.2,1.05,.75]
// A: kerbed main street. Its cross-section, kerbs and paths are built along the route in stage.ts and streets.ts.
export const keskustie:Profile={half:3.75,shoulder:0,verge:0,surface:'asphalt',tint:[1,1,1],edge:gritted,ragged:0,rank:6,dashes:[1,4.5],paint:1}
export const kurjentie=make(keskustie,{half:3.6})
// The section north of the centre, from the stream to the roundabout.
export const keskustieNorth=make(keskustie,{half:3.88,dashes:[3,9]})
// B: regional road, gravel shoulders and mown grass.
const regional:Profile={half:3.6,shoulder:.5,verge:2,surface:'asphalt',tint:[.9,.92,.95],edge:gritted,ragged:.03,rank:5,paint:.75}
// D: residential street: no kerb, shoulder or markings, only a worn edge the grass grows over.
const residential:Profile={half:2.4,shoulder:.2,verge:1.5,surface:'asphalt',tint:[1.35,1.3,1.17],edge:worn,ragged:.12,rank:4,paint:0}
const street=(width:number,change:Partial<Profile>={})=>make(residential,{half:width/2,...change})
// E: gravel lane.
const lane:Profile={half:1.9,shoulder:.25,verge:1.2,surface:'gravel',tint:[1.8,1.65,1.38],edge:worn,ragged:.15,rank:3,paint:0}
// F: pale, patched yard asphalt. Car parks wear it too.
export const yard:Profile={half:2.5,shoulder:.15,verge:1,surface:'asphalt',tint:[1.4,1.36,1.24],edge:worn,ragged:.06,rank:2,paint:0}
// G: asphalt path, and the fine-gravel footways through the parks.
const path:Profile={half:1.5,shoulder:.1,verge:.6,surface:'asphalt',tint:[.98,.95,.93],edge:worn,ragged:.05,rank:1,paint:0}
const footway=make(path,{half:1,surface:'gravel',tint:[1.4,1.28,1.05],ragged:.1,rank:0})

const named:Record<string,Profile>={
  Itäpuolentie:make(regional,{tint:[1.22,1.13,1.12],dashes:[3,9],lines:[3.35,3.35],paint:.45}),
  Lehmikummuntie:make(regional,{shoulder:.3,lines:[3.3,3.3]}),
  Keskustie:make(regional,{half:3.45,shoulder:.3,tint:[1.02,1.02,1],lines:[3.2,0],paint:.5}),
  Viiantie:make(regional,{half:3.5,shoulder:.2,tint:[1,1,1]}),
  Saareksentie:street(5,{tint:[1,1,1]}),Hannulantie:street(5,{tint:[1,1,1]}),Seitasaarentie:street(4),Hakkauksentie:street(4),
  Kolhikontie:street(4.2),Vuolukantie:street(5.2),Paloasemantie:street(5),Päiväkodintie:street(5.2,{shoulder:.4}),
  Jurvantie:street(4.8,{tint:[1,1,1]}),Lapinniementie:street(4.8,{tint:[1,1,1]}),Ahontie:street(4,{tint:[1,1,1]}),Seurantie:street(4.6,{tint:[.95,.95,.95]}),
  Museotie:street(5,{shoulder:.6,tint:[1.2,1.12,1.1]}),Hevosmiehentie:street(3,{shoulder:.25,tint:[.85,.84,.82]}),Romsintie:street(4.5),
  Välikuja:street(4.8,{shoulder:.35,edge:gritted,ragged:.02,tint:[.62,.62,.63]}),Löökintie:street(4.4,{tint:[1,1,1]}),
  Vaatturintie:street(3.8,{tint:[.85,.85,.86],ragged:.18}),Lukiontie:street(6,{tint:[1,1,1]}),Kympintie:street(4.5),
  Hakalantie:street(5.3,{tint:[.95,.95,.95]}),Kirkkokuja:street(4.5,{tint:[.95,.95,.95]}),'M.A. Castrenintie':street(4.5),
  Urheilukuja:street(4.2),Lossitie:street(3.5,{tint:[.95,.95,.94]}),
  Paakontie:make(lane,{half:2.25}),Romsinvaara:make(lane,{half:2.5,tint:[1.85,1.55,1.35]}),Asevelitie:lane,
}
// C: the causeway to the bridge, whose lanes run on over it, and Siltatie east of the roundabout.
export const causeway=make(regional,{half:3.2,shoulder:.3,verge:.8,tint:[1.05,1.05,1.03],lines:[3.05,0],walk:2.8})
const siltatie=make(regional,{half:3.7,shoulder:.3,dashes:[3,9]})
// The one-way legs between the splitters, and the ring, which lies under the roundabout's own mesh.
const leg=make(regional,{half:3.1,shoulder:.3,verge:1.2}),ring=make(leg,{shoulder:0,verge:0,rank:9})
const kinds:Record<string,Profile>={secondary:ring,tertiary:regional,residential,unclassified:yard,service:yard,cycleway:path,footway}
const legs=new Set(town.roads.filter(([kind,name,c])=>['Keskustie','Siltatie'].includes(name)&&c.every(([x,z])=>Math.hypot(x-929.6,z-314.1)<57)))

export function profile(way:Way):Profile{
  const [kind,name,coords,surface]=way
  if(legs.has(way))return leg
  if(name==='Siltatie')return coords[0][0]<900?causeway:siltatie
  if(kind==='cycleway')return name?make(path,{half:2.5}):path
  if(surface==='chips')return make(footway,{half:2,surface,tint:[1,1,1]})
  if(surface==='gravel'&&named[name]?.surface!=='gravel')return lane
  return named[name]??kinds[kind]
}
// Car parks: the K-Market's is fresh black asphalt, those by Urheilukuja and Viiantie are gravel.
export const lots=town.parking.map((coords,i)=>({coords,profile:i===4?make(yard,{tint:[.5,.5,.52]}):i===11||i===12?make(yard,{surface:'gravel',tint:lane.tint}):yard}))
export const roads=town.roads.map(way=>({kind:way[0],name:way[1],coords:way[2],profile:profile(way)}))
// How far from the centreline a vehicle `width` metres wide to each side drives on a carriageway of `half` width.
// A car keeps .85 m off the edge; a coach needs the whole lane.
export const laneOffset=(half:number,width:number)=>half-width-(width>1?.07:.85)
