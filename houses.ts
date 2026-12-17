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
  // Saareksentie
  56:['home','siding',0xdfc37a,0x3e3d40,0xe9e6dc,2.8,.06],
  367:['home','siding',0x77757f,0x3b3d44,0xeceae6,4.5,.6],
  373:['home','siding',0x8c2f2e,0xa9503f,0xf0ece4,2.8,.5],
  331:['home','siding',0xdcc07c,0xa5493c,0xf1eee6,3.3,.55],
  283:['home','brick',0xd8cbb2,0x47474a,0x584439,5.2,.05],
  287:['home','siding',0xdfc787,0xb5573f,0xf1eee6,3.2,.6],
  328:['home','siding',0xdfc787,0xb5573f,0xf1eee6,2.9,.5],
  321:['home','siding',0xd5d7d6,0xa3a8ac,0xeceded,3.3,.45],
  311:['home','siding',0xe3cd72,0x8f5148,0xefebdc,5.6,.45],
  62:['home','siding',0x8b3434,0x74777b,0xece6d8,3.4,.62],
  310:['home','siding',0xc9c6bc,0x6b615a,0xd9d6cc,5.5,.42],
  61:['home','siding',0xdcdad3,0x9a6a5e,0x6a4a38,2.8,.4],
  // Ahontie
  246:['home','brick',0xe6e2d8,0x5b4b46,0xf0eee8,2.8,.42],
  269:['shed','plaster',0xe9e8e4,0x3b3e43,0xf0efec,3.2,.42],
  270:['home','plaster',0xebeae6,0x383b40,0x454a4a,5.5,.42],
  58:['home','siding',0x8d979d,0x56585c,0xe9eae8,3.9,.65],
  251:['shed','siding',0xdedcd4,0x54433a,0x5b4030,2.7,.1],
  // Löökintie
  336:['shed','siding',0x863a38,0x6a5f5a,0xece8e0,2.8,.6],
  288:['home','siding',0x94302a,0x4a4b50,0xf0ece4,3.6,.6],
  279:['home','brick',0xb08a70,0x3e4147,0xefece6,2.7,.42],
  278:['home','siding',0x8d3b32,0x777c82,0xece8e0,2.9,.4],
}
