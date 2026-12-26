// The plain numbers of the fell that the page and its worker, fellWorker.ts, both read. fell.ts passes them on.
import type {fellPlay} from './fellPlaces.js'

/** The land one can go to. */
export const fell={x:4440,z:17440,w:5120,h:5120}
/** Where one comes to at first: a clearing where the rivers meet at the foot of the wall, facing up it and along the run-up. */
export const fellStart={x:6650,z:21070,angle:.2}
// Posts CELL metres apart for this land and RIM more posts on each side, and ones ten times that for 41 km round it. The wind and the woods have a cell to four posts. A computer has the heights near by on posts half as far apart.
export const CELL=4,RIM=32,NEAR=1345,EDGE=337,WIDE=1024,FAR={x:-13460,z:-460}
/** The snow evens out what is smaller than EVEN metres, and holds less and less on slopes that rise so many metres for each metre along, until none is left. */
export const EVEN=6,CLIFF=[1.3,1.75] as const
/** From which slope to which one the wind loses its hold on the snow, and how much of it at the most. */
export const SHELTER=[.3,.6,.65] as const
/** The shares of the four posts round a place that lies `s`, 0 to 1, between the middle two, in a cubic B-spline. */
export const spline=(s:number)=>{const r=1-s,a=r*r*r/6,d=s*s*s/6,b=2/3-s*s*(2-s)/2;return [a,b,1-a-b-d,d] as const}
// The snow that is groomed or trodden, on posts 2 m apart that count its edge the same way.
export const PACKED={x:fell.x,z:fell.z,w:2561,h:2561}
/** The land's data: how many metres apart the posts of `near` are and how many there are to a side, the coefficients of cubic B-splines for its height, near by and far away, how bare the wind blows it and its tree cover in steps of 4 %, for the shaders the slopes, the wind and the woods as half floats, how far the ploughed ground is, as PLOUGHED has it, and the lines at every 20 m of height: x and z in turn, a line's end marked by NaN twice. */
export type Land={cell:number,side:number,near:Float32Array,wide:Float32Array,wind:Float32Array,woods:Uint8Array,nearLook:Uint16Array,wideLook:Uint16Array,roads:Uint8Array,packed:Uint8Array,contours:Float32Array,play:typeof fellPlay}

/** The ploughed roads there and half their widths, and the car parks. */
export const fellRoads:{name:string,half:number,line:[number,number][]}[]=[
  {name:'Leirdalen',half:2.6,line:[[9567.1,17869.6],[9558.8,17875.3],[9541.1,17888],[9523.4,17902.2],[9506.4,17916.3],[9490.2,17928.3],[9480.3,17935.7],[9461.3,17947.7],[9455,17951.5],[9438.2,17964.4],[9419.9,17979.8],[9404.7,17992.2],[9393.9,18002.6],[9386.7,18011.5],[9374.8,18020.7],[9358.1,18033.3],[9341.9,18047.4],[9329.9,18063],[9325.2,18068.3],[9322.4,18071.7],[9318.7,18081.3],[9312,18108.9],[9309.9,18135.7],[9308.2,18162.3],[9307.4,18191.9],[9307,18221.4],[9309.4,18250.5],[9314,18270.5],[9321.2,18289.9],[9328.9,18300.6],[9345.8,18317.7],[9367.9,18336.1],[9391.7,18356],[9406,18367.8],[9420.8,18378.4],[9431.3,18381.4],[9452.9,18389.2],[9488.2,18400.2],[9521.5,18411.4],[9568,18425.2]]},
  {name:'Leirdalen',half:2,line:[[9425.4,18415.6],[9421.8,18442.9],[9417.2,18466.6],[9415.5,18472.6],[9411.3,18483.3],[9406.7,18489.9],[9401.1,18495.9],[9395.2,18500.3],[9390,18501.7],[9385.7,18500.6]]},
  {name:'Leirdalen',half:2,line:[[9427.9,18403],[9425.4,18415.6]]},
  {name:'Leirdalen',half:2,line:[[9431.3,18381.4],[9429.4,18391.6],[9427.9,18403]]},
  {name:'Leirdalen',half:2,line:[[9426.7,18538.1],[9423.8,18523.1],[9418.8,18504.9],[9417.7,18491.8],[9417.4,18483],[9417.2,18466.6]]},
  {name:'Leirdalen',half:2.6,line:[[9567.5,18891.6],[9566.8,18893.5],[9563,18906.5],[9559.3,18925.6],[9556.5,18949],[9556.3,18962.3],[9558.1,18970.6],[9562.3,18980.6],[9566.7,18990.6],[9567.6,18992.7]]},
  {name:'Leirdalen',half:2.6,line:[[9567.8,19108.1],[9564.8,19120.2],[9562.2,19130.8],[9557.4,19141.1],[9551.6,19150.1],[9542,19163.7],[9533,19177.8],[9524.5,19192.3],[9520.4,19201.1],[9517.7,19210.9],[9517.2,19219.9],[9517.3,19232],[9518.6,19248.4],[9520.4,19263.3],[9522.3,19277.2],[9522.2,19290.6],[9521,19297.2],[9516.7,19310],[9510.7,19321.9],[9506.6,19328.1],[9498.2,19337.1],[9483.9,19353.2],[9474,19363.5],[9464.1,19372.5],[9455,19380.3],[9446.1,19390],[9438.2,19399.9],[9428.8,19415.6],[9421.7,19431],[9416.8,19441.5],[9410.9,19456.4],[9403,19474.2],[9396,19486.1],[9390.3,19493.6],[9383.6,19500.6],[9374.7,19509.4],[9359.2,19525.2],[9337.8,19546.7],[9329.8,19556.5],[9323.8,19566.2],[9317.5,19575.1],[9309.9,19584.2],[9293.4,19602.5],[9276.9,19617.4],[9260.8,19630.3],[9250.8,19637.5],[9237.5,19642.8],[9218.5,19649.9],[9190.9,19659.5],[9165.5,19670.3]]},
]
export const fellYards:[number,number][][]=[
  [[9102,19703],[9124,19700],[9138,19700],[9143,19716],[9137,19719],[9126,19731],[9110,19728]],
  [[9384,18494],[9397,18494],[9400,18514],[9390,18514],[9382,18504]],
]
// The ploughed ground lies in here, on posts 1 m apart: 128 at its edge and 16 more for each metre away from it, less inside.
const ends=[...fellRoads.flatMap(road=>road.line),...fellYards.flat()],[west,north]=[0,1].map(i=>Math.floor(Math.min(...ends.map(p=>p[i])))-14),[east,south]=[0,1].map(i=>Math.ceil(Math.max(...ends.map(p=>p[i])))+14)
export const PLOUGHED={x:west,z:north,w:east-west,h:south-north}
