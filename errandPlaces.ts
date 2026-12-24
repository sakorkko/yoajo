import type {Errand} from './errands.js'

// Where the seven errands start, which way they go and where they end, with their clocks and targets, which
// errandPlaces.test.ts drives to see that they can be won. A start lies on ploughed ground that no traffic drives on.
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
  // Tervolahovi's car park → the shelter by the health centre, the one at Liikekeskus and the kerb of Kurjentie by Sale.
  {
    id:'errand3',start:[817,803,.04],ride:'bus',lends:'bus',gives:'bus',seconds:195,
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
]
