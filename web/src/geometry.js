import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const pi = Math.PI
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function mat(color, metalness = 0, roughness = 0.5, rest = {}) {
  return new T.MeshStandardMaterial({ color, metalness, roughness, ...rest })
}
export const M = {
  shell: mat(0xe3e1d9, 0.13, 0.35),
  steel: mat(0x9ba5b0, 0.75, 0.29),
  light: mat(0xc7ccd0, 0.56, 0.33),
  alu: mat(0xc5c8ce, 0.87, 0.235),
  black: mat(0x1c2128, 0.32, 0.36),
  rubber: mat(0x121518, 0.02, 0.75),
  navy: mat(0x273344, 0.48, 0.4),
  ash: mat(0x424950, 0.53, 0.36),
  dark: mat(0x222831, 0.42, 0.55),
  orange: mat(0xf69a0d, 0.18, 0.37),
  yellow: mat(0xefbe28, 0.1, 0.44),
  wall: mat(0x9098a1, 0.12, 0.67),
  glass: mat(0x304058, 0.38, 0.23, {
    transparent: true,
    opacity: 0.31,
    depthWrite: false,
    side: T.DoubleSide,
  }),
  lightPanel: new T.MeshBasicMaterial({ color: 0xfffffa }),
  blue: mat(0x80bde3, 0.08, 0.32),
  binGreen: mat(0x168452, 0.02, 0.43),
  binRed: mat(0xd8421b, 0.02, 0.42),
  binYellow: mat(0xebae08, 0.02, 0.43),
  part: mat(0x18bec4, 0.09, 0.33),
  lip: mat(0x38d9d8, 0.12, 0.36),
}
export function mesh(parent, geo, m, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, m)
  obj.position.set(x, y, z)
  parent.add(obj)
  obj.receiveShadow = true
  obj.castShadow = !m.transparent
  return obj
}
export function box(g, m, x, y, z, w, h, d, r = 0) {
  return mesh(
    g,
    r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
    m,
    x,
    y,
    z,
  )
}
export function cyl(g, m, x, y, z, r, h, axis = 'y', rb = r, n = 20) {
  const o = mesh(g, new T.CylinderGeometry(r, rb, h, n), m, x, y, z)
  if (axis === 'x') o.rotation.z = -pi / 2
  if (axis === 'z') o.rotation.x = pi / 2
  return o
}
export function hose(g, m, r, points) {
  return mesh(
    g,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map((t) => V(...t))),
      28,
      r,
      8,
    ),
    m,
  )
}
export function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export function plane(g, m, x, y, z, w, h, rot = 0) {
  const a = mesh(g, new T.PlaneGeometry(w, h), m, x, y, z)
  a.rotation.x = rot
  a.castShadow = false
  return a
}
export function label(
  g,
  text,
  x,
  y,
  z,
  w,
  h,
  ink = '#152027',
  base = '#efefeb',
  font = 62,
) {
  const map = texture(512, 168, (ctx, W, H) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = ink
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = 'bold ' + font * 1.8 + 'px Arial,sans-serif'
    ctx.fillText(text, W / 2, H / 2 + 4, W - 34)
  })
  return plane(
    g,
    mat(0xffffff, 0.04, 0.53, { map, transparent: true, depthWrite: false }),
    x,
    y,
    z,
    w,
    h,
  )
}
let shade
export function shadow(g, x, y, z, w, h, opacity = 0.62) {
  shade ??= texture(256, 256, (c, W, H) => {
    const grad = c.createRadialGradient(128, 128, 1, 128, 128, 128)
    grad.addColorStop(0, '#000')
    grad.addColorStop(0.52, 'rgba(0,0,0,.7)')
    grad.addColorStop(1, 'transparent')
    c.fillStyle = grad
    c.fillRect(0, 0, W, H)
  })
  return plane(
    g,
    new T.MeshBasicMaterial({
      map: shade,
      transparent: true,
      depthWrite: false,
      opacity,
    }),
    x,
    y,
    z,
    w,
    h,
    -pi / 2,
  )
}
// Batch only static, same-material siblings. Keep hinged parts and the arm independent.
export function batch(g) {
  const sets = new Map()
  for (const o of g.children) {
    if (
      !o.isMesh ||
      o.material.transparent ||
      o.material.map ||
      o.userData.moving
    )
      continue
    if (!sets.has(o.material)) sets.set(o.material, [])
    sets.get(o.material).push(o)
  }
  for (const [m, objects] of sets)
    if (objects.length > 1) {
      const arr = objects.map((o) => {
        o.updateMatrix()
        const b = o.geometry.index
          ? o.geometry.toNonIndexed()
          : o.geometry.clone()
        if (!b.attributes.uv)
          b.setAttribute(
            'uv',
            new T.BufferAttribute(
              new Float32Array(b.attributes.position.count * 2),
              2,
            ),
          )
        b.applyMatrix4(o.matrix)
        g.remove(o)
        o.geometry.dispose()
        return b
      })
      const merged = mergeGeometries(arr)
      mesh(g, merged, m)
      arr.forEach((o) => o.dispose())
    }
  return g
}
export function noiseTexture(dark = false) {
  let seed = 875
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const t = texture(512, 512, (c, w, h) => {
    const im = c.createImageData(w, h)
    for (let i = 0; i < w * h; i++) {
      const x = i % w,
        y = (i / w) | 0,
        t = dark
          ? 46 +
            (Math.sin(y * 1.2 + x * 0.03) + Math.cos(x * 1.3 + y * 0.08)) * 6 +
            rnd() * 15
          : 146 + rnd() * 13 + Math.sin(x * 0.09) * Math.sin(y * 0.11) * 2
      im.data.set([t, t + 3, t + 7, 255], i * 4)
    }
    c.putImageData(im, 0, 0)
  })
  t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
