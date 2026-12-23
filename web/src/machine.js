import layout from './layout.json' with { type: 'json' }
import * as T from 'three'
import {
  M,
  V,
  mat,
  group,
  box,
  cyl,
  plane,
  label,
  hose,
  batch,
  shadow,
  texture,
  pi,
} from './geometry.js'
/** Replace this visual module to swap a press. Cycle control is independent of prim names. */
export function press(scene, asset) {
  const root = group(scene)
  root.rotation.y = 0
  root.scale.setScalar(0.71)
  const outlet = V(2.97, 0, 0.1)
    .multiplyScalar(0.71)
    .applyQuaternion(root.quaternion)
  root.position.set(
    layout.compact.outlet[0] - outlet.x,
    0,
    layout.compact.outlet[1] - outlet.z,
  )
  const door = group(root),
    platen = group(root),
    panel = group(root, -2.87, 0.31, -0.66)
  const hmi = group(panel, 7.15, 1.432, 0.97)
  hmi.name = 'PressHMI'
  const steel = M.alu,
    casing = M.shell,
    navy = M.navy,
    black = M.black
  const mats = [steel, black, M.ash, navy, casing, M.rubber, M.orange, M.glass]
  for (const o of [...asset.children]) {
    const [idx, n] = o.name.slice(4).split('_').map(Number)
    const isPanel =
      idx === 1 || (idx === 4 && n === 5) || (idx === 2 && n === 2)
    const receiver = isPanel
      ? panel
      : idx === 7
        ? door
        : idx === 4 && n === 1
          ? platen
          : root
    o.material = idx === 4 && n === 4 ? steel : mats[idx]
    o.castShadow = idx !== 7
    o.receiveShadow = true
    receiver.add(o)
  }
  // Bed, service hatches and mechanical stops, all in the original press coordinates.
  box(root, black, 3.8, 0.043, -0.9, 7.608, 0.086, 1.817, 0.015)
  for (const x of [0.17, 1.6, 3.15, 4.85, 6.25, 7.42])
    for (const z of [-0.12, -1.68]) {
      cyl(root, steel, x, 0.062, z, 0.094, 0.118)
      cyl(root, black, x, 0.019, z, 0.115, 0.036)
    }
  for (let i = 0; i < 9; i++) {
    const x = 0.439 + i * 0.84
    box(root, M.dark, x, 0.522, 0.015, 0.83, 0.884, 0.045, 0.023)
    box(root, navy, x, 0.522, 0.044, 0.814, 0.849, 0.032, 0.012)
    for (const dx of [-0.344, 0.344])
      cyl(root, steel, x + dx, 0.882, 0.064, 0.015, 0.012, 'z', 0.015, 8)
    if ([2, 5, 7, 8].includes(i))
      for (let k = 0; k < 13; k++)
        box(root, black, x, 0.31 + 0.03 * k, 0.062, 0.49, 0.017, 0.012)
    else box(root, M.black, x + 0.34, 0.62, 0.074, 0.038, 0.14, 0.025, 0.01)
  }
  for (let i = 0; i < 3; i++) {
    box(root, navy, -0.011, 0.51, -0.3 - i * 0.6, 0.035, 0.85, 0.58, 0.015)
    for (let j = 0; j < 8; j++)
      box(
        root,
        black,
        -0.032,
        0.42 + j * 0.042,
        -0.3 - i * 0.6,
        0.012,
        0.018,
        0.34,
      )
  }
  box(root, navy, 3.8, 1, -0.88, 7.78, 0.078, 1.95, 0.025)
  box(root, casing, 0.396, 1.794, -0.862, 0.9, 1.582, 1.96, 0.055)
  box(root, casing, 1.01, 1.797, -0.84, 0.32, 1.58, 1.97, 0.04)
  for (const z of [-1.59, -0.17]) {
    box(root, M.ash, -0.069, 1.67, z, 0.055, 0.305, 0.056, 0.01)
    box(root, M.dark, -0.073, 1.85, z, 0.04, 0.052, 0.07)
  }
  box(root, navy, 0.58, 2.59, -0.84, 1.19, 0.042, 1.76, 0.012)
  box(root, casing, 4.1, 1.8, -0.835, 0.74, 1.61, 1.94, 0.04)
  box(root, M.dark, 2.42, 2.565, -0.84, 2.58, 0.085, 1.68, 0.017)
  box(root, casing, 2.42, 1.81, -1.773, 3.18, 1.49, 0.085, 0.016)
  for (const y of [1.25, 2.15])
    for (const z of [-1.45, -0.35]) {
      for (const x of [1.155, 3.681])
        cyl(root, M.steel, x, y, z, 0.097, 0.134, 'x')
      cyl(platen, M.steel, 2.29, y, z, 0.1, 0.362, 'x')
    }
  box(platen, M.ash, 2.686, 1.704, -0.88, 0.16, 0.835, 0.809, 0.014)
  box(platen, steel, 2.792, 1.704, -0.88, 0.08, 0.754, 0.733, 0.011)
  box(root, M.steel, 3.596, 1.704, -0.88, 0.21, 0.835, 0.809, 0.018)
  box(root, steel, 3.45, 1.704, -0.88, 0.08, 0.754, 0.733, 0.011)
  for (let k = 0; k < 3; k++) {
    cyl(
      platen,
      steel,
      2.642,
      1.429 + 0.27 * k,
      -0.463,
      0.025,
      0.025,
      'z',
      0.025,
      8,
    )
    cyl(root, black, 3.565, 1.429 + 0.27 * k, -0.459, 0.03, 0.031, 'z', 0.03, 8)
  }
  for (const x of [0.883, 3.737])
    box(door, navy, x, 1.778, 0.113, 0.133, 1.495, 0.125, 0.015)
  for (const y of [1.057, 2.505])
    box(door, navy, 2.31, y, 0.127, 2.972, 0.085, 0.105, 0.013)
  for (const x of [1.095, 3.626])
    box(door, M.orange, x, 1.798, 0.17, 0.04, 1.362, 0.042, 0.012)
  for (const y of [1.124, 2.464])
    box(door, M.orange, 2.355, y, 0.17, 2.56, 0.04, 0.042, 0.012)
  box(door, M.black, 0.946, 1.685, 0.233, 0.048, 0.55, 0.053, 0.014)
  for (const y of [1.45, 1.92])
    box(door, M.black, 0.946, y, 0.18, 0.066, 0.06, 0.121, 0.01)
  for (const y of [1.17, 1.91])
    box(root, M.navy, 5.85, y, -0.468, 2.845, 0.096, 0.139, 0.018)
  box(root, M.navy, 4.85, 1.68, -0.915, 0.64, 1.057, 1.246, 0.04)
  box(root, casing, 6.24, 1.63, -0.859, 2.069, 1.087, 1.127, 0.055)
  box(root, M.navy, 7.34, 1.635, -0.9, 0.32, 1.178, 1.216, 0.04)
  for (let i = 0; i < 13; i++)
    box(root, navy, 6.787, 1.355 + 0.039 * i, -0.29, 0.454, 0.018, 0.02)
  cyl(root, steel, 5.4, 2.269, -0.9, 0.377, 0.306, 'y', 0.12, 36)
  cyl(root, steel, 5.4, 2.691, -0.9, 0.377, 0.554, 'y', 0.377, 40)
  cyl(root, M.light, 5.4, 2.97, -0.9, 0.396, 0.039, 'y', 0.396, 40)
  for (const z of [-1.27, -0.87, -0.565])
    hose(root, black, 0.042, [
      [4.25, 2.3, z],
      [4.53, 2.52, z],
      [4.99, 2.47, z],
      [5.2, 2.11, z],
    ])
  for (const x of [4.62, 5.84, 7.16])
    hose(root, M.rubber, 0.035, [
      [x, 1.34, -0.45],
      [x + 0.08, 1.214, -0.09],
      [x + 0.32, 1.03, -0.21],
    ])
  label(
    root,
    'IMM  250',
    6.02,
    1.685,
    -0.287,
    0.98,
    0.217,
    '#263448',
    'transparent',
    64,
  )
  // Physical control screen with control keys and emergency stop.
  box(panel, M.dark, 7.15, 1.35, 0.933, 0.624, 0.67, 0.068, 0.017)
  const screen = texture(256, 240, (c, w, h) => {
    c.fillStyle = '#9ab8ca'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#194277'
    c.fillRect(0, 0, w, 30)
    c.fillStyle = '#fff'
    c.font = 'bold 18px Arial'
    c.fillText('IMM-250    /   AUTO', 10, 21)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = '#d4e6ed'
      c.fillRect(9, 40 + 31 * i, 105, 24)
      c.fillStyle = '#436481'
      c.fillRect(120, 40 + 31 * i, 50 + i * 11, 24)
    }
  })
  plane(
    panel,
    new T.MeshBasicMaterial({ map: screen }),
    7.15,
    1.432,
    0.969,
    0.532,
    0.41,
  )
  for (let k = 0; k < 10; k++)
    box(
      panel,
      k === 3 ? M.binGreen : M.light,
      6.91 + 0.072 * (k % 5),
      1.162 - 0.068 * Math.floor(k / 5),
      0.978,
      0.045,
      0.038,
      0.033,
      0.005,
    )
  cyl(panel, M.yellow, 7.334, 1.125, 0.993, 0.073, 0.041, 'z')
  cyl(panel, M.binRed, 7.334, 1.125, 1.034, 0.049, 0.044, 'z')
  // Tie bar bearings, hydraulic sleeve and platen guide.
  for (const y of [1.25, 2.15])
    for (const x of [1.245, 1.32, 1.51])
      cyl(root, M.dark, x, y, -0.35, 0.078, 0.047, 'x')
  for (const y of [1.51, 1.88]) {
    cyl(root, steel, 1.67, y, -0.54, 0.066, 1.24, 'x')
    cyl(root, navy, 1.28, y, -0.54, 0.103, 0.38, 'x')
    for (const x of [1.38, 1.47])
      cyl(root, M.alu, x, y, -0.54, 0.107, 0.024, 'x')
  }
  for (let k = 0; k < 7; k++)
    cyl(
      platen,
      black,
      2.412,
      1.161 + k * 0.178,
      -0.143,
      0.029,
      0.016,
      'z',
      0.029,
      8,
    )
  for (const x of [2.36, 2.51])
    box(platen, steel, x, 1.7, -0.151, 0.03, 1.37, 0.015)
  box(root, navy, 1.063, 1.772, -0.371, 0.091, 1.392, 0.289)
  for (const x of [0.77, 0.86, 1.12])
    box(root, M.dark, x, 2.58, -0.75, 0.021, 0.011, 1.56)
  for (const x of [2.37, 2.9, 3.4])
    box(root, M.dark, x, 2.619, -0.73, 0.027, 0.014, 1.65)
  // Finished-part outlet
  box(root, black, 2.97, 0.917, 0.154, 0.54, 0.277, 0.095, 0.014)
  box(root, M.ash, 2.97, 1.051, 0.245, 0.575, 0.039, 0.244, 0.005)
  for (const x of [2.717, 3.223])
    box(root, steel, x, 0.936, 0.246, 0.034, 0.202, 0.24, 0.004)
  label(root, 'OUT', 2.97, 1.054, 0.369, 0.146, 0.036, '#111923', '#fcc52a', 72)
  // Stack lamp
  cyl(root, black, 3.996, 2.685, -0.1, 0.05, 0.255)
  const lamps = ['#36ed83', '#ffaf1a', '#eb4733'].map((c, i) => {
    const m = mat(c, 0.1, 0.23, { emissive: c, emissiveIntensity: 0 })
    const o = cyl(root, m, 3.996, 2.838 + i * 0.099, -0.1, 0.065, 0.094)
    o.userData.moving = true
    return m
  })
  cyl(root, black, 3.996, 3.1, -0.1, 0.07, 0.035)
  shadow(root, 3.68, 0.002, -0.74, 11.36, 4.67, 0.78)
  for (const g of [root, panel, door, platen]) batch(g)
  return (close, active) => {
    door.position.x = -0.52 * (1 - close)
    platen.position.x = 0.57 * close
    lamps.forEach((m, i) => {
      m.emissiveIntensity = i === (active ? 1 : 0) ? 1.5 : 0
      m.color
        .copy(m.emissive)
        .multiplyScalar(i === (active ? 1 : 0) ? 0.65 : 0.19)
    })
  }
}
