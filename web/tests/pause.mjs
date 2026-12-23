import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const url = 'http://127.0.0.1:' + process.env.MOLDCELL_PORT
const out = process.env.EVIDENCE || '.'
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const p = await b.newPage({ viewport: { width: 1330, height: 822 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const button = (name) => p.getByRole('button', { name, exact: true })
const send = async (text) => {
  await p.getByLabel('Message coordinator').fill(text)
  await button('Send instruction').click({ timeout: 4000 })
}
let id = 0
async function read() {
  const r = await fetch(url + '/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      id: ++id,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: 'get_cell_state', arguments: {} },
    }),
  })
  const { result, error } = await r.json()
  assert(
    !error && !result.isError,
    JSON.stringify(error || result.content?.[0] || {}).slice(0, 200),
  )
  return result.structuredContent ?? JSON.parse(result.content[0].text)
}
const status = async () => (await fetch(url + '/api/status')).json()
async function until(predicate, ms = 120000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    const j = await status()
    if (j.error) throw Error(j.error)
    if (await predicate(j)) return j
    await p.waitForTimeout(140)
  }
  throw Error('Timeout')
}
async function freeze(label, ms) {
  const j = await until((j) => j.sorting?.paused, 6000)
  const a = await read()
  assert(a.paused)
  assert.equal(j.sorting.queue, 0)
  await button('Resume').waitFor({ state: 'visible', timeout: 5000 })
  await p.screenshot({ path: out + '/' + label + '.png' })
  console.log('PAUSE', label, a.phase, a.motion, j.role, j.events.length)
  await p.waitForTimeout(ms)
  const z = await read(),
    end = await status()
  for (const key of ['shots', 'counts', 'phase', 'motion', 'paused'])
    assert.deepEqual(a[key], z[key], key)
  assert.equal(end.events.length, j.events.length)
  assert.equal(end.rows.length, j.rows.length)
  console.log('FROZEN', ms)
}
try {
  await p.goto(url + '/?lesson=1')
  await p.getByText('MCP connected').waitFor({ timeout: 20000 })
  const prior = await status(),
    before = await read()
  const total = prior.rows.length
  if (total) assert.deepEqual(before.counts, prior.rows.at(-1).counts)
  for (const width of [390, 684, 1330]) {
    await p.setViewportSize({ width, height: 822 })
    const rects = await p
      .locator('.views')
      .evaluate((el) =>
        [el.querySelector('select'), ...el.querySelectorAll('button')].map(
          (c) => c.getBoundingClientRect().toJSON(),
        ),
      )
    assert.equal(rects.length, 6)
    for (let i = 1; i < rects.length; i++)
      assert(rects[i].left >= rects[i - 1].right - 1, JSON.stringify(rects))
    await p.screenshot({ path: out + '/toolbar-' + width + '.png' })
  }
  const end = Boolean(process.env.TEST_END)
  await p
    .getByLabel('Message coordinator')
    .fill(end ? 'Sort five mixed parts.' : 'Inspect and sort one good part.')
  await button('Play').click()
  await until((j) => j.running && j.sorting?.phase === 'LOADING')
  await button('Pause').click({ timeout: 5000 })
  await freeze('injection-pause', 1500)
  await button('Resume').click()
  await until((j) => j.running && j.role === 'Inspection' && !j.sorting.paused)
  await send(process.env.PAUSE_WORDS || 'pause inspection')
  await freeze('inspection-pause', 4000)
  await send(process.env.RESUME_WORDS || 'resume')
  await until(async (j) => {
    if (j.role !== 'Robot') return false
    const s = await read()
    return s.busy && s.motion.segmentMs > 0
  })
  await button('Pause').click()
  await freeze('robot-pause', Number(process.env.HOLD_MS || 2000))
  await button(end ? 'End lot' : 'Resume').click()
  const j = await until((j) => !j.running)
  const last = j.rows.at(-1)
  assert.equal(j.rows.length, total + 1)
  assert.equal(last.shot, before.shots + 1)
  assert.equal(last.bin, 'OK')
  const calls = j.events.slice(prior.events.length)
  for (const name of [
    'start_injection',
    'report_inspection',
    'issue_ticket',
    'take_part',
    'seat_part',
  ])
    assert.equal(calls.filter((e) => e.tool === name).length, 1, name)
  assert(!j.sorting.paused)
  if (end) assert.equal(j.sorting.stopping, true)
  assert.deepEqual(errors, [])
  await writeFile(out + '/pause-test.json', JSON.stringify(j, null, 2))
  console.log('PASS', last.shot, last.counts)
} catch (e) {
  const j = await status()
  console.log('FAIL', e.message, j.message, j.error, j.sorting?.phase, errors)
  await p.screenshot({ path: out + '/pause-fail.png' })
  if (j.sorting?.paused)
    await fetch(url + '/api/run', {
      method: 'POST',
      headers: { 'X-MoldCell': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume: true }),
    })
  throw e
} finally {
  await b.close()
}
