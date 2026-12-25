// The plain numbers of the fell that the page and its worker, fellWorker.ts, both read. fell.ts passes them on.
import type {fellPlay} from './fellPlaces.js'

/** The land one can go to. */
export const fell={x:4440,z:17440,w:5120,h:5120}
// Posts CELL metres apart for this land and RIM more posts on each side, and ones ten times that for 41 km round it. The wind and the woods have a cell to four posts.
export const CELL=4,RIM=32,NEAR=1345,EDGE=337,WIDE=1024,FAR={x:-13460,z:-460}
// The ploughed ground lies in here, on posts 1 m apart: 128 at its edge and 16 more for each metre away from it, less inside.
export const PLOUGHED={x:7400,z:21480,w:392,h:1080}
// The snow that is groomed or trodden, on posts 2 m apart that count its edge the same way.
export const PACKED={x:fell.x,z:fell.z,w:2561,h:2561}
/** The land's data: the coefficients of cubic B-splines for its height, near by and far away, how bare the wind blows it and its tree cover in steps of 4 %, for the shaders the slopes, the wind and the woods as half floats, how far the ploughed ground is, as PLOUGHED has it, and the lines at every 20 m of height: x and z in turn, a line's end marked by NaN twice. */
export type Land={near:Float32Array,wide:Float32Array,wind:Float32Array,woods:Uint8Array,nearLook:Uint16Array,wideLook:Uint16Array,roads:Uint8Array,packed:Uint8Array,contours:Float32Array,play:typeof fellPlay}

/** The ploughed roads there and half their widths, and the car parks. */
export const fellRoads:{name:string,half:number,line:[number,number][]}[]=[
  {name:'Pallastunturintie',half:3.4,line:[[7502,21549],[7511.7,21550.8],[7520.1,21555],[7534,21566.3],[7550.9,21579],[7606,21612.5],[7654.2,21641.7],[7665.6,21650.2],[7672.6,21656.1],[7681.1,21664.1],[7690.5,21676],[7696.4,21684.5],[7701.7,21693.8],[7705,21702.5],[7708.7,21713.6],[7711.3,21729.1],[7711.8,21743.9],[7711,21760.9],[7699.2,21854.5],[7677.6,22027.1],[7584.2,22447.3],[7576,22492.2],[7572.2,22520.5],[7570.9,22542.5],[7570.2,22568.3]]},
  {name:'Hotelli Pallas',half:3,line:[[7502,21549],[7487.4,21550],[7474.7,21547],[7461.6,21538.6],[7451.7,21532.2],[7445.4,21530.3],[7415.1,21504]]},
]
export const fellYards:[number,number][][]=[
  [[7450.5,21529.1],[7461.3,21520.5],[7460.7,21518.4],[7462.7,21516.2],[7477.5,21502.4],[7508.2,21503.6],[7512.4,21503.6],[7513.1,21506.8],[7528,21542.7],[7524.7,21547],[7526.1,21552.4],[7531,21554.4],[7528.6,21573.2],[7499.4,21572.9],[7464.8,21554],[7446.9,21536.4]],
  [[7713.2,22009.3],[7708.9,22032.2],[7691.1,22127.7],[7753.1,22140.1],[7778.2,22021.7]],
]
