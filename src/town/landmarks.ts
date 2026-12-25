// Every building with a model of its own, one record each: models.ts loads them, buildings.ts draws them and
// surfaces.ts collides with them. Pure data without imports, so that models.ts can start its downloads early.

/** Positions are in metres in the model's Sculta frame: the origin is the first vertex of the footprint, +Y runs along its first edge and +Z is up. */
export type Landmark={
  /** The town.json footprints the model is placed by, by name. */
  at:string[],
  /** Footprints of other parts the model draws. They stay in the map only to collide with. */
  covers?:string[],
  /** How high the roof of each building is above the ground: one for those in `at`, then one for each of `covers`. */
  heights:number[],
  /** Footprints of roofs on posts that the model draws. One can go under them, so only their posts, in `solids`, collide. */
  roofs?:string[],
  /** One can walk in: the walls are among `solids`, and the footprints do not collide. */
  open?:boolean,
  lights?:{at:[x:number,y:number,z:number],color:number,intensity:number,distance:number,decay:number}[],
  /** Boxes to collide with outside the footprints, by centre, width along X, depth along Y and height above the ground. */
  solids?:[x:number,y:number,width:number,depth:number,height:number][],
}

// The boarded screens between the gardens of the Hakalantie terraces, by the `_garden` of their models.
const screens=(gardens:number[])=>gardens.map((y):[number,number,number,number,number]=>[10.35,y+3.65,1.2,.12,1.85])

