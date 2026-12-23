import * as T from 'three'
import profiles from './profiles.json' with { type: 'json' }
export const specimens = Object.keys(profiles)
export const partLabel = (id) => 'Part ' + id.slice(-2)
export function vessel(id, layer = null, simulated = null) {
  const short = simulated?.includes('SHORT')
  const overflow = simulated?.includes('FLASH')
  const dent = simulated?.includes('SINK')
  const { rim, flash, center } = profiles[id],
    n = rim.length
  const mean = rim.reduce((s, x) => s + x, 0) / n
  const span = (v) => Math.max(...v) - Math.min(...v)
  const cos = rim.map((_, i) => Math.cos((i * 2 * Math.PI) / n)),
    sin = rim.map((_, i) => Math.sin((i * 2 * Math.PI) / n))
  const xs = rim.map((v, i) => v * cos[i]),
    zs = rim.map((v, i) => v * sin[i])
  const scale = Math.min(0.066 / span(xs), 0.075 / span(zs)),
    cx = (Math.max(...xs) + Math.min(...xs)) / 2,
    cz = (Math.max(...zs) + Math.min(...zs)) / 2
  // Revolve a tapered section while interpolating from a circular foot to the measured rim.
  // Each ring specifies radius fraction, height in mm, outline weight and rim extension.
  const section = [
    [0, -9, 0],
    [0.23, -9, 0],
    [0.25, -10, 0],
    [0.29, -10, 0],
    [0.3, -9, 0],
    [0.42, -8.4, 0.08],
    [0.55, -7.2, 0.28],
    [0.71, -4.1, 0.54],
    [0.84, -0.6, 0.85],
    [0.94, 3, 1],
    [0.987, 6.7, 1],
    [1, 8.4, 1],
    [1, 8.7, 1, 1],
    [1, 9.1, 1, 1],
    [1, 9.2, 1],
    [0.995, 9.7, 1],
    [0.981, 10, 1],
    [0.966, 9.7, 1],
    [0.96, 8.9, 1],
    [0.945, 7, 1],
    [0.899, 4.1, 1],
    [0.8, 0.5, 0.85],
    [0.69, -2.7, 0.54],
    [0.53, -5.7, 0.28],
    [0.42, -6.8, 0.08],
    [0.3, -7.4, 0],
    [0.28, -7.3, 0],
    [0.26, -7.1, 0],
    [0.24, -7.6, 0],
    [0, -7.6, 0],
  ]
  const vertices = [],
    indices = [],
    uv = [],
    colors = []
  section.forEach(([ratio, y, t, fin = 0], j) => {
    for (let i = 0; i < n; i++) {
      // The virtual mould shares the spouted rim but generates its own defects.
      // Only the recorded twin uses the flash contour measured from the dataset.
      const q = (i * 2 * Math.PI) / n
      const flow = short
        ? Math.min(1, Math.max(0, (Math.cos(q + 2.33) - 0.74) / 0.15))
        : 0
      const finWidth = overflow
        ? Math.min(1, Math.max(0, (Math.cos(q - 0.12) - 0.78) / 0.16)) *
          (0.0056 + 0.0005 * Math.sin(53 * q) + 0.00038 * Math.sin(27 * q))
        : 0
      const edge = simulated == null ? (flash[i] - rim[i]) * scale : finWidth
      const r =
        ratio * (mean + (rim[i] - mean) * t) * (1 - 0.48 * flow * t) +
        (fin * edge) / scale
      const x = r * cos[i],
        z = r * sin[i]
      const recess = dent && j >= 24 ? Math.max(0, 1 - (ratio / 0.38) ** 2) : 0
      vertices.push(
        (x - cx) * scale,
        (y - 1.25 * recess - flow * t * 8) * 0.001,
        (z - cz) * scale,
      )
      uv.push((center[0] + x + 0.5) / 384, 1 - (center[1] + z + 0.5) / 288)
      const tone =
        (j < 11 ? 0.84 : j > 18 ? 0.7 + 0.26 * ratio : 1) *
        (1 - 0.89 * Math.min(1, recess * 1.22))
      colors.push(tone * 0.82, tone * 0.79, tone * 0.715)
      if (j === 0) continue
      const a = (j - 1) * n + i,
        b = (j - 1) * n + ((i + 1) % n)
      indices.push(a, a + n, b, b, a + n, b + n)
    }
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.31,
    metalness: 0.025,
    side: T.DoubleSide,
  })
  const part = new T.Mesh(geo, m)
  part.name = simulated == null ? id : 'Vessel · ' + simulated
  part.castShadow = part.receiveShadow = true
  if (layer) {
    // Project predictions back onto the top view, independent of the annotated edge.
    const tint = new T.MeshBasicMaterial({
      map: layer,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    part.add(new T.Mesh(geo, tint))
  }
  return part
}
