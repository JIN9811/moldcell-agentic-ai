import React, { useRef, useLayoutEffect } from 'react'
import {
  ScanLine,
  SlidersHorizontal,
  ArrowDownToLine,
  Check,
} from 'lucide-react'
import './hud.css'
import layout from './layout.json' with { type: 'json' }

function transferLength(g) {
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  return distance(g.outlet, g.turn) + distance(g.turn, layout.pick)
}
function positionLine(box, line) {
  if (!box || !line) return
  const [a, b, c] = line.map(([x, y]) => [
    x * box.clientWidth,
    y * box.clientHeight,
  ])
  const svg = box.querySelector('svg')
  if (!svg) return
  svg
    .querySelector('path')
    .setAttribute('d', 'M' + a.join(' ') + ' L' + b.join(' '))
  const tags = box.querySelectorAll('.datum')
  const pts = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b, c]
  pts.forEach(([x, y], i) => {
    tags[i].style.left = x + 'px'
    tags[i].style.top = y + 'px'
  })
}
function LayoutDrawing({ box }) {
  return (
    <div ref={box} className="planview" aria-label="Material flow">
      <svg>
        <path />
      </svg>
      <div className="datum left">
        <b>01</b> Mold discharge
      </div>
      <div className="datum right">
        <b>{transferLength(layout.compact).toFixed(3)} m</b> Straight feed
      </div>
      <div className="datum left">
        <b>02</b> Inspect &amp; pick
      </div>
      <div className="datum right">
        <b>03</b> Sort to jig
      </div>
      <div className="planNote">
        <strong>Jig assignment</strong>
        <span>OK / NG / HOLD · 1 / 3 / 1 mix</span>
        <span>NG closest to pick · 366 mm</span>
      </div>
    </div>
  )
}

const name = {
  SHORT: 'Short shot',
  FLASH: 'Flash',
  SINK: 'Sink mark',
  NO_PART: 'No part',
}
const steps = ['Process', 'Inspection', 'Routing']
const symbols = [SlidersHorizontal, ScanLine, ArrowDownToLine]
const short = (x) =>
  x
    ?.replace('Injection pressure', 'Pressure')
    .replace('Injection speed', 'Speed')
    .replace('Melt temperature', 'Temp.')
    .replace('Holding pressure', 'Holding')
