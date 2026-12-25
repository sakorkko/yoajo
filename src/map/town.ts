import data from './town.json' with {type:'json'}

// OpenStreetMap ways as [kind, name, [x, z] points], with the surface where a road isn't asphalt; `ruts` are a forest track's two wheel tracks.
// JSON imports widen these tuples to unions, so every module reads the town through this typed view.
export type Way=[kind:string,name:string,coords:[number,number][],surface?:'gravel'|'chips'|'ruts']
// A building's id is its own for good: it stays when others come and go, and a new building takes the next unused one.
export type Building=[kind:string,name:string,coords:[number,number][],id:number]
export type Town=Omit<typeof data,'roads'|'buildings'>&{roads:Way[],buildings:Building[]}
export default data as Town
