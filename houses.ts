import roofs from './roofs.json'

import type {Surface} from './houseSurfaces.js'

/** What a photograph shows that the generator would not guess: the wall's and the roof's surface, the colour of the window frames, of the roof's edge, of a boarded gable, of the chimney and of the doors, a flat or a lean-to roof, how many garage doors, a garage in the house, what is over the front door, a roof that slopes at its ends too, and a carport: the wall of the outline it opens to, from where to where along that, and how deep it is. */
export type Own={wall?:Surface,roof?:Surface,frame?:number,edge?:number,gable?:number,stack?:number,door?:number,flat?:boolean,lean?:boolean,doors?:number,garage?:boolean,porch?:'canopy'|'posts'|'veranda'|'none',hip?:boolean,carport?:[wall:number,from:number,to:number,deep:number]}
/** What to build: use, wall material, wall colour, roof colour, trim colour, eaves height in metres (over 4.7 gives two storeys), roof rise per metre, and what else is known. */
export type Look=[string,'brick'|'siding'|'plaster',number,number,number,number,number,Own?]

/** Real looks of houses seen in Street View, by building id in town.json. Every other building gets an invented one. */
export const houses:Record<number,Look>={
  // Jurvantie
  137:['home','brick',0x8c4a3c,0x3c3e42,0xe6e4de,2.8,.35],
  155:['home','siding',0x84403a,0x4a4c50,0xe6e2da,2.8,.4],
  157:['home','siding',0x8a342c,0x33363a,0xf0ece2,2.8,.35],
  156:['home','brick',0xc4a67e,0x40444a,0xeeeae0,2.8,.2], // walls guessed
  138:['home','siding',0xdec88c,0x4c5056,0xf0ece2,2.8,.32], // walls guessed
  141:['home','siding',0xc8d0d4,0x3e4248,0xf1f2f0,2.8,.32], // walls guessed
  142:['home','plaster',0xe2ddd0,0x35383e,0xf0eee8,2.8,.32], // walls guessed
  // Vuolukantie
  351:['home','siding',0xb07a38,0x7a3d38,0xf1ece2,3.4,.85,{wall:'planks',roof:'tiles',porch:'posts'}],
  372:['shed','siding',0xcf945c,0x9c443b,0xf1e6d6,2.9,.42,{wall:'planks',roof:'tiles',doors:2,door:0xf1efe8,carport:[5,7.9,11.21,5.4]}],
  370:['shed','siding',0xa9473d,0x6b4a43,0xece8e0,4.3,.68,{wall:'planks',roof:'felt',doors:3,door:0xb99a6c}],
  217:['home','siding',0xebe9e0,0x8f5347,0xf2f0ea,5.2,.6,{wall:'planks',roof:'seam'}],
  358:['home','plaster',0xe9e7e0,0xc2473a,0xf2f0ea,3,.36],
  353:['home','siding',0x9d3b32,0x84746b,0xf2efe8,3.4,.6],
  67:['home','plaster',0xe4e3de,0x4a4b4e,0x3b3937,2.8,.2,{edge:0xe9e8e2,frame:0x3b3937}],
  71:['home','siding',0xdce2d2,0x8e4138,0x63895f,3.8,.8],
  365:['home','siding',0xe8e6de,0x7f868b,0xf2f0ea,2.9,.28],
  218:['home','siding',0xe1cc93,0x4f4c4b,0xf2efe6,2.8,.28],
  350:['shed','siding',0x8e302c,0x9a9690,0xeeeae2,3,.35,{wall:'planks',roof:'sheet',doors:0}],
  355:['shed','siding',0x8e302c,0x9a9690,0xeeeae2,2.8,.35,{wall:'planks',roof:'sheet'}],
  69:['home','brick',0x9a5f48,0x6f5548,0x4a3b33,2.8,.3],
  66:['home','brick',0xb5553d,0x817a75,0xeeece6,2.7,.22,{roof:'seam',edge:0xf0eee8,porch:'posts'}],
  70:['home','siding',0xa13832,0x5a5553,0xf0ece4,3,.5,{wall:'planks',roof:'tiles'}],
  280:['home','siding',0x9fafbb,0x3e4247,0xf0f1f0,3.8,.5,{wall:'planks',porch:'canopy'}],
  64:['home','siding',0x8b3031,0xa8a8a5,0xeeebe4,2.7,.16,{roof:'felt'}],
  65:['home','plaster',0xe8e6e0,0x55585b,0x5b4a40,2.7,.2,{edge:0x5b4a40}],
  310:['home','siding',0xb2bfc5,0x303d55,0xf0f1f0,2.8,.2,{wall:'planks',roof:'seam'}],
  72:['home','brick',0xe6cfa5,0x898884,0x5e4f45,2.9,.32],
  // Romsintie
  354:['home','brick',0xb07b5c,0x5d514e,0x4c3a32,2.8,.3],
  359:['home','siding',0xa14139,0x6f635c,0xeeeae2,2.8,.3],
  357:['home','siding',0xdfc47a,0x8a5650,0xf2efe6,2.8,.2],
  360:['home','siding',0xcbb68a,0x8a3c38,0x6b2e2c,2.8,.25],
  // Saareksentie
  56:['home','siding',0xdfc37a,0x3e3d40,0xe9e6dc,2.8,.06],
  363:['home','siding',0x77757f,0x3b3d44,0xeceae6,4.5,.45],
  369:['home','siding',0x8c2f2e,0xa9503f,0xf0ece4,2.8,.5],
  329:['home','siding',0xdcb984,0xa5493c,0xf1eee6,3.3,.5,{roof:'tiles',wall:'boards'}],
  281:['home','brick',0xd8cbb2,0x47474a,0x584439,5.2,.05,{flat:true,edge:0x584439}],
  285:['home','siding',0xdfbe8c,0xb5573f,0xf1eee6,3.2,.48,{wall:'boards',roof:'tiles',porch:'posts'}],
  326:['home','siding',0xdfbe8c,0xb5573f,0xf1eee6,2.9,.5,{wall:'boards',roof:'tiles'}],
  284:['home','siding',0xdfbe8c,0xb5573f,0xf1eee6,2.3,.5],
  319:['home','siding',0xc2c6c7,0xa3a8ac,0xeceded,3.3,.45],
  309:['home','siding',0xe2c97c,0x8f5148,0xefebdc,5.4,.55],
  62:['home','siding',0x8b3434,0x74777b,0xece6d8,3.4,.62],
  61:['home','siding',0xdcdad3,0x9a6a5e,0x6a4a38,2.8,.4],
  // Ahontie
  244:['home','brick',0xe6e2d8,0x5b4b46,0xf0eee8,2.8,.42],
  267:['shed','plaster',0xe9e8e4,0x3b3e43,0xf0efec,3.2,.42,{doors:2,door:0x4b4e52,roof:'tiles'}],
  268:['home','plaster',0xebeae6,0x383b40,0x454a4a,5.5,.42,{door:0x3b3e43}],
  58:['home','siding',0x8d979d,0x56585c,0xe9eae8,3.9,.65],
  249:['shed','siding',0xdedcd4,0x54433a,0x5b4030,2.7,.1,{lean:true}],
  // Löökintie
  334:['shed','siding',0x863a38,0x6a5f5a,0xece8e0,2.8,.6],
  286:['home','siding',0x94302a,0x4a4b50,0xf0ece4,3.6,.6],
  277:['home','brick',0xb08a70,0x3e4147,0xefece6,2.7,.42],
  276:['home','siding',0x8d3b32,0x777c82,0xece8e0,2.9,.18],
  // Keskustie
  32:['home','siding',0xd9bd70,0x3d3e42,0xf1ede2,3.4,.52,{wall:'boards',roof:'seam',door:0x4a3527,porch:'none',stack:0x55392e}],
  172:['home','siding',0x862f2d,0x6e4d47,0xeeeae0,3.9,.75],
  260:['home','siding',0xdfdac6,0x4b4541,0xeeeae0,3.7,.65],
  41:['shed','siding',0x8d3b34,0xb8432f,0xe9e5da,2.8,.5],
  10:['home','brick',0x934b39,0x3b3e44,0xe9e1c0,2.7,.3,{roof:'felt',edge:0xf0ede2,gable:0xe9e1c0}],
  44:['home','siding',0xddd7ac,0x3f4246,0xe6ebea,2.7,.17,{wall:'boards'}],
  45:['home','brick',0xae5348,0x57585a,0xf1efe9,2.7,.15,{roof:'felt',edge:0xf1efe9}],
  46:['home','brick',0xc07052,0x857d72,0xf2f0ea,2.7,.13,{roof:'tiles',gable:0xe2dcc8}],
  43:['home','siding',0xddd7ac,0x3f4246,0xe6ebea,2.7,.2,{wall:'boards'}],
  // Museotie
  103:['home','siding',0xd9cc9e,0x66686a,0xeeeae0,2.8,.35],
  102:['home','siding',0xe6cd86,0x8a3b39,0xf0ede6,4.2,.76],
  95:['home','siding',0x7e2b2d,0x6d6b67,0xe9e5d8,2.7,.16],
  110:['shed','siding',0x862f2b,0xb4553c,0xece7dc,3,.5],
  109:['shed','siding',0x7d2c2c,0x96504a,0x7d2c2c,2.6,.6],
  98:['home','siding',0xa7acac,0x2c303a,0xf1f1ee,2.8,.3],
  // Siltatie
  113:['home','siding',0xd8cfa6,0x6c6f72,0xeeebe0,3,.5],
  106:['shed','siding',0x742d2b,0x4d4038,0xdedbd2,2.8,.65],
  99:['shed','siding',0x742a2b,0x55585c,0xefece5,3.1,.32],
  // Hannulantie
  107:['home','siding',0xc3d0c0,0x3d4247,0xf1f1ec,2.7,.25],
  108:['home','siding',0x9b866e,0x3a3c40,0xf0efe8,2.7,.28],
  // Löylyvaarantie and Forssellintie, by Varejoki
  2123:['home','siding',0x9ea39d,0xb4babd,0xe8e6de,4.8,.5],
  2124:['shed','siding',0x8a857b,0xb4babd,0x8a857b,2.4,.35], // walls guessed
  2125:['shed','siding',0x8a857b,0xb4babd,0x8a857b,2.4,.3], // walls guessed
  2126:['shed','siding',0x8a857b,0xb4babd,0x8a857b,2.2,.3], // walls guessed
  2127:['home','siding',0xe9e6da,0x8f978f,0xf2f0ea,2.8,.3],
  2128:['home','siding',0xe9e6da,0x8f978f,0xf2f0ea,2.8,.3], // walls guessed
  2132:['shed','siding',0x7d6a58,0x9aa8b2,0xe8e4da,3.4,.25],
  2133:['shed','siding',0x84322b,0x6e5f5a,0xe8e4da,2.6,.35],
  2138:['shed','siding',0x84322b,0xb4babd,0xe8e4da,3,.3], // walls guessed
  2139:['shed','siding',0x84322b,0x8a8d8e,0xe8e4da,3,.3], // walls guessed
  2153:['shed','siding',0x8a342c,0x55565a,0xe8e4da,2.3,.35],
  // Lehmikummuntie
  274:['home','plaster',0xdcc99f,0xb04a52,0x8c3034,2.8,.3],
  // The riverside shed below the big church
  266:['shed','siding',0xb83a35,0x7d7068,0xf0ede6,2.3,.25],
  // Itäpuolentie, south to north
  210:['home','siding',0x47687f,0x30353f,0xf0f1f0,2.7,.5],
  130:['shed','siding',0xdcddd6,0x44474b,0xf2f1ec,2.5,.33],
  296:['home','siding',0xe2dcc9,0x4a464b,0xf0eee6,2.6,.36],
  124:['shed','siding',0xd8ccb2,0x7a665d,0xeeeadf,2.5,.34],
  11:['home','brick',0x934b39,0x3b3e44,0xe9e1c0,2.7,.3,{roof:'felt',edge:0xf0ede2,gable:0xe9e1c0}],
  12:['home','brick',0x934b39,0x3b3e44,0xe9e1c0,2.7,.3,{roof:'felt',edge:0xf0ede2,gable:0xe9e1c0}],
  13:['home','brick',0x934b39,0x3b3e44,0xe9e1c0,2.7,.3,{roof:'felt',edge:0xf0ede2,gable:0xe9e1c0}],
  189:['home','plaster',0xe2e5e6,0xb23b42,0xf2f2ee,2.8,.42],
  188:['home','brick',0xb9674c,0xa83f36,0xefece4,2.7,.17],
  88:['home','brick',0xb58b84,0x68493f,0xf0ece4,3.1,.16],
  301:['home','siding',0x8e2a30,0x68737f,0xeeeeea,3.4,.64],
  302:['home','siding',0x98343a,0xa84a41,0xeeeae4,2.9,.33],
  337:['home','siding',0xa83a33,0x4a4e53,0xf2f0ea,2.8,.3],
  336:['shed','siding',0x8f3233,0x9ea09f,0xeeeae4,2.8,.22],
  338:['home','plaster',0xdcd8cd,0x67696b,0xc9c6be,2.7,.1],
  93:['home','plaster',0xe5dcb0,0x8c4a43,0xf0eee6,2.7,.36],
  // Seurantie: the daycare, its yellow outbuilding and the red house on the rise behind
  27:['civic','siding',0xcbd5db,0xb7483c,0xf2f2ee,3,.16,{wall:'boards',roof:'seam'}],
  26:['shed','siding',0xf0dca0,0xb7483c,0xf2efe4,2.6,.36,{wall:'boards',roof:'seam'}],
  28:['home','siding',0x9c3a33,0x3c4045,0xf0eee8,3,.5,{wall:'boards'}],
  // Sheds by Keskustie and the south-west streets
  39:['shed','siding',0xe9dfb8,0xc14a3c,0xf1ede2,2.3,.35,{wall:'boards',roof:'seam'}],
  47:['shed','siding',0xb5473f,0x857d72,0xf2f0ea,2.6,.25,{wall:'planks',roof:'tiles',doors:1,door:0xb5574c}],
  230:['shed','plaster',0xd8c9a2,0x7d3a34,0x8c3034,2.4,.35],
  225:['shed','siding',0x7a2a2c,0x5a5552,0xece7dc,2.2,.45],
  264:['shed','siding',0xb4cdb5,0x6b625c,0xdfe6dc,2,.5],
  // Hakkauksentie
  161:['home','siding',0x8e3430,0x80524a,0xece8e0,2.8,.16],
  126:['home','brick',0xc2a074,0x8a5c50,0xa58a74,2.8,.34],
  127:['home','brick',0xcbb084,0x3a3a3e,0xe4dccb,2.8,.32],
  128:['home','siding',0xe4ddcb,0xb0afaa,0xefece4,2.8,.28],
  129:['home','siding',0xccd5da,0x4a494b,0xf2f3f2,2.8,.36],
  134:['shed','siding',0xebe6d4,0x2f323b,0xf2f0ea,2.8,.48],
  135:['home','plaster',0xe6e2d5,0x33363c,0xf1efe8,2.8,.34],
  205:['home','siding',0xd9ceb2,0x7f776d,0xefe9db,2.8,.28],
  207:['home','brick',0xcba56e,0xa9503f,0x8f4a3c,2.7,.14],
  208:['home','siding',0xa3b59c,0x3a3d44,0xf3f2ec,3.6,.7],
  152:['home','siding',0x94483a,0x42464b,0xeeeae0,2.8,.34], // walls guessed
  153:['home','brick',0xb67d5e,0x86847f,0xeeeae2,2.8,.22], // walls guessed
  136:['home','siding',0x8d5e45,0xbfc3c0,0xede8dc,2.8,.14], // walls guessed
  147:['home','siding',0xa6b2a2,0x3a3e44,0xf0efe8,2.8,.22], // walls guessed
  // Lapinniementie
  118:['home','siding',0xe6e6e0,0x704a44,0xefeee8,2.8,.24],
  119:['home','brick',0x9c5240,0x3c3f45,0xeeeae2,2.8,.28], // walls guessed
  144:['home','siding',0xe0d5b8,0x44484e,0xf2f0e8,2.8,.34], // walls guessed
  145:['home','siding',0xbfc8cc,0x3c4046,0xf1f2f0,2.8,.24], // walls guessed
  146:['home','brick',0xc6a87c,0x75797e,0xebe5d8,2.8,.14], // walls guessed
  // Seitasaarentie
  202:['shed','siding',0x96683c,0x3b3e43,0xeeece4,2.6,.22],
  201:['shed','siding',0x8c5f3d,0x3b3f45,0xeeece4,2.6,.24], // walls guessed
  139:['home','siding',0x875440,0x4c5156,0xeae5d8,2.8,.28],
  200:['shed','siding',0x933b33,0x5b6065,0xf0ece2,2.5,.25], // walls guessed
  140:['home','siding',0x933b33,0x595e63,0xf0ece2,2.8,.28], // walls guessed
  203:['shed','siding',0x9fa29b,0x363e4a,0xeeece5,2.7,.28],
  143:['home','brick',0xba9b7c,0x3a3e43,0x8e332c,2.8,.22],
  149:['home','brick',0x9c3f32,0xc8cbc4,0xf2f0ea,2.8,.28],
  150:['home','siding',0xdcded9,0x3f4c59,0xf1f0ec,2.8,.3],
  151:['shed','siding',0xdcded9,0x3e4853,0xf1f0ec,2.6,.28], // walls guessed
  204:['shed','siding',0x9a9688,0x3b4048,0xeeece4,2.7,.26],
  117:['home','siding',0x935d46,0xbac0bc,0xede8dc,2.8,.24],
  120:['home','siding',0xd8dac6,0x373a40,0xf2f1ea,2.8,.25],
  // Viiantie, the heating plant's fuel store
  169:['shed','siding',0xa9b0b4,0x4a4d50,0x8d9498,3.2,.25],
  // Itäpuolentie, the blue house opposite SEO Tervola (matching garage 210)
  378:['home','siding',0x47687f,0x30353f,0xf0f1f0,3.4,.68],
  // Lapinniemen päiväkoti yard shed (white siding, dark roof)
  305:['shed','siding',0xeceee8,0x45494e,0xf4f4f0,2.4,.28],
  // Keskustie roundabout and Museotie riverside sheds
  162:['shed','siding',0x8e2f2c,0xa9adb0,0xf0eee8,2.4,.3,{wall:'planks',roof:'sheet'}],
  112:['home','siding',0x8f3330,0xb4b8b8,0xf0eee8,2.7,.18,{wall:'planks',roof:'sheet',porch:'posts'}],
  265:['shed','siding',0x8c302e,0x9a9a96,0xf0eee8,2.2,.3,{wall:'planks',roof:'sheet'}],
  224:['shed','siding',0xa9adb0,0xc8cacb,0xf2f2f0,2.4,.2,{wall:'boards',lean:true}],
  262:['shed','siding',0xa9adb0,0xc8cacb,0xf2f2f0,2.2,.25],
  97:['home','siding',0x8a302e,0xa8aaa8,0xf0eee8,2.8,.3,{wall:'planks',roof:'sheet'}],
  // Välikuja and the Ahontie end by the river
  31:['home','brick',0xd6c8ad,0x56585a,0xf0eee8,2.8,.25,{roof:'tiles',hip:true}],
  173:['home','siding',0xd9dad6,0x56595d,0xf0f0ee,3.6,.6,{wall:'planks',roof:'seam'}],
  174:['shed','siding',0xc9cbc8,0x3c3e42,0xf0f0ee,3,.25],
  175:['home','siding',0xa7b5c0,0x8a3236,0xf2f2f0,3.6,.7,{wall:'planks',roof:'tiles',porch:'veranda'}],
  177:['shed','siding',0xa7b5c0,0x8a3236,0xf2f2f0,2.9,.55,{wall:'planks',roof:'tiles',doors:1,door:0xf1efe8,carport:[2,3.4,7.3,5]}],
  178:['shed','siding',0xa7b5c0,0x8a3236,0xf2f2f0,2.2,.5,{wall:'planks',roof:'tiles'}],
  248:['shed','siding',0x9ea4a6,0x8a3236,0xf2f2f0,2.3,.3],
  273:['shed','siding',0xb9b9b4,0x9c9c98,0xb9b9b4,2.4,.15,{wall:'boards',roof:'sheet'}],
  86:['home','siding',0xe6e6e2,0x2e3440,0xf2f2f0,2.7,.3],
  87:['home','siding',0xdcd3b8,0x2f3236,0xf2f2f0,3.6,.75,{wall:'planks',roof:'seam',porch:'posts',stack:0x3a3b3d}],
  37:['shed','siding',0xe6d9aa,0x8e3c36,0xebf0ee,2.8,.2],
  // Kolhikontie and Kympintie
  76:['home','siding',0xe8dba8,0x45474b,0xf2f0ea,3.6,.75,{wall:'planks',roof:'seam',porch:'veranda'}],
  246:['shed','siding',0xeceae2,0x6a6c6e,0xf2f0ea,2.6,.35,{wall:'planks',roof:'seam',doors:1,door:0xf1f0ec}],
  77:['home','siding',0xe4e4de,0x4a4d52,0x5a3e30,2.7,.22,{garage:true,edge:0x5a3e30,frame:0x5a3e30,roof:'tiles',porch:'canopy'}],
  78:['home','siding',0xe4e4de,0x4a4d52,0x5a3e30,2.7,.22,{garage:true,edge:0x5a3e30,frame:0x5a3e30,roof:'tiles',porch:'canopy'}],
  63:['home','siding',0xe4e4de,0x4a4d52,0x5a3e30,2.7,.22,{garage:true,edge:0x5a3e30,frame:0x5a3e30,roof:'tiles',porch:'canopy'}],
  79:['home','siding',0xe4e2da,0x4a3c36,0x5a3e30,2.7,.25,{frame:0x5a3e30,edge:0x5a3e30,roof:'tiles',porch:'posts'}],
  270:['home','siding',0xeeeeea,0x3c3f44,0xf2f2f0,5.4,.35,{wall:'planks',roof:'tiles',frame:0x3c3f44}],
  82:['shed','siding',0xe8e8e4,0x3c3f44,0xf2f2f0,2.6,.25,{wall:'planks',doors:2}],
  271:['home','siding',0xeeeeea,0x3c3f44,0xf2f2f0,2.7,.2],
  269:['shed','siding',0x8a6446,0x3a3a3e,0xe8e2d6,2.3,.45,{wall:'logs',roof:'tiles'}],
  245:['shed','siding',0xeceae2,0x3c3f44,0xf2f0ea,2.8,.25,{wall:'planks',doors:1,door:0x44474c}],
  75:['home','siding',0xe9dfb8,0x5d6064,0xf2f0ea,2.7,.3],
  74:['home','siding',0xd8bf96,0x5a3e34,0xf0ece4,2.7,.2,{frame:0x5a3e30,edge:0x5a3e30,roof:'felt'}],
  247:['shed','brick',0xd8cbb4,0x4a4040,0x8a3a2c,2.6,.2,{gable:0x8a3a2c,edge:0xb9a994}],
  // Hevosmiehentie
  331:['home','siding',0xe9dcae,0x6b4a40,0xf2f0ea,2.8,.35,{wall:'boards',roof:'tiles',porch:'posts',door:0xeeeae0}],
  327:['home','siding',0xe6c884,0x6b4038,0xf2f0ea,2.8,.35,{wall:'boards',roof:'tiles',door:0xeeeae0}],
  322:['home','siding',0xeceae4,0x6b3a30,0x7a3a2e,2.7,.05,{flat:true,wall:'planks',edge:0x7a3a2e,frame:0x7a3a2e}],
  321:['home','siding',0xeceae4,0x6b3a30,0x7a3a2e,2.7,.05,{flat:true,wall:'planks',edge:0x7a3a2e,frame:0x7a3a2e,garage:true}],
  283:['home','siding',0xe6e6e2,0x8e8e8c,0xf2f2f0,2.5,.2],
  313:['shed','siding',0x9a3a32,0x5c5e60,0xf0ece4,2.6,.3,{doors:2,roof:'tiles'}],
  317:['shed','siding',0xe6c884,0x6b4038,0xf2f0ea,2.6,.3,{wall:'planks',roof:'felt',doors:0,door:0xe6e8e6,carport:[2,.15,11.75,4.6]}],
  // Asevelitie and the white blocks at the east end of Hakalantie
  184:['home','siding',0x8e3430,0xa8aaa8,0xf0ece4,3.4,.75,{wall:'planks',roof:'seam'}],
  182:['home','siding',0x8e3430,0xa8aaa8,0xf0ece4,3.4,.75,{wall:'planks',roof:'seam'}],
  185:['home','siding',0xeeeeea,0x3a3c40,0xf0f0ee,5.4,.2,{wall:'planks',frame:0x3a3c40}],
  186:['home','siding',0xeeeeea,0x3a3c40,0xf0f0ee,5.4,.2,{wall:'planks',frame:0x3a3c40}],
  340:['shed','siding',0x9a8f80,0xb0b0ac,0xb0a898,2.6,.35,{wall:'logs',roof:'sheet'}],
  191:['shed','siding',0xe6e6e2,0x9a9a98,0xf0f0ee,2.5,.3],
  // Saareksentie and the west end of Vuolukantie
  222:['shed','siding',0x8e3230,0x9a4a3c,0xf2f0ea,2.8,.55,{wall:'planks',roof:'tiles',doors:1,door:0xf1efe8,carport:[2,4.1,7.5,4]}],
  278:['shed','siding',0xd8dccc,0xb4b6b4,0xf0f0ea,2.4,.3],
  371:['shed','siding',0x8e3430,0x3c3e42,0xf0ece4,2.6,.3,{doors:1}],
  362:['home','siding',0xeeeeea,0x3a3c40,0xf2f2f0,2.7,.2],
  73:['home','siding',0x7a4e36,0x3a3a3a,0xe8dcc0,2.6,.12,{wall:'planks',roof:'felt',edge:0xe8dcc0,frame:0x4a3428}],
  213:['shed','siding',0x9a4a32,0x3a3c40,0xf0ece4,2.3,.45,{wall:'planks',roof:'felt'}],
  // M.A. Castrénintie
  48:['home','siding',0xeeeeea,0xb8533c,0xf2f2f0,3.8,.6,{wall:'plaster',roof:'tiles',porch:'posts'}],
  123:['home','brick',0xa84a38,0x8e8a84,0xf2f2f0,2.8,.3,{roof:'tiles'}],
  // Vaatturintie
  323:['home','siding',0x7a8578,0x8f3a36,0xf0f0ec,2.7,.32,{wall:'boards',roof:'tiles'}],
  324:['home','siding',0x9aa49c,0x8e9498,0xf0f0ec,2.7,.3,{wall:'boards',roof:'tiles',porch:'posts'}],
  325:['shed','siding',0x635c56,0x8b3a34,0xf0eee8,2.7,.3,{wall:'boards'}],
  328:['shed','siding',0x5c5856,0x8a3a36,0xede0a8,2.5,.3,{wall:'boards',door:0xede0a8,roof:'tiles'}],
  330:['home','siding',0x5c585a,0x8e3a36,0xf2f0ea,2.7,.3,{wall:'boards',roof:'tiles'}],
  // Kolhikontie
  84:['shed','siding',0xeceae2,0x7c7a74,0xf2f0ea,2.7,.28],
  // Kympintie
  332:['shed','siding',0xf2e6bc,0x6d5244,0xf2f0ea,2.6,.35],
  // Museotie (house and its north wing)
  105:['home','siding',0xd5d5d2,0x343032,0x44322e,3.4,.72],
  387:['home','siding',0xd5d5d2,0x282b30,0x44322e,2.4,.42],
  // Päiväkodintie
  163:['shed','siding',0xeeeeea,0x6e4a3c,0xf4f4f0,2.5,.35],
  164:['shed','siding',0xeeeeea,0x6e4a3c,0xf4f4f0,2.5,.35],
  293:['shed','siding',0x8a322e,0x8e9296,0xf0eee8,2.6,.35],
  // Vuolukantie, red-roofed house beside 60
  386:['home','siding',0xeae9e3,0xa83e36,0xf2f2ee,2.8,.3],
  // Asevelitie (shed)
  303:['shed','siding',0x6c5848,0x44403e,0x8a7666,2.2,.2],
  // Vaatturintie (garage)
  366:['shed','siding',0x726d68,0x34373c,0xf0f0ec,2.5,.35,{wall:'boards',doors:1}],
  // Vuolukantie (garage)
  348:['shed','siding',0x9a3430,0x5a4c44,0xf2f0ea,2.6,.35],
  // Paloasemantie
  335:['shed','siding',0x8a2f2a,0x443e38,0xeae8e0,2.2,.6],
  // Hannulantie (sheds)
  111:['shed','siding',0xb8c8b6,0x3a3e44,0xf1f1ec,2.5,.28],
  261:['shed','siding',0x9b866e,0x3a3c40,0xf0efe8,2.6,.28],
  // Vuolukantie (shed)
  219:['shed','siding',0xebeae4,0x34363a,0xf2f2f0,2.2,.25],
  // Kolhikontie (shed)
  170:['shed','siding',0xe5d396,0x4a4642,0xf0eee8,2.5,.35],
  // Hevosmiehentie (shed)
  315:['shed','siding',0x8a3430,0x5e5854,0xedeae2,2.2,.3],
  // Seitasaarentie (garden shed)
  227:['home','siding',0xd5ccb8,0x3a3736,0xf2f0ea,2.1,.45],
  // Kolhikontie (carport end)
  243:['shed','siding',0xede5c6,0x524e4b,0xf2f2ee,2.7,.28],
  // Vuolukantie (timber shed)
  221:['shed','siding',0x6b5d4e,0x3c4044,0x4e463e,2.1,.45],
  // Kaasilantie (grey board sheds with tin roofs)
  452:['shed','siding',0x7a3a34,0xb4bdc2,0xe8e6e0,2.5,.5],
  457:['shed','siding',0x67655f,0x9aa5b2,0x7b7972,2.3,.55],
  // Riiheläntie
  396:['home','brick',0x8f4636,0x4a4340,0xf0ede4,2.8,.36],
  397:['home','siding',0x7e2c28,0x43322d,0xf0ece4,3.2,.6],
  446:['home','siding',0xe6dcbc,0x2b2a30,0xf2f0ea,3.5,.58], // white in 2011, behind trees since
  447:['shed','siding',0xdcb868,0x35373d,0xf2f0ea,2.6,.5],
  // Tervola's railway station
  407:['home','siding',0xb9813f,0x3d3a3b,0xf0ece2,4.2,.62],
  // Konepajantie, Siltatie's west end and Asemantie: roofs from the aerial photo, walls guessed but for the two blue halls
  562:['shed','siding',0x3f6c99,0x7f95a6,0xe9ecee,4.6,.12,{wall:'sheet',roof:'sheet'}],
  567:['shed','siding',0x3f6c99,0x8d979c,0xe9ecee,4.6,.12,{wall:'sheet',roof:'sheet'}],
  552:['shed','siding',0xc9ccca,0x7d898f,0x5d6a72,4.4,.08],
  544:['shop','brick',0xb98a66,0x757e82,0xe6e2d9,3.3,.08],
  530:['home','brick',0xb9805e,0x7b858a,0xeeeae2,2.9,.1],
  570:['home','plaster',0xe2ddd0,0x7b858a,0x5d4a3f,2.9,.14],
  523:['home','siding',0xe3d2a4,0x8d6f6c,0xf0ece2,3,.4],
  557:['home','siding',0xe8e4da,0x8a5a57,0xf0ece2,3,.3],
  563:['shed','siding',0x8a342e,0xa9adad,0xeeeae2,3.6,.3],
  586:['shed','siding',0x8a342e,0xa7a49e,0xeeeae2,3.4,.35],
  // Beside Nelostie, Tuunivaarantie and south Paakkolantie: walls guessed
  644:['shed','siding',0xd6d3c8,0xb4babd,0x6b7176,4.4,.2],
  688:['shed','siding',0xc9c3ad,0xb3aa94,0xeeeae2,4,.2],
  739:['shed','siding',0xb9bfc2,0x476a8b,0xe9ecee,4.6,.15],
  740:['shed','siding',0x7b6f60,0x3f5f80,0xd9d5ca,2.9,.15],
  742:['shed','siding',0xc4d2dc,0x4c83b8,0xf0f2f2,4.4,.3],
  749:['shed','siding',0x8a342e,0xb9bdbd,0xeeeae2,4.2,.3],
  753:['home','siding',0xd9d2bd,0x3d5673,0xf0ece2,3,.3],
  // The southern end of Paakkolantie: the long brick bungalow by the last crossing with its barn, sheds and old farmhouse,
  // the ochre house over the road, and the neighbours, whose walls are guessed where trees hide them
  978:['home','brick',0xd2b288,0x43474c,0xeeeae0,2.8,.2],
  979:['shed','siding',0x942f2a,0xc3c9cc,0xf0ece4,3.4,.36],
  1002:['shed','siding',0x942f2a,0xc3c9cc,0xf0ece4,3.2,.36],
  981:['home','siding',0xe9ddb0,0x8a4b40,0xf2eee2,5.2,.5],
  980:['shed','siding',0x942f2a,0x8a5a50,0xf0ece4,2.5,.45],
  999:['shed','siding',0x942f2a,0x6e5a50,0xf0ece4,2.7,.5],
  1003:['shed','siding',0x942f2a,0x6e5a50,0xf0ece4,2.1,.5],
  982:['home','siding',0xc2a458,0xa0605a,0x5a6443,3.4,.5],
  983:['shed','siding',0x7d2c2c,0xa66a62,0xeeeae2,2.6,.35],
  984:['home','siding',0xe2d6b4,0xb8474a,0xf0ece2,3,.4],
  974:['home','siding',0xcdc6b2,0x585b60,0x4c4038,3.6,.6],
  973:['shed','siding',0xd2cdbf,0x9c9594,0xeeeae2,3.6,.3],
  985:['home','siding',0xdab75e,0x343d47,0xf0ece2,2.8,.25],
  986:['shed','siding',0xdab75e,0x343d47,0xf0ece2,2.6,.35],
  997:['shed','siding',0xdcdcd6,0x3a4048,0xf1f2f0,2.8,.35],
  998:['home','siding',0xdcdcd6,0x3a4048,0xf1f2f0,2.9,.4],
  // Farm halls and barns along Itäpuolentie: the red one with a blue roof as in Street View, other walls guessed
  426:['shed','siding',0x9a3b31,0xa8634f,0xeeeae2,4.2,.35],
  427:['shed','siding',0xa8352c,0x2f5f95,0xf0ece6,4.6,.35],
  432:['shed','siding',0x8a342e,0x51555b,0xeeeae2,3.2,.35],
  435:['shed','siding',0xcfcabb,0x9a9d9c,0xeeeae2,4.2,.28],
  450:['shed','siding',0x7a4238,0x5d5557,0xd9d5ca,3.6,.25],
  451:['shed','siding',0x9a3b31,0xb9bebf,0xeeeae2,4.4,.3],
  458:['shed','siding',0x8a342e,0x86a0b2,0xeeeae2,3.8,.35],
  484:['shed','siding',0x8a6a58,0x77797c,0xd9d5ca,3.6,.3],
  486:['shed','siding',0x8a342e,0x7a8085,0xeeeae2,3.4,.35],
  499:['shed','siding',0xa79a86,0x5b5a5c,0xd9d5ca,3.6,.3],
  512:['shed','siding',0x9a3b31,0x5f6a72,0xeeeae2,4,.3],
  522:['shed','siding',0x8a342e,0xa3b2ba,0xeeeae2,3.2,.35],
  // The row houses by Annalantie: red ones east of Keskustie, cream ones with their garages west of it
  767:['home','siding',0x8f3630,0x3c434c,0xf0ece4,2.8,.25,{wall:'boards',roof:'felt'}],
  772:['home','siding',0x8f3630,0x3c434c,0xf0ece4,2.8,.25,{wall:'boards',roof:'felt'}],
  800:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  802:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  803:['home','siding',0xe6dfc6,0x3d4146,0x8a7f6c,2.8,.3],
  806:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  809:['home','siding',0xe6dfc6,0x3d4146,0x8a7f6c,2.8,.3],
  810:['home','siding',0x8f3630,0x3c434c,0xf0ece4,2.8,.25,{wall:'boards',roof:'felt'}],
  811:['home','siding',0xe6dfc6,0x3d4146,0x8a7f6c,2.8,.3],
  813:['home','siding',0x8f3630,0x3c434c,0xf0ece4,2.8,.25,{wall:'boards',roof:'felt'}],
  815:['home','siding',0x8f3630,0x3c434c,0xf0ece4,2.8,.25,{wall:'boards',roof:'felt'}],
  816:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  819:['home','siding',0xe6dfc6,0x3d4146,0x8a7f6c,2.8,.3],
  820:['home','siding',0xe6dfc6,0x3d4146,0x8a7f6c,2.8,.3],
  823:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  824:['shed','siding',0xe6dfc6,0x3d4146,0xefeadc,2.7,.3],
  // Museotie and Annalantie
  768:['home','siding',0xdcc68c,0x9c5148,0xf0ece2,2.9,.28],
  786:['shed','siding',0xd9bd74,0xc4c9cc,0xefe9d8,3,.25],
  789:['shed','siding',0xd9bd74,0x4a5058,0xefe9d8,2.5,.25],
  795:['home','siding',0xd5dadb,0x43474c,0xf1f2f0,3.4,.6],
  797:['home','siding',0x4a4f4b,0xbf6a45,0xe9e6de,3.2,.5],
  799:['shed','siding',0x687064,0xbf6a45,0xe4e4de,3.2,.5],
  807:['shed','siding',0xe9eae8,0x3f474d,0xf2f2f0,3,.45],
  812:['home','siding',0xe9eae8,0x3f474d,0xf2f2f0,3,.4],
  818:['shed','siding',0xe6dcb4,0xa2564b,0xf2eee2,2.7,.35],
  821:['home','siding',0xe6dcb4,0xa2564b,0xf2eee2,2.9,.4],
  827:['shed','siding',0x8a342c,0x4a3f3b,0xf0ece4,2.8,.3],
  // Keskustie, Hermannintie, Itäpuolentie and Marjamiehentie: roofs from the orthophoto
  788:['home','siding',0xe2dccb,0xdedcd6,0xf2f0ea,2.9,.2], // walls guessed
  798:['shed','siding',0xa8aaa8,0xbcbdbc,0xd8d8d4,3.4,.2], // walls guessed
  849:['shed','siding',0x8f3a30,0xd2d6d8,0xefeae0,3.4,.25], // walls guessed
  851:['shop','plaster',0xe8e6e0,0x7a5b4e,0xf0ede6,3.4,.2],
  854:['civic','plaster',0xb9b6ac,0x6a7074,0xd8d6cf,3.2,.12], // walls guessed
  855:['shed','siding',0xc9ccc9,0xb4b7b8,0xe4e4e0,4,.15], // walls guessed
  871:['shed','siding',0x9aa79f,0x8d9a96,0xdfe2de,3.4,.35], // walls guessed
  872:['home','siding',0xe0d6bb,0x9a9ea0,0xf2efe6,2.8,.3], // walls guessed
  874:['home','siding',0xe0d6bb,0x9a9ea0,0xf2efe6,2.8,.3], // walls guessed
  876:['shed','siding',0xdccf9f,0xa8574c,0xf0ece2,2.7,.35], // walls guessed
  879:['home','siding',0xe0d6bb,0x9a9ea0,0xf2efe6,2.8,.3], // walls guessed
  881:['shed','siding',0xdccf9f,0xa8574c,0xf0ece2,2.7,.35], // walls guessed
  882:['home','siding',0xdcdedb,0x57524f,0xf2f2f0,2.8,.35],
  883:['home','siding',0xdcdedb,0x57524f,0xf2f2f0,2.8,.35],
  // The row houses by Marjamiehentie and Kiviahontie, one company's alike: roofs from the orthophoto, walls guessed
  908:['home','siding',0x8f3630,0x5c666d,0xf0ece4,2.8,.14],
  909:['home','siding',0x8f3630,0x5c666d,0xf0ece4,2.8,.14],
  918:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  924:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  926:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  930:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  933:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  936:['home','brick',0xb7a07c,0x4c565e,0xefeae0,2.8,.3],
  919:['home','siding',0xe2dcc4,0x858c90,0x8a7f6c,2.8,.25],
  927:['home','siding',0xe2dcc4,0x858c90,0x8a7f6c,2.8,.25],
  931:['home','siding',0xe2dcc4,0x858c90,0x8a7f6c,2.8,.25],
  922:['shed','siding',0xe2dcc4,0x858c90,0x8a7f6c,2.6,.25],
  929:['shed','siding',0xe2dcc4,0x858c90,0x8a7f6c,2.6,.25],
  // The pale and the red roofs there: walls guessed too
  897:['home','siding',0xe6dcb4,0x8d6a62,0xf2eee2,2.9,.12],
  900:['shed','siding',0xe6dcb4,0x8d6a62,0xf2eee2,2.6,.3],
  898:['home','brick',0xa8785c,0xb4b6b6,0xeeeae2,2.8,.3],
  904:['shed','siding',0xa8785c,0xb4b6b6,0xeeeae2,2.7,.3],
  911:['home','siding',0xdcdedb,0xb9bdbe,0xf2f2f0,2.8,.25],
  910:['shed','siding',0xdcdedb,0x8f9a9e,0xf2f2f0,2.8,.25],
  913:['shed','siding',0x9a3b31,0x56616a,0xeeeae2,3.8,.25],
  914:['home','siding',0xd9c48e,0x8a9294,0xf0ece2,2.9,.3],
  967:['home','siding',0xe0d6bb,0x9a9ea0,0xf2efe6,2.8,.3],
  892:['home','siding',0xd5dadb,0x9aa5a9,0xf1f2f0,2.9,.12],
  932:['home','brick',0x9a5f48,0x4a545c,0xeeeae2,2.8,.28],
  934:['home','siding',0xe6dcb4,0x56616a,0xf2eee2,2.8,.3],
  966:['home','siding',0xa13832,0x454e56,0xf0ece4,2.8,.35],
  // Kivalontie: the green house, the long red barn and the pale old house with the rust-red roof, from Street View
  1074:['home','siding',0x8fa585,0x3f444a,0xf0efe8,2.8,.32],
  1075:['shed','siding',0xb4b7b6,0xb9bdbf,0xd8dad8,2.3,.3],
  // (the open bay in the barn is made up, for the Lynx)
  1076:['shed','siding',0x85292a,0x9aa3a9,0xeeeae2,3,.42,{doors:0,carport:[2,2.9,6.7,5.5]}],
  1077:['home','siding',0xd9dbdc,0x743530,0xf0f0ee,3,.42],
  1078:['shed','siding',0x85292a,0x6e767b,0xeeeae2,2.2,.4],
  1041:['home','siding',0xc9cdcf,0x50565c,0xf2f2f0,2.8,.22],
  1040:['shed','siding',0xc9cdcf,0x50565c,0xf2f2f0,2.6,.22],
  // The dam at Ossauskoski: sheds by the log flume, then the office and workshop hall with its annexes
  1941:['shed','siding',0xc9ccc8,0x8b9092,0xb4b8b6,2.6,.04],
  1942:['shed','siding',0xc9ccc8,0x8b9092,0xb4b8b6,2.6,.04],
  1943:['civic','siding',0xc4cad0,0x474c55,0xe9ebea,3.6,.03],
  1944:['civic','siding',0xc4cad0,0x474c55,0xe9ebea,5.6,.02],
}

