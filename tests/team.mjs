import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
const p = await b.newPage({ viewport: { width: 1280, height: 790 } })
const dir = process.env.EVIDENCE || '.'
const url = 'http://127.0.0.1:' + process.env.MOLDCELL_PORT
const errors = []
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('ERR', e.message)
})
const api = async (chat) =>
  await (
    await fetch(url + '/api/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-moldcell': '1' },
      body: JSON.stringify({ chat }),
    })
  ).json()
const read = async () => await (await fetch(url + '/api/status')).json()
async function check(text, update) {
  let id = await api(text),
    state = '',
    updated = false
  for (let i = 0; i < 520; i++) {
    await p.waitForTimeout(700)
    const j = await read()
    assert.equal(j.id, id.id)
    if (j.role + ' ' + j.sessions.length !== state) {
      state = j.role + ' ' + j.sessions.length
      console.log(state, j.sorting.chat.at(-1)?.text)
      if (j.role === 'Robot' && j.rows.length === 0)
        await p.screenshot({ path: dir + '/transfer.png' })
    }
    if (update && !updated && j.role === 'Inspection') {
      await api(update)
      updated = true
    }
    if (!j.running) {
      assert(!j.error, j.error)
      await p.waitForTimeout(900)
      console.log(
        'DONE',
        j.rows.map((r) => [r.shot, r.findings, r.bin]),
        j.sorting.chat.at(-1).text,
      )
      await writeFile(
        dir + '/sort' + j.sorting.turn + '.json',
        JSON.stringify(j, null, 2),
      )
      await p.screenshot({ path: dir + '/sort' + j.sorting.turn + '.png' })
      return j
    }
  }
  throw Error('Timeout')
}
try {
  await p.goto(url + '/?batch=1&lesson=1')
  await p.getByText('MCP connected').waitFor({ timeout: 18000 })
  const j = await check(
    'Sort a mixed lot of five parts. Send clear parts to OK, a single defect to NG and multiple defects to HOLD.',
    'For the remaining parts, put flash on HOLD. Keep all other rules.',
  )
  assert.deepEqual(
    j.rows.map((r) => r.bin),
    ['OK', 'NG', 'HOLD', 'NG', 'HOLD'],
  )
  assert.equal(j.rows.length, 5)
  const a = await check(
    'Why was the part with flash held? Cite the shot number and evidence. Do not move the robot.',
  )
  assert.equal(a.rows.length, 5)
  const d = await check(
    'Ask Process to recommend a change for shot 2. Do not run more parts.',
  )
  assert.equal(d.sorting.chat.at(-1).role, 'Process')
  assert.equal(d.rows.length, 5)
  assert.deepEqual(errors, [])
  console.log('PASS team')
} finally {
  await b.close()
}
