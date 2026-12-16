// Three.js addons import 'three'. Resolve it to the WebGPU build so the game and the addons share
// one copy of the classes; mixing the two builds breaks instanceof checks inside the renderer.
export default {
  resolve: {alias: [{find: /^three$/, replacement: 'three/webgpu'}]},
}
