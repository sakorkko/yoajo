import * as T from 'three/webgpu'
import {texture} from 'three/tsl'
import FSR1Node from 'three/addons/tsl/display/FSR1Node.js'

// AMD's FSR 1: the scene is drawn small and enlarged along its edges, then sharpened. three.js has both steps, but draws the
// second one off the screen and copies it. Here it goes straight to the canvas, and what lies between takes 4 bytes a pixel, not 8.

// How much less than the most to sharpen, in halvings. More of it makes wires, railings and grass glitter.
const SOFTER=.9
class Upscale extends FSR1Node{
  declare _easuRT:T.RenderTarget
  declare _easuMaterial:T.NodeMaterial
  declare _rcasMaterial:T.NodeMaterial
  private quad=new T.QuadMesh(new T.NodeMaterial())
  private size=new T.Vector2()
  constructor(from:T.Texture){
    super(texture(from),SOFTER)
    this._easuRT.texture.type=T.UnsignedByteType
  }
  setup(builder:T.NodeBuilder){
    super.setup(builder)
    return this._rcasMaterial.fragmentNode
  }
  updateBefore({renderer}:T.NodeFrame){
    if(!renderer)return false
    renderer.getDrawingBufferSize(this.size)
    this._easuRT.setSize(this.size.x,this.size.y)
    this.quad.material=this._easuMaterial
    renderer.setRenderTarget(this._easuRT);this.quad.render(renderer);renderer.setRenderTarget(null)
    return true
  }
}

/** Returns what draws the scene at `scale` of the canvas's width and height. At 1 that is the renderer's own way and nothing else. */
export function createUpscaler(renderer:T.WebGPURenderer){
  // In the screen's colours, which FSR is made for.
  const small=new T.RenderTarget(1,1,{depthBuffer:false}),size=new T.Vector2(),material=new T.NodeMaterial(),quad=new T.QuadMesh(material)
  material.fragmentNode=new Upscale(small.texture)
  return (scene:T.Scene,camera:T.Camera,scale:number)=>{
    if(scale===1){renderer.render(scene,camera);return}
    renderer.getDrawingBufferSize(size)
    small.setSize(Math.round(size.x*scale),Math.round(size.y*scale))
    renderer.setOutputRenderTarget(small);renderer.render(scene,camera);renderer.setOutputRenderTarget(null)
    const space=renderer.outputColorSpace
    renderer.outputColorSpace=T.LinearSRGBColorSpace;quad.render(renderer);renderer.outputColorSpace=space
  }
}
