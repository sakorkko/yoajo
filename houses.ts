/** What to build: use, wall material, wall colour, roof colour, trim colour, eaves height in metres (over 4.7 gives two storeys), roof rise per metre. */
export type Look=[string,'brick'|'siding'|'plaster',number,number,number,number,number]

/** Real looks of houses seen in Street View, by index in town.json `buildings`. Every other building gets an invented one. */
export const houses:Record<number,Look>={
  // Jurvantie
  159:['home','siding',0x8a342c,0x33363a,0xf0ece2,2.8,.35],
}
