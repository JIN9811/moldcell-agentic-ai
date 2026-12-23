import layout from './layout.json' with { type: 'json' }
import * as T from 'three'
import {
  M,
  V,
  mat,
  group,
  box,
  cyl,
  hose,
  batch,
  pi,
  label,
  shadow,
} from './geometry.js'

export const BASE = V(layout.base[0], 0.645, layout.base[1])
export const PICK = V(layout.pick[0], 0.625, layout.pick[1])
export const DROP = [-1, 0, 1].map((k) =>
  V(
    layout.compact.rack[0] + k * layout.compact.pitch,
    0.64,
    layout.compact.rack[1],
  ),
)
export const HOME = PICK.clone().add(V(0, 0.093, 0))
const xAxis = V(1),
  yAxis = V(0, 1, 0),
  zAxis = V(0, 0, 1)
const pivot = [
  [0, 0, 0],
  [0, 0, 0.1625],
  [0, 0, 0.1625],
  [0.425, 0, 0.1625],
  [0.8172, 0.1333, 0.1625],
  [0.8172, 0.1333, 0.0628],
  [0.8172, 0.2329, 0.0628],
]
const linkNames = [
  'base_link',
  'shoulder_link',
  'upper_arm_link',
  'forearm_link',
  'wrist_1_link',
  'wrist_2_link',
  'wrist_3_link',
]
const angles = [zAxis, zAxis, yAxis, yAxis, yAxis, zAxis, yAxis]
// Rest axes and pivots follow the UR5e default kinematics in the ROS 2 description.
// Solve a downward tool orientation including lateral wrist offset and wrist stack length.
export function inverse(t) {
  const X = t.x - BASE.x,
    Y = BASE.z - t.z,
    r2 = X * X + Y * Y - 0.1333 ** 2
  if (r2 < 0) throw Error('Inside wrist offset')
  const r = Math.sqrt(r2),
    phi = Math.atan2(Y, X) - Math.atan2(0.1333, r)
  const L = r - 0.0997,
    H = t.y + 0.151 - BASE.y + 0.0996 - 0.1625
  const co = (L * L + H * H - 0.425 ** 2 - 0.3922 ** 2) / (2 * 0.425 * 0.3922)
  if (Math.abs(co) > 1.00001) throw Error('Target out of reach')
  const b = -Math.acos(Math.max(-1, Math.min(1, co))),
    a =
      Math.atan2(H, L) -
      Math.atan2(0.3922 * Math.sin(b), 0.425 + 0.3922 * Math.cos(b))
  const yaw = phi < 0 ? phi + 2 * pi : phi
  return [0, yaw, -a, -b, a + b - pi / 2, pi / 2, pi / 2 + yaw]
}
export function buildRobot(scene, assets) {
  const stand = group(scene, BASE.x, 0, BASE.z)
  box(stand, M.ash, 0, 0.019, 0, 0.35, 0.038, 0.335, 0.008)
  box(stand, M.dark, 0, 0.304, 0, 0.268, 0.55, 0.258, 0.009)
  box(stand, M.ash, 0, 0.31, 0.13, 0.225, 0.474, 0.006, 0.002)
  for (let i = 0; i < 6; i++)
    box(stand, M.black, 0, 0.15 + i * 0.014, 0.135, 0.132, 0.008, 0.003)
  label(stand, 'RB-01', 0, 0.47, 0.135, 0.127, 0.039, '#f2f4fa', '#222934')
  box(stand, M.steel, 0, 0.597, 0, 0.305, 0.037, 0.302, 0.005)
  cyl(stand, M.alu, 0, 0.626, 0, 0.111, 0.029, 'y', 0.113, 40)
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      cyl(
        stand,
        M.black,
        a * 0.145,
        0.046,
        b * 0.14,
        0.012,
        0.014,
        'y',
        0.012,
        6,
      )
      cyl(
        stand,
        M.steel,
        a * 0.118,
        0.623,
        b * 0.118,
        0.011,
        0.015,
        'y',
        0.011,
        6,
      )
    }
  hose(stand, M.rubber, 0.012, [
    [0.046, 0.706, 0.01],
    [0.165, 0.682, 0.016],
    [0.189, 0.575, 0.025],
    [0.19, 0.192, 0.048],
    [0.167, 0.092, 0.06],
    [0.1, 0.079, 0.061],
  ])
  shadow(stand, 0, 0.003, 0, 0.76, 0.63)
  batch(stand)
  const root = group(scene, ...BASE.toArray())
  root.rotation.x = -pi / 2
  const joints = []
  const mats = {
    Black: M.black,
    URBlue: M.blue,
    JointGrey: mat(0x9da7b1, 0.61, 0.3),
    LinkGrey: mat(0xd4d7dc, 0.69, 0.265),
  }
  linkNames.forEach((name, i) => {
    const pt = V(...pivot[i]),
      diff = pt.clone().sub(V(...pivot[i ? i - 1 : 0]))
    const joint = group(i ? joints[i - 1] : root, ...diff.toArray())
    joint.name = name
    joints.push(joint)
    const links = group(joint, ...pt.negate().toArray())
    for (const obj of [...assets.arm.children])
      if (obj.name.startsWith(name + '__')) {
        obj.material = mats[obj.name.split('__')[1]] || M.steel
        obj.castShadow = obj.receiveShadow = true
        links.add(obj)
      }
  })
  const flange = group(joints[6])
  flange.rotation.x = pi
  const grip = group(flange, 0, -0.012, 0)
  grip.rotation.x = pi / 2
  grip.rotation.z = -pi / 2
  const fingers = {}
  for (const ob of [...assets.grip.children]) {
    const [name, matName] = ob.name.split('__')
    ob.material = matName === 'alloy' ? M.steel : M.black
    ob.castShadow = true
    ob.receiveShadow = true
    const part = (fingers[name] ??= group(grip))
    part.add(ob)
  }
  const rail = group(flange)
  label(rail, 'D455', 0, 0.027, 0.1193, 0.042, 0.015, '#e5f1ff', '#15202a', 70)
  cyl(rail, M.alu, 0, -0.006, 0, 0.04, 0.014)
  box(rail, M.black, 0, 0.005, 0.069, 0.052, 0.012, 0.088, 0.003)
  box(rail, M.steel, 0, 0.027, 0.113, 0.06, 0.04, 0.012, 0.002)
  for (const x of [-0.02, 0.02])
    cyl(rail, M.alu, x, 0.013, 0.078, 0.004, 0.006, 'y', 0.004, 6)
  hose(rail, M.rubber, 0.0035, [
    [0.036, 0.009, 0.121],
    [0.064, 0.058, 0.117],
    [0.052, 0.08, 0.035],
    [0.028, 0.047, 0.006],
  ])
  batch(rail)
  // The physical D455 shell is attached to the flange. The optical axis is +X in its USD.
  const sensor = group(flange, 0, -0.008, 0.107)
  const down = V(0, -0.221, -0.107).normalize()
  sensor.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(down, V(1, 0, 0), down.clone().cross(V(1))),
  )
  const face = mat(0x10151a, 0.34, 0.19)
  const camMats = {
    Case_front: M.light,
    Case_back: M.steel,
    Glass: mat(0x111a21, 0.25, 0.14, {
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
    Mount: M.ash,
    Camera_module: M.alu,
    USB_C: M.rubber,
  }
  for (const ob of [...assets.vision.children]) {
    ob.material = camMats[ob.name] || face
    ob.castShadow = true
    sensor.add(ob)
  }
  for (const y of [-0.0475, 0.0475, -0.012, 0.011]) {
    cyl(sensor, M.ash, 0.0004, y, 0, 0.007, 0.0012, 'x')
    cyl(sensor, face, 0.0012, y, 0, 0.0054, 0.0009, 'x')
    cyl(sensor, mat(0x294662, 0.6, 0.12), 0.0017, y, 0, 0.003, 0.0006, 'x')
  }
  const camera = new T.PerspectiveCamera(25, 16 / 9, 0.002, 24)
  camera.position.set(0.003, 0, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(1, 0, 0)
  sensor.add(camera)
  const focus = group(flange, 0, -0.151, 0)
  const badge = label(
    joints[3],
    'UR5e',
    -0.2,
    0,
    0,
    0.128,
    0.039,
    '#163965',
    'transparent',
    73,
  )
  badge.position.set(0.196, 0.048, 0)
  badge.rotation.x = pi / 2
  badge.rotation.y = pi
  badge.rotation.z = 0
  function pose(t, closed = 0) {
    const anglesRad = inverse(t)
    joints.forEach((j, i) =>
      j.quaternion.setFromAxisAngle(angles[i], anglesRad[i]),
    )
    for (const [link, ob] of Object.entries(fingers)) {
      const side = link.startsWith('left') ? -1 : 1
      if (link.endsWith('inner_finger')) ob.position.y = -side * 0.0105 * closed
      else if (link !== 'base_link') {
        const pivot = link.endsWith('inner_knuckle')
          ? V(0, side * 0.0127, 0.0554)
          : V(0, side * 0.0306, 0.05466)
        ob.rotation.x = side * 0.216 * closed
        ob.position
          .copy(pivot)
          .sub(pivot.clone().applyQuaternion(ob.quaternion))
      }
    }
    root.updateMatrixWorld(true)
    return focus.getWorldPosition(V())
  }
  pose(HOME)
  return { pose, camera, focus, joints, sensor }
}
