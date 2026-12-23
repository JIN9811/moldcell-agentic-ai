import React, { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

export function save(filename, obj) {
  const csv = filename.endsWith('.csv')
  const blob = new Blob([csv ? obj : JSON.stringify(obj, null, 2)], {
    type: csv ? 'text/csv' : 'application/json',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const actions = {
  pressure: 'Pressure',
  temp: 'Temp.',
  pack: 'Holding',
  speed: 'Speed',
}
const grades = {
  SHORT: 'Short shot',
  FLASH: 'Flash',
  SINK: 'Sink mark',
  NO_PART: 'No part',
}
const desc = (r) =>
  r ? r.findings.map((f) => grades[f]).join(' + ') || 'Pass' : 'Incomplete'
const path = (t) =>
  t.rows
    .filter((r) => r.variable)
    .map((r) => actions[r.variable])
    .join(' → ') || '—'
const frame = (r) => (
  <img
    src={'data:image/' + (r.frame_format || 'jpeg') + ';base64,' + r.frame}
    alt={desc(r)}
  />
)
const end = (r) => <span className={'bin ' + r.bin}>{r.bin}</span>
function matrix(m) {
  if (m.marked_pixels != null)
    return m.marked_pixels + ' px · ' + m.regions + ' regions'
  return (
    Math.round(100 * m.corner) +
    '%  /  ' +
    Math.round(100 * m.outside) +
    '%  /  ' +
    m.centerRatio.toFixed(2)
  )
}
export function Review({ rows }) {
  if (!rows.length)
    return <p className="empty">Completed inspections appear here.</p>
  return (
    <table className="history">
      <thead>
        <tr>
          <th>Shot</th>
          <th>Image</th>
          <th>Finding</th>
          <th>Bin</th>
          <th>Proposed change</th>
        </tr>
      </thead>
      <tbody>
        {[...rows].reverse().map((r) => (
          <tr key={r.shot}>
            <td className="num">{r.shot}</td>
            <td>
              {frame(r)}
              {r.specimen && 'Part ' + r.specimen.slice(-2)}
            </td>
            <td>
              {desc(r)}
              <small className="sub num">{matrix(r.metrics)}</small>
            </td>
            <td>{end(r)}</td>
            <td>
              {r.change || '—'}
              <small className="sub">{r.reason}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function csv(raw) {
  const fields = [
    'case',
    'mode',
    'shot',
    'pressure',
    'speed',
    'pack',
    'temp',
    'corner',
    'outside',
    'centerRatio',
    'code',
    'bin',
    'variable',
    'decision_ms',
    'success',
  ]
  const lines = raw.flatMap((t) =>
    t.rows.map((r) => {
      const obj = { ...t, ...r, ...r.params, ...r.metrics }
      return fields.map((k) => obj[k] ?? '').join(',')
    }),
  )
  return [fields.join(','), ...lines].join('\n')
}
const median = (arr) => {
  const a = [...arr].sort((a, b) => a - b),
    n = a.length
  return n ? ((a[(n - 1) >> 1] + a[n >> 1]) / 2000).toFixed(3) + ' s' : '—'
}
const modes = { rules: 'Rule-based', local: 'Gemma 4 31B' }
export function Report() {
  const [subset, narrow] = useState(false)
  const [raw, set] = useState(window.pairData || null),
    [err, fail] = useState(''),
    [id, pick] = useState('D05')
  useEffect(() => {
    if (!raw)
      fetch('./api/data/pairs')
        .then((r) => r.json())
        .then((data) => {
          if (!Array.isArray(data)) throw Error()
          set(data)
        })
        .catch(() => fail('No comparison data available.'))
  }, [])
  if (!raw) return <p className="empty">{err || 'Loading recorded trials…'}</p>
  const map = {}
  for (const t of raw) (map[t.case] ??= { id: t.case })[t.mode] = t
  const pairs = Object.values(map).filter((t) => t.rules && t.local)
  const bad = pairs.filter((t) => t.rules.rows[0]?.bin !== 'OK')
  const changed = bad.filter(
    (t) => t.rules.rows[0]?.variable !== t.local.rows[0]?.variable,
  )
  const visible = subset ? changed : pairs
  const discord = bad.filter((t) => t.rules.success !== t.local.success)
  const pair = map[id] || pairs[0],
    p = pair.rules.parameters
  return (
    <div className="report">
      <div className="tools">
        <strong>Paired trials</strong>
        <span>Saved results · {pairs.length} initial conditions</span>
        <div className="gap" />
        <button
          className="different"
          aria-pressed={subset}
          onClick={() => {
            if (!subset && !changed.some((t) => t.id === id))
              pick(changed[0]?.id || id)
            narrow(!subset)
          }}
        >
          Different first action ({changed.length})
        </button>
        <button onClick={() => save('observations.csv', csv(raw))}>
          <Download />
          CSV
        </button>
        <button onClick={() => save('trials.json', raw)}>
          <Download />
          JSON
        </button>
      </div>
      <div className="results">
        <div className="left">
          <table className="score">
            <thead>
              <tr>
                <th>Decision policy</th>
                <th>Recovered</th>
                <th>Decisions</th>
                <th>Median time / decision</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(modes).map(([mode, name]) => {
                const trials = bad.map((t) => t[mode]),
                  ms = trials
                    .flatMap((t) => t.rows.map((r) => r.decision_ms))
                    .filter(Number.isFinite)
                return (
                  <tr key={mode}>
                    <td>{name}</td>
                    <td className="num">
                      {trials.filter((t) => t.success).length} / {bad.length}
                    </td>
                    <td className="num">{ms.length}</td>
                    <td className="num">{median(ms)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="note">
            Different first action in{' '}
            <b>
              {changed.length} of {bad.length}
            </b>{' '}
            defective pairs. Recovery differed in{' '}
            <b>
              {discord.length} of {bad.length}
            </b>
            . The {pairs.length - bad.length} passing controls are excluded.
          </div>
          <div className="scroll">
            <table className="pairs">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Initial finding</th>
                  <th>Rule-based</th>
                  <th>Gemma 4</th>
                  <th>Final bins¹</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => (
                  <tr
                    key={t.id}
                    className={t.id === id ? 'chosen' : ''}
                    onClick={() => pick(t.id)}
                  >
                    <td>
                      <button className="num" onClick={() => pick(t.id)}>
                        {t.id}
                      </button>
                    </td>
                    <td>{desc(t.rules.rows[0])}</td>
                    <td>{path(t.rules)}</td>
                    <td>{path(t.local)}</td>
                    <td>
                      {[t.rules, t.local].map((tr) => (
                        <span key={tr.mode}>
                          {tr.rows.length ? end(tr.rows.at(-1)) : '—'}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="note">
            ¹ Rule-based / Gemma 4. One run per policy and condition. Both used
            the same simulated inspection, routing and verification. Each
            decision could restore one setting to nominal, with two changes
            allowed. Time includes tool calls and verification, plus Qwen Code
            startup for Gemma. Motion is excluded.
          </div>
        </div>
        <aside className="detail" key={pair.id}>
          <header>
            Case {pair.id}
            <div className="gap" />
            Initial settings
          </header>
          <div className="params num">
            <span>{p.pressure} MPa</span> / <span>{p.speed} mm/s</span> /{' '}
            <span>{p.pack} MPa</span> / <span>{p.temp} °C</span>
          </div>
          <small>
            Injection pressure · Speed · Holding pressure · Melt temperature
          </small>
          {['local', 'rules'].map((k) => (
            <section key={k}>
              <header>
                {modes[k]}
                <div className="gap" />
                <small>{pair[k].result}</small>
              </header>
              {pair[k].rows.map((r) => (
                <article key={r.shot}>
                  {frame(r)}
                  <div>
                    <b>
                      {r.number}. {desc(r)}
                    </b>{' '}
                    &nbsp;{end(r)}
                    <div className="num">{matrix(r.metrics)}</div>
                    {r.change && <div className="change">{r.change}</div>}
                    {r.reason && <small>{r.reason}</small>}
                  </div>
                </article>
              ))}
            </section>
          ))}
          <div className="note">
            Image measurements in order · Corner fill / Overflow / Center ratio.
            The images are simulated RGB frames. Decision rules and defect
            generation share the same thresholds.
          </div>
        </aside>
      </div>
    </div>
  )
}
