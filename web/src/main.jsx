import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Maximize,
  Minimize,
  ChevronDown,
  Play,
  Pause,
  RotateCcw,
  Pencil,
  Download,
  Scan,
  X,
  Expand,
  SquareDashed,
  ScanEye,
} from 'lucide-react'
import { createCell, defaults, views, ranges } from './cell.js'
import { Review, Report, save } from './review.jsx'
import layout from './layout.json' with { type: 'json' }
import './station.css'
import { Photo } from './Photo.jsx'
import { specimens } from './specimen.js'
const launchPhoto =
  new URLSearchParams(location.search).has('ssal') &&
  location.protocol.startsWith('http')
const photoCases = Object.fromEntries(
  specimens.map((id) => [id, 'Part ' + id.slice(-2)]),
)
import { HeadsUp } from './hud.jsx'
import { Sorting } from './Sorting.jsx'
const lesson = new URLSearchParams(location.search).has('lesson')
import { AgentLab, RunDecisions } from './agents.jsx'
const workspace = location.search.includes('workspace') && parent !== window
const offline = location.protocol === 'file:'
const cases = {
  D05: 'Short shot + flash',
  COLD: 'Short shot / low temperature',
  SHORT: 'Short shot / low pressure',
  BOTH: 'Short shot / dual cause',
  FLASH: 'Flash / high speed',
  HIGH: 'Flash / high pressure',
  SINK: 'Sink mark',
  HOLD: 'Short shot + sink',
  TRIPLE: 'Three deviations',
  OK: 'Nominal',
  CURRENT: 'Custom settings',
  FIVE: 'Five-part mix',
}
const modes = {
  agent: 'Auto recovery',
  single: 'Single shot',
  repeat: 'Repeat × 5',
  fixed: 'Pressure +20 MPa',
}
const controls = { local: 'MAS · Gemma 4', rules: 'Rule-based' }
const preset = {
  ...Object.fromEntries(layout.recipes.map(({ id, label, ...p }) => [id, p])),
  D05: { ...defaults, speed: 105, temp: 205 },
  COLD: { ...defaults, temp: 195 },
  BOTH: { ...defaults, pressure: 88, temp: 195 },
  HIGH: { ...defaults, pressure: 152 },
  TRIPLE: { ...defaults, pressure: 88, temp: 195, pack: 34 },
}
export const fields = [
  ['pressure', 'Injection pressure', 'MPa'],
  ['speed', 'Injection speed', 'mm/s'],
  ['pack', 'Holding pressure', 'MPa'],
  ['temp', 'Melt temperature', '°C'],
]
const toClock = (t) =>
  new Date(t).toTimeString().slice(0, 8) +
  '.' +
  new Date(t).getMilliseconds().toString().padStart(3, '0')
