/** What to build: use, wall material, wall colour, roof colour, trim colour, eaves height in metres (over 4.7 gives two storeys), roof rise per metre. */
export type Look=[string,'brick'|'siding'|'plaster',number,number,number,number,number]

/** Real looks of houses seen in Street View, by index in town.json `buildings`. Every other building gets an invented one. */
export const houses:Record<number,Look>={
  // Jurvantie
  159:['home','siding',0x8a342c,0x33363a,0xf0ece2,2.8,.35],
  // Vuolukantie
  355:['home','siding',0xb07a38,0x7a3d38,0xf1ece2,3.4,.85],
  376:['shed','siding',0xcf945c,0x9c443b,0xf1e6d6,2.9,.42],
  374:['shed','siding',0xa9473d,0x6b4a43,0xece8e0,4.3,.68],
  219:['home','siding',0xebe9e0,0x8f5347,0xf2f0ea,5.2,.6],
  362:['home','plaster',0xe9e7e0,0xc2473a,0xf2f0ea,3,.36],
  357:['home','siding',0x9d3b32,0x84746b,0xf2efe8,3.4,.6],
  67:['home','plaster',0xe4e3de,0x4a4b4e,0x3b3937,2.8,.2],
  72:['home','siding',0xdce2d2,0x8e4138,0x63895f,3.8,.8],
  369:['home','siding',0xe8e6de,0x7f868b,0xf2f0ea,2.9,.28],
  220:['home','siding',0xe1cc93,0x4f4c4b,0xf2efe6,2.8,.28],
  354:['shed','siding',0x8e302c,0x9a9690,0xeeeae2,3,.35],
  359:['shed','siding',0x8e302c,0x9a9690,0xeeeae2,2.8,.35],
  69:['home','brick',0x9a5f48,0x6f5548,0x4a3b33,2.8,.3],
  66:['home','brick',0xb5553d,0x817a75,0xeeece6,2.7,.22],
  70:['home','siding',0xa13832,0x5a5553,0xf0ece4,3,.5],
  282:['home','siding',0x9fafbb,0x3e4247,0xf0f1f0,3.8,.5],
  64:['home','siding',0x8b3031,0xa8a8a5,0xeeebe4,2.7,.16],
  65:['home','plaster',0xe8e6e0,0x55585b,0x5b4a40,2.7,.2],
  312:['home','siding',0xb2bfc5,0x303d55,0xf0f1f0,2.8,.2],
  73:['home','brick',0xe6cfa5,0x898884,0x5e4f45,2.9,.32],
  // Romsintie
  358:['home','brick',0xb07b5c,0x5d514e,0x4c3a32,2.8,.3],
  363:['home','siding',0xa14139,0x6f635c,0xeeeae2,2.8,.3],
  361:['home','siding',0xdfc47a,0x8a5650,0xf2efe6,2.8,.2],
  364:['home','siding',0xcbb68a,0x8a3c38,0x6b2e2c,2.8,.25],
}
