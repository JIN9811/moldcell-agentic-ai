import React, { useState, useRef, useEffect, useLayoutEffect } from 'react'
import {
  Scan,
  Maximize,
  Minimize,
  MoveUpRight,
  ArrowUp,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Download,
  X,
  Pause,
  Camera,
  NotebookText,
  Box,
} from 'lucide-react'
import { views } from './cell.js'
import { save } from './review.jsx'
import { HeadsUp } from './hud.jsx'
import { Photo } from './Photo.jsx'
import { specimens, partLabel } from './specimen.js'

// Keep the dataset keys in calls and exports. Use part numbers on operator screens.
const displayText = (s) =>
  s
    ?.replace(/SSAL(\d{2})/g, 'Part $1')
    .replace(/SSAL images/gi, 'recorded photos')
    .replace(/SSAL photos/gi, 'recorded photos')
    .replace(/\bSSAL\b/g, 'Photo')
import './sorting.css'

const photoOrder =
  'Sort the five recorded photos. Use NG for at least 2,000 flash pixels, otherwise HOLD.'
const reviewOrder =
  'Sort the five recorded photos. NG at 2000 flash pixels or more, otherwise HOLD. If within 250 pixels of the cutoff, ask verifier for a second measurement before issuing a ticket. HOLD if the two readings disagree on destination.'
const goodOrder = 'Inspect and sort one good part.'
const prompts = [
  ['Sort one good part', goodOrder],
  ['Sort with conditional review', reviewOrder],
  ['Sort five photos', photoOrder],
  [
    'Sort five simulated parts',
    'Sort five mixed parts. Send clear parts to OK, single defects to NG and multiple defects to HOLD.',
  ],
  [
    'Inspect one part',
    'Inspect one part with flash and sort it using the current policy.',
  ],
]
const roles = [
  ['Coordinator', 'Selects specialists from the live report'],
  ['Inspection', 'Measures the part and reports defects'],
  ['Verifier', 'Rechecks a borderline reading'],
  ['Quality', 'Chooses a jig and issues a ticket'],
  ['Robot', 'Picks, places and confirms the nest'],
]
const names = {
  SHORT: 'Short shot',
  FLASH: 'Flash',
  SINK: 'Sink mark',
  NO_PART: 'Missing part',
}
const fmt = (n) => String(n).padStart(2, '0')
const finding = (r) => r?.findings?.map((k) => names[k]).join(' + ') || 'Clear'
const grades = ['OK', 'NG', 'HOLD']
const frameURL = (r) =>
  r?.specimen
    ? './ssal/' + r.specimen + '.png'
    : r?.frame
      ? 'data:image/jpeg;base64,' + r.frame
      : null