// Keyed by model: models/<key>.sculta.
const records={
  'kuksa-torni':{at:['Kuksan torni'],heights:[11.3]},
  'louen-sale':{
    at:['Louen Sale'],heights:[4.2],
    lights:[{at:[26.5,13,3.4],color:0xffe9b0,intensity:40,distance:22,decay:1.8},{at:[29,29,3.2],color:0xfff0d0,intensity:22,distance:16,decay:1.8}],
    solids:[
      [27.2,10.5,.12,.12,8.7],[27.2,13,.12,.12,8.7],[27.2,15.5,.12,.12,8.7], // banner poles
      [27.2,29,1.3,7,3],[35,42.5,1.2,2.6,2.2],[8,39,1.2,5.8,1.34],[27.7,52,1.9,.4,6], // pumps, bins and price tower
    ],
  },
  'louen-teboil':{
    at:['Louen Teboil'],heights:[4.9],
    open:true,
    lights:[{at:[4.05,5.35,3.9],color:0xf2f6ff,intensity:45,distance:20,decay:1.8}],
    solids:[[4.05,5.35,1.3,8.6,5],[26,9.5,1.8,.4,6.9]], // pump island and price tower
  },
  kmarket:{
    at:['K-Market Tervola'],heights:[6.5],
    solids:[
      [-2.1,-14,.8,.8,2.5], // access sign
      [-2.58,4.35,.1,.1,9.7],[-2.58,.63,.1,.1,9.8],[-2.58,-3.09,.1,.1,9.8], // banner poles
    ],
  },
  sale:{
    at:['Sale'],heights:[6],
    solids:[
      [59,1,1,1,4.7], // pylon
      [61,-12,.1,.1,10],[61,-9,.1,.1,10],[61,-6,.1,.1,10.1], // banner poles
      [-2.5,-8.5,6,5,2.66], // shed
    ],
  },
  bank:{
    at:['Tervolan Osuuspankki'],heights:[8.8],
    solids:[
      [54.6,5.5,.3,1,3.8], // pylon
    ],
  },
  pharmacy:{
    at:['Tervolan Apteekki'],heights:[11.2],
    solids:[
      [8.3,-3.2,8.7,.12,1.28], // terrace fence
      [4.6,-3.6,.16,.16,4],[10.4,-3.6,.16,.16,4.1], // lamp posts
    ],
  },
  townhall:{
    at:['Tervolan kunnantalo'],heights:[10.8],
    solids:[
      [17.8,32,.14,.14,12.1],[21.4,32,.14,.14,12.1],[25,32,.14,.14,12.2], // flagpoles
      [20,37,2.2,1.6,4], // statue
      [33.4,35.2,.08,1.56,1.89], // name board
      [33.9,31.8,1.5,1.2,.95], // boulder
    ],
  },
  liikekeskus:{
    at:['Liikekeskus'],heights:[8.4],
    solids:[
      [-12,-3.5,1,.6,9.2], // pylon
      [27.62,6.65,1.5,.36,6], // salon sign
      [17,-5,4.2,1.6,2.52], // bus shelter
      [20,-11.9,.08,.08,3.2], // bus stop sign
      [32.5,25,.12,.12,2.74],[34.5,16.2,.12,.12,2.57],[44.2,14.8,.12,.12,3.1], // courtyard lamps
      [38.8,26.4,.64,.64,1.4], // litter bin
    ],
  },
  tervolansahko:{
    at:['Tervolan Sähkö'],heights:[5.6],
    solids:[
      [-.75,5.4,1.5,3.2,1.9], // bin shed
    ],
  },
  pikkupeikko:{
    at:['Pikku-Peikon Pesä'],heights:[6.2],
    solids:[
      // The play yard's picket fence.
      [4,28.35,.14,11.3,.88],[14,34,20,.14,1.19],[24,21.5,.14,25,1.68],[22.2,9,3.6,.14,1.6],
      [21,30.5,2,1.6,2.55], // playhouse
      [14,26,.1,2,2.4],[17,26,.1,2,2.49], // swing posts
      [7.4,-2.2,.6,.4,1.21], // A-board
      [14.8,-4.5,1.3,1.1,1.11], // boulder
    ],
  },
  healthcentre:{at:['Tervolan terveyskeskus'],heights:[8.3]},
  toimintakeskus:{
    at:['Toimintakeskus'],heights:[6.1],
    solids:[
      [-2.9,9.3,1.5,1.4,35.5], // telecom mast
      [-3.4,12.2,2.4,1.2,2.3], // its cabinet
      [38.7,-9.7,.12,.12,11], // flagpole
      [33.1,-8.4,.1,1.8,2], // sign
    ],
  },
  metsatalo:{at:['Metsätalo'],heights:[4.7]},
  seurantalo:{at:['Seurantalo Museotie'],heights:[8.7],solids:[[1.6,10.5,1.8,2.4,.65]]},
  'seurantalo-seurantie':{at:['Seurantalo'],heights:[8.5],solids:[[-1.3,6.1,2.7,11.1,3.8],[9.6,19.6,1.8,1.9,3.7]]},
  kirppis:{at:['Seurakunnan Kirppis'],heights:[9.4]},
  jokikullero:{
    at:['Jokikullero'],heights:[7.7],
    solids:[
      [-3.6,21.3,2,2,1.36],[-1.6,20.6,1.3,1.1,1.11], // waste containers
    ],
  },
  school:{
    at:['Lapinniemen koulu'],heights:[10.7,6.5,6.4,15.7],
    covers:['Lapinniemen koulu, länsisiipi','Lapinniemen koulu, eteläsiipi','Lapinniemen koulu, lämpökeskus'],
    roofs:['Lapinniemen koulu, katos'],
    solids:[
      // Car-park lamps.
      [-12.34,-24.33,.1,.1,4.3],[13.66,-24.69,.1,.1,3.9],[33.65,-24.97,.1,.1,3.5],[51.65,-25.22,.1,.1,3.3],
      // The north canopy's posts.
      [67.4,6.86,.2,.2,3.3],[67.46,11.06,.2,.2,3.3],[67.52,15.26,.2,.2,3.3],[67.58,19.46,.2,.2,3.3],[67.64,23.66,.2,.2,3.3],
      [68.14,-4.55,1.4,.14,2], // site map
      // The posts of the walkway round the courtyard.
      [-6.05,10.59,.18,.18,3.3],[-3.05,10.54,.18,.18,3.3],[-0.25,10.50,.18,.18,3.3],
      [-4.48,16.06,.18,.18,3.3],[-4.41,21.06,.18,.18,3.3],[-4.34,26.06,.18,.18,3.3],[-4.27,31.06,.18,.18,3.3],[-4.20,36.06,.18,.18,3.3],[-4.13,41.06,.18,.18,3.3],[-4.06,46.06,.18,.18,3.3],[-3.99,51.06,.18,.18,3.3],[-3.92,56.06,.18,.18,3.3],
      [1.38,27.08,.18,.18,3.3],[6.38,27.01,.18,.18,3.3],[11.38,26.94,.18,.18,3.3],[16.38,26.87,.18,.18,3.3],[21.38,26.80,.18,.18,3.3],[26.38,26.73,.18,.18,3.3],[31.38,26.66,.18,.18,3.3],
      [35.63,30.51,.18,.18,3.3],[35.70,35.51,.18,.18,3.3],[35.77,40.50,.18,.18,3.3],[35.84,45.50,.18,.18,3.3],[35.91,50.50,.18,.18,3.3],[35.98,55.50,.18,.18,3.3],[36.05,60.50,.18,.18,3.3],
      [-4.08,66.16,.18,.18,3.3],[0.92,66.09,.18,.18,3.3],[5.92,66.02,.18,.18,3.3],[10.92,65.95,.18,.18,3.3],[15.92,65.88,.18,.18,3.3],[20.92,65.81,.18,.18,3.3],[25.92,65.74,.18,.18,3.3],[30.92,65.67,.18,.18,3.3],
    ],
  },
  lukio:{at:['Tervolan lukio'],heights:[8.5]},
  // The hose tower stands outside the station's mapped footprint.
  paloasema:{at:['Tervolan paloasema'],covers:['Tervolan paloasema, letkutorni'],heights:[7.8,16]},
  kurkiareena:{
    at:['Kurkiareena'],heights:[9.3,6.2],
    covers:['Kurkiareena, huoltorakennus'],
    solids:[[10.2,-1.62,.1,.1,3.2],[14.6,-1.62,.1,.1,3.3]], // canopy posts
  },
  seo:{
    at:['SEO Tervola'],heights:[5.1,5.5,5.5,5.5],
    covers:['SEO Tervola, mittarikenttä pohjoinen','SEO Tervola, mittarikenttä eteläinen','SEO Tervola, hintatolppa'],
    lights:[
      {at:[28,-1.6,4.25],color:0xf2f7ff,intensity:125,distance:34,decay:1.6},
      {at:[37.2,-1.6,4.25],color:0xf2f7ff,intensity:125,distance:34,decay:1.6},
    ],
    solids:[
      [22.22,2.57,.15,.15,3],[22.22,9.92,.15,.15,2.88], // porch posts
      [26,-15.75,13,.7,1.1], // pipe railing, vent pipes and water box
    ],
  },
  kuksa:{
    at:['Neste Tervakuksa'],heights:[5.4,2.3],
    covers:['Neste Tervakuksa, varasto'],
    roofs:['Neste Tervakuksa, mittarikatos'],
    lights:[
      {at:[-11.65,5.1,3.7],color:0xf4ffc4,intensity:105,distance:36,decay:1.6}, // pump canopy
      {at:[-4,22,2.9],color:0xffb45e,intensity:42,distance:24,decay:1.6}, // patio and entrance
    ],
    solids:[
      [-2.7,29.1,5.5,6.8,4.1], // patio
      [-.6,17.3,1.8,3.6,.6],[-.9,21.7,1.4,5.4,.65], // entrance steps and ramp
      [8.8,-.4,3.4,1.8,5.2],[15,2.9,5,1.8,1.1], // porch and garage dock
      [-15,1.65,1.3,4.1,6.1],[-15,8.45,1.3,5.3,6.1],[-8.05,.8,1.3,2.4,6],[-8.05,10.3,1.3,1.6,5.7], // pump islands and canopy pillars
      [-35.5,-28,3.9,1.1,8.1], // pylon
      [-36.1,-17,.16,1.7,2.08],[-22.33,-32.7,.16,1.5,1.17], // price board and yard sign
      [-32.4,45,5.2,.3,2.86], // motel sign
      [-28,42.2,.3,.3,12.5], // floodlight mast
      [-26.4,34.5,1.2,1.2,2.13],[-26.8,28.95,.6,1.5,1.24], // car charger and its posts
      [-30.45,7.5,.7,8,2.1], // tank vents, air and water
      [20.3,6.5,2.8,4,2.15], // waste skips
      [24.8,37.8,1.2,1.6,1.77],[26.5,30.3,1.8,1.4,1.53],[30,54,4,3.2,2.39], // cabinets and rear shed
    ],
  },
  'kuksa-motelli':{
    at:['Motelli Tervakuksa'],heights:[4.8],
    solids:[[-.9,14.6,2.2,5.4,3.5]], // porch
  },
  lampolaitos:{
    at:['Viiantien lämpölaitos'],heights:[13.8],
    solids:[
      [-1.45,5.75,.1,11.3,5.4], // front trellis
      [2.9,24.5,1.5,.14,5.1], // conveyor trestle
      [.65,24.1,1.1,1.2,1.57], // foot of the conveyor stairs
    ],
  },
  'vanha-kauppa':{
    at:['Vanha kauppa, Saareksentie'],heights:[7.4],
    lights:[{at:[10.35,5.65,2.45],color:0xffa84c,intensity:7.5,distance:11,decay:1.7}],
    solids:[[10.7,5.75,2,2.95,1.8]], // the porch steps and the people on them
  },
  'paivakoti-shed':{
    at:['Lapinniemen päiväkoti, jätekatos'],heights:[2.5],
    solids:[
      [22.93,-7.44,1.9,1.9,3],[22.93,-9.2,.65,1.9,2.48],[26.33,-8.04,.12,.12,2.03],[26.33,-6.84,.12,.12,2], // climbing frame and slide
    ],
  },
  'bus-shelter':{at:['Bussipysäkki Kirkkokuja','Bussipysäkki Hakalantie'],heights:[2.6]},
  'navetta-paloasemantie':{at:['Navetta Paloasemantie'],heights:[5.7]},
  'paivakodintie-annex':{at:['Päiväkodintie, lisärakennus'],heights:[3.5]},
  grillikota:{at:['Grillikota Kolhikontie'],heights:[3.5]},
  kasvihuone:{at:['Kasvihuone Vuolukantie'],heights:[2.6]},
  punamokki:{at:['Punamökki Asevelitie'],covers:['Punamökki Asevelitie, vaja'],heights:[5.9,4.2]},
  valkotalo:{at:['Valkoinen talo Hakalantie'],heights:[8.4]},
  // Both brown row houses are one model, placed by the north one's footprint; so are the two yellow terraces by Lukiontie.
  rivitalot:{at:['Rivitalo Keskustie, pohjoinen'],covers:['Rivitalo Keskustie, eteläinen'],heights:[4.9,4.6]},
  'rivitalot-lukiontie':{at:['Rivitalo Lukiontie, pohjoinen'],covers:['Rivitalo Lukiontie, eteläinen'],heights:[5.9,3.9]},
  'rivitalo-etela':{
    at:['Punainen rivitalo, eteläinen'],heights:[4.4],
    solids:[
      [-1.18,18.2,.1,3.25,.81],[.62,-7.78,.1,2.95,.88],[.62,-12.63,.1,2.05,.94], // garden fences
    ],
  },
  'rivitalo-keski':{at:['Punainen rivitalo, keskimmäinen'],heights:[6.1]},
  'rivitalo-piha':{
    at:['Punainen rivitalo, pihapiiri'],heights:[5.8,4.8,3.7,3],
    covers:['Punainen rivitalo, varastorivi','Punainen rivitalo, varasto','Punainen rivitalo, grillikatos'],
    solids:[
      [-5.05,2.5,4.1,.12,3.5], // pergola
      [-1.9,8.4,.08,.08,3.2],[-5,7.4,.08,.08,2.88], // lamp posts
    ],
  },
  // Hakalantie's long terrace is two models end to end; the shorter one behind it repeats the eastern half.
  'rivitalo-hakalantie-lansi':{at:['Rivitalo Hakalantie, länsiosa'],heights:[3.7],solids:screens([4,10.2,16.4,22.6])},
  'rivitalo-hakalantie':{at:['Rivitalo Hakalantie, itäosa','Rivitalo Hakalantie, takatalo'],heights:[3.7],solids:screens([3.9,10.05,16.2,22.35,28.5,36.6,42.7,48.6])},
  'rivitalo-ahontie-keltainen':{at:['Rivitalo Ahontie, keltainen'],heights:[6]},
  'rivitalo-ahontie-tiili':{at:['Rivitalo Ahontie, punatiili'],heights:[4.7]},
  'rivitalo-ahontie-valkoinen':{at:['Rivitalo Ahontie, valkoinen'],heights:[3.6]},
  'rivitalo-kolhikontie':{at:['Rivitalo Kolhikontie, etelätalo','Rivitalo Kolhikontie, pohjoistalo'],heights:[5.7]},
  // The two houses of Päiväkodintie 6 share one model, placed by the south one.
  paivakodintie6:{at:['Rivitalo Päiväkodintie 6, eteläinen'],covers:['Rivitalo Päiväkodintie 6, pohjoinen'],heights:[5.3,5.6],solids:[[-10.23,22.37,2.15,1.03,1.22]]}, // postboxes
  paivakodintie4a:{
    at:['Rivitalo Päiväkodintie 4 A'],heights:[5.8],
    solids:[
      [20.56,65.67,9.76,.12,1.92], // slatted fence
      [6.92,68.7,5.24,.4,1.39],[18.05,-1.73,5.7,1.4,1.54], // postboxes
    ],
  },
  // The village school on Tuunivaarantie, with everything on its yard and ball field.
  'kaisajoen-koulu':{
    at:['Kaisajoen koulu, itätalo'],heights:[7.6],
    lights:[
      {at:[-1.7,23.5,2],color:0xffd6a0,intensity:34,distance:18,decay:1.6}, // entrance canopy
      {at:[-9,12.6,5.3],color:0xffb45e,intensity:110,distance:32,decay:1.6}, // lamp post by the flagpole
      {at:[-4.7,43.1,4.2],color:0xffb45e,intensity:110,distance:32,decay:1.6}, // lamp post by the bike rack
    ],
    solids:[
      [-3.24,20.01,.14,.14,3],[-3.24,26.81,.14,.14,3.3],[-.85,6.6,1.7,1.8,2.9],[6.65,38.65,4.5,1.5,3], // canopy posts and porches
      [-3.63,43.1,.14,.14,5.6],[-25.5,41.2,.14,.14,5.5],[-7.9,12.6,.14,.14,5.5],[-35.3,-10.2,.14,.14,5.7],[-24.2,-19.4,.14,.14,5.5],[-1.4,-15.7,.14,.14,5.5],[-8.3,66.9,.14,.14,5.5],[16.9,58.8,.14,.14,5.5], // lamp posts
      [-6.3,15.8,.24,.16,9.1],[-8.4,18.9,2.2,1.2,.68],[-6.3,38.2,2.5,1.3,.75],[-6.5,26.95,5.9,.12,.23], // flagpole, boulder, bike rack and the paving's kerb
      [-7.3,55,1.8,1.8,3.4],[-9.4,55,2.4,.6,.7],[-3.8,55,.2,1.9,2.49], // climbing frame and slide
      [-17.3,57.4,.12,2,2.34],[-13.7,57.4,.12,2,2.36],[-15.9,46.4,6.9,.32,.67],[12.8,46.3,1.2,.4,1.16], // swings, stumps and spring toy
      [-12.6,73.7,2.6,1.8,3.5],[-29,50.2,2.6,1.8,3.5], // zip line trestles
      [48.1,101.1,5.1,1.6,2.1],[40.3,76.2,5.1,1.6,2.12], // goals
    ],
  },
  'kaisajoen-vanha-koulu':{
    at:['Kaisajoen koulu'],heights:[7.5],
    solids:[
      [-1.8,10.2,3.7,3.6,3.6],[-4.6,10.2,2,2.2,.55],[-6.2,20.7,2,2.2,.6],[9.2,22.1,1.7,1.8,.6], // porch and stairs
      [11.7,-2.3,5.8,4.2,1.3], // root cellar
    ],
  },
  'tuunivaarantie-38':{
    at:['Tuunivaarantie, talo 3'],heights:[6.2,1.8],
    covers:['Tuunivaarantie, talo 3, sauna'],
    lights:[{at:[10.6,4.5,2],color:0xffc27a,intensity:16,distance:14,decay:1.6}], // veranda
    solids:[
      [9.35,8.3,4.7,1.5,4.3],[12.4,4.5,1.3,2.6,.6],[3.9,12.8,2.2,1,.6], // end of the veranda, and steps
      [7.85,9.5,1.1,.7,1.6],[-.35,8.2,.1,.1,8.8], // heat pump and antenna mast
    ],
  },
  'tuunivaarantie-punainen':{
    at:['Tuunivaarantie, talo 4'],heights:[7,2.7],
    covers:['Tuunivaarantie, talo 4, autotalli'],
    lights:[{at:[-.7,4.35,2.3],color:0xffc27a,intensity:12,distance:12,decay:1.6}], // porch
    solids:[[-1,5.3,1.9,3.3,3.6],[-2.6,5.3,1.3,1.5,.4]], // porch and steps
  },
  paivakodintie4b:{at:['Rivitalo Päiväkodintie 4 B'],heights:[9.1]},
  'paivakodintie-east':{at:['Rivitalo Päiväkodintie, itäpää'],heights:[5.1]},
  'riihela-talo':{
    at:['Riiheläntie, keltainen talo'],heights:[6.6],
    lights:[{at:[9.5,3.55,2.45],color:0xffcf96,intensity:12,distance:13,decay:1.6}], // over the hot tub
    solids:[[11.1,5.7,1.35,1.6,.55]], // porch steps
  },
  // The farm on Kaasilantie; what stands loose there is in farm.ts.
  'kaasila-navetta':{
    at:['Kaasilantie, navetta'],heights:[10.6],
    solids:[
      [42.9,3.6,6.4,6.4,11.9], // tower silo
      [14,4.7,2.3,2.3,7.1],[17.9,4.7,2.3,2.3,8.6], // feed silos
      [18.6,31.3,13.8,.3,1.97],[17.1,44,7.6,7.6,2], // dung yard's wall and slurry tank
    ],
  },
  'kaasila-talo':{at:['Kaasilantie, talo'],heights:[7.3],solids:[[-2.3,-3,1.9,1.75,.5]]}, // steps
  'kaasila-konehalli':{
    at:['Kaasilantie, konehalli'],heights:[6.5],
    solids:[
      [15.4,20.4,2.4,1.1,1.87], // diesel tank
      [12.6,21.3,.24,.24,6.9], // lamp pole
    ],
  },
  'kaasila-aitta':{at:['Kaasilantie, aitta'],heights:[4.1]},
  'kaasila-lato':{
    at:['Kaasilantie, lato'],heights:[4],open:true,
    lights:[{at:[3.6,2.5,1.7],color:0xffb35c,intensity:9,distance:9,decay:1.5}], // the lantern
    solids:[
      [3.15,.6,5.2,.2,2.87],[3.15,5.45,5.2,.2,2.65],[5.65,3.02,.2,5,4.1], // long walls and the east gable
      [.65,1.4,.2,1.6,3.5],[.65,4.65,.2,1.7,3.4], // west gable, clear of the doorway for a walker's shoulders
      [4.2,4.75,2.6,1.2,1.2], // hay
    ],
  },
  // The two farms by Varejoki; what stands loose there is in farm.ts.
  'varejoki-talo':{
    at:['Löylyvaarantie, talo'],heights:[6.4],
    solids:[[4.5,13.2,9,10.5,.75],[-13.2,5.2,2.1,2.2,.5],[-13.2,17.7,2.1,2.2,.7]], // terrace and steps
  },
  'varejoki-navetta':{
    at:['Löylyvaarantie, navetta'],heights:[6.2],
    solids:[
      [46.1,29.9,12.4,7,.95],[46.1,29.9,7,12.4,.95], // slurry pit
      [8.7,36.9,5.4,5.4,4], // crib
    ],
  },
  'varejoki-konehalli':{at:['Löylyvaarantie, konehalli'],heights:[5.9]},
  'varejoki-aitta':{at:['Löylyvaarantie, aitta'],heights:[4.2],solids:[[9.9,-7.6,4.8,4.8,4.3]]}, // grill hut
  'forssellintie-navetta':{
    at:['Forssellintie, navetta'],heights:[5.6],
    solids:[
      [27.8,57,12.6,7,5.2],[27.8,57,7,12.6,5.2],[45,77.3,17,9.6,5.3],[45,77.3,9.6,17,5.3], // slurry tanks
      [38,-4.4,3,1.6,3.5],[41.5,-1.6,3,2,3.3],[44.9,5,1.6,7,2.72],[46.9,12,1.6,6,2.16],[48.2,21.7,.8,15,2.02], // the dung yards' walls
      [40.8,37,1.2,8,3.5],[42,42,1.4,5,3.9],[38.3,46.6,8,1.5,4.2],
    ],
  },
  // One can drive in under the roof on its west side.
  'forssellintie-konehalli':{
    at:['Forssellintie, konehalli'],heights:[6.9],open:true,
    solids:[
      [12.45,13.6,24.9,13.4,6.3],[17,22.3,2.7,2.7,8.8],[21,22.3,2.4,2.4,5.4], // the hall and its silos
      [.39,.59,.18,.18,3.5],[5.25,.59,.18,.18,3.3],[10.11,.59,.18,.18,3.1],[14.97,.59,.18,.18,2.89],[19.83,.59,.18,.18,2.74],[24.69,.59,.18,.18,2.66], // posts
    ],
  },
  tervolahovi:{
    at:['Tervolahovi'],heights:[5.1],
    lights:[{at:[8,-5.4,2.8],color:0xffc27a,intensity:26,distance:16,decay:1.6}], // entrance
    solids:[[6.7,-5.2,1.3,.9,2.8]], // fin
  },
  'tervolahovi-ranta':{
    at:['Tervolahovi, rantarakennus'],heights:[6.1,5.3],
    covers:['Tervolahovi, iso kota'],
    lights:[
      {at:[-2.4,9.1,2.4],color:0xd9c4ff,intensity:42,distance:20,decay:1.6}, // entrance portal
      {at:[-13,14,3.6],color:0xffd9a0,intensity:60,distance:28,decay:1.6}, // courtyard globes
      {at:[22.2,21,-.1],color:0xff9a4a,intensity:34,distance:17,decay:1.6}, // torches at the grill huts
      {at:[30.6,25,-.3],color:0xa050ff,intensity:60,distance:22,decay:1.6}, // LED strips on the deck
    ],
    solids:[
      [-.4,7.1,.8,1.4,4.9],[-.4,11.1,.8,1.4,4.9], // portal
      [-3.8,5.6,1.2,1.2,.72],[-4.4,12.8,1.2,1.2,.72],[-12.6,5.2,1.2,1.2,.72],[-12.8,12.4,1.2,1.2,.77],[-7.6,3.6,1.2,1.2,.72], // tubs
      [-22.2,11.6,3.4,3.4,1.52], // fountain
      [-9.5,20.5,.12,.12,4.2],[-13,-1,.12,.12,4.1],[-28,-2,.12,.12,4],[-28,26,.12,.12,4.3], // globe lamps
      [16.3,5.1,8.4,13.8,1.7],[15.8,29.1,7.2,2.1,2.1],[28.1,25,12.3,23.1,2.2],[35.8,20.1,3.4,2.4,1.75], // terrace, footbridge, hot tub deck and its stairs
      [19,17.1,3.9,3.9,4.7],[18.8,25.1,3.9,3.9,4.9],[19,20.9,1.6,2.4,1.9], // grill huts and driftwood
      [42,20.1,9,1.8,.77],[47.8,20.1,3,4.8,.81],[38.8,-15.4,8.5,2.4,.68], // jetties
    ],
  },
  'tervolahovi-varasto':{at:['Tervolahovi, varasto'],heights:[4.7]},
  // Lapinniemi's village school of 1875, a timber house beside Tervolahovi.
  kivikoulu:{
    at:['Vanha koulu, Keskustie'],heights:[7.8],
    lights:[{at:[-4.2,9.3,3.6],color:0xffd09a,intensity:14,distance:16,decay:1.6}], // porch
    solids:[
      [-1.1,9.3,2.2,4.2,4.2],[-3.4,9.3,2.4,2.6,.75], // porch and steps
      [11.1,8.75,2.6,2.7,2.8],[11,6.6,1,1.4,.6],[24.65,9.3,5.1,1.6,5.5], // back entrance, its steps and the short east wing
      [-3,-6.5,.12,.12,9.5], // flagpole
    ],
  },
  'hovi-etelahalli':{
    at:['Keskustie, eteläinen halli'],heights:[5.1],
    lights:[
      {at:[-2,-3,3.2],color:0xffd9a0,intensity:60,distance:26,decay:1.6}, // globe lamp
      {at:[-1.4,9.5,2.6],color:0xffe0b0,intensity:9,distance:12,decay:1.6}, // entrance
    ],
    solids:[
      [7.25,29.15,2.7,3.5,2.6],[-2,-3,.12,.12,3.9],[-2.2,15.7,.9,3.1,1.11], // fuel shed, globe lamp and bike rack
    ],
  },
  // Seitasaarentie 1: the brick house with its veranda, and the garage, whose model has all that stands in the yard. The rest is in seitasaari.ts.
  'seitasaarentie-talo':{
    at:['Seitasaarentie 1'],heights:[4.4],
    lights:[{at:[10.6,5.6,2.1],color:0xffb45a,intensity:9,distance:9,decay:1.6},{at:[10.6,10.9,1.7],color:0xff9040,intensity:2.5,distance:6,decay:1.6}], // veranda, and the star in the window
    solids:[[10.9,6.3,2.6,6.4,2.6]], // veranda
  },
  'seitasaarentie-piha':{
    at:['Seitasaarentie 1, autotalli'],heights:[3.4],
    lights:[{at:[1.8,6.2,2.1],color:0xfff0d0,intensity:7,distance:9,decay:1.7}], // behind the garage
    solids:[
      [9.4,-1,2.8,3.7,2.5],[4.6,6.2,3,.7,2.1], // shed, and the shelves behind the garage
      [6.8,-19,3.9,3.9,3.5],[1.3,-21.7,2.1,1.9,2.2], // grill hut and small shed
      [-11.3,6.3,1.4,1.4,.9],[-11.05,6.65,.16,.16,2],[-12.9,5.2,.6,.75,1.1],[-6.5,7.3,1.1,1.1,1.8], // well with its post, bin and windmill
      [-.35,5.35,.5,.5,.6],[10.9,-6.6,.12,4.2,1.8], // crate and pole fence
      [-15.6,-5.1,.4,.4,1.3],[-15.6,-8.3,.4,2.3,1.3], // mailboxes
      [8.2,-4.6,.1,.1,1.1],[8.6,-10.5,.1,.1,1.4],[-14.9,-3.7,.1,.1,1.3], // lanterns and bird table
    ],
  },
  // The yard and the beach at the end of Kuurnantie; what stands loose there is in kuurna.ts.
  'kuurna-talo':{
    at:['Kuurnantie, talo'],heights:[5.9],
    lights:[{at:[-1.5,9.6,2.4],color:0xffc27a,intensity:16,distance:14,decay:1.6}], // porch
    solids:[[-.45,8.5,1.9,2.4,3.3],[-1.7,8.5,.7,1.4,.5],[9.5,4.1,3,2.9,.6]], // porch, its steps and the terrace
  },
  'kuurna-piharakennus':{
    at:['Kuurnantie, piharakennus'],heights:[4.6],
    lights:[{at:[4.1,8,2.2],color:0xffc27a,intensity:12,distance:12,decay:1.6}], // sauna door
    solids:[
      [2.1,-.7,4.8,1.4,2.3],[4.9,7.1,1.2,.8,.3], // firewood under the eave, and the step
      [20.1,10.4,2.7,2.6,2.68],[14.5,13.3,2,1.8,1.95],[5.2,-8.8,2.4,3.6,1.8], // hut, swing and the covered pile
    ],
  },
  'kuurna-autotalli':{
    at:['Kuurnantie, autotalli'],heights:[4.6],
    lights:[{at:[-1.2,3.65,2.6],color:0xffc27a,intensity:16,distance:14,decay:1.6}],
    solids:[[-.6,-.7,.65,.7,1.12]], // bin
  },
  'kuurna-aitta':{at:['Kuurnantie, aitta'],heights:[3.8]},
  'kuurna-puuvaja':{at:['Kuurnantie, puuvaja'],heights:[2.8],solids:[[3.2,5.4,.6,.6,.45]]}, // chopping block
  'kuurna-ranta':{at:['Kuurnantie, rantakoppi'],heights:[3]},
  // The dam at Ossauskoski. crossings.ts draws the decks its road runs on, their railings and the station's forecourt.
  ossauskoski:{
    at:['Ossauskosken voimalaitos'],heights:[15.7],
    lights:[
      {at:[-7.8,20,9.2],color:0xffd9a0,intensity:70,distance:26,decay:1.6},{at:[-7.8,60,9.2],color:0xffd9a0,intensity:70,distance:26,decay:1.6}, // over the road
      {at:[-1.6,-1,9.5],color:0xffd9a0,intensity:45,distance:20,decay:1.6}, // forecourt
    ],
    solids:[[14,85.8,40,5,3.1],[45.9,-1,12.2,1.2,4.3]], // log flume and tailrace wall
  },
  'ossauskoski-tulvapato':{
    at:['Ossauskosken säännöstelypato'],heights:[3.5],
    lights:[
      {at:[1.6,26.9,3.6],color:0xffd9a0,intensity:45,distance:24,decay:1.6},{at:[1.6,67.5,3.6],color:0xffd9a0,intensity:45,distance:24,decay:1.6},{at:[1.6,87.5,3.6],color:0xffd9a0,intensity:45,distance:24,decay:1.6},
    ],
    solids:[[10.8,5.7,4,3.6,7.2],[30,5.8,36,3.2,11.5],[24,108.7,48.6,3.2,14.4]], // tank and the walls beside the gates
  },
  'ossauskoski-kytkinkentta':{
    at:['Ossauskosken kytkinkenttä'],heights:[4],
    solids:[
      [18.5,-41,.3,76.4,2.35],[20.3,37,.3,77.6,2.26],[62,75,81,.4,2.22],[101,34,.3,80,2.3],[99.3,-43,.3,76,2.17],[58,-80,81,.4,2.62], // fence
      [30,-20,.24,.24,13.1],
    ],
  },
} satisfies Record<string,Landmark>

export type LandmarkModel=keyof typeof records
export const landmarks:Record<LandmarkModel,Landmark>=records
export const landmarkModels=Object.keys(records) as LandmarkModel[]

/** The footprints one can go under, by name. */
export const roofs=new Set(landmarkModels.flatMap(model=>[...landmarks[model].roofs??[],...landmarks[model].open?landmarks[model].at:[]]))

/** The model placed by each named footprint, or undefined for a footprint that another one's model covers. */
export const modelAt=new Map<string,LandmarkModel|undefined>()
/** How high the roof over each of those footprints is. */
export const roofHeights=new Map<string,number>()
for(const model of landmarkModels){
  const {at,covers=[],roofs=[],heights:[height,...others]}=landmarks[model]
  for(const name of [...covers,...roofs])modelAt.set(name,undefined)
  for(const name of at){modelAt.set(name,model);roofHeights.set(name,height)}
  covers.forEach((name,i)=>roofHeights.set(name,others[i]))
}