// Along the loop road only the kind and the roof's colour are known, from the aerial photo; the walls are guessed.
const TIN:Record<string,number>={black:0x2c2e32,darkgrey:0x4a4e53,grey:0x868c91,white:0xc3c8cb,red:0x8e4138,brown:0x5f463b,rust:0x855a43,green:0x40584a,blue:0x40566e}
const WALLS:Record<string,Look[]>={
  home:[['home','siding',0xe6e2d6,0,0xf2f0ea,2.8,.4],['home','siding',0xdfc88f,0,0xf2efe6,2.8,.45],['home','siding',0x9a3f35,0,0xf0ece4,3.2,.5],['home','brick',0x9a5f48,0,0xeeeae2,2.8,.28],['home','siding',0xb9c3c6,0,0xf1f2f0,2.8,.35],['home','brick',0xc4a883,0,0xeeeae0,2.8,.25]],
  shed:[['shed','siding',0x8e3a30,0,0xece8e0,2.5,.35],['shed','siding',0xc9bfa8,0,0xeeeae2,2.6,.3],['shed','siding',0x8b8780,0,0xd8d6d0,2.4,.4]],
  barn:[['shed','siding',0x85332a,0,0xeeeae2,3.4,.4],['shed','siding',0xb4b7b6,0,0xd8dad8,3.6,.25]],
  hut:[['shed','siding',0x857d72,0,0x9a9488,2.2,.5],['shed','siding',0x7c3a30,0,0xe6e2da,2.3,.45]],
}
for(const [seen,ids] of Object.entries(roofs))for(const id of ids){
  const [kind,colour]=seen.split(' '),[use,material,wall,,trim,height,pitch]=WALLS[kind][id%WALLS[kind].length]
  houses[id]=[use,material,wall,TIN[colour],trim,height,pitch]
}
