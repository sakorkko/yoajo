import data from './town.json' with {type:'json'}

// OpenStreetMap ways as [kind, name, [x, z] points]. JSON imports widen these tuples to unions,
// so every module reads the town through this typed view.
export type Way=[kind:string,name:string,coords:[number,number][]]
export type Town=Omit<typeof data,'roads'|'buildings'>&{roads:Way[],buildings:Way[]}
export default data as Town
