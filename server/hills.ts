// The hills of the hill climb, as plain data that the pages and the server share: how high up can one get? A climb starts within START metres
// of the foot, facing `run` for the run-up, goes on to `top`, and counts no farther than `wide` metres to either side of the line between them. `low` is how high the bare
// ground is at the foot, as the game has it, and whoever comes `rise` metres above that is at the top. climb.test.ts holds both to the land and
// prints them. A new hill is a line here and its name, `hill:<slug>`, in i18n.ts. The slug keys the results, so never change one.
export const hills=[
  {slug:'stabben-easy',foot:[6446,21798],run:[6431,21800],top:[5006,21061],low:-108.5,rise:804,wide:170},
  {slug:'stabben-medium',foot:[5908,22157],run:[5891,22176],top:[4960,21104],low:-108.7,rise:806,wide:170},
  {slug:'stabben-hard',foot:[7240,20850],run:[7200,20856],top:[6732,19781],low:-158.5,rise:765,wide:200},
] as const satisfies readonly {slug:string,foot:readonly [x:number,z:number],run:readonly [x:number,z:number],top:readonly [x:number,z:number],low:number,rise:number,wide:number}[]
export type Hill=typeof hills[number]
export const START=14
/** How far on from the foot a place is, and how far to the side of the line to the top. */
export function along({foot:[x,z],top:[u,w]}:Hill,px:number,pz:number){
  const long=Math.hypot(u-x,w-z),s=(u-x)/long,c=(w-z)/long
  return {on:(px-x)*s+(pz-z)*c,aside:(pz-z)*s-(px-x)*c,long}
}
