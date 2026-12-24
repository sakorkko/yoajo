import type {Errand} from './errands.js'

// Where the seven errands are driven, and by what clock.
export const errands:Errand[]=[
  {id:'errand1',start:[199.2,71,1.83],lends:'felicia',stops:[[880,300],[990,190],[1149,-305],[1164,-455]],seconds:150,gives:'w124'},
  {id:'errand2',start:[1152,-425,3.3],ride:'trike',lends:'trike',stops:[[1149,-305],[950,310],[880,768],[756,790]],seconds:300,eggs:true,gives:'trike'},
  {id:'errand3',start:[1181,-700,3.2],ride:'bus',lends:'bus',stops:[[1149,-420,true],[1062,-108,true],[954,212,true]],seconds:180,gives:'bus'},
  {id:'errand4',start:[-1080,235,.6],lends:'w124',stops:[],photo:{easy:120,pro:120},gives:'coupe'},
  {id:'errand5',start:[1140,-250,3.5],lends:'felicia',stops:[],tail:true,gives:'heli'},
  {id:'errand6',start:[925,-400,-1.57],lends:'felicia',season:'winter',stops:[[765,-400]],points:5000,gives:'skidoo'},
  {id:'errand7',start:[8010,-6905,.6],lends:'coupe',stops:[[4600,-5070],[1560,-1850],[2057,-2132],[2047,-2131]],seconds:900,gives:'Lager'},
]
