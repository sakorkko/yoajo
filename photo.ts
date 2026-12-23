import * as T from 'three/webgpu'
import {download, stamp} from './card.js'
import {look} from './graphics.js'
import {apply, decimal, put} from './i18n.js'

export type PhotoDeps = {
  canvas: HTMLCanvasElement
  camera: T.PerspectiveCamera
  renderer: T.WebGPURenderer
  hud: HTMLElement
  groundHeight: (x: number, z: number, y?: number) => number
  anchor: () => T.Vector3
  render: () => void
  // Asks the owner to leave photo mode; it calls exit().
  close: () => void
}

const MAX_RADIUS = 150, GROUND_PAD = .35, MOVE_SPEED = 14
const LOOK_SENS = .0042, TOUCH_LOOK = .005, TOUCH_PAN = .045
const PINCH_FOV = .11, WHEEL_FOV = .028
const FOV_MIN = 18, FOV_MAX = 100, ROLL_MAX = 45, EXP_MIN = .4, EXP_MAX = 2.4
const {clamp, damp, degToRad} = T.MathUtils

/** The picture as it is on the screen, with the cinema's bars if they are on. */
function framed(canvas: HTMLCanvasElement) {
  if (!look.bars) return canvas
  const {width, height} = canvas, copy = document.createElement('canvas'), c = copy.getContext('2d')!
  const bar = clamp(height / 2 - width / 4.78, 0, height * .16)
  copy.width = width; copy.height = height
  c.fillRect(0, 0, width, height)
  c.drawImage(canvas, 0, bar, width, height - 2 * bar, 0, bar, width, height - 2 * bar)
  return copy
}