const measurement = (r) => {
  const m = r?.metrics
  if (!m) return ''
  if (m.marked_pixels != null)
    return (
      m.marked_pixels.toLocaleString('en-US') +
      ' px · ' +
      m.regions +
      ' regions'
    )
  return (
    'Fill ' +
    Math.round(m.corner * 100) +
    '% · Edge ' +
    Math.round(m.outside * 100) +
    '% · Center ' +
    m.centerRatio.toFixed(2)
  )
}
function Btn({ label, click, children, disabled }) {
  return (
    <button
      className="plainBtn"
      title={label}
      aria-label={label}
      onClick={click}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
function Participant({ role }) {
  return <b className={'role ' + role}>{role}</b>
}
function Dataset({ job, prepare, choose, id, select }) {
  const [mask, showMask] = useState(false)
  const latest = (job.rows || []).findLast((row) => row.specimen === id)
  return (
    <div className="wiring dataShelf">
      <h3>Flash inspection</h3>
      <p>
        All five photos have annotated flash. There is no verified good photo in
        this set.
      </p>
      <div className="photoStrip">
        {specimens.map((frame) => (
          <button
            key={frame}
            aria-label={'View ' + partLabel(frame)}
            aria-pressed={frame === id}
            onClick={() => select(frame)}
          >
            <img src={'./ssal/' + frame + '.png'} alt="" />
            {frame.slice(-2)}
          </button>
        ))}
      </div>
      <div className="photoKey">
        <b>{partLabel(id)}</b>
        <div className="gap" />
        <button aria-pressed={!mask} onClick={() => showMask(false)}>
          Photo
        </button>
        <button aria-pressed={mask} onClick={() => showMask(true)}>
          Human mask
        </button>
      </div>
      <img
        className="photoSource"
        src={'./ssal/' + id + (mask ? '_ref' : '') + '.png'}
        alt={partLabel(id) + (mask ? ' annotation' : ' model input')}
      />
      <small>{Number(id.slice(-2))}_4032_3024.jpg · 384 × 288 input</small>
      {latest && (
        <button className="latestPhoto" onClick={() => choose(latest)}>
          Shot {fmt(latest.shot)} ·{' '}
          {latest.metrics.marked_pixels.toLocaleString('en-US')} px
          <b className={'g' + latest.bin}>
            {latest.bin} · Nest {fmt(latest.nest)}
          </b>
          <ChevronRight />
        </button>
      )}
      <div className="starters">
        <button
          onClick={() =>
            prepare(
              'Inspect and sort recorded ' +
                partLabel(id) +
                ' once. Use the current photo policy.',
            )
          }
        >
          Inspect {partLabel(id)}
          <MoveUpRight />
        </button>
        <button onClick={() => prepare(reviewOrder)}>
          Sort with conditional review
          <MoveUpRight />
        </button>
        <button onClick={() => prepare(photoOrder)}>
          Sort all five photos
          <MoveUpRight />
        </button>
      </div>
      <details className="wireSlot">
        <summary>Measurement equations</summary>
        <Equations row={latest} />
      </details>
      <p>
        Review the instruction in Agent chat before sending. The detector reads
        only the photograph. The human mask is used for evaluation.
      </p>
      <h3>Good parts</h3>
      <p>
        Run a nominal cycle to inspect a simulated part. Recorded production
        labels are available separately, without matching photos.
      </p>
      <div className="starters">
        <button onClick={() => prepare(goodOrder)}>
          Sort one good part <MoveUpRight />
        </button>
        <button
          onClick={() =>
            prepare(
              'How many real production cycles are labeled OK? Show one cycle ID and weight. Do not run the cell.',
            )
          }
        >
          Look up OK records <MoveUpRight />
        </button>
      </div>
      <a
        href="https://github.com/ZianYuCode/SSAL/tree/6141bdcf2c962b902c5edc33b23e9558918bfaf6"
        target="_blank"
        rel="noreferrer"
      >
        SSAL · Yu et al. (2024) · CC0 ↗
      </a>
    </div>
  )
}
const signed = (n) => (n > 0 ? '+' : '') + n
function Equations({ row }) {
  const area = row?.metrics?.marked_pixels
  const a = row?.mask_score
  const v = row?.verification
  const t = row?.threshold_px
  const band = row?.review_band_px
  if (row && !row.specimen) {
    const m = row.metrics
    return (
      <div className="calc">
        <b>Wrist measurement</b>
        <div>
          p = 100 × n<sub>bright</sub> / n<sub>region</sub>
        </div>
        <small>Bright pixels · L = (G + B) / 2 &gt; 145</small>
        <small>Spout {Math.round(100 * m.corner)}% · Short if below 45%</small>
        <small>Overflow {Math.round(100 * m.outside)}% · Flash above 30%</small>
        <div>
          ρ = L̄<sub>center</sub> / max(1, L̄<sub>ref</sub>) = {m.centerRatio}
        </div>
        <small>Sink if ρ &lt; 0.60 · Missing part takes priority</small>
      </div>
    )
  }
  return (
    <div className="calc">
      <b>Pixel votes &amp; area</b>
      <div>
        v(x) = ∑<sub>t=1</sub>
        <sup>40</sup> h<sub>t</sub>(x)
      </div>
      <div>
        A<sub>k</sub> = |C<sub>8</sub>({'{'}x ∶ v(x) ≥ k{'}'})|
      </div>
      <small>
        Count the votes for flash. Keep connected regions of at least 8 pixels.
      </small>
      {area != null && (
        <>
          <div>
            A<sub>21</sub> = {area} px ·{' '}
            {((100 * area) / (384 * 288)).toFixed(2)}% of frame
          </div>
          {t != null && (
            <>
              <b>Distance to cutoff</b>
              <div>
                m = {area} − {t} = {signed(area - t)} px
              </div>
              {band != null && (
                <div>
                  |m| = {Math.abs(area - t)}{' '}
                  {Math.abs(area - t) <= band ? '≤' : '>'} {band} px
                </div>
              )}
              {band != null && (
                <small>
                  {Math.abs(area - t) <= band ? 'Inside' : 'Outside'} review
                  band · {v ? 'Rechecked' : 'No second reading'}
                </small>
              )}
            </>
          )}
          {v && (
            <>
              <b>Verifier · same photograph</b>
              <div>
                ΔA = {v.area_25} − {v.area_21} = {signed(v.delta_px)} px
              </div>
              {t != null && (
                <small>
                  At {t} px · 21 votes → {area >= t ? 'NG' : 'HOLD'} · 25 votes
                  → {v.area_25 >= t ? 'NG' : 'HOLD'}
                </small>
              )}
            </>
          )}
        </>
      )}
      <b>Mask agreement</b>
      <div>IoU = |M ∩ G| / |M ∪ G|</div>
      {a && (
        <div>
          = {a.intersection} / {a.union} = {a.iou.toFixed(3)}
        </div>
      )}
      <small>Predicted mask M and human annotation G. Evaluation only.</small>
    </div>
  )
}
function SourceDecision({ job, select }) {
  const team = job.sorting
  const session = job.sessions?.findLast(
    (s) => s.role === 'Coordinator' && s.turn === team?.turn,
  )
  if (!session) return null
  const lookup = job.events?.findLast(
    (e) => e.session === session.id && e.tool === 'query_cycles',
  )?.result
  const match = team.selection
  const order = team.work
  if (!match && !lookup?.totals) return null
  return (
    <div className="traceRow sourceDecision">
      <div>
        <b>{match ? 'Source selection' : 'Production records'}</b>
        <div className="gap" />
        <button onClick={() => select(session.id)} title="View source calls">
          <Participant role="Coordinator" />
          <ChevronRight />
        </button>
      </div>
      {match && (
        <>
          <div>
            {match.count} ×{' '}
            {match.sample === 'any' ? 'unspecified condition' : match.sample}
            <ArrowRight />
            {order
              ? order.medium + ' · ' + displayText(order.source)
              : match.eligible.length
                ? 'Selecting input'
                : 'No matching ' +
                  (match.medium === 'photo' ? 'photo' : 'input')}
          </div>
          {order?.rationale && <p>{displayText(order.rationale)}</p>}
          {!match.eligible.length && <p>{match.note}</p>}
        </>
      )}
      {lookup?.totals && (
        <div>
          Recorded labels · {lookup.totals.OK} OK · {lookup.totals.NG} NG
        </div>
      )}
    </div>
  )
}

function Delegations({ job, select }) {
  const team = job.sorting
  const all = team?.delegations || []
  const current = all.filter((d) => d.turn === team.turn)
  const records = [...(job.rows || []), team?.current].filter(Boolean)
  const activeShots = new Set(current.map((d) => d.shot))
  // Keep one earlier observation of a repeated specimen alongside this request.
  const prior = new Set()
  for (const r of records) {
    if (!r.specimen || !activeShots.has(r.shot)) continue
    const previous = records.findLast(
      (old) =>
        old.specimen === r.specimen &&
        old.shot < r.shot &&
        !activeShots.has(old.shot),
    )
    if (previous) prior.add(previous.shot)
  }
  const groups = new Map()
  for (const d of all) {
    if (d.turn !== team.turn && !prior.has(d.shot)) continue
    const k = d.shot == null ? 'Order' : 'Shot ' + fmt(d.shot)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(d)
  }
  return (
    <div className="routes">
      <h3>Qwen Code · Delegations</h3>
      <p>
        Gemma 4 chooses a specialist through the native <code>agent</code> tool.
        Each child has a separate context.
      </p>
      <SourceDecision job={job} select={select} />
      {current.length === 0 && (
        <small>
          {team
            ? 'No delegation in this request.'
            : 'Send an order to see the live calls.'}
        </small>
      )}
      {[...groups].map(([k, steps]) => {
        const r = records.find((row) => row.shot === steps[0].shot)
        return (
          <div key={k} className="traceRow">
            <div>
              <b>
                {k} {r?.specimen && ' · ' + partLabel(r.specimen)}
                {prior.has(r?.shot) && ' · Previous'}
              </b>
              <div className="gap" />
              <span className={'g' + r?.bin}>{r?.bin}</span>
            </div>
            <div className="traceSteps">
              {steps.map((d, i) => (
                <React.Fragment key={d.call_id}>
                  {i > 0 && <ArrowRight />}
                  <button
                    onClick={() => select(d.session)}
                    title={displayText(d.description)}
                  >
                    <Participant role={d.role} />
                  </button>
                </React.Fragment>
              ))}
            </div>
            {r?.margin_px != null && (
              <small>
                m = {r.metrics.marked_pixels} − {r.threshold_px} ={' '}
                {signed(r.margin_px)} px
                {r.review_band_px != null && (
                  <>
                    <br />
                    |m| {r.within_band ? '≤' : '>'} {r.review_band_px} px
                    {r.verification &&
                      ' · ΔA = ' + signed(r.verification.delta_px) + ' px'}
                  </>
                )}
              </small>
            )}
          </div>
        )
      })}
      {team?.current?.metrics || job.rows?.length > 0 ? (
        <details className="wireSlot">
          <summary>Measurement equations</summary>
          <Equations row={team?.current || job.rows.at(-1)} />
        </details>
      ) : null}
    </div>
  )
}
function Session({ session, events }) {
  const calls = (events || []).filter((e) => e.session === session.id)
  return (
    <div className="sessionBody">
      <div className="wireHead">
        {session.model} · Qwen Code{' '}
        {session.end
          ? ' · ' + (session.end - session.start).toFixed(1) + ' s'
          : ''}
      </div>
      {session.parent_tool_use_id && (
        <details>
          <summary>Parent agent call</summary>
          <pre>
            {JSON.stringify(
              events.find((e) => e.call_id === session.parent_tool_use_id),
              null,
              2,
            )}
          </pre>
        </details>
      )}
      <div className="wireKey">Allowed tools</div>
      <div className="allow">
        {session.tools.map((n) => (
          <code key={n}>{n}</code>
        ))}
      </div>
      <details>
        <summary>Instructions received</summary>
        <pre>{session.system + '\n\n' + session.instruction}</pre>
      </details>
      {session.evidence && (
        <details>
          <summary>Evidence received</summary>
          <pre>{JSON.stringify(session.evidence, null, 2)}</pre>
        </details>
      )}
      {calls.map((e, i) => (
        <details key={i}>
          <summary>
            <code>{e.tool}</code>
          </summary>
          <pre>
            {JSON.stringify(
              {
                arguments: e.args,
                result: e.result,
                id: e.call_id,
                parent_tool_use_id: e.parent_tool_use_id,
                session: e.qwen_session,
              },
              null,
              2,
            )}
          </pre>
        </details>
      ))}
    </div>
  )
}
function Harness({ job, focus, release, access, select }) {
  const sessions = (job.sessions || []).filter((s) => !focus || s.id === focus)
  const latest = sessions.at(-1)
  return (
    <div className="wiring">
      {focus && (
        <button className="returnAll" onClick={release}>
          ← All sessions
        </button>
      )}
      {!focus && (
        <>
          <Delegations job={job} select={select} />
          <details className="wireSlot">
            <summary>Role permissions</summary>
            {roles
              .concat([['Process', 'Advises on a recorded shot when asked']])
              .map(([role, description]) => (
                <div className="grant" key={role}>
                  <Participant role={role} />
                  <span>{description}</span>
                  <div className="allow">
                    {(job.sorting?.access || access)?.[role]?.map((t) => (
                      <code key={t}>{t}</code>
                    ))}
                  </div>
                </div>
              ))}
          </details>
        </>
      )}
      <h3>Native calls</h3>
      {!latest && (
        <p>Send a sorting instruction to inspect live MCP requests.</p>
      )}
      {[...sessions].reverse().map((s) => (
        <details
          className="wireSlot"
          key={s.id}
          open={focus ? true : undefined}
        >
          <summary>
            <Participant role={s.role} />
            <span>{s.part ? 'Shot ' + fmt(s.part) : 'Shift'}</span>
            <small>{s.status}</small>
          </summary>
          <Session session={s} events={job.events} />
        </details>
      ))}
      {job.events?.length > 0 && !focus && (
        <details className="wireSlot">
          <summary>Cell I/O and receipt checks</summary>
          <pre>
            {JSON.stringify(
              job.events.filter((e) => e.via === 'Python'),
              null,
              2,
            )}
          </pre>
        </details>
      )}
    </div>
  )
}
function Messages({
  job,
  paused,
  text,
  setText,
  send,
  pending,
  online,
  openSession,
  error,
  canRun,
}) {
  const log = useRef(),
    field = useRef(),
    bottom = useRef(true)
  const entries = job.sorting?.chat || []
  const active = job.running
  useLayoutEffect(() => {
    if (log.current && bottom.current)
      log.current.scrollTop = log.current.scrollHeight
  }, [entries.length, active, job.role, error])
  function submit() {
    if (!text.trim() || pending || !canRun) return
    bottom.current = true
    send(text.trim())
  }
  const put = (v) => {
    setText(v)
    field.current?.focus()
  }
  return (
    <>
      <div
        className="conversation"
        aria-live="polite"
        ref={log}
        onScroll={(e) => {
          let z = e.currentTarget
          bottom.current = z.scrollHeight - z.clientHeight - z.scrollTop < 55
        }}
      >
        {!entries.length ? (
          <div className="introSort">
            <h2>Sorting instructions</h2>
            <p>
              Open Dataset to inspect the recorded photos and masks. Choose a
              task below or write your own.
            </p>
            <div className="starters">
              {prompts.map(([k, v]) => (
                <button key={k} onClick={() => put(v)}>
                  {k}
                  <MoveUpRight />
                </button>
              ))}
            </div>
            <div className="roleList">
              {roles.map(([r, d]) => (
                <div key={r}>
                  <Participant role={r} />
                  <span>{d}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          entries.map((m, i) =>
            m.role === 'Harness' ? (
              <div key={i} className="harnessLine">
                {displayText(m.text)}
              </div>
            ) : (
              <div
                key={i}
                className={
                  m.role === 'Operator'
                    ? 'conversationEntry outgoing'
                    : 'conversationEntry'
                }
              >
                <div className="byline">
                  <Participant role={m.role} />
                  {m.to && (
                    <>
                      <ArrowRight />
                      <span>{m.to}</span>
                    </>
                  )}
                  <i />
                  {m.shot != null && (
                    <span className="partRef">#{fmt(m.shot)}</span>
                  )}
                  {m.session && (
                    <button
                      aria-label={'Inspect session ' + m.session}
                      title="View native calls"
                      onClick={() => openSession(m.session)}
                    >
                      <ChevronRight />
                    </button>
                  )}
                </div>
                <div className="msg">{displayText(m.text)}</div>
              </div>
            ),
          )
        )}
        {active && (
          <div className="actorNow">
            {paused ? (
              <>
                <Pause size={14} />
                <strong>Paused</strong>
                {job.role} · {displayText(job.message)}
              </>
            ) : (
              <>
                <span className="workingDot" />
                <strong>{job.role}</strong> {displayText(job.message)}…
              </>
            )}
          </div>
        )}
        {error && <div className="chatError">{error}</div>}
        {!canRun && !active && online && (
          <div className="chatError">
            No local Gemma 4 connection. Connect a model from the notebook.
          </div>
        )}
      </div>
      <div className="compose">
        {entries.length > 0 && (
          <div className="shortcuts">
            {active ? (
              <button
                onClick={() =>
                  put(
                    'For the remaining parts, send any flash to HOLD. Keep the other rules.',
                  )
                }
              >
                Hold flash
              </button>
            ) : (
              <>
                <button onClick={() => put(goodOrder)}>Good part</button>
                <button
                  onClick={() =>
                    put(
                      'Sort five mixed parts using the current routing policy.',
                    )
                  }
                >
                  Sort five
                </button>
                <button
                  onClick={() =>
                    put(
                      'Explain the last routing decision using the measured values.',
                    )
                  }
                >
                  Explain
                </button>
                <button
                  onClick={() =>
                    put(
                      'Recommend a process check for the latest defective shot. Do not run another part.',
                    )
                  }
                >
                  Process advice
                </button>
              </>
            )}
          </div>
        )}
        <div className="entryField">
          <textarea
            rows="3"
            aria-label="Message coordinator"
            ref={field}
            value={text}
            placeholder={
              active
                ? paused
                  ? 'Resume or update the remaining lot…'
                  : 'Update the remaining lot…'
                : 'Give the coordinator a task…'
            }
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div>
            <small>
              {active
                ? paused
                  ? 'Resume to continue'
                  : job.sorting?.queue
                    ? 'Update queued'
                    : 'Applies after this part'
                : 'Enter to send'}
            </small>
            <button
              aria-label="Send instruction"
              title="Send instruction"
              className="sendInstruction"
              disabled={pending || !text.trim() || !canRun}
              onClick={submit}
            >
              <ArrowUp />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
function Locator({ sink, s, job }) {
  const line = useRef()
  const k =
    job.running && job.role === 'Robot' && s.destination
      ? 2
      : ['Process', 'Coordinator'].includes(job.role)
        ? 0
        : 1
  const label = k === 2 ? s.destination + ' · ' + fmt(s.nest) : job.role
  useLayoutEffect(() => {
    const paint = (points) => {
      const el = line.current,
        p = points?.[k]
      if (!el) return
      el.hidden =
        !p || !p[2] || p[0] < 0.14 || p[0] > 0.86 || p[1] < 0.12 || p[1] > 0.87
      if (!el.hidden) {
        el.style.left = 100 * p[0] + '%'
        el.style.top = 100 * p[1] + '%'
      }
    }
    sink.current.paint = paint
    paint(sink.current.points)
    return () => {
      sink.current.paint = null
    }
  })
  if (!job.running || job.role === 'Harness') return null
  return (
    <div ref={line} className={'pointerRole pin' + k}>
      <span>{label}</span>
    </div>
  )
}
function Record({ job, choose, jigs }) {
  const rows = job.rows || [],
    current = job.sorting?.current
  const list =
    current && current.shot !== rows.at(-1)?.shot ? [...rows, current] : rows
  return (
    <div className="records">
      <div className="recordTitle">
        <b>Shot record</b>
        <div className="gap" />
        {grades.map((k) => (
          <span key={k} className={'stat g' + k}>
            {k} <b>{rows.filter((r) => r.bin === k).length}</b>
          </span>
        ))}
      </div>
      <div className="recordScroll">
        {!list.length ? (
          <div className="waiting">
            {job.running
              ? 'Awaiting inspection…'
              : 'No parts sorted this shift'}
          </div>
        ) : (
          [...list].reverse().map((r) => (
            <button className="shotRow" key={r.shot} onClick={() => choose(r)}>
              <code>{fmt(r.shot)}</code>
              <span>
                {r.specimen
                  ? partLabel(r.specimen) + ' · ' + finding(r)
                  : finding(r)}
              </span>
              <small>{measurement(r)}</small>
              <b className={'g' + r.bin}>{r.bin || '—'}</b>
              <span
                title={r.nest ? 'Deposited at nest ' + fmt(r.nest) : undefined}
              >
                {!r.nest
                  ? 'Pending'
                  : jigs && !jigs.shot_ids[r.bin].includes(r.shot)
                    ? 'Cleared'
                    : 'Nest ' + fmt(r.nest)}
              </span>
              <ChevronRight />
            </button>
          ))
        )}
      </div>
    </div>
  )
}
function RecordDetail({ row, job, close, openSession }) {
  return (
    <div
      className="sortModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section>
        <header>
          Shot {fmt(row.shot)} ·{' '}
          {row.specimen ? partLabel(row.specimen) : row.source}
          <div className="gap" />
          <Btn label="Close shot" click={close}>
            <X />
          </Btn>
        </header>
        <div className="recordDetails">
          {frameURL(row) && (
            <img src={frameURL(row)} alt="Inspection evidence" />
          )}
          <h3>
            {finding(row)} <ArrowRight /> {row.bin || 'Pending'}{' '}
            {row.nest ? ' · Nest ' + fmt(row.nest) : ''}
          </h3>
          <p>{measurement(row)}</p>
          <Equations row={row} />
          <h4>Policy at inspection</h4>
          <p>{displayText(row.policy || job.sorting.policy_text)}</p>
          {job.sorting.chat
            .filter((m) => m.shot === row.shot)
            .map((m, i) => (
              <button
                key={i}
                onClick={() => {
                  close()
                  openSession(m.session)
                }}
              >
                <Participant role={m.role} />
                <span>{displayText(m.text)}</span>
                <ChevronRight />
              </button>
            ))}
        </div>
      </section>
    </div>
  )
}
export function Sorting({
  s,
  canvas,
  eye,
  api,
  hud,
  job,
  online,
  canModel,
  access,
  send,
  still,
  workspace,
  split,
  fail,
  error,
}) {
  const [section, setSection] = useState('Agent chat'),
    [text, setText] = useState(''),
    [pending, setPending] = useState(false),
    [focus, setFocus] = useState(null),
    [big, zoom] = useState(''),
    [selected, choose] = useState(null),
    [partId, setPartId] = useState(specimens[0]),
    [live, setLive] = useState(false),
    [wrist, toggleWrist] = useState(false)
  const team = job.sorting,
    active = job.running,
    paused = active && (s.paused || team?.paused)
  useEffect(() => {
    if (s.previewFrame) setPartId(s.previewFrame)
    else if (s.specimen) setPartId(s.specimen)
  }, [s.specimen, s.previewFrame])
  const preview = (id) => {
    setPartId(id)
    if (!active && !pending) api.current?.previewSpecimen(id)
  }
  const control = async (data) => {
    setPending(true)
    fail('')
    try {
      await send({ ...data, owner: api.current?.owner })
      if (data.chat) setText('')
      if (data.reset) {
        setSection('Agent chat')
        setFocus(null)
        choose(null)
      }
    } catch (e) {
      fail(e.message)
    } finally {
      setPending(false)
    }
  }
  const openSession = (id) => {
    setFocus(id)
    setSection('Harness')
  }
  useEffect(() => {
    const shortcut = (e) => {
      if (e.key === 'Escape') {
        zoom('')
        choose(null)
      }
    }
    addEventListener('keydown', shortcut)
    return () => removeEventListener('keydown', shortcut)
  }, [])
  const badge =
    team?.lot_size && active
      ? Math.min(team.lot_size, team.cursor + (active ? 1 : 0)) +
        ' / ' +
        team.lot_size +
        (team.lot_size === 1 ? ' part' : ' parts')
      : ''
  return (
    <div className={'sortDesk ' + (split ? 'withBook' : '')}>
      <nav className="sortTop">
        <div className="wordmark">
          <Box />
          MoldCell
        </div>
        <span className="separator" />
        <span>Sorting cell</span>
        <div className="gap" />
        <span className="runner">
          Gemma 4 <span>·</span> Qwen Code
        </span>
        <span className="connection">
          <i className={online ? 'up' : ''} />
          {online ? 'MCP connected' : 'Connecting…'}
        </span>
        {workspace && (
          <button
            className="bookLink"
            onClick={() => parent.postMessage('sort-notebook', '*')}
          >
            <NotebookText />
            JupyterLab
          </button>
        )}
        <Btn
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
        </Btn>
      </nav>
      <main className="sortGrid">
        <div className={'scene floorView ' + (big === 'cell' ? 'maxed' : '')}>
          <canvas
            className="webgl"
            ref={canvas}
            aria-label="Injection press and UR5e workcell"
          />
          {s.view === 'Cell layout' ? (
            <HeadsUp enabled={true} sink={hud} s={s} job={job} ml={true} />
          ) : (
            <Locator sink={hud} s={s} job={job} />
          )}
          <div className="views">
            <label className="select">
              <div>
                <select
                  aria-label="View"
                  value={s.view}
                  onChange={(e) => api.current?.view(e.target.value)}
                >
                  {views.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <ChevronDown />
              </div>
            </label>
            <div className="gap" />
            <div
              className="cellTransport"
              role="group"
              aria-label="Run controls"
            >
              <button
                aria-label={active ? 'Resume' : 'Play'}
                title={active ? 'Resume' : 'Run the instruction in Agent chat'}
                disabled={
                  pending ||
                  !online ||
                  (active ? !paused : !canModel || !text.trim())
                }
                onClick={() =>
                  control(
                    active
                      ? { resume: true }
                      : { chat: text.trim(), mode: 'local' },
                  )
                }
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 2.7a.65.65 0 0 1 1-.56l8.3 5.3a.67.67 0 0 1 0 1.12L5 13.86a.65.65 0 0 1-1-.56Z" />
                </svg>
              </button>
              <button
                aria-label="Pause"
                title="Pause"
                aria-pressed={!!paused}
                disabled={!active || !!paused || pending || !online}
                onClick={() => control({ pause: true })}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="3" y="2.5" width="3.5" height="11" rx=".5" />
                  <rect x="9.5" y="2.5" width="3.5" height="11" rx=".5" />
                </svg>
              </button>
              <button
                aria-label="End lot"
                title={
                  paused ? 'Finish this part and stop' : 'Stop after this part'
                }
                disabled={!active || team?.stopping || pending || !online}
                onClick={() => control({ stop: true })}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="2.5" y="2.5" width="11" height="11" rx=".65" />
                </svg>
              </button>
            </div>
            <Btn label="Fit view" click={() => api.current?.view(s.view)}>
              <Scan />
            </Btn>
            <Btn label="Expand workcell" click={() => zoom(big ? '' : 'cell')}>
              {big ? <Minimize /> : <Maximize />}
            </Btn>
          </div>
          <div
            className={'lineStatus' + (paused ? ' cellPaused' : '')}
            role="status"
          >
            <i className={active && !paused ? 'workingDot' : ''} />
            {paused ? (
              'Paused'
            ) : active ? (
              team?.stopping ? (
                'Stopping after this part'
              ) : (
                displayText(job.message)
              )
            ) : s.jigs && team && !job.error ? (
              <>
                Jigs
                {grades.map((g) => (
                  <span className={'jigLoad g' + g} key={g}>
                    {g} {s.jigs.occupied[g]}/{s.jigs.capacity[g]}
                  </span>
                ))}
              </>
            ) : (
              job.result || 'Ready'
            )}
            {badge && <span>{badge}</span>}
          </div>
        </div>
        <div className="sortBench">
          <div className={'benchEye ' + (big === 'camera' ? 'maxed' : '')}>
            <div className="recordTitle">
              <Camera />
              <b>
                {s.previewFrame
                  ? 'Wrist · ' + partLabel(s.previewFrame)
                  : s.specimen && !live
                    ? partLabel(s.specimen)
                    : 'Wrist camera'}
              </b>
              <div className="gap" />
              {!s.previewFrame && (still || s.specimen) && (
                <button className="switchFeed" onClick={() => setLive(!live)}>
                  {live ? 'Capture' : 'Live'}
                </button>
              )}
              <Btn
                label="Enlarge camera"
                click={() => zoom(big ? '' : 'camera')}
              >
                {big ? <Minimize /> : <Maximize />}
              </Btn>
            </div>
            <div className="benchFeed">
              <canvas
                ref={eye}
                width="640"
                height="360"
                aria-label="D455 frame"
              />
              {!s.previewFrame && !live && s.specimen ? (
                <>
                  <img
                    src={'./ssal/' + s.specimen + '.png'}
                    alt="Recorded part photo"
                  />
                  {s.comparison && (
                    <img
                      src={'data:image/png;base64,' + s.comparison.prediction}
                      alt="Model segmentation"
                    />
                  )}
                </>
              ) : !s.previewFrame &&
                !live &&
                still &&
                ['HELD', 'SORTED', 'CHECKED'].includes(s.phase) ? (
                <img src={still} alt="Inspection capture" />
              ) : null}
              <span>
                {!s.previewFrame && s.specimen && !live
                  ? 'Recorded'
                  : 'D455 · simulated'}
              </span>
              {!s.previewFrame && s.specimen && !live && big === 'camera' && (
                <button className="showMethod" onClick={() => zoom('photo')}>
                  Compare masks
                </button>
              )}
            </div>
          </div>
          <Record job={job} choose={choose} jigs={s.jigs} />
        </div>
        <aside className="agentSide">
          <div className="chatTabs">
            {['Agent chat', 'Dataset', 'Harness'].map((n) => (
              <button
                key={n}
                aria-pressed={section === n}
                onClick={() => {
                  setFocus(null)
                  if (n === 'Dataset' && !active && !pending) preview(partId)
                  setSection(n)
                }}
              >
                {n}
              </button>
            ))}
            <div className="gap" />
            <Btn
              label="Export shift JSON"
              click={() => save('sorting-shift.json', job)}
              disabled={!team}
            >
              <Download />
            </Btn>
            <Btn
              label="Reset shift"
              click={() => control({ reset: true })}
              disabled={!online || active || pending}
            >
              <RotateCcw />
            </Btn>
          </div>
          {section === 'Dataset' ? (
            <Dataset
              id={partId}
              select={preview}
              job={job}
              choose={choose}
              prepare={(instruction) => {
                setText(instruction)
                setSection('Agent chat')
              }}
            />
          ) : section === 'Harness' ? (
            <Harness
              key={focus || 'all'}
              select={openSession}
              job={job}
              access={access}
              focus={focus}
              release={() => setFocus(null)}
            />
          ) : (
            <Messages
              job={job}
              paused={paused}
              text={text}
              setText={setText}
              pending={pending}
              send={(chat) => control({ chat, mode: 'local' })}
              canRun={canModel && online}
              online={online}
              openSession={openSession}
              error={error || job.error}
            />
          )}
        </aside>
      </main>
      {selected && (
        <RecordDetail
          row={
            job.rows?.find((r) => r.shot === selected.shot) ||
            (team?.current?.shot === selected.shot ? team.current : selected)
          }
          job={job}
          close={() => choose(null)}
          openSession={openSession}
        />
      )}
      {big === 'photo' && s.specimen && (
        <aside className="recorded methodModal">
          <Photo
            s={s}
            big={big}
            zoom={zoom}
            wrist={wrist}
            toggleWrist={toggleWrist}
          />
        </aside>
      )}
    </div>
  )
}
