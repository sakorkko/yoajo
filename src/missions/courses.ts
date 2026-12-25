import data from './courses.json' with {type:'json'}
import type {Key} from '../page/i18n.js'
import {rides,type GarageName,type RideName} from '../rides/rides.js'

// The courses of the time trials, as plain data: trials.ts runs them, and the online races and the leaderboards take them from here too.
// A gate lies on the road nearest to it, or, with a third number, stands right there and reaches that many metres to each side.
// The last gate is the finish, and `slug` keys the saved times and ghosts, so never change one.
export type Gate=[x:number,z:number,wide?:number]
export type Course={
  slug:keyof typeof data
  /** On the road, facing the first gate, or exactly there with an angle, clockwise from north. */
  start:[x:number,z:number,angle?:number],gates:Gate[]
  /** The way as it is driven, once round, for the maps and the tests. courses.json has it. */
  way:[x:number,z:number][]
  /** Metres from the first gate to the last, all laps together. */
  length:number
  /** The seconds that a good driver takes, shown until the player has a time. courses.test.ts drives for them. */
  par:number
  laps?:number,season?:'winter'
  /** Which rides suit it, every one if left out, and the one lent to whoever comes with another. */
  fit?:'car'|'sled',lends:GarageName
}
const way=(slug:Course['slug'])=>data[slug] as [number,number][]
const long=(line:[number,number][])=>line.slice(1).reduce((sum,[x,z],i)=>sum+Math.hypot(x-line[i][0],z-line[i][1]),0)
// A course that closes, whose way starts and ends at its first gate.
const course=(c:Omit<Course,'way'|'length'>):Course=>({...c,way:way(c.slug),length:Math.round(long(way(c.slug))*(c.laps??1))})
const LAPS=3,lap:Gate[]=[[690,-400,10],[533,-328,10],[740,-256,10],[997,-328,10],[940,-400,10]]

export const courses:Course[]=[
  // Closed clockwise, some 44% of it small streets and lanes, from Keskustie north of Välikuja past Sale, the school, Kurkiareena, the
  // roundabout, the churches, the town hall and the päiväkoti.
  course({
    slug:'kylan-kierros',start:[1170.7,-629.1],lends:'felicia',par:200,
    gates:[
      [1172.5,-645.2], // 0: Keskustie start/finish (between Liikekeskus and Osuuspankki)
      [1187.9,-741],   // 1: Kurjentie before Saareksentie
      [1194,-798],     // 2: Saareksentie north
      [1234.3,-824.8], // 3: Sale service road east
      [1281.9,-773.7], // 4: Kurjentie past Sale
      [1444.7,-734.2], // 5: Kurjentie before school rear
      [1445,-639],     // 6: School rear service straight south
      [1441.1,-504.3], // 7: Itäpuolentie past Viiantie
      [1346.2,-224.9], // 8: Itäpuolentie north of Jurvanoja
      [1254.3,41.8],   // 9: Itäpuolentie before Urheilukuja
      [1295,100.1],    // 10: Urheilukuja east
      [1358.3,177.9],  // 11: Kurkiareena east side south
      [1281.5,254.4],  // 12: Kurkiareena return bend
      [1059.8,358.8],  // 13: Siltatie approaching roundabout
      [954,212],       // 14: Keskustie north of roundabout
      [960,81.4],      // 15: Kirkkokuja west
      [900.2,53.5],    // 16: M.A. Castrenintie by churches
      [934.9,-8],      // 17: Kirkkotie behind churchyard
      [1062.3,-107.8], // 18: Keskustie north past Jurvantie
      [1145.7,-279.9], // 19: Keskustie before town hall
      [1094.5,-346],   // 20: Kunnantalonkuja behind town hall
      [1149.1,-416],   // 21: Keskustie before Päiväkodintie
      [1190.9,-432.7], // 22: Päiväkodintie east
      [1223.9,-470],   // 23: Keskustan pikkutie north
      [1192,-553.7],   // 24: Keskustan pikkutie west
      [1172.5,-645.2], // 25: Finish (same as start)
    ],
  }),
  // Over the ice track's jumps and the river, up the fields and through the woods by the railway, and home down the river.
  course({
    slug:'hankikierros',start:[1000,-400,-Math.PI/2],season:'winter',fit:'sled',lends:'skidoo',par:220,
    gates:[
      [940,-400,8],[690.3,-402.8,8],[570.3,-560,8],[504.2,-739.8,8],[379.9,-828.4,8],[240.9,-802,8],[181.8,-929.9,8],
      [289.1,-1040.6,8],[339.4,-1180,8],[330.4,-1330,8],[350.6,-1479.8,8],[439.8,-1599.9,8],[540,-1700.5,8],[640.1,-1789.9,8],
      [760,-1858.9,8],[888.9,-1789.5,8],[894.8,-1620.2,8],[828.9,-1450.7,8],[700.4,-1394,8],[619.2,-1289.8,8],[669.7,-1100,8],
      [689.5,-849.7,8],[609.9,-600,8],[545.3,-439.8,8],[534.3,-328.3,8],[605.6,-257.3,8],[740,-255.5,8],[880.2,-256.8,8],
      [994.1,-328.3,8],[940,-400,8],
    ],
  }),
  course({slug:'jaarata',start:[1000,-400,-Math.PI/2],season:'winter',laps:LAPS,lends:'w124',par:155,gates:[[940,-400,10],...Array.from({length:LAPS},()=>lap).flat()]}),
  // North on Itäpuolentie, over the dam and down Nelostie through Loue, and home over the big bridge.
  course({
    slug:'ossauskosken-lenkki',start:[1461.7,-563.9],fit:'car',lends:'w124',par:1140,
    gates:[
      [1468.2,-582.8],[2171.1,-1982.2],[3331.9,-2617.3],[4594.8,-3089.1],[6080.4,-3751.2],[7101.7,-3699.1],[8232.1,-4254.3],
      [9425.6,-5212],[10958.7,-5938.5],[12307.8,-5844.9],[13442,-5813.6],[14805,-5961.7],[16291.8,-6671.6],[16753.1,-7747.2],
      [15745.9,-8142.4],[14408.7,-8384.9],[13142.6,-8100.5],[12147.3,-8047.6],[10440.5,-7624.4],[9494.7,-7658.7],[8072.3,-6896.7],
      [6807.2,-6035.2],[5659,-5503.7],[4595.5,-5065.6],[2949.2,-4229.1],[2230.7,-3562],[1259.3,-2659],[254.7,-1707.7],
      [-513,-435.5],[374,123.7],[1200,204.6],[1468.2,-582.8],
    ],
  }),
]
/** Whether one may drive a course in a ride. */
export function suits({fit}:Course,name:RideName){
  const ride=rides[name]
  return !fit||(fit==='sled'?!!ride.sled:!!ride.smokes&&name!=='tractor')
}
export const nameOf=({slug}:Course):Key=>`course:${slug}`