export function createPhoto(deps: PhotoDeps) {
  const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
  const panel = document.createElement('section')
  panel.id = 'photo-panel'
  panel.hidden = true
  panel.dataset.i18nAria = 'photoMode'
  panel.innerHTML = `<div class="photo-head"><span class="label" data-i18n="photo"></span><div class="photo-actions"><button id="photo-hide" type="button" data-i18n="hide" data-i18n-title="hideTitle"></button><button id="photo-reset" type="button" data-i18n="resetPhoto" data-i18n-title="resetTitle"></button><button id="photo-save" type="button" data-i18n="save" data-i18n-title="saveTitle"></button><button id="photo-close" type="button" data-i18n="done" data-i18n-title="doneTitle"></button></div></div><div class="photo-sliders"><label><span data-i18n="fov"></span><input id="photo-fov" type="range" min="${FOV_MIN}" max="${FOV_MAX}" step="1"><output id="photo-fov-val"></output></label><label><span data-i18n="roll"></span><input id="photo-roll" type="range" min="${-ROLL_MAX}" max="${ROLL_MAX}" step="1"><output id="photo-roll-val"></output></label><label><span data-i18n="light"></span><input id="photo-exp" type="range" min="${EXP_MIN}" max="${EXP_MAX}" step="0.05"><output id="photo-exp-val"></output></label></div>`
  document.body.append(panel)
  apply(document.body)

  const q = <E extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<E>(`#${id}`)!
  const hideBtn = q<HTMLButtonElement>('photo-hide'), resetBtn = q<HTMLButtonElement>('photo-reset')
  const saveBtn = q<HTMLButtonElement>('photo-save'), closeBtn = q<HTMLButtonElement>('photo-close')
  const fovIn = q<HTMLInputElement>('photo-fov'), fovVal = q('photo-fov-val')
  const rollIn = q<HTMLInputElement>('photo-roll'), rollVal = q('photo-roll-val')
  const expIn = q<HTMLInputElement>('photo-exp'), expVal = q('photo-exp-val')

  let active = false, hudHidden = false
  const savedPos = new T.Vector3(), savedQuat = new T.Quaternion(), dir = new T.Vector3()
  let savedFov = 54, savedExposure = 1, savedTone: T.ToneMapping = T.NoToneMapping, savedHudHidden = false
  let savedView: NonNullable<T.PerspectiveCamera['view']> | null = null

  const pos = new T.Vector3(), vel = new T.Vector3()
  const fwd = new T.Vector3(), right = new T.Vector3(), move = new T.Vector3()
  const euler = new T.Euler(0, 0, 0, 'YXZ')
  let yaw = 0, pitch = 0, roll = 0, fov = 54, exposure = 1, baseFov = 54, baseExp = 1, maxR = MAX_RADIUS
  const keys = new Set<string>(), pointers = new Map<number, {x: number, y: number}>()
  let tap: {id: number, x: number, y: number, moved: boolean} | null = null
  let prevMid: {x: number, y: number} | null = null, prevDist: number | null = null
  let saveTimer: number | undefined

  function syncSliders() {
    fovIn.value = String(Math.round(fov)); fovVal.textContent = `${Math.round(fov)}°`
    rollIn.value = String(Math.round(roll)); rollVal.textContent = `${Math.round(roll)}°`
    expIn.value = exposure.toFixed(2); expVal.textContent = decimal(exposure, 2)
  }
  const setHudHidden = (on: boolean) => { hudHidden = on; panel.hidden = !active || on }

  function applyCamera() {
    const a = deps.anchor()
    const dx = pos.x - a.x, dy = pos.y - a.y, dz = pos.z - a.z, d = Math.hypot(dx, dy, dz)
    if (d > maxR) pos.set(a.x + dx * maxR / d, a.y + dy * maxR / d, a.z + dz * maxR / d)
    const floor = deps.groundHeight(pos.x, pos.z, pos.y) + GROUND_PAD
    if (pos.y < floor) pos.y = floor
    deps.camera.position.copy(pos)
    euler.set(pitch, yaw, degToRad(roll), 'YXZ')
    deps.camera.quaternion.setFromEuler(euler)
    if (deps.camera.fov !== fov) { deps.camera.fov = fov; deps.camera.updateProjectionMatrix() }
    deps.renderer.toneMapping = savedTone === T.NoToneMapping && exposure !== 1 ? T.LinearToneMapping : savedTone
    deps.renderer.toneMappingExposure = exposure
  }

  function save() {
    applyCamera()
    // Render and read back in the same task so WebGPU's swapchain buffer still holds the frame.
    deps.render()
    const name = stamp()
    const done = (label: 'save' | 'saved' | 'error') => {
      put(saveBtn, label)
      clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => put(saveBtn, 'save'), 1400)
    }
    framed(deps.canvas).toBlob(blob => {
      if (!blob) { done('error'); return }
      if (touch && typeof navigator.canShare === 'function') {
        const file = new File([blob], name, {type: 'image/png'})
        if (navigator.canShare({files: [file]})) {
          navigator.share({files: [file], title: name}).then(
            () => done('saved'),
            err => {
              const aborted = (err as DOMException)?.name === 'AbortError'
              if (!aborted) download(blob, name)
              done(aborted ? 'save' : 'saved')
            },
          )
          return
        }
      }
      download(blob, name)
      done('saved')
    }, 'image/png')
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!active) return
    if (hudHidden) { if (!e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); setHudHidden(false) } return }
    if (e.code === 'Escape' || e.code === 'KeyO') { e.preventDefault(); e.stopImmediatePropagation(); deps.close(); return }
    if (e.code === 'KeyU' || e.code === 'KeyH') { e.preventDefault(); e.stopImmediatePropagation(); setHudHidden(true); return }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space'].includes(e.code) || e.code.startsWith('Arrow') || e.code.startsWith('Shift')) {
      e.preventDefault(); e.stopImmediatePropagation(); keys.add(e.code)
    }
  }
  const onKeyUp = (e: KeyboardEvent) => { if (active) keys.delete(e.code) }
  const twoFinger = () => {
    const [a, b] = [...pointers.values()]
    return {mid: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, dist: Math.hypot(a.x - b.x, a.y - b.y)}
  }
  function onPointerDown(e: PointerEvent) {
    if (!active) return
    deps.canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY})
    if (pointers.size === 1) { tap = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false}; prevMid = prevDist = null }
    else if (pointers.size === 2) { tap = null; const g = twoFinger(); prevMid = g.mid; prevDist = g.dist }
  }
  function onPointerMove(e: PointerEvent) {
    if (!active) return
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y
    prev.x = e.clientX; prev.y = e.clientY
    if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap.moved = true
    if (pointers.size === 1) {
      const s = e.pointerType === 'touch' ? TOUCH_LOOK : LOOK_SENS
      yaw -= dx * s
      pitch = clamp(pitch - dy * s, -1.45, 1.45)
    } else if (pointers.size === 2) {
      const g = twoFinger()
      if (prevMid && prevDist !== null) {
        const mdx = g.mid.x - prevMid.x, mdy = g.mid.y - prevMid.y
        const s = Math.sin(yaw), c = Math.cos(yaw)
        // Right is (c, 0, -s) and forward is (-s, 0, -c): drag right moves left, drag down moves back.
        pos.x += (-mdx * c + mdy * s) * TOUCH_PAN
        pos.z += (mdx * s + mdy * c) * TOUCH_PAN
        const next = clamp(fov - (g.dist - prevDist) * PINCH_FOV, FOV_MIN, FOV_MAX)
        if (next !== fov) { fov = next; syncSliders() }
      }
      prevMid = g.mid; prevDist = g.dist
    }
  }
  function onPointerUp(e: PointerEvent) {
    if (!active) return
    pointers.delete(e.pointerId)
    if (hudHidden && tap && tap.id === e.pointerId && !tap.moved) setHudHidden(false)
    if (pointers.size < 2) prevMid = prevDist = null
    if (!pointers.size) tap = null
  }
  const onWheel = (e: WheelEvent) => {
    if (!active) return
    e.preventDefault()
    fov = clamp(fov + e.deltaY * WHEEL_FOV, FOV_MIN, FOV_MAX)
    syncSliders()
  }
  const onBlur = () => { keys.clear(); pointers.clear(); prevMid = prevDist = null; tap = null }

  fovIn.oninput = () => { fov = Number(fovIn.value); fovVal.textContent = `${Math.round(fov)}°` }
  rollIn.oninput = () => { roll = Number(rollIn.value); rollVal.textContent = `${Math.round(roll)}°` }
  expIn.oninput = () => { exposure = Number(expIn.value); expVal.textContent = decimal(exposure, 2) }
  hideBtn.onclick = () => setHudHidden(true)
  resetBtn.onclick = () => { fov = baseFov; roll = 0; exposure = baseExp; syncSliders() }
  saveBtn.onclick = save
  closeBtn.onclick = deps.close

  let ac: AbortController | undefined
  function listen(on: boolean) {
    ac?.abort(); ac = undefined
    if (!on) return
    ac = new AbortController()
    const {signal} = ac
    window.addEventListener('keydown', onKeyDown, {capture: true, signal})
    window.addEventListener('keyup', onKeyUp, {capture: true, signal})
    window.addEventListener('blur', onBlur, {signal})
    deps.canvas.addEventListener('pointerdown', onPointerDown, {signal})
    deps.canvas.addEventListener('pointermove', onPointerMove, {signal})
    deps.canvas.addEventListener('pointerup', onPointerUp, {signal})
    deps.canvas.addEventListener('pointercancel', onPointerUp, {signal})
    deps.canvas.addEventListener('wheel', onWheel, {passive: false, signal})
  }

  function enter() {
    if (active) return
    active = true
    savedPos.copy(deps.camera.position)
    savedQuat.copy(deps.camera.quaternion)
    savedFov = deps.camera.fov
    savedExposure = deps.renderer.toneMappingExposure ?? 1
    savedTone = deps.renderer.toneMapping
    savedHudHidden = deps.hud.hidden
    savedView = deps.camera.view?.enabled ? {...deps.camera.view} : null

    pos.copy(savedPos); vel.set(0, 0, 0)
    deps.camera.getWorldDirection(dir)
    yaw = Math.atan2(-dir.x, -dir.z)
    pitch = Math.asin(clamp(dir.y, -1, 1))
    roll = 0
    fov = baseFov = clamp(savedFov, FOV_MIN, FOV_MAX)
    exposure = baseExp = clamp(savedExposure, EXP_MIN, EXP_MAX)
    maxR = Math.max(MAX_RADIUS, pos.distanceTo(deps.anchor()))
    deps.camera.clearViewOffset()
    syncSliders()

    deps.hud.hidden = true
    setHudHidden(false)
    onBlur()
    listen(true)
    applyCamera()
  }

  function exit() {
    if (!active) return
    active = false
    listen(false)
    onBlur()
    clearTimeout(saveTimer)
    put(saveBtn, 'save')

    deps.camera.position.copy(savedPos)
    deps.camera.quaternion.copy(savedQuat)
    deps.camera.fov = savedFov
    if (savedView) deps.camera.setViewOffset(savedView.fullWidth, savedView.fullHeight, savedView.offsetX, savedView.offsetY, savedView.width, savedView.height)
    else deps.camera.clearViewOffset()
    deps.camera.updateProjectionMatrix()
    deps.renderer.toneMapping = savedTone
    deps.renderer.toneMappingExposure = savedExposure

    panel.hidden = true
    deps.hud.hidden = savedHudHidden
  }

  function update(dt: number) {
    if (!active) return
    const f = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'))
    const r = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
    const u = Number(keys.has('KeyE') || keys.has('Space')) - Number(keys.has('KeyQ') || keys.has('ShiftLeft') || keys.has('ShiftRight'))
    move.set(0, 0, 0)
    if (f) { euler.set(pitch, yaw, 0, 'YXZ'); move.addScaledVector(fwd.set(0, 0, -1).applyEuler(euler), f) }
    if (r) { euler.set(0, yaw, 0, 'YXZ'); move.addScaledVector(right.set(1, 0, 0).applyEuler(euler), r) }
    if (u) move.y += u
    if (move.lengthSq() > 1) move.normalize()
    const step = Math.min(dt, .1)
    vel.set(damp(vel.x, move.x * MOVE_SPEED, 10, step), damp(vel.y, move.y * MOVE_SPEED, 10, step), damp(vel.z, move.z * MOVE_SPEED, 10, step))
    pos.addScaledVector(vel, step)
    applyCamera()
  }

  return {enter, exit, update}
}
