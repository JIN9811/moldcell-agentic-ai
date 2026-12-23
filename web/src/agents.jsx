import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Play,
  Download,
  Radio,
  RotateCcw,
  BookOpen,
  X,
  Check,
  Minus,
  Circle,
  Link2Off,
  Link2,
} from 'lucide-react'
import { save } from './review.jsx'
import archiveURL from '../../notebooks/studies/study.json?url'
import './agents.css'

const policies = {
  linked: 'MAS · linked',
  masked: 'MAS · message withheld',
  fixed: 'Fixed order',
  informed: 'Goal-aware rules',
}
const objectives = { edge: 'Remove flash', fill: 'Restore corner fill' }
const people = {
  Inspection: 'Inspection',
  Routing: 'Routing',
  Priority: 'Priority',
  Process: 'Process',
}
const names = {
  SHORT: 'Short shot',
  FLASH: 'Flash',
  SINK: 'Sink mark',
  NO_PART: 'Missing part',
}
const titles = {
  temp: 'Melt temperature',
  speed: 'Injection speed',
  pressure: 'Injection pressure',
  pack: 'Holding pressure',
  stop: 'Abstain',
}
const model = (k) => ['linked', 'masked'].includes(k)
const target = (g) => (g === 'edge' ? 'FLASH' : 'SHORT')
const pct = (v) => Math.round(v * 100) + '%'
const desc = (r) =>
  r ? r.findings.map((f) => names[f]).join(' + ') || 'Pass' : 'Pending'
const matched = (r, g) =>
  r && !r.findings.includes('NO_PART') && !r.findings.includes(target(g))
const asShot = (i) => 'Shot ' + String(i).padStart(2, '0')
const shortAction = (r) =>
  ({
    temp: 'Temperature ↑',
    speed: 'Speed ↓',
    pressure: 'Pressure',
    pack: 'Holding ↑',
  })[r?.variable] || 'No change'
const groups = (t, role, part) =>
  t.sessions?.filter((a) => a.role === role && a.part === part) || []
const calls = (t, session) =>
  (t.events || []).filter((e) => e.session === session.id)
const measure = (r, g) =>
  !r ? '—' : pct(g === 'edge' ? r.metrics.outside : r.metrics.corner)