const send = async (args) => {
  const r = await fetch('./api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-MoldCell': '1' },
    body: JSON.stringify(args),
  })
  const d = await r.json()
  if (!r.ok) throw Error(d.error || 'Request failed')
  return d
}
function Icon({ label, children, click, disabled, active }) {
  return (
    <button
      type="button"
      className={'icon ' + (active ? 'lit' : '')}
      aria-label={label}
      title={label}
      onClick={click}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
function Select({ label, value, options, change, disabled }) {
  return (
    <label className="select">
      <span>{label}</span>
      <div>
        <select
          aria-label={label}
          value={value}
          disabled={disabled}
          onChange={(e) => change(e.target.value)}
        >
          {Object.entries(options).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <ChevronDown />
      </div>
    </label>
  )
}
function Edit({ params, close, saveEdit }) {
  const [p, set] = useState(params)
  return (
    <div
      className="shade"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          saveEdit(p)
        }}
      >
        <header>
          Process settings
          <Icon label="Close" click={close}>
            <X />
          </Icon>
        </header>
        {fields.map(([k, n, u]) => (
          <label className="editrow" key={k}>
            <span>{n}</span>
            <input
              type="number"
              required
              step=".1"
              min={ranges[k][0]}
              max={ranges[k][1]}
              value={p[k]}
              onChange={(e) =>
                set({
                  ...p,
                  [k]: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
            />
            <small>{u}</small>
          </label>
        ))}
        <footer>
          <button type="button" onClick={() => set(defaults)}>
            Load nominal
          </button>
          <button className="primary" type="submit">
            Apply
          </button>
        </footer>
      </form>
    </div>
  )
}
function Logs({ s, job, tab, setTab, service }) {
  const [filter, setFilter] = useState('All')
  const list = job?.events || []
  const raw = s.logs || []
  const merged = raw.map((x) => {
    const text = x.text
    const role = /MCP/.test(text)
      ? 'MCP'
      : /UR5e|Grip| bin count/.test(text)
        ? 'Robot'
        : /frame|D455|Corner|Inspection/.test(text)
          ? 'Vision'
          : /Injection|Cooling|ejected/.test(text)
            ? 'Press'
            : 'Cell'
    return { ...x, role }
  })
  for (const [i, e] of list.entries()) {
    if (
      e.tool === 'request_process_check' ||
      e.tool === 'propose_trial' ||
      e.tool === 'compare_settings'
    )
      merged.push({
        id: 'q' + i,
        time: new Date((job.started + e.t) * 1000).toISOString(),
        role: e.role,
        text:
          e.tool === 'propose_trial' || e.tool === 'request_process_check'
            ? e.args.reason
            : 'Verified ' + JSON.stringify(e.args),
      })
  }
  if (job?.result && !job.running && job.started)
    merged.push({
      id: 'done',
      time: new Date((job.started + job.elapsed) * 1000).toISOString(),
      role: 'Verifier',
      text:
        job.result +
        (job.rows?.at(-1)?.change ? ' · ' + job.rows.at(-1).change : ''),
    })
  merged.sort((a, b) => b.time.localeCompare(a.time))
  return (
    <div className="logs">
      <div className="loghead">
        {[
          'Event log',
          'Tool calls',
          'Inspection history',
          ...(service ? ['Decisions'] : []),
        ].map((name, i) => (
          <button key={i} onClick={() => setTab(i)} aria-pressed={i === tab}>
            {name}
          </button>
        ))}
        {tab === 1 && (
          <select
            className="filter"
            aria-label="Tool source"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {['All', 'Qwen Code', 'Python'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
        {job?.running && <span className="doing">{job.role}</span>}
        <Icon
          label="Export run JSON"
          click={() => save('cell-run.json', { ...job, log: raw })}
        >
          <Download />
        </Icon>
      </div>
      <div className="scroll" key={tab}>
        {tab === 0 && (
          <table className="events">
            <thead>
              <tr>
                <th>Time</th>
                <th>Source</th>
                <th>Event</th>
              </tr>
            </thead>
            <tbody>
              {merged.map((x) => (
                <tr key={x.id}>
                  <td className="num">{toClock(x.time)}</td>
                  <td>{x.role}</td>
                  <td>{x.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === 1 && (
          <div>
            {[...list]
              .reverse()
              .filter((e) => filter === 'All' || filter === e.via)
              .map((e, i) => (
                <details key={list.length - i}>
                  <summary>
                    <span className="num">+{e.t.toFixed(2)} s</span>
                    <span>{e.role}</span>
                    <code>{e.tool}</code>
                    <span>{e.via}</span>
                  </summary>
                  <pre>
                    {JSON.stringify(
                      { arguments: e.args, response: e.result },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              ))}
            {!list.length && (
              <p className="empty">
                {service
                  ? 'No tool calls in this session.'
                  : 'MCP server not connected.'}
              </p>
            )}
          </div>
        )}
        {tab === 3 && <RunDecisions job={job} />}
        {tab === 2 && <Review rows={job.rows || []} />}
      </div>
    </div>
  )
}
function Inspector({
  s,
  eye,
  still,
  big,
  zoom,
  preview,
  edit,
  disabled,
  overlay,
}) {
  const [wrist, toggleWrist] = useState(false)
  const [pin, setPin] = useState(true),
    [regions, masks] = useState(false)
  const measured = s.review || (s.phase === 'READY' ? preview : null)
  const m = s.reading || measured?.metrics,
    f = measured?.findings || []
  const pinned =
    pin && (!s.specimen || s.review) && still && s.phase === 'SORTED' && !s.busy
  const showSample = s.reading || (s.phase === 'CHECKED' && !s.busy) || pinned
  const autoRegions = overlay && showSample && (s.reading || f.length)
  const saveFrame = () => {
    const a = document.createElement('a')
    a.href = pinned ? still : eye.current.toDataURL()
    a.download = 'D455-' + s.shots + '.png'
    a.click()
  }
  return (
    <aside className={'inspector ' + (s.specimen ? 'recorded' : '')}>
      {s.specimen && (
        <Photo
          s={s}
          big={big}
          zoom={zoom}
          wrist={wrist}
          toggleWrist={toggleWrist}
        />
      )}
      <div
        className={
          'camera ' +
          (s.specimen && !wrist ? 'offstage ' : '') +
          (big === 'camera' ? 'maxed' : '')
        }
      >
        <header>
          Wrist camera <small>D455</small>
          <div className="gap" />
          {still && s.phase === 'SORTED' && (
            <button className="pin" onClick={() => setPin(!pin)}>
              {pin ? 'Live view' : 'Last frame'}
            </button>
          )}
          <Icon
            label="Measurement regions"
            active={regions}
            click={() => masks(!regions)}
          >
            <SquareDashed />
          </Icon>
          <Icon label="Save frame" click={saveFrame}>
            <Download />
          </Icon>
          <Icon
            label={big ? 'Exit camera' : 'Enlarge camera'}
            click={() => zoom(big ? '' : 'camera')}
          >
            {big ? <Minimize /> : <Maximize />}
          </Icon>
        </header>
        <div className="feed">
          <div className="imgplane">
            <canvas
              ref={eye}
              aria-label="Wrist camera image"
              width="640"
              height="360"
            />
            {pinned && <img src={still} alt="Last inspection" />}
            {!s.specimen && (regions || autoRegions) ? (
              <svg className="mask" viewBox="0 0 640 360">
                {[
                  [231, 125, 34, 28, 'SHORT'],
                  [432, 166, 10, 64, 'FLASH'],
                  [309, 194, 22, 22, 'SINK'],
                  [254, 206, 24, 22, 'REF'],
                ]
                  .filter(
                    (a) =>
                      regions ||
                      s.reading ||
                      f.includes(a[4]) ||
                      (a[4] === 'REF' && f.includes('NO_PART')),
                  )
                  .map(([x, y, w, h, key]) => (
                    <rect
                      key={key}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      stroke={
                        f.includes(key) ||
                        (f.includes('NO_PART') && key === 'REF')
                          ? '#ff764d'
                          : 'white'
                      }
                      strokeWidth={regions ? 2 : 3}
                      fill={f.includes(key) ? '#ff542923' : 'none'}
                    />
                  ))}
              </svg>
            ) : (
              <div className="cross" />
            )}
          </div>
          <span className="frame-tag">
            {s.reading
              ? 'MEASURING'
              : pinned
                ? 'SHOT ' + String(s.shots).padStart(3, '0')
                : s.phase === 'READY'
                  ? 'REFERENCE'
                  : 'LIVE'}
          </span>
        </div>
      </div>
      {!s.specimen && (
        <>
          <table className="matrix">
            <thead>
              <tr>
                <th>Inspection</th>
                <th>Measured</th>
                <th>Limit</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Spout fill', 'corner', '≥ 45%', 'SHORT'],
                ['Overflow', 'outside', '≤ 30%', 'FLASH'],
                ['Center ratio', 'centerRatio', '≥ 0.60', 'SINK'],
              ].map(([name, k, lim, key]) => (
                <tr key={k}>
                  <td>{name}</td>
                  <td className={'num ' + (f.includes(key) ? 'fault' : '')}>
                    {!m
                      ? '—'
                      : k === 'centerRatio'
                        ? m[k].toFixed(2)
                        : Math.round(m[k] * 100) + '%'}
                  </td>
                  <td className="num">{lim}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <header>
            Process settings
            <div className="gap" />
            <Icon label="Edit settings" disabled={disabled} click={edit}>
              <Pencil />
            </Icon>
          </header>
          <table className="matrix">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Setpoint</th>
                <th>Nominal</th>
              </tr>
            </thead>
            <tbody>
              {fields.map(([k, n, u]) => (
                <tr key={k}>
                  <td>
                    {n} <small>{u}</small>
                  </td>
                  <td
                    className={
                      'num ' + (s.params[k] !== defaults[k] ? 'deviation' : '')
                    }
                  >
                    {s.params[k].toFixed(1)}
                  </td>
                  <td className="num">{defaults[k].toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div className="totals">
        {['Pass', 'Reject', 'Hold'].map((n, i) => (
          <div key={n}>
            <span>{n}</span>
            <b>{s.counts[i]}</b>
          </div>
        ))}
      </div>
    </aside>
  )
}
function App() {
  const hud = useRef({}),
    [overlay, toggleOverlay] = useState(true)
  const canvas = useRef(),
    eye = useRef(),
    api = useRef(),
    init = useRef(false),
    buffer = useRef([])
  const [s, set] = useState({
    params: defaults,
    counts: [0, 0, 0],
    logs: [],
    view: views[0],
  })
  const [job, update] = useState({}),
    [cfg, config] = useState(null),
    [mode, engine] = useState('rules'),
    [test, setTest] = useState(launchPhoto ? 'SSAL10' : 'COLD'),
    [policy, setPolicy] = useState(offline || launchPhoto ? 'single' : 'agent')
  const [tab, setTab] = useState(0),
    [pane, show] = useState(
      location.search.includes('agents') ? 'Agent lab' : 'Monitor',
    ),
    [split, side] = useState(false),
    [big, zoom] = useState(''),
    [edit, modal] = useState(false),
    [error, fail] = useState(''),
    [still, freeze] = useState(''),
    [preview, ref] = useState(null),
    [pending, lock] = useState(false)
  const online = s.connected && cfg,
    busy = !!(pending || job.running || s.busy)
  useEffect(() => {
    let closed = false,
      wait,
      version = -1,
      restoredShift = null,
      lastStudy = '',
      seen = ''
    createCell(
      canvas.current,
      eye.current,
      (st) => {
        set(st)
        if (st.phase === 'CHECKED' && eye.current && seen !== st.shots) {
          freeze(eye.current.toDataURL('image/png'))
          seen = st.shots
          if (!st.connected)
            buffer.current.push({
              ...st.review,
              frame: eye.current.toDataURL('image/jpeg', 0.95).split(',')[1],
              params: st.params,
              change: st.review.advice,
            })
        }
        if (!st.connected && st.phase === 'SORTED' && !st.busy)
          update({ rows: [...buffer.current] })
        if (st.phase === 'READY' || (st.specimen && !st.review)) {
          freeze('')
          seen = ''
        }
      },
      hud.current,
    )
      .then((a) => {
        if (closed) {
          a.destroy()
          return
        }
        api.current = a
        ref(a.preview())
        if (restoredShift)
          a.restoreSorted(restoredShift.rows, restoredShift.sorting.jigs)
        else if (launchPhoto) a.loadSpecimen('SSAL10')
        else if (!lesson && !location.search.includes('batch'))
          a.edit(preset.COLD)
      })
      .catch((e) => fail(e.message))
    async function poll() {
      if (closed) return
      try {
        if (!init.current) {
          const c = await (await fetch('./api/config')).json()
          if (closed) return
          config(c)
          engine(c.local ? 'local' : 'rules')
          init.current = true
        }
        const j = await (
          await fetch('./api/status?v=' + version, { cache: 'no-store' })
        ).json()
        if (j.version !== version && !closed) {
          const stale = version === -1 && !j.running
          version = j.version
          if (lesson) {
            if (stale && j.restore_shift && j.sorting) {
              restoredShift = j
              api.current?.restoreSorted(j.rows, j.sorting.jigs)
            }
            update((stale && !j.restore_shift) || (!j.sorting && j.id) ? {} : j)
          } else if (!j.sorting) update(stale ? {} : j)
          if (!lesson && !j.sorting && !stale && j.id && j.case) {
            if (j.id !== lastStudy) {
              lastStudy = j.id
              show(j.study ? 'Agent lab' : 'Monitor')
              setTab(3)
            }
            setTest(j.case)
            setPolicy(j.policy)
            engine(j.mode)
          }
          if (!stale && !j.running && j.mode === 'external') engine('rules')
        }
      } catch {}
      if (!closed) wait = setTimeout(poll, 550)
    }
    if (!offline && location.port !== '5173') poll()
    function keys(e) {
      if (e.key === 'Escape') {
        zoom('')
        modal(false)
      }
    }
    function receive(e) {
      if (e.source === parent && typeof e.data?.split === 'boolean')
        side(e.data.split)
    }
    addEventListener('keydown', keys)
    addEventListener('message', receive)
    return () => {
      closed = true
      clearTimeout(wait)
      api.current?.destroy()
      removeEventListener('keydown', keys)
      removeEventListener('message', receive)
    }
  }, [])
  function change(v) {
    setTest(v)
    fail('')
    if (photoCases[v] || s.specimen) {
      update({})
      setTab(0)
      if (photoCases[v]) {
        api.current.loadSpecimen(v)
        if (policy !== 'repeat') setPolicy('single')
        return
      }
      api.current.edit(s.params)
    }
    if (preset[v]) api.current.edit(preset[v])
    if (v === 'FIVE') setPolicy('single')
    else if (policy === 'fixed' && !['SHORT', 'COLD', 'BOTH'].includes(v))
      setPolicy('agent')
  }
  async function execute(reset = false) {
    if (!reset && s.busy) {
      api.current.run()
      return
    }
    fail('')
    lock(true)
    try {
      if (reset) {
        if (online) await send({ reset: true })
        else api.current.reset()
        buffer.current = []
        if (photoCases[test] && online) {
          api.current.loadSpecimen(test)
        } else setTest('OK')
        update({})
        setTab(0)
        ref(api.current.preview())
        return
      }
      setTab(online ? 3 : 0)
      if (online) {
        await send({
          case: test,
          mode: policy === 'fixed' ? 'rules' : mode,
          policy,
        })
        return
      }
      buffer.current = []
      update({})
      if (test === 'FIVE') {
        await api.current.demo()
        return
      }
      for (let i = 0; i < (policy === 'repeat' ? 5 : 1); i++)
        await api.current.execute('run_cycle', {}, 'UI')
    } catch (e) {
      fail(e.message)
    } finally {
      lock(false)
    }
  }
  async function runStudy(study, goal) {
    fail('')
    lock(true)
    try {
      await send({
        case: 'D05',
        mode: ['linked', 'masked'].includes(study) ? 'local' : 'rules',
        policy: 'agent',
        study,
        goal,
      })
      setTab(3)
    } catch (e) {
      fail(e.message)
    } finally {
      lock(false)
    }
  }
  if (lesson)
    return (
      <Sorting
        s={s}
        canvas={canvas}
        eye={eye}
        api={api}
        hud={hud}
        job={job}
        online={!!online}
        canModel={!!cfg?.local}
        access={cfg?.access}
        send={send}
        still={still}
        workspace={workspace}
        split={split}
        fail={fail}
        error={error}
      />
    )
  const lab = pane === 'Agent lab',
    liveScene = lab && job.study && job.running
  function select(name) {
    if (name === 'JupyterLab') {
      parent.postMessage(
        s.specimen && pane === 'Monitor' ? 'photo-notebook' : 'notebook',
        '*',
      )
      if (pane === 'Comparison') show('Monitor')
      return
    }
    if (split) parent.postMessage('monitor', '*')
    show(name)
  }
  const held = ['ON_BELT', 'CHECKED', 'HELD'].includes(s.phase)
  const disabled = !s.phase || busy || held
  const opts = photoCases[test]
    ? { single: 'Single frame', repeat: 'Sort five frames' }
    : online
      ? Object.fromEntries(
          Object.entries(modes).filter(
            ([k]) => k !== 'fixed' || ['SHORT', 'COLD', 'BOTH'].includes(test),
          ),
        )
      : { single: 'Single shot', repeat: 'Repeat × 5' }
  const modelopts =
    mode === 'external'
      ? { external: 'OpenRouter' }
      : !online
        ? { rules: 'Web simulation' }
        : cfg?.local
          ? controls
          : { rules: controls.rules }
  const nonInteractive = job.running && !s.busy
  const submit = held && !job.running && !s.busy
  const fault = error || job.error
  return (
    <div className="desk">
      <nav>
        <b>MoldCell</b>
        {[
          'Monitor',
          'Agent lab',
          'Comparison',
          ...(workspace ? ['JupyterLab'] : []),
        ].map((n) => (
          <button
            key={n}
            aria-pressed={split ? n === 'JupyterLab' : n === pane}
            onClick={() => select(n)}
          >
            {n}
          </button>
        ))}
        <div className="gap" />
        <span className="connection">
          <i className={online ? 'up' : ''} />
          {online ? 'MCP connected' : 'Local view'}
        </span>
        <Icon
          label="Full screen"
          click={() =>
            workspace
              ? parent.postMessage('fullscreen', '*')
              : document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
          }
        >
          <Maximize />
        </Icon>
      </nav>
      <div
        className={
          'workarea ' +
          (pane === 'Comparison' ? 'covered' : lab ? 'inlab' : '') +
          (liveScene ? ' liveScene' : '')
        }
      >
        <AgentLab
          job={job}
          online={!!online}
          canModel={!!cfg?.local}
          start={runStudy}
          busy={busy}
          sendError={error}
          active={lab}
        />
        <div className="toolbar">
          <Select
            label="Condition"
            value={test}
            options={
              online || photoCases[test] ? { ...photoCases, ...cases } : cases
            }
            disabled={disabled}
            change={change}
          />
          <Select
            label="Mode"
            value={
              test === 'FIVE'
                ? 'mix'
                : !online && policy === 'agent'
                  ? 'single'
                  : policy
            }
            options={test === 'FIVE' ? { mix: 'Sort five' } : opts}
            disabled={disabled || test === 'FIVE'}
            change={setPolicy}
          />
          <Select
            label="Controller"
            value={policy === 'fixed' || !online ? 'rules' : mode}
            options={policy === 'fixed' ? { rules: 'Fixed policy' } : modelopts}
            disabled={busy || !online || policy === 'fixed'}
            change={(v) => {
              engine(v)
              update({})
            }}
          />
          <div className="gap" />
          <button
            className="reset"
            disabled={job.running || pending || !s.phase}
            onClick={() => execute(true)}
          >
            <RotateCcw />
            Reset
          </button>
          <button
            className="primary"
            disabled={
              !s.phase ||
              (photoCases[test] && !online) ||
              nonInteractive ||
              (pending && !s.busy) ||
              (!online &&
                !offline &&
                policy === 'agent' &&
                location.port !== '5173')
            }
            onClick={() => (submit ? api.current.run() : execute())}
          >
            {s.busy && !s.paused ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
            {s.busy
              ? s.paused
                ? 'Resume'
                : 'Pause'
              : nonInteractive
                ? 'Running'
                : submit
                  ? 'Finish'
                  : 'Run'}
          </button>
        </div>
        <div className="body">
          <div className={'scene ' + (big === 'cell' ? 'maxed' : '')}>
            <canvas
              ref={canvas}
              className="webgl"
              aria-label="Injection press and UR5e workcell"
            />
            <HeadsUp
              sink={hud}
              enabled={overlay && !!s.phase && (!lab || liveScene)}
              s={s}
              job={job}
              ml={
                !!online &&
                policy !== 'fixed' &&
                (job.id ? job.mode !== 'rules' : mode !== 'rules')
              }
            />
            <div className="views">
              <Select
                label="View"
                value={s.view}
                options={Object.fromEntries(views.map((v) => [v, v]))}
                change={(v) => api.current.view(v)}
              />
              <div className="gap" />
              <button
                className="hudbutton"
                aria-label="Show decision overlay"
                title="Decision overlay"
                aria-pressed={overlay}
                onClick={() => toggleOverlay((v) => !v)}
              >
                <ScanEye />
                HUD
              </button>
              <Icon label="Fit view" click={() => api.current.view(s.view)}>
                <Scan />
              </Icon>
              <Icon
                label="Enlarge viewport"
                click={() => zoom(big ? '' : 'cell')}
              >
                {big ? <Minimize /> : <Expand />}
              </Icon>
            </div>
            {fault && <div className="error">{fault}</div>}
            {!s.phase && !fault && (
              <div className="loading">Loading cell geometry…</div>
            )}
          </div>
          <Logs s={s} job={job} tab={tab} setTab={setTab} service={online} />
          <Inspector
            s={s}
            eye={eye}
            overlay={overlay}
            still={still}
            preview={preview}
            big={big}
            zoom={zoom}
            edit={() => modal(true)}
            disabled={disabled}
          />
        </div>
      </div>
      {pane === 'Comparison' && <Report />}
      {edit && (
        <Edit
          params={s.params}
          close={() => modal(false)}
          saveEdit={(p) => {
            api.current.edit(p)
            change('CURRENT')
            modal(false)
          }}
        />
      )}
    </div>
  )
}
createRoot(document.querySelector('#root')).render(<App />)
