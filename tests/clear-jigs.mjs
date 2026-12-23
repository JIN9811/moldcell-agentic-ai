import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + process.env.MOLDCELL_PORT
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1198, height: 859 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
let id = 0
async function request(method, params) {
  const response = await page.request.post(url + '/mcp', {
    headers: { Accept: 'application/json, text/event-stream' },
    data: { id: ++id, jsonrpc: '2.0', method, params },
  })
  const { result, error } = await response.json()
  assert(
    !error && !result.isError,
    JSON.stringify(error || result.content?.[0] || {}).slice(0, 350),
  )
  if (method === 'initialize') return result
  return (
    result.structuredContent?.result ??
    result.structuredContent ??
    (result.content[0].type === 'text'
      ? JSON.parse(result.content[0].text)
      : result.content[0])
  )
}
const call = (name, args = {}) =>
  request('tools/call', { name, arguments: args })
try {
  await page.goto(url + '/?batch=1&lesson=1')
  await page.getByText('MCP connected').waitFor({ timeout: 20000 })
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'vessel-tests', version: '1' },
  })

  const load = async (pressure, speed) => {
    await call('set_process_params', { pressure, speed, temp: 240, pack: 60 })
    await call('start_injection')
    const { review } = await call('inspect_product')
    await call('pick_product')
    await call('place_product', { bin: review.bin })
    return await call('get_cell_state')
  }
  await load(120, 80)
  await load(88, 80)
  const before = await load(88, 112)
  assert.deepEqual(before.jigs.shot_ids, { OK: [1], NG: [2], HOLD: [3] })
  const clear = (target) => call('clear_jigs', { target })
  const ng = await clear('NG')
  assert(ng.verified)
  assert.deepEqual(ng.removed, { OK: 0, NG: 1, HOLD: 0 })
  assert.deepEqual(ng.remaining, { OK: 1, NG: 0, HOLD: 1 })
  assert.deepEqual((await call('get_jig_state')).shot_ids, {
    OK: [1],
    NG: [],
    HOLD: [3],
  })
  const extra = await load(88, 80)
  assert.equal(extra.nest, 1)
  assert.equal(extra.shots, 4)
  assert.deepEqual(extra.counts, [1, 2, 1])
  assert.equal((await clear('ALL')).removed_total, 3)
  assert.equal((await clear('ALL')).removed_total, 0)
  const after = await call('get_cell_state')
  assert.deepEqual(after.jigs.occupied, { OK: 0, NG: 0, HOLD: 0 })
  assert.equal(after.nest, null)
  for (const k of ['shots', 'counts', 'params', 'review', 'phase'])
    assert.deepEqual(after[k], extra[k])
  const next = await load(120, 80)
  assert.equal(next.nest, 1)
  assert.deepEqual(next.jigs.shot_ids, { OK: [5], NG: [], HOLD: [] })
  assert.deepEqual(next.counts, [2, 2, 1])
  assert.deepEqual(errors, [])
  console.log(
    'PASS selective unload, repeat, state preservation and first nest reuse',
  )
} finally {
  await browser.close()
}