const rowFor = (run, index) => run.rows?.[index]
function Native({ event }) {
  return (
    <details className="native">
      <summary>
        <ChevronRight />
        <code>{event.tool}</code>
        <span className="gap" />
        <small>{event.via}</small>
      </summary>
      <pre>
        {JSON.stringify(
          { id: event.call_id, arguments: event.args, response: event.result },
          null,
          2,
        )}
      </pre>
    </details>
  )
}
function Proof({ t, s }) {
  return (
    <div className="proof">
      <div className="sessionline">
        Session {String(s.id).padStart(2, '0')} · {s.model} · {s.status}
        {s.end ? ' · ' + (s.end - s.start).toFixed(2) + ' s' : ''}
      </div>
      <small>Task sent to model</small>
      <p>{s.instruction}</p>
      <small>Allowed MCP tools</small>
      <code className="allow">{s.tools.join('  ·  ')}</code>
      {calls(t, s).map((e, i) => (
        <Native key={i} event={e} />
      ))}
    </div>
  )
}
function RecordStep({
  title,
  source,
  body,
  tag,
  active,
  done,
  children,
  initial = false,
}) {
  const [open, show] = useState(initial)
  return (
    <section
      className={
        'step ' + (active ? 'inprogress' : done ? 'finished' : 'waiting')
      }
    >
      <button
        className="stepLabel"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <span className="checkpoint">
          {done ? <Check /> : active ? <Radio /> : <Circle />}
        </span>
        <span className="stepName">{title}</span>
        <span className="stepOwner">{source}</span>
        <span className="gap" />
        {tag && <span className="steptag">{tag}</span>}
        <ChevronRight className="unfold" />
      </button>
      <div className="stepBody">{body}</div>
      {open && <div className="raw">{children}</div>}
    </section>
  )
}
function Trace({ run: t, inspect }) {
  const a = rowFor(t, 0),
    b = rowFor(t, 1),
    ml = model(t.study),
    msg = t.dispatch,
    events = t.events || []
  const proposal = events.find((e) => e.tool === 'propose_trial'),
    capture = events.find((e) => e.tool === 'measure_surface')?.result
  const obs = a || capture
  const setting = events.find((e) => e.tool === 'compare_settings')
  const sessions = t.sessions || []
  const act = (role, part = 1) => groups(t, role, part)[0]
  const owner = (r) =>
    ml ? r + ' agent' : r === 'Priority' ? 'Rule policy' : r + ' rule'
  const sent = msg?.delivered
  const initialBin = events.find((e) => e.tool === 'place_product')?.args.bin
  const ready = Boolean(obs)
  const running = (r) => t.running && t.role === r
  function details(role, tools, extra) {
    const ses = act(role)
    return (
      <>
        {extra}
        {ses ? (
          <Proof t={t} s={ses} />
        ) : ml ? (
          <small>Waiting for the {role.toLowerCase()} session.</small>
        ) : (
          events
            .filter((e) => tools.includes(e.tool))
            .slice(0, tools.length)
            .map((e, i) => <Native key={i} event={e} />)
        )}
      </>
    )
  }
  return (
    <div className="trace" key={t.id}>
      <header>
        {ml ? 'Multi-agent system (MAS)' : 'Rule-based automation'}
        <div className="gap" />
        <small>{ml ? 'Gemma 4 · Qwen Code' : 'Python · deterministic'}</small>
      </header>
      <div className="explainer">
        {ml
          ? 'An agent is a model session with a task and a set of tools. Python fixes the sequence. Two agents choose the defect and the process variable.'
          : 'Python reads the same measurements and runs the selected policy. No model sessions or agent messages are used.'}
      </div>
      <div className="steps">
        <RecordStep
          title={owner('Inspection')}
          source={ml ? 'MCP' : 'Vision'}
          active={!ready && running('Inspection')}
          done={ready}
          tag={ready ? 'D455' : null}
          body={
            obs ? (
              <>
                Pixel rules detected <b>{desc(obs)}</b>. Corner fill{' '}
                {pct(obs.metrics.corner)}, overflow {pct(obs.metrics.outside)}.
              </>
            ) : (
              'Request a new part and measure the wrist image.'
            )
          }
        >
          {details(
            'Inspection',
            ['start_injection', 'measure_surface'],
            <p>
              The vision tool calculates the findings. The inspection role calls
              the tool and returns its measurements.
            </p>,
          )}
        </RecordStep>
        <RecordStep
          title={owner('Routing')}
          source={ml ? 'Constrained' : 'Python'}
          active={!a && running('Routing')}
          done={!!a}
          tag={initialBin}
          body={
            initialBin ? (
              <>
                Two findings require <b>{initialBin}</b>.{' '}
                {a
                  ? 'Python confirmed the bin count.'
                  : 'Checking the bin count.'}
              </>
            ) : (
              'Route the part using the supplied bin policy.'
            )
          }
        >
          {details(
            'Routing',
            ['pick_product', 'place_product'],
            <p>
              The routing policy fixes the destination for each finding count.
              The robot executes the selected bin command.
            </p>,
          )}
        </RecordStep>
        <RecordStep
          title={owner('Priority')}
          source={ml ? 'Select defect' : 'Order'}
          active={running('Priority')}
          done={ml ? !!msg : !!a}
          tag={msg?.selected}
          body={
            ml ? (
              msg ? (
                <>{msg.reason}</>
              ) : (
                'Read the production objective and select an observed defect.'
              )
            ) : t.study === 'fixed' ? (
              'The policy always checks short shot before flash. It ignores the production objective.'
            ) : (
              'An explicit lookup maps the objective to SHORT or FLASH.'
            )
          }
        >
          {ml ? (
            details(
              'Priority',
              [],
              <p>
                Only this agent sees the production objective. It cannot change
                the recipe.
              </p>,
            )
          ) : (
            <pre>
              {t.study === 'fixed'
                ? 'flags = observed_findings\n# First eligible variable in rule order'
                : 'target = {"fill":"SHORT", "edge":"FLASH"}[goal]\nflags = [target] if target in observed_findings else observed_findings'}
            </pre>
          )}
        </RecordStep>
        {ml && (
          <div className={'wire ' + (t.study === 'masked' ? 'cut' : '')}>
            {t.study === 'masked' ? <Link2Off /> : <Link2 />}
            <span>Priority</span>
            <ArrowRight />
            <span>Process</span>
            <code>
              {msg ? (sent ? '“' + sent + '”' : 'null · withheld') : 'Pending'}
            </code>
            {inspect && (
              <button className="auditBtn" onClick={inspect}>
                Compare inputs
                <ChevronRight />
              </button>
            )}
          </div>
        )}
        <RecordStep
          title={owner('Process')}
          source={ml ? 'Select variable' : 'Python'}
          active={running('Process')}
          done={!!(a?.proposed || proposal)}
          tag={proposal?.args.variable || a?.variable}
          body={
            <>
              {a?.eligible && (
                <div className="candidate">
                  Options &nbsp;
                  {a.eligible.map((k) => (
                    <span key={k} className={a.variable === k ? 'picked' : ''}>
                      {titles[k]}
                    </span>
                  ))}
                </div>
              )}
              {a?.reason ||
                proposal?.args.reason ||
                (ml
                  ? 'Read the settings and defect rules. Propose one variable.'
                  : 'Choose the first eligible variable.')}
            </>
          }
        >
          {details(
            'Process',
            ['get_process_params', 'get_defect_rules'],
            <p>
              {ml
                ? 'The process agent has no write tool. Its input contains measurements and the priority field.'
                : 'The rule policy uses fixed variable precedence.'}
            </p>,
          )}
        </RecordStep>
        <RecordStep
          title="Controller"
          source="Python"
          active={!setting && running('Controller')}
          done={!!setting}
          body={
            setting ? (
              <>
                <b>{a?.change}</b>. One setting changed.
              </>
            ) : (
              'Validate the proposal and restore one eligible setting to nominal.'
            )
          }
        >
          <p>
            Python checks that the variable fits both the finding and an
            out-of-range setting. It supplies the numeric target.
          </p>
          {events
            .filter(
              (e) =>
                e.tool === 'compare_settings' ||
                (e.tool === 'set_process_params' &&
                  Object.keys(e.args).length === 1),
            )
            .map((e, i) => (
              <Native key={i} event={e} />
            ))}
        </RecordStep>
        <RecordStep
          title="Verification"
          source="Python"
          active={!!setting && !b && t.running}
          done={!!b}
          tag={b?.bin}
          body={
            b ? (
              <>
                New part · <b>{desc(b)}</b>.{' '}
                {b.bin === 'OK'
                  ? 'Pass confirmed.'
                  : 'The part still fails inspection.'}
              </>
            ) : (
              'Measure a new shot and verify the deposit.'
            )
          }
        >
          {sessions
            .filter((s) => s.part === 2)
            .map((s) => (
              <Proof key={s.id} t={t} s={s} />
            ))}
          {events
            .filter(
              (e) =>
                e.tool === 'get_cell_state' &&
                e.result?.phase === 'SORTED' &&
                b &&
                e.result?.shots === b.shot,
            )
            .map((e, i) => (
              <Native key={i} event={e} />
            ))}
        </RecordStep>
      </div>
      <div className="traceEnd">
        <span>
          {sessions.length} model{' '}
          {sessions.length === 1 ? 'session' : 'sessions'}
        </span>
        <span>
          {events.filter((e) => e.via === 'Qwen Code').length} native model
          calls
        </span>
        <span className="gap" />
        <span>{t.running ? 'Live' : (t.elapsed || 0).toFixed(1) + ' s'}</span>
      </div>
    </div>
  )
}
function ImagePair({ run }) {
  const a = run.rows[0],
    b = run.rows[1],
    g = run.goal
  return (
    <div className="images">
      {[a, b].map((r, i) => (
        <section key={i}>
          <header>
            {i ? 'After one change' : 'Initial observation'}
            <span className="gap" />
            <small>{r ? asShot(r.shot) : 'Waiting'}</small>
          </header>
          <div className="scan">
            {r ? (
              <>
                <img
                  alt={(i ? 'After' : 'Before') + ' inspection'}
                  src={'data:image/jpeg;base64,' + r.frame}
                />
                <svg viewBox="0 0 640 360" preserveAspectRatio="xMidYMid meet">
                  {[
                    [219, 110, 50, 50, 'SHORT'],
                    [434, 152, 14, 130, 'FLASH'],
                  ].map(([x, y, w, h, f]) => (
                    <rect
                      key={f}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      fill="none"
                      stroke={r.findings.includes(f) ? '#ffad64' : '#76e1bd'}
                      strokeWidth={f === target(g) ? 3 : 1.5}
                      strokeDasharray={f === target(g) ? '' : '5 4'}
                    />
                  ))}
                </svg>
              </>
            ) : (
              <span>Awaiting inspection</span>
            )}
          </div>
          <div className="outcome">
            <b>{desc(r)}</b>
            <span className={'bin ' + r?.bin}>{r?.bin}</span>
          </div>
          <div className="measures">
            {['fill', 'edge'].map((o) => (
              <div key={o} className={o === g ? 'tracked' : ''}>
                <span>{o === 'fill' ? 'Corner fill' : 'Overflow'}</span>
                <span className="num">{measure(r, o)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
function Findings({ t }) {
  const [a, b] = t.rows
  if (t.error) return <div className="finding failure">{t.error}</div>
  if (t.running)
    return (
      <div className="finding" role="status">
        <b>{t.role}</b>
        <span>{t.message}</span>
      </div>
    )
  if (!b) return <div className="finding">No verified follow-up part.</div>
  return (
    <div className="finding">
      <div>
        <b>{a.change}</b>
        <span className="gap" />
        <strong className={matched(b, t.goal) ? 'met' : 'miss'}>
          {matched(b, t.goal) ? 'Target cleared' : 'Target remains'}
        </strong>
      </div>
      <div>
        {t.goal === 'edge' ? 'Overflow' : 'Corner fill'} {measure(a, t.goal)} →{' '}
        {measure(b, t.goal)} &nbsp;·&nbsp; Limit{' '}
        {t.goal === 'edge' ? '≤ 30%' : '≥ 45%'}.{' '}
        {b.bin === 'OK'
          ? 'The part passes.'
          : desc(b) + ' remains. The part is rejected.'}
      </div>
    </div>
  )
}
function MessageAudit({ archive, goal, close }) {
  const lookup = (k, g) => archive.find((t) => t.study === k && t.goal === g)
  const prompt = (t) => groups(t, 'Process', 1)[0].instruction
  const without = (t) =>
    prompt(t).replace(/^Priority message: (null|"[A-Z]+")\./, '')
  const runs = ['linked', 'masked'].flatMap((k) =>
    ['edge', 'fill'].map((g) => lookup(k, g)),
  )
  const same = runs.every((r) => without(r) === without(runs[0]))
  const equal = prompt(runs[2]) === prompt(runs[3])
  return (
    <div
      className="shade"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="method audit">
        <header>
          Process agent input · Saved trials <span className="gap" />
          <button className="icon" aria-label="Close audit" onClick={close}>
            <X />
          </button>
        </header>
        <h3>What changes when the message is removed?</h3>
        <p>
          Only the priority agent receives the production objective. The process
          agent sees a defect code, measurements and the available tools.
          Compare the text received by the process agent across the four
          recorded sessions.
        </p>
        <div className="auditTable">
          <table>
            <thead>
              <tr>
                <th>Objective</th>
                <th>Priority chose</th>
                <th>Process received</th>
                <th>Proposed action</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((t, i) => (
                <tr key={t.id} className={i === 2 ? 'separator' : ''}>
                  <td>{objectives[t.goal]}</td>
                  <td className="num">{t.dispatch.selected}</td>
                  <td
                    className={
                      'num ' + (t.dispatch.delivered ? 'message' : 'miss')
                    }
                  >
                    {JSON.stringify(t.dispatch.delivered)}
                  </td>
                  <td>{shortAction(t.rows[0])}</td>
                  <td className={matched(t.rows[1], t.goal) ? 'met' : 'miss'}>
                    {matched(t.rows[1], t.goal) ? 'Cleared' : 'Remains'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h4>Actual task text · {objectives[goal]}</h4>
        {['linked', 'masked'].map((k) => (
          <div key={k} className="diffline">
            <span>{k === 'linked' ? 'Linked' : 'Withheld'}</span>
            <code>{prompt(lookup(k, goal)).split('. ')[0]}.</code>
          </div>
        ))}
        <details className="rest">
          <summary>
            {same
              ? 'All remaining task text is identical'
              : 'Review differences in task text'}
          </summary>
          {(same ? [runs[0]] : runs).map((t) => (
            <pre key={t.id}>{without(t).trim()}</pre>
          ))}
        </details>
        <p>
          <b>
            {equal
              ? 'The two withheld tasks are byte-for-byte identical.'
              : 'The two withheld tasks differ.'}
          </b>{' '}
          With the objective absent from the downstream input, a correct choice
          on one part can be a coincidence. Switching objectives tests whether
          the decision follows the message.
        </p>
        <p>
          Each condition was run once. The goal-aware rule also cleared both
          targets. These records test information flow and do not establish a
          performance advantage for MAS.
        </p>
      </div>
    </div>
  )
}

function Guide({ close }) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="method">
        <header>
          Experimental design
          <div className="gap" />
          <button className="icon" onClick={close} aria-label="Close method">
            <X />
          </button>
        </header>
        <h3>Does the process agent need the priority message?</h3>
        <p>
          Hold the initial recipe and image rules fixed. D05 produces an
          incomplete corner and material beyond the opposite edge. Only one
          adjustment is allowed. Select a production objective, then compare the
          four controllers.
        </p>
        <table>
          <tbody>
            <tr>
              <td>MAS · linked</td>
              <td>
                Only the priority agent reads the objective. It sends one defect
                code to the process agent, which selects the variable.
              </td>
            </tr>
            <tr>
              <td>MAS · message withheld</td>
              <td>
                The same agent still chooses a defect. Python replaces the code
                with null. The process agent sees the same findings, settings
                and rules.
              </td>
            </tr>
            <tr>
              <td>Fixed order</td>
              <td>
                Python picks the first eligible setting. Short shot precedes
                flash.
              </td>
            </tr>
            <tr>
              <td>Goal-aware rules</td>
              <td>
                Python maps each known objective to a defect and applies the
                first matching rule.
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          Change the objective. With the message withheld, compare the process
          prompts in both runs. An unchanged prompt cannot communicate a changed
          goal. A single correct guess is weak evidence of coordination.
        </p>
        <p>
          Score removal of the requested defect separately from product
          acceptance. One run per cell illustrates the mechanism in a simulator.
          The four roles use one shared model in separate contexts. Python
          schedules all stages and verifies changes. The two rule baselines use
          no model.
        </p>
      </div>
    </div>
  )
}
export function AgentLab({
  job,
  online,
  canModel,
  start,
  busy,
  sendError,
  active,
}) {
  const [archive, load] = useState(window.studyData || []),
    [error, problem] = useState(''),
    [choice, pick] = useState('linked'),
    [goal, setGoal] = useState('edge'),
    [method, help] = useState(false)
  const [current, setCurrent] = useState(true)
  useEffect(() => {
    if (!active) return
    if (!archive.length)
      fetch(archiveURL)
        .then((r) => r.json())
        .then(load)
        .catch(() => problem('Experiment records unavailable.'))
    function escape(e) {
      if (e.key === 'Escape') help(false)
    }
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [active])
  useEffect(() => {
    if (job.study) {
      pick(job.study)
      setGoal(job.goal)
      setCurrent(true)
    }
  }, [job.id])
  const running = !!(job.study && job.running),
    live = (current || running) && !!job.study
  const t = live
    ? job
    : archive.find((r) => r.goal === goal && r.study === choice)
  const locked = busy || !online || (model(choice) && !canModel)
  if (!active) return null
  if (!t)
    return (
      <div className="loadstudy">{error || 'Opening recorded experiment…'}</div>
    )
  const select = (k, g) => {
    pick(k)
    setGoal(g)
    setCurrent(false)
  }
  const note =
    model(choice) && !canModel
      ? 'Local Gemma required'
      : !online
        ? 'Offline replay'
        : ''
  const chosen = t.running ? t.study : choice

  return (
    <>
      <div className="labHead">
        <div className="studyName">
          <b>Decision experiment</b>
          <small>D05 · One adjustment</small>
        </div>
        <div className="seg" role="group" aria-label="Production objective">
          {Object.entries(objectives).map(([g, label]) => (
            <button
              key={g}
              disabled={running}
              aria-pressed={goal === g}
              onClick={() => select(choice, g)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="select">
          <div>
            <select
              aria-label="Experiment controller"
              disabled={running}
              value={chosen}
              onChange={(e) => select(e.target.value, goal)}
            >
              {Object.entries(policies).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronRight />
          </div>
        </label>
        <div className="gap" />
        <button
          className="methodbtn"
          aria-label="Method"
          onClick={() => help(true)}
        >
          <BookOpen />
          Method
        </button>
        <button
          className="primary"
          title={note || 'Run the selected condition in the web cell'}
          disabled={locked}
          onClick={() => {
            setCurrent(true)
            start(choice, goal)
          }}
        >
          <Play fill="currentColor" />
          {running ? 'Running' : note || 'Run live'}
        </button>
      </div>
      <div className="labTop">
        <header>
          <span className="record">
            {live
              ? t.running
                ? 'Live trial'
                : 'Last live trial'
              : 'Recorded trial'}
          </span>
          <span className="num">{t.id}</span>
          <div className="gap" />
          {job.study && !live && (
            <button
              className="last"
              onClick={() => {
                pick(job.study)
                setGoal(job.goal)
                setCurrent(true)
              }}
            >
              Last live trial
            </button>
          )}
          {live && !running && (
            <button className="last" onClick={() => setCurrent(false)}>
              Saved trial
            </button>
          )}
          <button
            className="icon"
            title="Download this trial"
            aria-label="Download this trial"
            onClick={() => save('D05-' + t.goal + '-' + t.study + '.json', t)}
          >
            <Download />
          </button>
        </header>
        {!running && <ImagePair run={t} />}
        {sendError ? (
          <div className="finding failure">{sendError}</div>
        ) : (
          <Findings t={t} />
        )}
      </div>
      <Trace
        run={t}
        inspect={archive.length && !running ? () => help('audit') : null}
      />
      <section className="comparisonGrid">
        <header>
          Matched trials <small>Saved · one trial per cell</small>
          <div className="gap" />
          <small className="legend">
            <Check /> Target cleared
          </small>
        </header>
        <table>
          <thead>
            <tr>
              <th>Controller</th>
              {Object.entries(objectives).map(([g, label]) => (
                <th key={g}>{label}</th>
              ))}
              <th>Cleared</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(policies).map(([k, name]) => {
              const cells = Object.keys(objectives).map((g) =>
                archive.find((r) => r.study === k && r.goal === g),
              )
              return (
                <tr key={k}>
                  <td>{name}</td>
                  {cells.map((r, i) =>
                    r ? (
                      <td key={i}>
                        <button
                          className={
                            choice === k && goal === r.goal && !live
                              ? 'selected'
                              : ''
                          }
                          disabled={running}
                          aria-label={name + ' / ' + objectives[r.goal]}
                          onClick={() => select(k, r.goal)}
                        >
                          {matched(r.rows[1], r.goal) ? (
                            <Check className="met" />
                          ) : (
                            <Minus className="miss" />
                          )}
                          {shortAction(r.rows[0])}
                        </button>
                      </td>
                    ) : (
                      <td key={i}>—</td>
                    ),
                  )}
                  <td className="num">
                    {
                      cells.filter((r) => r && matched(r.rows[1], r.goal))
                        .length
                    }{' '}
                    / 2
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="takeaway">
          {choice === 'linked'
            ? 'Switch goals. Only the chosen defect code carries the goal to the process agent.'
            : choice === 'masked'
              ? 'The priority agent still runs. Its message is replaced with null before the process agent sees it.'
              : choice === 'fixed'
                ? 'The first eligible setting wins, even when the production goal changes.'
                : 'A rule can match both goals when the objective mapping is known in advance.'}
        </div>
      </section>
      {method === 'audit' ? (
        <MessageAudit archive={archive} goal={goal} close={() => help(false)} />
      ) : (
        method && <Guide close={() => help(false)} />
      )}
    </>
  )
}
export function RunDecisions({ job }) {
  if (!job?.events?.length)
    return <p className="empty">Run a cycle to inspect the decision record.</p>
  const q = job.sessions || []
  return (
    <div className="decisions">
      {q.length > 0 && (
        <div className="hint">
          Python schedules and verifies. Expand a model session to inspect the
          task, allowed tools and outputs.
        </div>
      )}
      {q.length === 0 && !job.running && (
        <div className="hint">
          Deterministic automation · Python selected each action. No model
          sessions.
        </div>
      )}
      {q.map((s) => {
        const result = calls(job, s),
          last = result.at(-1)
        const intent =
          last?.tool === 'place_product'
            ? 'Jig ' + last.args.bin
            : ['measure_surface', 'report_inspection'].includes(last?.tool)
              ? desc(last.result)
              : last?.tool === 'prioritize_finding'
                ? last.args.finding
                : last?.tool === 'propose_trial'
                  ? titles[last.args.variable]
                  : last?.tool === 'request_process_check'
                    ? 'Check ' + last.args.check.replace('_', ' ')
                    : s.status
        return (
          <details key={s.id}>
            <summary>
              <span>Part {s.part}</span>
              <span>{people[s.role]}</span>
              <code>{intent}</code>
              <span>Qwen Code</span>
            </summary>
            <Proof s={s} t={job} />
          </details>
        )
      })}
      {job.rows?.map((r) => (
        <div className="signed" key={r.shot}>
          Python · {asShot(r.shot)} · {desc(r)} → {r.bin}{' '}
          {r.change ? ' · ' + r.change : ''}
        </div>
      ))}
    </div>
  )
}
