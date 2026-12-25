import * as T from 'three/webgpu'
import {materialEnvIntensity,materialEnvRotation,modelNormalMatrix} from 'three/tsl'

// Most of what is in the picture stands still and shares its shader and material with others, yet three.js works out anew what the shader of
// each object reads, and compares all of it, in every picture. That took most of a frame. Here the first object of each kind, that is of
// one shader and one material, goes through all of it, and if nothing but its place had changed then the others of its kind are drawn as
// they were the last time, with their new place if they moved. Give it the renderer once.
//
// So whatever else differs from object to object and changes must be told by a node with `onObjectUpdate`, by the object's `onBeforeRender`
// or by the version of an attribute. And geometries in the scene keep their attributes: swap the geometry instead.

type Update={updateType:string,value?:unknown,scope?:string,update(frame:object):void}
type State={updateNodes:Update[],updateBeforeNodes:{updateBeforeType:string}[],updateAfterNodes:object[]}
type Attribute={version:number,data?:{version:number}}
type Uniform={nodeUniform:{node:object}}
type Binding={groupNode?:{shared:boolean},uniforms?:Uniform[],updateByType(uniform:Uniform):boolean,clearUpdateRanges():void}
type Drawn={getBindings():{bindings:Binding[]}[],geometry:object,drawRange:object,group:object|null,camera:T.Camera,getNodeBuilderState():State,getAttributes():Attribute[],getIndex():Attribute|null}
type Draw=[object:T.Mesh,material:T.Material,scene:T.Scene,camera:T.Camera,lights:object,group:object|null,clipping:{cacheKey:string}|null,pass?:string|null]
/** The parts of three.js's renderer that this stands in for, which are its own. */
type Inside={
  _renderObjectDirect(...draw:Draw):void
  _currentRenderContext:object
  _currentSourceMaterial:T.Material|null
  _currentRenderBundle:object|null
  _objects:{get(...of:[T.Mesh,T.Material,T.Scene,T.Camera,object,object,Draw[6],Draw[7]]):Drawn,_renderObjects:Set<Drawn>}
  _nodes:{nodeFrame:{renderId:number,object:object},needsRefresh(of:Drawn):number}&Record<'updateBefore'|'updateForRender'|'updateAfter',(of:Drawn)=>void>
  _geometries:{updateForRender(of:Drawn):void}
  _bindings:Record<'updateForRender'|'updateSharedForRender',(of:Drawn)=>void>
  _pipelines:{updateForRender(of:Drawn):void,isReady(of:Drawn):boolean}
  backend:{draw(of:Drawn,info:object):void,updateBinding(binding:Binding):void,updateBindings(group:{bindings:Binding[]},...rest:unknown[]):void}
  info:object
}
/** What is to be drawn in a picture, and how near the nearest of its material is. */
type Item={material:T.Material,groupOrder:number,renderOrder:number,z:number,id:number,front?:number}
/** All objects of one shader and one material in one kind of picture. `stamp` counts how often what they share has changed, and `render` is the last picture in which that was looked at. */
type Kind={render:number,stamp:number}
type Known={of:Drawn,matrices:[Binding,Uniform[]][],kind:Kind|undefined,stamp:number,material:T.Material,version:number,geometry:object,index:object|null,lights:object,clipping:string,attributes:Attribute[],versions:number,place:Float64Array}

/** Whether a node works out an object's place. */
const places=(node:Update)=>node===modelNormalMatrix||node instanceof T.ModelNode&&node.scope==='worldMatrix'
// The matrices of textures are the texture's.
const alike=(node:Update)=>node.updateType!=='object'||places(node)||node===materialEnvIntensity||node===materialEnvRotation||node.value instanceof T.Matrix3||
  node instanceof T.MaterialReferenceNode||node instanceof T.UniformGroupNode||node instanceof T.ReferenceNode&&!!node.object
/** Whether the objects of a shader differ in no more than their place. */
const plain=({updateNodes,updateBeforeNodes,updateAfterNodes}:State)=>!updateAfterNodes.length&&updateBeforeNodes.every(n=>n.updateBeforeType!=='object')&&updateNodes.every(alike)

const {onBeforeRender}=T.Object3D.prototype
function versions(attributes:Attribute[],index:Attribute|null){
  let sum=index?.version??0
  for(const a of attributes)sum+=(a.data??a).version
  return sum
}
function moved(place:Float64Array,{elements}:T.Matrix4){
  for(let i=0;i<16;i++)if(place[i]!==elements[i])return true
  return false
}

// No mesh here has several materials.
const single=(o:T.Object3D):o is T.Mesh<T.BufferGeometry,T.Material>=>o instanceof T.Mesh
type List={opaque:Item[],pushLight(light:T.Light):void}
/**
 * What shares a material is drawn one after the other, since a change of shader is dear, and the material that comes nearest first, since it
 * hides the rest. The sun's view of the scene, which is drawn in the midst of the player's, takes what casts shadows from that and looks for none itself.
 */
export class Sorted extends T.StandardDrawingPipeline{
  fronts=new Map<T.Material,number>()
  walked:T.Object3D|undefined
  casters:(T.Mesh<T.BufferGeometry,T.Material>|T.Light)[]=[]
  project(o:T.Object3D,camera:T.Camera,order:number,list:List,clipping:Parameters<T.StandardDrawingPipeline['pushRenderItem']>[7]){
    if(o instanceof T.Scene){
      if(o===this.walked&&camera instanceof T.OrthographicCamera){
        for(const c of this.casters)if(c.layers.test(camera.layers)){
          if(c instanceof T.Light)list.pushLight(c)
          else if(!this.isCulled(c,camera))this.pushRenderItem(list,c,c.geometry,c.material,0,0,null,clipping)
        }
        return
      }
      this.walked=o;this.casters.length=0
    }else if(o.visible&&(o instanceof T.Light||o.castShadow&&single(o)&&o.material.visible))this.casters.push(o)
    super.project(o,camera,order,list,clipping)
  }
  finishRenderList(list:List){
    super.finishRenderList(list)
    const {fronts}=this,{opaque}=list
    fronts.clear()
    for(const {material,z} of opaque)fronts.set(material,Math.min(z,fronts.get(material)??z))
    for(const item of opaque)item.front=fronts.get(item.material)
  }
}

