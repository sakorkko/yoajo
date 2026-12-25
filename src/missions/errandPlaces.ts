import type {Errand} from './errands.js'
import type {Place} from './rope.js'

// Where the errands start, which way they go and where they end, with their clocks and targets, which
// errandPlaces.test.ts drives to see that they can be won. A start lies on ploughed ground that no traffic
// drives on, and well apart from the others, since all of them are open at once.
export const errands:Errand[]=[
  // Paakontie's mouth by the west end of the big bridge → the forecourt of the K-Market.
  {
    id:'errand1',start:[7,-17.5,-2.75],lends:'felicia',gives:'w124',seconds:160,
    stops:[[0,-.4],[942,268.2],[1149,-435.7],[1176,-461]],
  },
  // K-Market's yard → that of Tervolahovi, by Jurvantie, Seitasaarentie and Lapinniementie. A kerb costs eggs, so the arrow
  // leads out of the yard where it is low, past the islands of Keskustie and around the roundabout.
  {
    id:'errand2',start:[1176,-461,-1.7],ride:'trike',lends:'trike',gives:'trike',seconds:250,eggs:true,
    stops:[
      [1166,-447],[1164,-436.5],[1149,-435.7],[1145.9,-419.7],[1015.9,-33.4],[1008.8,-17.8],[1003.7,3],[1059.6,22.8],[1014.1,214.1],[958.1,194.4],
      [932.9,290.3],[929.6,298.1],[921.6,300.2],[913.6,314.1],[916,325],[917.2,343.8],[913.5,358.3],[877.9,767.9],[730,780],
    ],
  },
  // The near corner of Tervolahovi's car park → the shelter by the health centre, the one at Liikekeskus and the kerb of Kurjentie by Sale.
  {
    id:'errand3',start:[850,789,.93],ride:'bus',lends:'bus',gives:'bus',seconds:190,
    stops:[[877.9,767.9],[942,268.2],[1137.4,-229,true],[1161,-531,true],[1255,-774.6,true]],
  },
  // Kuusikontie's mouth, 420 m down Nelostie from the camera at Kuksa.
  {id:'errand4',start:[-1185,384.4,1.57],lends:'w124',gives:'coupe',photo:{easy:160,pro:105},stops:[[-1152.2,384.9],[-896,46]]},
  // The yard of Metsätalo by Keskustie, from which the traffic's loop runs on through the town and over the bridge.
  {id:'errand5',start:[1162,-668.8,1.65],lends:'w124',gives:'heli',tail:true,stops:[]},
  // Behind the town hall, where the ice track's poles come up the bank.
  {id:'errand6',start:[1092,-399,-1.57],lends:'w124',gives:'skidoo',season:'winter',seconds:90,points:4000,stops:[[925,-400]]},
  // Louen Sale's forecourt → the yard of the yellow house, down Nelostie, over the bridge and up Itäpuolentie.
  {
    id:'errand7',start:[8019,-6882,-2.3],lends:'coupe',gives:'Lager',seconds:790,
    stops:[[8018.2,-6852.8],[-699.5,-110.2],[942.1,287.7],[1137.6,385],[2330.4,-2140.6],[2057,-2131.5]],
  },
  // Sale's car park → the shelter at Kirkkokuja, round the roundabout to the one at Hakalantie, and the end of Päiväkodintie by Lapinniemi school.
  {
    id:'errand8',start:[1232,-822,1.66],ride:'bus',lends:'bus',gives:'Canary',soft:'bus',leaves:[95,180,225],
    stops:[[1256,-813],[1250,-797],[1240,-783],[971,118,true],[932,331],[1137.4,-229,true],[1159,-436],[1333,-380.5,true]],
  },
  // Where the trailer stands at the farm on Löylyvaarantie → the cowshed on Forssellintie, over the river.
  {
    id:'errand9',start:[-1018.2,-4494.05,-.15],ride:'tractor',lends:'tractor',gives:'Tractor',pulls:'hay',seconds:105,
    stops:[[-1015,-4510],[-920,-4497],[-962,-4303],[-1058,-4319],[-1094,-4319],[-1099,-4309],[-1091,-4292],[-1092,-4276,true]],
  },
  // The farmyard on Kaasilantie → past the car in the ditch by Itäpuolentie, and on with it to the mouth of Iltaruskontie.
  {
    id:'errand10',start:[1983,-1957,2.6],ride:'tractor',lends:'tractor',gives:'beacon',season:'winter',night:true,weather:'snow',pulls:'car',seconds:120,
    stops:[[1984,-1950],[1990,-1939],[2002,-1929],[2086,-1900],[2030.5,-1831.4],[1872,-1583,true]],
  },
  // A yard's mouth on Löylyvaarantie, south of Varejoki → the forecourt of the health centre.
  {
    id:'errand11',start:[-204,-2729.7,-1.04],lends:'w124',gives:'Roast',season:'winter',night:true,weather:'blizzard',soft:'coffee',seconds:340,
    stops:[[-215,-2736],[-290,-1100],[-699.5,-110.2],[942.1,287.7],[1131,-207],[1146,-193]],
  },
  // Tervolahovi's car park → the village hall on Seurantie.
  {
    id:'errand12',start:[817,803,.04],lends:'coupe',gives:'balloons',chase:2,seconds:140,
    stops:[[877.9,767.9],[942,268.2],[1137.4,-229],[1283,-770],[1290,-672]],
  },
]
/** Where the car of errand 10 lies: off Itäpuolentie, down the bank. */
export const ditch:Place=[1896.6,-1647.4,-2.1]
/** The schoolchildren who wait at errand 8's halts, at each round a place: how many. */
export const pupils:[x:number,z:number,many:number][]=[[968,121.5,4],[1141.5,-224,5]]
/** The guests who wait by the village hall in errand 12. */
export const guests:[x:number,z:number][]=[[1283,-664],[1285,-663],[1287,-662.5]]
