// Fixed inspection fixture and 640 × 360 RGB feed. No recipe or injection state is read here.
export function inspectFrame({ data, width, height }) {
  if (width !== 640 || height !== 360)
    throw Error('Unexpected camera resolution')
  function region(x, y, rx, ry) {
    let bright = 0,
      light = 0
    for (let j = y - ry; j < y + ry; j++)
      for (let i = x - rx; i < x + rx; i++) {
        const k = (j * width + i) * 4
        const g = data[k + 1],
          b = data[k + 2]
        if ((g + b) / 2 > 145) bright++
        light += g + b
      }
    return { area: bright / (4 * rx * ry), light: light / (8 * rx * ry) }
  }
  const corner = region(248, 139, 17, 14),
    side = region(437, 198, 5, 32)
  const center = region(320, 205, 11, 11),
    reference = region(266, 217, 12, 11)
  const round = (n) => Math.round(n * 100) / 100
  const metrics = {
    corner: round(corner.area),
    outside: round(side.area),
    centerRatio: round(center.light / Math.max(1, reference.light)),
  }
  const findings = []
  if (reference.area < 0.6)
    return { code: 'HOLD', findings: ['NO_PART'], metrics }
  if (corner.area < 0.45) findings.push('SHORT')
  if (side.area > 0.3) findings.push('FLASH')
  if (metrics.centerRatio < 0.6) findings.push('SINK')
  return {
    code: findings.length > 1 ? 'HOLD' : findings[0] || 'OK',
    findings,
    metrics,
  }
}
