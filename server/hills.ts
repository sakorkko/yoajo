// The hills of the hill climb, as plain data that the pages and the server share: how high up can one get? A climb starts within START metres
// of the foot and goes towards `top`, and counts no farther than `wide` metres to either side of the line between them. `low` is how high the bare
// ground is at the foot, as the game has it, and whoever comes `rise` metres above that is at the top. climb.test.ts holds both to the land and
// prints them. A new hill is a line here and its name, `hill:<slug>`, in i18n.ts. The slug keys the results, so never change one.
export const hills=[
  {slug:'pallas-seina',foot:[8456,17870],top:[8072.7,17965.6],low:27,rise:190,wide:60},
] as const satisfies readonly {slug:string,foot:readonly [x:number,z:number],top:readonly [x:number,z:number],low:number,rise:number,wide:number}[]
export type Hill=typeof hills[number]
export const START=14
/** How far on from the foot a place is, and how far to the side of the line to the top. */
export function along({foot:[x,z],top:[u,w]}:Hill,px:number,pz:number){
  const long=Math.hypot(u-x,w-z),s=(u-x)/long,c=(w-z)/long
  return {on:(px-x)*s+(pz-z)*c,aside:(pz-z)*s-(px-x)*c,long}
}
