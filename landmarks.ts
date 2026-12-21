// Every building with a model of its own, one record each: models.ts loads them, buildings.ts draws them and
// surfaces.ts collides with them. Pure data without imports, so that models.ts can start its downloads early.

/** Positions are in metres in the model's Sculta frame: the origin is the first vertex of the footprint, +Y runs along its first edge and +Z is up. */
export type Landmark={
  /** The town.json footprints the model is placed by, by name. */
  at:string[],
  /** Footprints of other parts the model draws. They stay in the map only to collide with. */
  covers?:string[],
  lights?:{at:[x:number,y:number,z:number],color:number,intensity:number,distance:number,decay:number}[],
  /** Boxes to collide with outside the footprints, by centre, width along X and depth along Y. A car can jump over a low one. */
  solids?:[x:number,y:number,width:number,depth:number,low?:boolean][],
}

// Keyed by model: models/<key>.sculta.
const records={
  kmarket:{at:['K-Market Tervola']},
  sale:{at:['Sale']},
  bank:{at:['Tervolan Osuuspankki']},
  pharmacy:{at:['Tervolan Apteekki']},
  townhall:{at:['Tervolan kunnantalo']},
  liikekeskus:{at:['Liikekeskus']},
  tervolansahko:{at:['Tervolan Sähkö']},
  pikkupeikko:{at:['Pikku-Peikon Pesä']},
  healthcentre:{at:['Tervolan terveyskeskus']},
  toimintakeskus:{at:['Toimintakeskus']},
  metsatalo:{at:['Metsätalo']},
  seurantalo:{at:['Seurantalo Museotie'],solids:[[1.6,10.5,1.8,2.4]]},
  'seurantalo-seurantie':{at:['Seurantalo'],solids:[[-1.3,6.1,2.7,11.1],[9.6,19.6,1.8,1.9]]},
  kirppis:{at:['Seurakunnan Kirppis']},
  jokikullero:{at:['Jokikullero']},
  school:{
    at:['Lapinniemen koulu'],
    covers:['Lapinniemen koulu, länsisiipi','Lapinniemen koulu, eteläsiipi','Lapinniemen koulu, katos','Lapinniemen koulu, lämpökeskus'],
  },
  lukio:{at:['Tervolan lukio']},
  // The hose tower stands outside the station's mapped footprint.
  paloasema:{at:['Tervolan paloasema'],covers:['Tervolan paloasema, letkutorni']},
  kurkiareena:{at:['Kurkiareena'],covers:['Kurkiareena, huoltorakennus']},
  seo:{
    at:['SEO Tervola'],
    covers:['SEO Tervola, mittarikenttä pohjoinen','SEO Tervola, mittarikenttä eteläinen','SEO Tervola, hintatolppa'],
    lights:[
      {at:[28,-1.6,4.25],color:0xf2f7ff,intensity:125,distance:34,decay:1.6},
      {at:[37.2,-1.6,4.25],color:0xf2f7ff,intensity:125,distance:34,decay:1.6},
    ],
  },
  lampolaitos:{at:['Viiantien lämpölaitos']},
  'vanha-kauppa':{at:['Vanha kauppa, Saareksentie'],lights:[{at:[10.35,5.65,2.45],color:0xffa84c,intensity:7.5,distance:11,decay:1.7}]},
  'paivakoti-shed':{at:['Lapinniemen päiväkoti, jätekatos']},
  'bus-shelter':{at:['Bussipysäkki Kirkkokuja','Bussipysäkki Hakalantie']},
  'navetta-paloasemantie':{at:['Navetta Paloasemantie']},
  'paivakodintie-annex':{at:['Päiväkodintie, lisärakennus']},
  grillikota:{at:['Grillikota Kolhikontie']},
  kasvihuone:{at:['Kasvihuone Vuolukantie']},
  punamokki:{at:['Punamökki Asevelitie'],covers:['Punamökki Asevelitie, vaja']},
  valkotalo:{at:['Valkoinen talo Hakalantie']},
  // Both brown row houses are one model, placed by the north one's footprint; so are the two yellow terraces by Lukiontie.
  rivitalot:{at:['Rivitalo Keskustie, pohjoinen'],covers:['Rivitalo Keskustie, eteläinen']},
  'rivitalot-lukiontie':{at:['Rivitalo Lukiontie, pohjoinen'],covers:['Rivitalo Lukiontie, eteläinen']},
  'rivitalo-etela':{at:['Punainen rivitalo, eteläinen']},
  'rivitalo-keski':{at:['Punainen rivitalo, keskimmäinen']},
  'rivitalo-piha':{
    at:['Punainen rivitalo, pihapiiri'],
    covers:['Punainen rivitalo, varastorivi','Punainen rivitalo, varasto','Punainen rivitalo, grillikatos'],
  },
  // Hakalantie's long terrace is two models end to end; the shorter one behind it repeats the eastern half.
  'rivitalo-hakalantie-lansi':{at:['Rivitalo Hakalantie, länsiosa']},
  'rivitalo-hakalantie':{at:['Rivitalo Hakalantie, itäosa','Rivitalo Hakalantie, takatalo']},
  'rivitalo-ahontie-keltainen':{at:['Rivitalo Ahontie, keltainen']},
  'rivitalo-ahontie-tiili':{at:['Rivitalo Ahontie, punatiili']},
  'rivitalo-ahontie-valkoinen':{at:['Rivitalo Ahontie, valkoinen']},
  'rivitalo-kolhikontie':{at:['Rivitalo Kolhikontie, etelätalo','Rivitalo Kolhikontie, pohjoistalo']},
  // The two houses of Päiväkodintie 6 share one model, placed by the south one.
  paivakodintie6:{at:['Rivitalo Päiväkodintie 6, eteläinen'],covers:['Rivitalo Päiväkodintie 6, pohjoinen']},
  paivakodintie4a:{at:['Rivitalo Päiväkodintie 4 A']},
  paivakodintie4b:{at:['Rivitalo Päiväkodintie 4 B']},
  'paivakodintie-east':{at:['Rivitalo Päiväkodintie, itäpää']},
} satisfies Record<string,Landmark>

export type LandmarkModel=keyof typeof records
export const landmarks:Record<LandmarkModel,Landmark>=records
export const landmarkModels=Object.keys(records) as LandmarkModel[]

/** The model placed by each named footprint, or undefined for a footprint that another one's model covers. */
export const modelAt=new Map<string,LandmarkModel|undefined>()
for(const model of landmarkModels){
  const {at,covers=[]}=landmarks[model]
  for(const name of covers)modelAt.set(name,undefined)
  for(const name of at)modelAt.set(name,model)
}
