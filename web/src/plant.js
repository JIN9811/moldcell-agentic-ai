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
  batch,
  texture,
  noiseTexture,
  pi,
  shadow,
} from './geometry.js'
import { PICK, DROP } from './robot.js'
export function workshop(scene) {
  const g = group(scene)
  const floorMap = noiseTexture()
  floorMap.repeat.set(8, 8)
  const floor = plane(
    g,
    mat(0xc3c5c6, 0.16, 0.57, { map: floorMap }),
    0,
    0,
    0,
    36,
    36,
    -pi / 2,
  )
  floor.receiveShadow = true
  for (let i = -5; i <= 5; i++) {
    box(g, M.ash, 2 * i, 0.0001, 0, 0.004, 0.0001, 20)
    box(g, M.ash, 0, 0.0001, 2 * i, 20, 0.0001, 0.004)
  }
  for (const z of [0.96]) box(g, M.yellow, -0.05, 0.0006, z, 2.34, 0.001, 0.056)
  for (const x of [-1.2, 1.1])
    box(g, M.yellow, x, 0.0007, 0, 0.047, 0.001, 2.15)
  for (const x of [-2.84, 4.83])
    box(g, M.yellow, x, 0.0007, -3.82, 0.079, 0.001, 3.68)
  for (const side of [-1, 1]) {
    const x = PICK.x + side * 0.24
    const boundary = side === 1 ? 4.83 : -2.84
    box(
      g,
      M.yellow,
      (boundary + x) / 2,
      0.0007,
      -1.98,
      Math.abs(boundary - x),
      0.001,
      0.06,
    )
    box(g, M.yellow, x, 0.0007, -1.56, 0.041, 0.001, 0.84)
  }
  box(g, M.yellow, 0.995, 0.0007, -5.64, 7.74, 0.001, 0.065)
  for (const x of [1.96]) {
    const f = group(scene, x, 0, 0.65)
    f.rotation.y = -Math.PI / 2
    for (let i = 0; i <= 2; i++) {
      const x = -i * 1.18
      box(f, M.yellow, x, 1.013, 0, 0.061, 2.016, 0.063, 0.005)
      box(f, M.dark, x, 0.02, 0, 0.142, 0.04, 0.153, 0.004)
      for (const h of [0.205, 1.07, 1.88])
        box(f, M.dark, x, h, 0, 0.081, 0.077, 0.08)
      if (i === 2) continue
      for (const y of [0.115, 1.946])
        box(f, M.black, x - 0.59, y, 0, 1.132, 0.022, 0.027)
      for (let j = 1; j <= 21; j++)
        box(f, M.black, x - 0.0535 * j, 1.027, 0, 0.0047, 1.809, 0.0047)
      for (let j = 1; j <= 33; j++)
        box(f, M.black, x - 0.59, 0.115 + j * 0.054, 0, 1.125, 0.0047, 0.0047)
    }
    batch(f)
  }
  for (const z of [-9.38, 10]) {
    box(g, M.wall, 0, 3, z, 24, 6, 0.15)
    for (let i = -6; i <= 6; i++) {
      box(g, M.ash, 1.7 * i, 3, z + 0.08, 0.067, 6, 0.15)
      for (let j = 0; j < 4; j++)
        box(g, M.light, 1.7 * i, 3 + j * 0.57, z + 0.08, 1.55, 0.48, 0.04)
    }
    for (let i = 0; i < 6; i++)
      box(g, M.steel, 0, i * 0.78, z + 0.069, 24, 0.025, 0.04)
  }
  for (const x of [-9, 9]) box(g, M.wall, x, 3, 0, 0.16, 6, 20)
  const roof = group(scene)
  for (let i = -4; i < 5; i++) {
    const z = i * 2.3
    box(roof, M.ash, 0, 4.7, z, 19, 0.208, 0.16)
    for (const x of [-4, 0, 4])
      box(roof, M.lightPanel, x, 4.55, z, 2.45, 0.055, 0.18)
    for (const x of [-7, 7]) box(g, M.steel, x, 2.36, z, 0.18, 4.72, 0.16)
  }
  box(roof, M.dark, 0, 5.15, 0, 20, 0.1, 20)
  batch(g)
  batch(roof)
  return roof
}
// Each nest uses the same pose for its machined seat and the robot release.
// Offset the pattern toward the arm for clearance at the far left approach.
export const NESTS = DROP.map((p) =>
  Array.from({ length: 6 }, (_, i) =>
    V(
      p.x + (i % 2 === 0 ? -0.037 : 0.068),
      0.564,
      p.z + 0.09 - 0.098 * Math.floor(i / 2),
    ),
  ),
)
export function fixtures(scene) {
  const rack = group(scene),
    pins = [],
    signals = []
  const x0 = DROP[1].x,
    z0 = DROP[1].z
  const machined = mat(0xa8b5c2, 0.62, 0.31)
  const hardcoat = mat(0x3f505e, 0.63, 0.36)
  // T-slot frame, feet, support rails and under-plate.
  for (const ix of [-1, 1]) {
    const x = x0 + ix * 0.36
    for (const iz of [-1, 1]) {
      const z = z0 + iz * 0.128
      box(rack, M.alu, x, 0.236, z, 0.042, 0.413, 0.042, 0.002)
      box(rack, M.ash, x, 0.236, z + 0.021, 0.008, 0.402, 0.001)
      box(rack, M.ash, x - 0.021, 0.236, z, 0.001, 0.402, 0.008)
      cyl(rack, M.rubber, x, 0.012, z, 0.031, 0.024)
      cyl(rack, M.steel, x, 0.029, z, 0.014, 0.019)
    }
    box(rack, M.alu, x, 0.19, z0, 0.038, 0.04, 0.218)
  }
  for (const iz of [-1, 1]) {
    box(rack, M.alu, x0, 0.418, z0 + iz * 0.128, 0.79, 0.061, 0.046, 0.003)
    box(rack, M.ash, x0, 0.417, z0 + iz * 0.151, 0.78, 0.009, 0.002)
  }
  shadow(rack, x0, 0.003, z0, 1.25, 0.61)
  box(rack, hardcoat, x0, 0.46, z0, 0.797, 0.027, 0.328, 0.005)
  const grades = ['OK', 'NG', 'HOLD']
  const colors = [0x36d596, 0xff6448, 0xffbe35]
  for (const [k, nests] of NESTS.entries()) {
    const x = DROP[k].x,
      z = z0
    const accent = mat(colors[k], 0.19, 0.35)
    const face = z + 0.167
    // A detachable jig with a black gasket, brushed plate and recessed fasteners.
    box(rack, M.black, x, 0.482, z, 0.246, 0.018, 0.303, 0.002)
    box(rack, machined, x, 0.51, z, 0.25, 0.04, 0.318, 0.005)
    for (const dz of [-0.135, 0.135])
      for (const dx of [-0.112, 0.112]) {
        cyl(rack, M.dark, x + dx, 0.531, z + dz, 0.008, 0.002)
        cyl(rack, M.alu, x + dx, 0.532, z + dz, 0.0055, 0.003, 'y', 0.0055, 6)
      }
    for (const [i, seat] of nests.entries()) {
      const a = seat.x,
        b = seat.z
      box(rack, hardcoat, a, 0.536, b, 0.093, 0.012, 0.091, 0.003)
      box(rack, M.black, a, 0.544, b, 0.075, 0.005, 0.079, 0.002)
      for (const sign of [-1, 1]) {
        // Support strips at the product bottom. The sides are open for the gripper.
        box(rack, M.alu, a, 0.55, b + 0.024 * sign, 0.056, 0.008, 0.008)
        cyl(
          rack,
          M.steel,
          a + 0.023 * sign,
          0.551,
          b + 0.042 * sign,
          0.004,
          0.02,
          'y',
          0.004,
          12,
        )
        cyl(
          rack,
          M.light,
          a + 0.023 * sign,
          0.562,
          b + 0.042 * sign,
          0.0025,
          0.003,
          'y',
          0.004,
          12,
        )
      }
      cyl(rack, M.ash, a, 0.547, b, 0.013, 0.002)
      cyl(rack, M.rubber, a, 0.551, b, 0.013, 0.006)
      const signal = mat(0x142631, 0.2, 0.52, {
        emissive: colors[k],
        emissiveIntensity: 0,
      })
      const led = cyl(
        rack,
        signal,
        a - 0.041,
        0.543,
        b + 0.027,
        0.004,
        0.003,
        'y',
        0.004,
        10,
      )
      led.userData.moving = true
      signals.push(signal)
    }
    // Replaceable, full-width identification plate with captive fasteners.
    box(rack, M.dark, x, 0.465, face, 0.238, 0.104, 0.012, 0.006)
    box(rack, accent, x, 0.509, face + 0.006, 0.229, 0.009, 0.002)
    label(
      rack,
      grades[k],
      x,
      0.463,
      face + 0.007,
      0.17,
      0.061,
      '#f2f6fa',
      '#222930',
      77,
    )
    for (const dx of [-0.104, 0.104]) {
      cyl(rack, M.steel, x + dx, 0.464, face + 0.007, 0.007, 0.004, 'z')
      cyl(
        rack,
        M.black,
        x + dx,
        0.464,
        face + 0.009,
        0.003,
        0.001,
        'z',
        0.003,
        6,
      )
    }
    pins.push(V(x, 0.419, face + 0.01))
  }
  batch(rack)
  return {
    pins,
    light(k, i, level) {
      const m = signals[k * 6 + i]
      m.emissiveIntensity = level
      m.color.setHex(level ? colors[k] : 0x142631)
    },
  }
}
// Transfer conveyor from the discharge port to the inspection belt.
export const FEED_START = V(
  layout.compact.outlet[0],
  PICK.y,
  layout.compact.outlet[1],
)
export const ELBOW = V(layout.compact.turn[0], PICK.y, layout.compact.turn[1])
export function feeder(scene) {
  const end = PICK.clone().add(V(0, 0, 0.081)),
    center = end.clone().lerp(FEED_START, 0.5)
  const g = group(scene, center.x, 0, center.z),
    length = FEED_START.distanceTo(end)
  g.rotation.y = Math.atan2(end.x - FEED_START.x, end.z - FEED_START.z)
  const texture = noiseTexture(true)
  texture.repeat.set(1, length * 4.6)
  box(
    g,
    mat(0xdddddf, 0.08, 0.77, { map: texture }),
    0,
    0.592,
    0,
    0.176,
    0.046,
    length,
    0.011,
  )
  for (const side of [-1, 1]) {
    box(g, M.steel, side * 0.098, 0.581, 0, 0.023, 0.067, length, 0.006)
    box(g, M.light, side * 0.106, 0.606, 0, 0.01, 0.016, length, 0.003)
    box(g, M.dark, side * 0.109, 0.565, 0, 0.008, 0.014, length)
    for (let i = -2; i <= 2; i++) {
      const z = i * length * 0.218
      box(g, M.alu, side * 0.082, 0.281, z, 0.036, 0.541, 0.046, 0.002)
      box(g, M.ash, side * 0.082, 0.027, z, 0.078, 0.054, 0.099, 0.004)
      box(g, M.ash, side * 0.079, 0.477, z, 0.048, 0.146, 0.051)
      if (side > 0) {
        box(g, M.ash, 0, 0.184, z, 0.145, 0.031, 0.038)
        shadow(g, 0, 0.003, z, 0.6, 0.39, 0.46)
      }
    }
  }
  for (const z of [-length * 0.39, length * 0.5 - 0.081]) {
    box(g, M.ash, 0.109, 0.604, z, 0.024, 0.07, 0.039, 0.003)
    box(g, M.black, 0.098, 0.627, z, 0.04, 0.039, 0.033, 0.003)
    box(g, M.binGreen, 0.099, 0.648, z, 0.014, 0.003, 0.017)
  }
  // Small end roller, a fixed datum at the pick point and a photoeye on the opposite rail.
  const pickZ = length / 2 - 0.081
  cyl(g, M.dark, 0, 0.587, length / 2 - 0.012, 0.026, 0.191, 'x')
  for (const side of [-1, 1]) {
    cyl(g, M.steel, side * 0.116, 0.587, length / 2 - 0.012, 0.015, 0.025, 'x')
    box(
      g,
      M.dark,
      side * 0.094,
      0.595,
      pickZ + 0.055,
      0.021,
      0.075,
      0.031,
      0.002,
    )
    box(g, M.alu, side * 0.097, 0.604, pickZ - 0.19, 0.03, 0.06, 0.033, 0.003)
    box(g, M.dark, side * 0.077, 0.622, pickZ - 0.28, 0.018, 0.018, 0.23, 0.002)
  }
  box(g, M.steel, 0, 0.622, pickZ + 0.049, 0.192, 0.012, 0.014, 0.002)
  box(g, M.rubber, 0, 0.622, pickZ + 0.04, 0.094, 0.01, 0.004)
  box(g, M.black, -0.098, 0.626, pickZ, 0.017, 0.024, 0.027, 0.002)
  cyl(g, M.ash, -0.158, 0.556, length / 2 - 0.11, 0.045, 0.119, 'x')
  cyl(g, M.black, -0.22, 0.556, length / 2 - 0.11, 0.044, 0.014, 'x')
  for (let i = 0; i < 7; i++)
    box(
      g,
      M.steel,
      -0.156,
      0.526 + i * 0.01,
      length / 2 - 0.072,
      0.09,
      0.004,
      0.009,
    )
  shadow(g, 0, 0.0033, 0, 0.51, length * 1.27, 0.49)
  batch(g)
  return texture
}
