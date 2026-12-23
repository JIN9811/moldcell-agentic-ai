import layout from './layout.json' with { type: 'json' }
import * as T from 'three'
import { inspectFrame } from './vision.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { V, pi, shadow } from './geometry.js'
import { buildRobot, BASE, PICK, DROP, HOME } from './robot.js'
import { workshop, fixtures, NESTS, feeder, FEED_START } from './plant.js'
import { vessel, specimens, partLabel } from './specimen.js'
import { press } from './machine.js'

export const grades = ['OK', 'NG', 'HOLD']
export const labels = {
  OK: 'Pass',
  SHORT: 'Short shot',
  FLASH: 'Flash',
  SINK: 'Sink mark',
  HOLD: 'Hold',
}
export const defaults = { pressure: 120, speed: 80, pack: 60, temp: 240 }
export const ranges = {
  pressure: [60, 160],
  speed: [30, 125],
  pack: [20, 90],
  temp: [185, 275],
}
export const rules = {
  SHORT:
    'Short shot when pressure < 100 MPa or temperature < 210 °C. Increase a low setting.',
  FLASH:
    'Flash when speed > 100 mm/s or pressure > 145 MPa. Reduce a high setting.',
  SINK: 'Sink mark when pack < 45 MPa. Increase holding pressure.',
  HOLD: 'Multiple findings require review. Change one factor per trial.',
}
function advise(p, findings) {
  const items = []
  if (findings.includes('SHORT') && p.pressure < 100)
    items.push('Injection pressure ↑')
  if (findings.includes('SHORT') && p.temp < 210)
    items.push('Melt temperature ↑')
  if (findings.includes('FLASH') && p.pressure > 145)
    items.push('Injection pressure ↓')
  if (findings.includes('FLASH') && p.speed > 100)
    items.push('Injection speed ↓')
  if (findings.includes('SINK') && p.pack < 45) items.push('Holding pressure ↑')
  return items.join(' · ')
}
function mouldGeometry(p) {
  const list = []
  if (p.pressure < 100 || p.temp < 210) list.push('SHORT')
  if (p.speed > 100 || p.pressure > 145) list.push('FLASH')
  if (p.pack < 45) list.push('SINK')
  return list.join('+') || 'OK'
}
const viewpoints = {
  'Cell overview': [[-0.87, 1.27, 1.84], [-0.163, 0.783, -0.16], 38.2],
  'Inspection station': [[-0.383, 1.216, 0.168], [-0.089, 0.641, -0.133], 32],
  Front: [[-0.196, 1.055, 1.815], [-0.197, 0.828, -0.21], 38],
  'Sorting jigs': [[-0.275, 1.22, 1.063], [-0.133, 0.51, 0.21], 34],
  Robot: [[-0.46, 1.15, 0.94], [0.12, 0.91, -0.11], 39],
  'Wrist mount': [[0.178, 0.631, 0.102], [-0.089, 0.835, -0.096], 31],
  Press: [[-4.8, 2.75, 1.55], [-0.31, 1.15, -3.95], 34],
  'Transfer line': [[-2.97, 3.54, 2.31], [0.04, 0.72, -1.62], 46],
  'Cell layout': [[0.24, 7.95, -1.9], [0.24, 0.02, -1.91], 45],
  'Top view': [[0, 3.62, 0.028], [-0.187, 0.54, 0.015], 39],
}
export const views = Object.keys(viewpoints)
const mix = (a, b, t) => a + (b - a) * t
const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => {
  let t = clamp(x)
  return t * t * (3 - 2 * t)
}
export async function createCell(canvas, monitor, notify, overlay) {
  const scene = new T.Scene()
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  })
  renderer.setPixelRatio(1)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const camera = new T.PerspectiveCamera(33, 1, 0.01, 45)
  const orbit = new OrbitControls(camera, canvas)
  orbit.minDistance = 0.18
  orbit.maxDistance = 14
  orbit.maxPolarAngle = pi * 0.8
  orbit.enableDamping = false
  orbit.zoomToCursor = true
  const sky = new T.Color('#b7c0c9')
  scene.background = sky
  scene.fog = new T.FogExp2(sky, 0.034)
  const pmrem = new T.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const map = pmrem.fromScene(studio, 0.025, 0.1, 100, { size: 128 })
  scene.environment = map.texture
  studio.dispose()
  pmrem.dispose()
  scene.environmentIntensity = 0.41
  const hemi = new T.HemisphereLight(0xdce8ff, 0xb8b3aa, 0.22)
  scene.add(hemi)
  const key = new T.DirectionalLight(0xfff1db, 1.68)
  key.position.set(-3.2, 6.5, 3.4)
  key.castShadow = true
  Object.assign(key.shadow.camera, {
    left: -1.9,
    right: 1.9,
    bottom: -1.75,
    top: 1.96,
    near: 3,
    far: 13,
  })
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.00018
  key.shadow.normalBias = 0.0016
  key.shadow.radius = 2
  scene.add(key)
  const fill = new T.DirectionalLight(0xd4eaff, 0.7)
  fill.position.set(3, 4, -3)
  scene.add(fill)
  const loader = new GLTFLoader(),
    assets = {}
  await Promise.all(
    ['arm', 'grip', 'vision', 'imm'].map(async (n) => {
      const gltf = await loader.loadAsync(
        window.moldFiles?.[n] || './models/' + n + '.glb',
      )
      assets[n] = gltf.scene
    }),
  )
  const roof = workshop(scene)
  const animateMachine = press(scene, assets.imm),
    feed = feeder(scene)
  const jig = fixtures(scene),
    plates = jig.pins
  const robot = buildRobot(scene, assets)
  const hmi = scene.getObjectByName('PressHMI')
  const p = V()
  const project = (point) => {
    p.copy(point).project(camera)
    return [(p.x + 1) * 0.5, (1 - p.y) * 0.5, p.z >= -1 && p.z <= 1]
  }
  const shade = shadow(
    scene,
    PICK.x,
    PICK.y - 0.0096,
    PICK.z,
    0.128,
    0.133,
    0.76,
  )
  const objects = new Map()
  let previewFrame = null
  function model(code) {
    if (!objects.has(code)) {
      const item = specimens.includes(code)
        ? vessel(code)
        : vessel(specimens[0], null, code)
      item.visible = false
      scene.add(item)
      objects.set(code, item)
    }
    return objects.get(code)
  }
  function previewSpecimen(frame) {
    if (
      !specimens.includes(frame) ||
      busy ||
      !['READY', 'SORTED'].includes(phase)
    )
      return
    previewFrame = frame
    placeModel(frame)
    emit()
  }
  let specimen = null,
    comparison = null
  let part = model('OK'),
    dirty = true,
    shadows = true,
    updateEye = true,
    raf = 0,
    destroyed = false,
    lastEye = 0
  const eye = monitor.getContext('2d', {
    alpha: false,
    willReadFrequently: true,
  })
  let generation = 0,
    task = null,
    phase = 'READY',
    paused = false,
    busy = false,
    active = false,
    review = null,
    destination = null,
    sample = null,
    progress = null,
    currentView = views[0]
  let counts = [0, 0, 0],
    params = { ...defaults },
    shots = 0,
    logs = [],
    seq = 0,
    grip = 0,
    position = HOME.clone(),
    connection
  const placed = NESTS.map(() => [])
  // Live jig contents are independent of lifetime deposit counters.
  function jigState() {
    return {
      occupied: Object.fromEntries(grades.map((g, k) => [g, placed[k].length])),
      shot_ids: Object.fromEntries(
        grades.map((g, k) => [g, placed[k].map((item) => item.userData.shot)]),
      ),
      capacity: Object.fromEntries(grades.map((g, k) => [g, NESTS[k].length])),
    }
  }
  function clearJigs(target) {
    if (target !== 'ALL' && !grades.includes(target)) throw Error('Unknown jig')
    if (busy && phase === 'HELD')
      throw Error('A transfer is in progress. Retry after placement.')
    const before = jigState()
    grades.forEach((g, k) => {
      if (target === 'ALL' || target === g) unload(k)
    })
    const after = jigState()
    invalidate(true)
    log(
      'Jigs · ' +
        target +
        ' · unloaded ' +
        grades.reduce(
          (total, g) => total + before.occupied[g] - after.occupied[g],
          0,
        ),
    )
    return { before, after, shots, counts: [...counts] }
  }
  function unload(k) {
    for (const item of placed[k]) scene.remove(item)
    placed[k].length = 0
    NESTS[k].forEach((_, i) => jig.light(k, i, 0))
  }
  const owner =
    globalThis.crypto?.randomUUID?.() || String(performance.timeOrigin)
  let connected = false
  const state = () => ({
    connected,
    specimen,
    busy,
    paused,
    motion: {
      position: position.toArray(),
      grip,
      segmentMs: task?.elapsed ?? null,
    },
    phase,
    review,
    destination,
    reading: sample && !review ? sample.metrics : null,
    jigs: jigState(),
    nest:
      destination &&
      (phase !== 'SORTED' || placed[grades.indexOf(destination)].length)
        ? placed[grades.indexOf(destination)].length +
          (phase === 'SORTED' ? 0 : 1)
        : null,
    counts: [...counts],
    params: { ...params },
    shots,
    logs: [...logs],
    view: currentView,
    progress,
    layout: 'compact',
    active,
  })
  const emit = () => notify({ ...state(), comparison, previewFrame })
  function log(text) {
    logs.unshift({ id: ++seq, time: new Date().toISOString(), text })
    logs.length = Math.min(logs.length, 80)
    emit()
  }
  // A Jupyter cell and this tab can share a browser. Hidden tabs suspend RAF.
  let timer = 0
  function schedule() {
    if (destroyed || timer || raf) return
    if (document.hidden && task && !paused) {
      timer = setTimeout(() => {
        timer = 0
        frame(performance.now())
      }, 85)
    } else raf = requestAnimationFrame(frame)
  }
  function visibility() {
    clearTimeout(timer)
    timer = 0
    cancelAnimationFrame(raf)
    raf = 0
    if ((task && !paused) || !document.hidden) invalidate(true)
  }
  document.addEventListener('visibilitychange', visibility)
  function invalidate(moved = false) {
    dirty = true
    if (moved) {
      shadows = true
      updateEye = true
    }
    if (document.hidden && task && raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    schedule()
  }
  function adjust() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(
      window.devicePixelRatio,
      1.35,
      Math.sqrt(2000000 / (w * h)),
    )
    renderer.setSize(
      Math.max(1, Math.round(w * scale)),
      Math.max(1, Math.round(h * scale)),
      false,
    )
    camera.aspect = w / h
    const fv = viewpoints[currentView][2]
    camera.fov = Math.min(
      85,
      Math.max(
        fv,
        T.MathUtils.radToDeg(
          2 *
            Math.atan(
              (Math.tan(T.MathUtils.degToRad(fv * 0.5)) * 1.59) / camera.aspect,
            ),
        ),
      ),
    )
    camera.updateProjectionMatrix()
    invalidate(true)
  }
  const obs = new ResizeObserver(adjust)
  obs.observe(canvas)
  function view(name) {
    if (!views.includes(name)) return
    currentView = name
    const [a, b] = viewpoints[name]
    camera.position.set(...a)
    orbit.target.set(...b)
    if (name === 'Wrist mount') {
      camera.position.add(position).sub(HOME)
      orbit.target.add(position).sub(HOME)
    }
    orbit.update()
    adjust()
    emit()
  }
  orbit.addEventListener('change', () => invalidate())
  function render(now, forceEye = false) {
    roof.visible = camera.position.y < 4.46
    renderer.shadowMap.needsUpdate = shadows
    shadows = false
    const w = canvas.width,
      h = canvas.height
    if (forceEye || (updateEye && (!task || now - lastEye > 98))) {
      const s = Math.min(w / 640, h / 360, 1),
        a = Math.floor(640 * s),
        b = Math.floor(360 * s)
      renderer.setViewport(0, 0, a, b)
      renderer.render(scene, robot.camera)
      eye.drawImage(canvas, 0, h - b, a, b, 0, 0, 640, 360)
      renderer.setViewport(0, 0, w, h)
      lastEye = now
      updateEye = false
    }
    renderer.render(scene, camera)
    if (overlay && hmi) {
      const slot = grades.indexOf(destination)
      const cameraMount = robot.sensor.getWorldPosition(p)
      cameraMount.y += 0.063
      const pin = project(cameraMount)
      overlay.points = [
        project(hmi.getWorldPosition(p)),
        pin,
        slot < 0 ? null : project(plates[slot]),
      ]
      overlay.line = [project(FEED_START), project(PICK), project(DROP[1])]
      overlay.paint?.(overlay.points)
    }
    canvas.dataset.triangles = renderer.info.render.triangles
    canvas.dataset.calls = renderer.info.render.calls
    dirty = false
  }
  function frame(t) {
    raf = 0
    if (task && !paused) {
      const step = task
      step.elapsed += Math.max(
        0,
        Math.min(document.hidden ? 2000 : 300, t - step.last),
      )
      step.last = t
      const u = clamp(step.elapsed / step.ms)
      try {
        step.fn(u)
      } catch (err) {
        task = null
        step.reject(err)
        return
      }
      dirty = shadows = updateEye = true
      if (u >= 1) {
        task = null
        step.resolve()
      }
    }
    if (dirty) render(t)
    if (task && !paused) schedule()
  }
  // Batch evaluation preserves each segment endpoint and renders the actual camera for inspection.
  const batch = new URLSearchParams(location.search).has('batch')
  function step(ms, fn) {
    if (batch) {
      fn(1)
      dirty = shadows = updateEye = true
      invalidate(true)
      return Promise.resolve()
    }
    return new Promise((resolve, reject) => {
      task = { ms, fn, elapsed: 0, last: performance.now(), resolve, reject }
      invalidate(true)
    })
  }
  function loadSpecimen(frame) {
    if (
      !specimens.includes(frame) ||
      busy ||
      !['READY', 'SORTED'].includes(phase)
    )
      throw Error('Specimen unavailable')
    previewFrame = null
    specimen = frame
    comparison = review = sample = destination = null
    placeModel(frame)
    if (phase === 'SORTED') part.visible = shade.visible = false
    log(partLabel(frame) + ' loaded')
    return { frame }
  }
  function placeModel(c) {
    part.visible = false
    part = model(c)
    part.position.copy(PICK)
    part.visible = true
    shade.visible = true
    shade.position.x = PICK.x
    shade.position.z = PICK.z
    invalidate(true)
  }
  function pose(x, closed = 0) {
    if (currentView === 'Wrist mount') {
      camera.position.add(x).sub(position)
      orbit.target.add(x).sub(position)
    }
    position.copy(x)
    grip = closed
    const wrist = robot.pose(x, grip)
    if (wrist.distanceTo(x) > 0.0002) throw Error('Inverse kinematics failed')
    if (grip > 0.95) {
      part.position.copy(wrist)
      shade.visible = wrist.y < PICK.y + 0.014 && wrist.z < 0
    }
  }
  function move(target, ms, closed = grip) {
    const a = position.clone(),
      old = grip
    return step(ms, (t) =>
      pose(a.clone().lerp(target, smooth(t)), mix(old, closed, smooth(t))),
    )
  }
  function reset() {
    generation++
    if (task) {
      task.reject(Error('Reset'))
      task = null
    }
    busy = paused = active = false
    phase = 'READY'
    specimen = comparison = null
    review = null
    destination = null
    sample = null
    params = { ...defaults }
    shots = 0
    counts = [0, 0, 0]
    progress = null
    logs = []
    grades.forEach((_, k) => unload(k))
    pose(HOME)
    animateMachine(1, false)
    previewFrame = new URLSearchParams(location.search).has('lesson')
      ? specimens[0]
      : null
    placeModel(previewFrame || 'OK')
    view(views[0])
    log('UR5e / 2F-85 gripper / D455 wrist camera initialized')
    log('Ready for next shot')
    log('Reference part at inspection station')
  }
  // Rebuild only verified placements from a completed shift after a service upgrade.
  // This never runs a simulated cycle or reissues a ticket.
  function restoreSorted(rows, jigs) {
    if (busy || shots || phase !== 'READY' || !rows?.length) return
    for (const r of rows) {
      const loaded = jigs?.shot_ids?.[r.bin]
      if (loaded && !loaded.includes(r.shot)) continue
      const k = grades.indexOf(r.bin)
      if (r.nest === 1) unload(k)
      const item = model(r.specimen || mouldGeometry(r.params)).clone()
      item.userData.shot = r.shot
      item.position.copy(NESTS[k][r.nest - 1])
      item.visible = true
      scene.add(item)
      placed[k].push(item)
      jig.light(k, r.nest - 1, 0.68)
    }
    const last = rows.at(-1)
    previewFrame = null
    specimen = last.specimen || null
    if (!specimen) params = { ...last.params }
    phase = 'SORTED'
    destination = last.bin
    shots = last.shot
    counts = [...last.counts]
    review = {
      shot: shots,
      bin: destination,
      metrics: last.metrics,
      findings: last.findings,
      specimen,
      reason: last.observation,
    }
    part.visible = shade.visible = false
    log('Shift restored · ' + rows.length + ' confirmed placements')
    invalidate(true)
  }
  function edit(values) {
    if (busy || phase === 'HELD' || phase === 'ON_BELT' || phase === 'CHECKED')
      throw Error('Finish sorting before editing the recipe.')
    for (const [k, v] of Object.entries(values)) {
      if (
        !ranges[k] ||
        !Number.isFinite(v) ||
        v < ranges[k][0] ||
        v > ranges[k][1]
      )
        throw Error('Setpoint out of range.')
    }
    progress = null
    if (specimen || previewFrame) {
      previewFrame = null
      specimen = comparison = review = sample = destination = null
      placeModel('OK')
    }
    Object.assign(params, values)
    log(
      'Recipe loaded · ' +
        params.pressure +
        ' MPa / ' +
        params.speed +
        ' mm/s / ' +
        params.pack +
        ' MPa / ' +
        params.temp +
        ' °C',
    )
  }
  async function inject() {
    if (!['READY', 'SORTED'].includes(phase))
      throw Error('Sort the current part first.')
    if (progress && progress.done) progress = null
    shots++
    previewFrame = null
    phase = 'INJECTION'
    review = null
    destination = null
    sample = null
    comparison = null
    const defect = specimen || mouldGeometry(params)
    placeModel(defect)
    part.visible = false
    shade.visible = false
    log(
      specimen
        ? 'Injection started · virtual replay · ' + partLabel(specimen)
        : 'Injection started (' +
            params.pressure +
            ' MPa, ' +
            params.speed +
            ' mm/s)',
    )
    await step(1450, (t) => animateMachine(1, true))
    log('Cooling complete · mold opening')
    await step(800, (t) => animateMachine(1 - smooth(t), true))
    log('Part ejected · transfer to inspection')
    part.visible = true
    shade.visible = true
    await step(
      (2820 * FEED_START.distanceTo(PICK)) / Math.hypot(2.257, 5.435),
      (t) => {
        const u = mix(t, smooth(t), 0.39)
        animateMachine(smooth((t - 0.12) * 2.2), true)
        part.position.lerpVectors(FEED_START, PICK, u)
        shade.position.x = part.position.x
        shade.position.z = part.position.z
        feed.offset.y =
          (feed.repeat.y * u * FEED_START.distanceTo(PICK)) /
          (FEED_START.distanceTo(PICK) + 0.081)
      },
    )
    phase = 'ON_BELT'
    animateMachine(1, false)
    log('Part at inspection station')
  }
  async function measure() {
    if (!['ON_BELT', 'CHECKED'].includes(phase))
      throw Error('Run an injection cycle first.')
    if (specimen) throw Error('Call localize_flash for the SSAL input.')
    log('D455 · acquiring inspection frame')
    await step(670, () => {})
    render(performance.now(), true)
    sample = inspectFrame(eye.getImageData(0, 0, 640, 360))
    const { corner, outside, centerRatio } = sample.metrics
    log('D455 · wrist metrics acquired')
    return {
      shot: shots,
      present: !sample.findings.includes('NO_PART'),
      cornerFillPct: Math.round(corner * 100),
      overflowPct: Math.round(outside * 100),
      centerBrightnessPct: Math.round(centerRatio * 100),
    }
  }
  async function inspect(report) {
    if (specimen) {
      if (!sample) throw Error('Call localize_flash first.')
      const findings = report ? [...new Set(report.findings)] : sample.findings
      // The sorting harness waits for the native Quality ticket. Only the legacy
      // monitor asks for a proposed destination during inspection.
      const bin = report?.awaitTicket
        ? null
        : findings.length === 1 &&
            findings[0] === 'FLASH' &&
            sample.metrics.marked_pixels >= 2000
          ? 'NG'
          : 'HOLD'
      review = {
        shot: shots,
        code: findings[0] || 'HOLD',
        findings,
        metrics: sample.metrics,
        reference: sample.findings,
        reason: report?.reason,
        bin,
        specimen,
      }
      phase = 'CHECKED'
      log(
        'Photo · ' +
          sample.metrics.marked_pixels +
          ' candidate pixels · ' +
          (bin ? 'virtual ' + bin : 'awaiting a quality ticket'),
      )
      return review
    }
    if (!report || !sample) await measure()
    const { metrics } = sample
    const findings = report ? [...new Set(report.findings)] : sample.findings
    const defect =
      findings.length > 1 || findings.includes('NO_PART')
        ? 'HOLD'
        : findings[0] || 'OK'
    const bin = report?.awaitTicket
      ? null
      : defect === 'OK'
        ? 'OK'
        : defect === 'HOLD'
          ? 'HOLD'
          : 'NG'
    const missing = findings.includes('NO_PART')
    review = {
      bin,
      code: defect,
      ...(report && { reference: sample.findings, reason: report.reason }),
      metrics,
      findings,
      advice: missing ? 'Check part position' : advise(params, findings),
      note: missing ? 'No part at inspection station.' : rules[defect] || '',
      shot: shots,
    }
    log(
      'Corner fill ' +
        Math.round(metrics.corner * 100) +
        '% / overflow ' +
        Math.round(metrics.outside * 100) +
        '% / center ratio ' +
        metrics.centerRatio,
    )
    phase = 'CHECKED'
    log('Inspection · ' + labels[defect])
    if (
      report &&
      sample.findings.slice().sort().join() !== findings.slice().sort().join()
    )
      log('Reference differs from agent · ' + sample.code)
    if (review.note) log(review.note)
    return review
  }
  async function pick() {
    if (phase !== 'CHECKED') throw Error('Inspection required.')
    log('UR5e · approaching part')
    await move(PICK, 825, 0)
    await move(PICK, 340, 1)
    await move(HOME.clone().add(V(0, 0.083, 0)), 865)
    phase = 'HELD'
    log('Grip confirmed')
  }
  async function place(bin) {
    if (phase !== 'HELD' || !grades.includes(bin))
      throw Error('Invalid grip or destination')
    destination = bin
    const k = grades.indexOf(bin)
    if (placed[k].length === NESTS[k].length) {
      unload(k)
      log(bin + ' · full jig exchanged')
    }
    const index = placed[k].length
    const dest = NESTS[k][index]
    const above = V(dest.x, 0.648, dest.z)
    // Reach the outer fixtures from above the rack but inside the UR5e reach envelope.
    const clearance = V(DROP[k].x, 0.736, DROP[k].z)
    jig.light(k, index, 1.7)
    log('UR5e · ' + bin + ' · nest ' + (index + 1) + '/6')
    await move(clearance, 1060)
    await move(above, 470)
    await move(dest, 545)
    await step(350, (t) => pose(dest, 1 - smooth(t)))
    const copy = part.clone()
    copy.userData.shot = shots
    copy.position.copy(dest)
    scene.add(copy)
    placed[k].push(copy)
    jig.light(k, index, 0.68)
    part.visible = false
    counts[k]++
    phase = 'SORTED'
    log(bin + ' · total placed ' + counts[k])
    await move(above, 435)
    await move(clearance, 390)
    await move(HOME, 990)
    if (progress) progress = { ...progress, done: true }
    log('UR5e · home position')
  }
  async function execute(name, args = {}, via = 'MCP') {
    if (name === 'get_jig_state')
      return { jigs: jigState(), shots, counts: [...counts] }
    if (name === 'clear_jigs') return clearJigs(args.target)
    if (name === 'set_paused') return setPaused(!!args.paused)
    if (name === 'reset_cell') {
      reset()
      return state()
    }
    if (name === 'load_specimen') return loadSpecimen(args.frame)
    if (name === 'photo_id') {
      if (!specimen || phase !== 'ON_BELT' || busy)
        throw Error('Waiting for a specimen at inspection.')
      log('OpenCV · segmenting ' + partLabel(specimen))
      return { frame: specimen, shot: shots }
    }
    if (name === 'show_flash') {
      const { result } = args
      if (
        phase !== 'ON_BELT' ||
        args.shot !== shots ||
        result.frame !== specimen
      )
        throw Error('Frame mismatch')
      comparison = args.comparison
      sample = {
        findings: result.status === 'CANDIDATE' ? ['FLASH'] : [],
        metrics: {
          marked_pixels: result.marked_pixels,
          regions: result.regions_xywh.length,
          grid: result.grid,
        },
      }
      log(
        'OpenCV · ' +
          result.marked_pixels +
          ' pixels in ' +
          sample.metrics.regions +
          ' regions',
      )
      return { shot: shots }
    }
    if (name === 'get_process_params') {
      log('Read process settings')
      return { ...params }
    }
    if (name === 'get_defect_rules') {
      log('Read defect thresholds')
      return rules
    }
    if (name === 'get_cell_state' || name === 'launch_simulator') {
      if (via === 'MCP') log('MCP · ' + name + '()')
      return state()
    }
    if (name === 'capture_image') {
      log('D455 · ' + via + ' frame captured')
      render(performance.now(), true)
      return {
        image: monitor.toDataURL('image/jpeg', 0.95).split(',')[1],
        width: 640,
        height: 360,
        shot: shots,
      }
    }
    if (busy) throw Error('Cycle in progress')
    if (name === 'set_process_params') {
      const { step_index, step_count, ...values } = args
      edit(values)
      if (step_index && step_count) {
        progress = { index: step_index, total: step_count }
        emit()
      }
      return { ...params }
    }
    busy = true
    active = via
    const id = generation
    if (via === 'MCP') log('MCP · ' + name + '()')
    emit()
    try {
      if (name === 'issue_ticket') {
        if (phase !== 'CHECKED' || review?.shot !== args.shot)
          throw Error('The ticket does not match the inspected shot.')
        review = { ...review, bin: args.bin, ticket: { ...args } }
        log('Quality · shot ' + shots + ' → ' + args.bin)
        return review.ticket
      }
      if (name === 'take_part' || name === 'seat_part') {
        const ticket = review?.ticket
        if (!ticket || ticket.shot !== args.shot || ticket.shot !== shots)
          throw Error('Transfer ticket mismatch')
        if (name === 'take_part') await pick()
        else {
          if (args.bin !== ticket.bin)
            throw Error('Jig differs from transfer ticket.')
          await place(args.bin)
        }
        return { phase, shots, counts }
      }
      if (name === 'run_cycle') {
        if (['READY', 'SORTED'].includes(phase)) await inject()
        if (phase === 'ON_BELT') await inspect()
        if (phase === 'CHECKED') await pick()
        if (phase === 'HELD') await place(review.bin)
        log(
          'Cycle complete · ' +
            labels[review.code] +
            ' → ' +
            review.bin +
            (review.advice ? ' · Proposed change  ' + review.advice : ''),
        )
      } else if (name === 'read_wrist_metrics') return await measure()
      else if (name === 'report_inspection') {
        const r = await inspect(args)
        return { shot: r.shot, findings: r.findings }
      } else if (name === 'start_injection') await inject()
      else if (name === 'inspect_product') await inspect()
      else if (name === 'pick_product') await pick()
      else if (name === 'place_product') await place(args.bin)
      else throw Error('Unsupported tool')
      return { phase, review, counts, shots }
    } finally {
      if (id === generation) {
        busy = false
        active = false
        emit()
        invalidate(true)
      }
    }
  }
  async function demo() {
    if (busy || !['READY', 'SORTED'].includes(phase)) return
    const id = generation
    try {
      for (const [
        i,
        { id: code, label, ...params },
      ] of layout.recipes.entries()) {
        if (generation !== id) return
        await execute(
          'set_process_params',
          { ...params, step_index: i + 1, step_count: layout.recipes.length },
          'UI',
        )
        await execute('run_cycle', {}, 'UI')
      }
      log('Five-part sequence complete')
    } catch (err) {
      if (generation === id) log(err.message)
    }
  }
  function setPaused(value) {
    if (paused !== value) {
      paused = value
      if (task) task.last = performance.now()
      log(paused ? 'Cycle paused' : 'Cycle resumed')
      invalidate(true)
    }
    return { paused, phase, shots }
  }
  function run() {
    if (busy) setPaused(!paused)
    else
      execute('run_cycle', {}, 'UI').catch((e) => {
        if (e.message !== 'Reset') log(e.message)
      })
  }
  reset()
  if (
    location.protocol.startsWith('http') &&
    location.port !== '5173' &&
    location.port !== '4173'
  ) {
    async function connect() {
      try {
        const r = await fetch('./health')
        if (!r.ok || !(await r.json()).moldcell) return
      } catch {
        if (!destroyed) setTimeout(connect, 2500)
        return
      }
      if (destroyed) return
      connection = new WebSocket(
        location.origin.replace(/^http/, 'ws') +
          '/ws?owner=' +
          encodeURIComponent(owner),
      )
      connection.onopen = () => {
        connected = true
        log('MCP session connected')
      }
      connection.onmessage = async (e) => {
        const { id, name, args } = JSON.parse(e.data)
        try {
          connection.send(
            JSON.stringify({ id, data: await execute(name, args) }),
          )
        } catch (err) {
          connection.send(JSON.stringify({ id, error: err.message }))
        }
      }
      connection.onclose = () => {
        connected = false
        emit()
        if (!destroyed) setTimeout(connect, 2500)
      }
    }
    connect()
  }
  return {
    owner,
    run,
    demo,
    reset,
    restoreSorted,
    loadSpecimen,
    previewSpecimen,
    edit,
    view,
    execute,
    preview() {
      render(performance.now(), true)
      return inspectFrame(eye.getImageData(0, 0, 640, 360))
    },
    destroy() {
      destroyed = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
      cancelAnimationFrame(raf)
      obs.disconnect()
      connection?.close()
      orbit.dispose()
      map.dispose()
      renderer.dispose()
    },
  }
}