function positionHud(box, points) {
  if (!box || !points || box.hidden) return
  const w = box.clientWidth,
    h = box.clientHeight
  if (!w || !h) return
  const nodes = Array.from(box.querySelectorAll('.anchor'))
  const geometry = nodes.map((n) => [
    n.offsetLeft,
    n.offsetTop,
    n.offsetWidth,
    n.offsetHeight,
  ])
  for (const [i, p] of points.entries()) {
    const g = box.querySelectorAll('g')[i],
      tag = nodes[i]
    if (!p) {
      g.style.visibility = 'hidden'
      tag.style.visibility = 'visible'
      continue
    }
    const x = p[0] * w,
      y = p[1] * h,
      visible = p[2] && x > 0 && x < w && y > 0 && y < h
    tag.style.visibility = visible ? 'visible' : 'hidden'
    g.style.visibility = visible ? 'visible' : 'hidden'
    if (!visible) continue
    const [left, top, width, height] = geometry[i]
    let sx = i === 2 ? left : left + width,
      sy = top + height / 2
    if (x > left - 5 && x < left + width + 5) {
      sx = left + width / 2
      sy = top + (y < sy ? 0 : height)
    }
    const elbow = sx + Math.sign(x - sx) * Math.min(32, Math.abs(x - sx) * 0.48)
    g.children[0].setAttribute(
      'd',
      i === 2
        ? `M ${x} ${y} v 6 L ${sx - 10} ${Math.max(y + 6, sy)} L ${sx} ${sy}`
        : `M ${sx} ${sy} H ${elbow} L ${x} ${y}`,
    )
    for (let k = 1; k < 3; k++) {
      g.children[k].setAttribute('cx', x)
      g.children[k].setAttribute('cy', y)
    }
  }
}
export function HeadsUp({ sink, enabled, s, job, ml }) {
  const box = useRef()
  useLayoutEffect(() => {
    sink.current.paint = (points) =>
      s.view === 'Cell layout'
        ? positionLine(box.current, sink.current.line)
        : positionHud(box.current, points)
    if (enabled) sink.current.paint(sink.current.points)
    return () => {
      sink.current.paint = null
    }
  })
  if (!enabled) return null
  if (s.view === 'Cell layout') return <LayoutDrawing box={box} />
  const rows = job.rows || [],
    last = rows.at(-1),
    current = s.review
  const repeated = job.policy === 'repeat' || job.case === 'FIVE'
  const issued = repeated
    ? last?.shot === current?.shot && last?.change && last
    : [...rows].reverse().find((r) => r.change)
  const proposal = ml && issued?.proposed && issued.reason
  const active = job.running
    ? job.role
    : s.busy
      ? ['HELD', 'CHECKED'].includes(s.phase)
        ? 'Routing'
        : 'Inspection'
      : ''
  const findings = current?.findings || []
  const result = current
    ? findings.map((k) => name[k]).join(' + ') || 'Pass'
    : null
  const inspecting =
    active === 'Inspection' && (!current || current.shot === last?.shot)
  const bin = current && !inspecting && s.destination
  const reading = s.reading
  const note = current?.reason
  const match =
    !current?.reference ||
    current.reference.slice().sort().join() === findings.slice().sort().join()
  const lastInjection = s.logs?.findIndex((e) =>
    e.text.startsWith('Injection started'),
  )
  const events =
    s.logs?.slice(0, lastInjection < 0 ? undefined : lastInjection) || []
  const observed = (t) => events.some((e) => e.text === t)
  const processRead = observed('Read process settings')
  const limitsRead = observed('Read defect thresholds')
  const latestPart = issued?.shot === s.shots
  const diagnosing = active === 'Process' && !latestPart
  const waiting = active === 'Inspection' && !reading && !current
  const action = waiting
    ? s.phase === 'INJECTION'
      ? 'Molding part…'
      : 'Acquiring image…'
    : reading
      ? 'Classifying part…'
      : inspecting
        ? 'Awaiting new part'
        : result || 'Read wrist camera'
  const verified = job.result === 'Recovery verified'
  const values = [
    diagnosing
      ? limitsRead && processRead
        ? 'Choosing a variable…'
        : processRead
          ? 'Checking limits…'
          : 'Reading settings…'
      : active === 'Priority'
        ? 'Selecting defect…'
        : issued?.change
          ? short(issued.change)
          : current?.bin === 'OK'
            ? 'No correction needed'
            : ml
              ? 'Propose one change'
              : 'Apply defect rules',
    action,
    inspecting
      ? 'Awaiting result'
      : bin
        ? bin + ' · Nest ' + s.nest + '/6'
        : active === 'Routing'
          ? s.phase === 'CHECKED' && s.busy
            ? 'Picking part…'
            : 'Selecting jig…'
          : 'OK / NG / HOLD',
  ]
  if (s.specimen) {
    values[0] = diagnosing
      ? 'Choosing a check…'
      : issued?.change || 'No shot telemetry'
    values[1] =
      result ||
      (waiting
        ? 'Inspecting…'
        : reading
          ? 'Reviewing mask…'
          : 'Part ' + s.specimen.slice(-2))
    if (!bin && !active) values[2] = 'NG / HOLD'
  }
  const state = steps.map((r, i) =>
    active === r || (i === 0 && active === 'Priority')
      ? 'on'
      : (i === 0 && issued) ||
          (i === 1 && result && !inspecting) ||
          (i === 2 && bin && !inspecting)
        ? 'done'
        : '',
  )
  let handoff = ''
  if (reading && s.specimen)
    handoff = 'OpenCV → Inspection   ·   ' + reading.marked_pixels + ' px'
  else if (reading)
    handoff =
      'D455 → Inspection   ·   Fill ' +
      Math.round(reading.corner * 100) +
      '%   ·   Overflow ' +
      Math.round(reading.outside * 100) +
      '%'
  else if (!match) handoff = 'Agent and reference differ'
  else if (active === 'Inspection' && current && !inspecting && current.reason)
    handoff = 'Inspection   ·   report_inspection'
  else if (active === 'Priority')
    handoff = 'Inspection → Priority   ·   ' + (result || 'Reading findings')
  else if (active === 'Process')
    handoff = job.dispatch
      ? 'Priority → Process   ·   ' +
        (job.dispatch.delivered || 'Message withheld')
      : 'Inspection → Process   ·   ' + (result || 'Reading findings')
  else if (active === 'Routing' && result)
    handoff = bin
      ? 'Routing → UR5e   ·   place_product(' + bin + ')'
      : 'Inspection → Routing   ·   ' + result
  else if (
    active === 'Inspection' &&
    issued?.change &&
    job.policy === 'agent' &&
    job.case !== 'FIVE'
  )
    handoff = 'Python → Inspection   ·   Verify new part'
  else if (verified) {
    const start = rows[0],
      end = rows.at(-1)
    const key = start.code
    const metric = (m) =>
      key === 'SHORT'
        ? Math.round(m.corner * 100) + '%'
        : key === 'FLASH'
          ? Math.round(m.outside * 100) + '%'
          : m.centerRatio.toFixed(2)
    const label = { SHORT: 'Fill', FLASH: 'Overflow', SINK: 'Center ratio' }[
      key
    ]
    handoff =
      'Python verified recovery   ·   ' +
      (label
        ? label + ' ' + metric(start.metrics) + ' → ' + metric(end.metrics)
        : key + ' → OK')
  } else if (job.study && job.dispatch && !job.running)
    handoff =
      'Priority → Process   ·   ' +
      (job.dispatch.delivered || 'Message withheld') +
      '   ·   ' +
      job.result
  return (
    <div
      className="hud"
      ref={box}
      aria-label={ml ? 'Multi-agent overlay' : 'Automation overlay'}
    >
      <svg className="leads" aria-hidden="true">
        {steps.map((r, i) => (
          <g className={state[i]} key={r}>
            <path />
            <circle r="4" />
            <circle r="1.8" />
          </g>
        ))}
      </svg>
      {steps.map((r, i) => {
        const Sym = symbols[i]
        return (
          <div key={r} className={'anchor a' + i + ' ' + state[i]}>
            <div>
              <Sym />
              <b>
                {r} {ml ? 'agent' : 'rule'}
              </b>
              {state[i] === 'done' && <Check />}
            </div>
            <span>{values[i]}</span>
            {i === 0 && proposal && !diagnosing && <q>{proposal}</q>}
            {i === 1 && !inspecting && note && <q>{note}</q>}
            {i === 0 && !s.specimen && diagnosing && processRead && (
              <span className="evidence">
                {[
                  findings.includes('SHORT') && 'Melt ' + s.params.temp + ' °C',
                  (findings.includes('SHORT') || findings.includes('FLASH')) &&
                    'Pressure ' + s.params.pressure + ' MPa',
                  findings.includes('FLASH') &&
                    'Speed ' + s.params.speed + ' mm/s',
                  findings.includes('SINK') && 'Pack ' + s.params.pack + ' MPa',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        )
      })}
      {handoff && <div className="relay">{handoff}</div>}
    </div>
  )
}
