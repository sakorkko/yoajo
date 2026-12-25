import * as T from 'three/webgpu'
import type {Solid} from '../map/collide.js'
import type {models as loaded} from '../render/models.js'
import {frost} from '../weather/season.js'
import type {SpeedCamera} from './speedCameras.js'
import {groundHeight} from '../map/surfaces.js'

// The police's unmarked black van. It stands by one of these roads, another one each time the game starts, and takes
// speeders' pictures through its rear window. It never moves or gives chase.
const spots:SpeedCamera[]=[
  {x:7572.7,z:-6535.4,heading:61,road:6.04},
  {x:8322.7,z:-7107.8,heading:230,road:6.04},
  {x:7010.5,z:-6167.7,heading:53,road:6.09,limit:100},
  {x:14488.2,z:-8612.2,heading:60,road:6.04},
  {x:1329.4,z:-159.5,heading:18,road:5.24,limit:60,street:'Itäpuolentie'},
  {x:1571.0,z:-897.9,heading:199,road:5.24,limit:60,street:'Itäpuolentie'},
  {x:8383.9,z:-4381.3,heading:48,road:5.79,limit:60,street:'Itäpuolentie'},
  {x:15958.8,z:-6381.0,heading:67,road:5.79,limit:60,street:'Itäpuolentie'},
  {x:-232.2,z:410.4,heading:197,road:4.94,limit:60,street:'Paakkolantie'},
  {x:-487.1,z:1072.6,heading:190,road:5.24,limit:60,street:'Paakkolantie'},
]
/** The spots, each with its lens in the rear window as (x, z). */
export const vanSpots:SpeedCamera[]=spots.map(spot=>({...spot,van:true}))
/** Where the van stands on this visit. `?van=2` picks a spot. For the tests it is always the one that is hardest to drive past. */
export const policeVan=vanSpots[Number(new URLSearchParams(location.search).get('van')??(import.meta.env.MODE==='test'?8:Math.floor(Math.random()*vanSpots.length)))]??vanSpots[0]

// The middle of the van is this far ahead of the lens and to its left.
const AHEAD=2.95,LEFT=.29
function middle({x,z,heading}:SpeedCamera){
  const a=heading*Math.PI/180,u=Math.sin(a),w=-Math.cos(a)
  return {x:x+u*AHEAD+w*LEFT,z:z+w*AHEAD-u*LEFT,u,w,a}
}
/** The van as something that stands on the road, for whoever drives past. */
export function vanBody(){const {x,z,a}=middle(policeVan);return {x,z,angle:a,half:2.97}}
export function vanSolid(spot:SpeedCamera):Solid{
  const {x,z,a}=middle(spot)
  return [x,z,2.02,5.93,2.7,a]
}
// The ground under its wheels, front and rear, left and right, measured before the van itself is put on the map as something solid.
const wheels=[[1.98,-.87],[1.98,.87],[-1.68,-.87],[-1.68,.87]].map(([f,r])=>{const {x,z,u,w}=middle(policeVan);return groundHeight(x+u*f-w*r,z+w*f+u*r)})
export function addPoliceVan(scene:T.Scene,models:typeof loaded){
  // It rests on its wheels, whatever the slope.
  const {x,z,u,w}=middle(policeVan),group=new T.Group(),[fl,fr,rl,rr]=wheels
  const back=new T.Vector3(-u*3.66,(rl+rr-fl-fr)/2,-w*3.66).normalize(),right=new T.Vector3(-w*1.74,(fr+rr-fl-rl)/2,u*1.74)
  const up=back.clone().cross(right).normalize()
  group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(up.clone().cross(back),up,back))
  group.position.set(x,(fl+fr)/2*.46+(rl+rr)/2*.54,z)
  const black=new T.MeshStandardMaterial({color:0x07080a,metalness:.3,roughness:.26})
  frost(black)
  for(const {geometry,material} of models['police-van']){
    const mesh=new T.Mesh(geometry,material.name==='paint'?black:material)
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh)
  }
  scene.add(group);group.updateMatrixWorld(true)
  group.traverse(o=>{o.matrixAutoUpdate=false})
}
