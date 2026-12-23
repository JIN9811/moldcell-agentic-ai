import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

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
const button = (name) => page.getByRole('button', { name, exact: true })
try {
  await page.goto(url + '/?batch=1&lesson=1')
  await page.getByText('MCP connected').waitFor({ timeout: 20000 })
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'vessel-tests', version: '1' },
  })
  await button('Dataset').click()
  await page
    .getByLabel('View', { exact: true })
    .selectOption('Inspection station')
  const frames = new Set()
  for (const n of ['05', '10', '15', '20', '25']) {
    await button('View Part ' + n).click()
    await page.getByText('Wrist · Part ' + n, { exact: true }).waitFor()
    const image = await call('capture_image')
    frames.add(createHash('sha256').update(image.data).digest('hex'))
    const state = await call('get_cell_state')
    assert.equal(state.shots, 0)
    assert.deepEqual(state.counts, [0, 0, 0])
    await button('Inspect Part ' + n).click()
    const message = await page.getByLabel('Message coordinator').inputValue()
    assert(message.includes('Part ' + n) && !message.includes('SSAL'))
    await button('Dataset').click()
  }
  assert.equal(frames.size, 5)
  console.log('Five distinct wrist views. No shot or transfer during preview.')
  for (const width of [1198, 684]) {
    await page.setViewportSize({ width, height: 859 })
    for (const [expected, params] of [
      [[], {}],
      [['SHORT'], { pressure: 80 }],
      [['FLASH'], { speed: 120 }],
      [['SINK'], { pack: 30 }],
      [['SHORT', 'FLASH'], { speed: 120, pressure: 80 }],
    ]) {
      await call('reset_cell')
      await call('set_process_params', {
        pressure: 120,
        speed: 80,
        temp: 240,
        pack: 60,
        ...params,
      })
      await call('start_injection')
      const metric = await call('read_wrist_metrics')
      const { review } = await call('inspect_product')
      console.log(
        width,
        metric.cornerFillPct,
        metric.overflowPct,
        metric.centerBrightnessPct,
        review.findings,
      )
      assert.equal(metric.present, true)
      assert.deepEqual(review.findings, expected)
      await call('pick_product')
      const deposited = await call('place_product', { bin: review.bin })
      assert.equal(deposited.phase, 'SORTED')
    }
  }
  if (process.env.TEST_MODEL) {
    await page.setViewportSize({ width: 1198, height: 859 })
    await call('reset_cell')
    await button('View Part 15').click()
    await button('Inspect Part 15').click()
    await button('Send instruction').click()
    await page.getByText(/deposits verified/).waitFor({ timeout: 140000 })
    const data = await (await page.request.get(url + '/api/status')).json()
    assert.equal(data.rows.length, 1)
    assert.equal(data.rows[0].specimen, 'SSAL15')
    assert.equal(data.rows[0].metrics.marked_pixels, 1540)
    assert.equal(data.rows[0].bin, 'HOLD')
    assert(!/SSAL/.test(await page.locator('.conversation').innerText()))
    console.log('Verified Part 15 via native delegation.')
  }
  assert.deepEqual(errors, [])
  console.log('PASS vessel')
} finally {
  await browser.close()
}