export function quicken(renderer:T.WebGPURenderer){
  const r=renderer as unknown as Inside,{backend}=r
  if(!('device' in backend))return
  // How many buffers and textures of single objects have been written so far.
  let written=0
  const {updateBinding,updateBindings}=backend
  backend.updateBinding=binding=>{if(!binding.groupNode?.shared)written++;updateBinding.call(backend,binding)}
  backend.updateBindings=(group,...rest)=>{if(!group.bindings[0].groupNode?.shared)written++;updateBindings.call(backend,group,...rest)}
  function move({of,matrices,place}:Known,object:T.Mesh){
    place.set(object.matrixWorld.elements)
    r._nodes.nodeFrame.object=object
    for(const node of of.getNodeBuilderState().updateNodes)if(places(node))node.update(r._nodes.nodeFrame)
    for(const [binding,uniforms] of matrices){
      let any=false
      for(const u of uniforms)any=binding.updateByType(u)||any
      if(any)updateBinding.call(backend,binding)
      binding.clearUpdateRanges()
    }
  }
  renderer.setOpaqueSort(((a:Item,b:Item)=>a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder||a.front!-b.front!||a.material.id-b.material.id||a.z-b.z||a.id-b.id) as Parameters<typeof renderer.setOpaqueSort>[0])
  const pictures=new WeakMap<object,{known:WeakMap<T.Mesh,Known>,kinds:WeakMap<State,WeakMap<T.Material,Kind>>}>()
  const direct=r._renderObjectDirect
  r._renderObjectDirect=function(...draw){
    const [object,material,scene,camera,lights,group,clipping,pass]=draw,context=r._currentRenderContext
    if(pass||group||object instanceof T.QuadMesh||r._currentRenderBundle||object.onBeforeRender!==onBeforeRender||object instanceof T.SkinnedMesh||object.morphTargetInfluences){direct.apply(r,draw);return}
    let picture=pictures.get(context)
    if(!picture)pictures.set(context,picture={known:new WeakMap,kinds:new WeakMap})
    const own=r._currentSourceMaterial??material,{geometry}=object,{renderId}=r._nodes.nodeFrame,was=picture.known.get(object)
    const same=was&&was.material===own&&was.version===own.version&&was.geometry===geometry&&was.index===geometry.index&&was.lights===lights&&was.clipping===(clipping?.cacheKey??'')&&r._objects._renderObjects.has(was.of)
    const still=same&&!!was.kind&&was.versions===versions(was.attributes,was.index as Attribute|null)
    if(still&&moved(was.place,object.matrixWorld))move(was,object)
    if(still&&was.kind!.render===renderId&&was.stamp===was.kind!.stamp){
      was.of.camera=camera
      backend.draw(was.of,r.info)
      return
    }
    // As three.js does it.
    const of=r._objects.get(object,material,scene,camera,lights,context,clipping,pass)
    of.drawRange=geometry.drawRange;of.group=group
    const refresh=r._nodes.needsRefresh(of)
    if(refresh)r._nodes.updateBefore(of)
    const before=written
    if(refresh===FULL&&!still)r._geometries.updateForRender(of)
    if(refresh){r._nodes.updateForRender(of);r._bindings[refresh===FULL?'updateForRender':'updateSharedForRender'](of)}
    r._pipelines.updateForRender(of)
    if(!r._pipelines.isReady(of))return
    backend.draw(of,r.info)
    if(refresh)r._nodes.updateAfter(of)
    let kind=same&&was.of===of?was.kind:undefined
    if(!kind){
      const state=of.getNodeBuilderState()
      if(plain(state)){
        let kinds=picture.kinds.get(state)
        if(!kinds)picture.kinds.set(state,kinds=new WeakMap)
        kind=kinds.get(own)
        if(!kind)kinds.set(own,kind={render:-1,stamp:0})
      }
    }
    if(kind&&still&&kind.render!==renderId){
      if(written!==before||was.stamp!==kind.stamp)kind.stamp++
      kind.render=renderId
    }
    const attributes=of.getAttributes(),index=geometry.index,known=was??{place:new Float64Array(16)} as Known
    if(kind&&known.of!==of){
      const worlds=new Set<object>([modelNormalMatrix,...of.getNodeBuilderState().updateNodes.filter(places).map(node=>(node as {uniformNode?:object}).uniformNode!)])
      known.matrices=of.getBindings().flatMap(({bindings})=>bindings.filter(b=>b.uniforms&&!b.groupNode?.shared).map((b):[Binding,Uniform[]]=>[b,b.uniforms!.filter(({nodeUniform:{node}})=>worlds.has(node))]))
    }
    Object.assign(known,{of,kind,stamp:kind?.render===renderId?kind.stamp:-1,material:own,version:own.version,geometry,index,lights,clipping:clipping?.cacheKey??'',attributes,versions:versions(attributes,index)})
    known.place.set(object.matrixWorld.elements)
    if(!was)picture.known.set(object,known)
  }
}
/** What three.js calls the refresh of all that an object has; the other is that of what all objects share. */
const FULL=2
