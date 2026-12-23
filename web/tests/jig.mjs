import assert from 'node:assert/strict'
import { NESTS } from '../src/plant.js'
import { PICK, HOME, DROP, inverse } from '../src/robot.js'
import { V } from '../src/geometry.js'
let n = 0
const seen = []
for (const [k, row] of NESTS.entries()) {
  assert.equal(row.length, 6)
  for (const dest of row) {
    for (const p of seen)
      assert.ok(Math.abs(p.x - dest.x) > 0.08 || Math.abs(p.z - dest.z) > 0.085)
    seen.push(dest)
    const via = V(DROP[k].x, 0.736, DROP[k].z)
    const above = V(dest.x, 0.648, dest.z)
    const poses = [
      HOME,
      PICK,
      HOME.clone().add(V(0, 0.083, 0)),
      via,
      above,
      dest,
      above,
      via,
      HOME,
    ]
    for (let j = 1; j < poses.length; j++)
      for (let f = 0; f <= 100; f++) {
        const p = poses[j - 1].clone().lerp(poses[j], f / 100)
        assert.ok(inverse(p).every(Number.isFinite))
        n++
      }
  }
}
console.log('PASS', seen.length, 'separate nests,', n, 'IK samples')
