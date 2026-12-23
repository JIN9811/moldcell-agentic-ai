import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const folder = process.env.EVIDENCE || 'review'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (err) => {
  errors.push(err.message)
  console.log(err.message)
})
const click = (name) =>
  page.getByRole('button', { name, exact: true }).click({ timeout: 3500 })
const shot = async (n) => {
  await page.waitForTimeout(280)
  await page.screenshot({ path: folder + '/' + n + '.png' })
  console.log(n, await page.locator('.anchor').allTextContents())
}
const url = 'http://127.0.0.1:' + process.env.MOLDCELL_PORT
const choose = (k, v) => page.getByLabel(k, { exact: true }).selectOption(v)
const read = async () => (await fetch(url + '/api/status')).json()
async function run(mode, policy) {
  await choose('Controller', mode)
  await choose('Mode', policy)
  const initial = (await read()).id
  await click('Run')
  for (let n = 0; n < 300; n++) {
    await page.waitForTimeout(540)
    const data = await read()
    if (data.id !== initial && !data.running) {
      assert(!data.error, data.error)
      await page.waitForTimeout(780)
      return data
    }
  }
  throw Error('Timeout')
}
try {
  await page.goto(url + '/?ssal=1&batch=1')
  await page.getByText('MCP connected').waitFor({ timeout: 15000 })
  await shot('photoReady')
  const job = await run('rules', 'repeat')
  assert.deepEqual(
    job.rows.map((r) => r.metrics.marked_pixels),
    [2815, 1540, 2180, 954, 1695],
  )
  assert.deepEqual(job.rows.at(-1).counts, [0, 2, 3])
  await shot('photoFive')
  await click('Enlarge photo')
  await shot('photoEvidence')
  assert.match(await page.locator('.evidencecols').innerText(), /0.809/)
  await click('Exit photo')
  await click('Label')
  await click('Inspection history')
  await shot('photoHistory')
  await click('Wrist')
  await shot('photoWrist')
  await click('3D part')
  await click('Model')
  await choose('View', 'Transfer line')
  await shot('photoLine')
  await choose('View', 'Cell layout')
  await shot('photoLayout')
  await choose('View', 'Cell overview')
  await click('Reset')
  await choose('Condition', 'COLD')
  const normal = await run('rules', 'agent')
  assert.equal(normal.result, 'Recovery verified')
  await click('Reset')
  await choose('Condition', 'SSAL10')
  if (process.env.TEST_MODEL) {
    const j = await run('local', 'single')
    assert.deepEqual(
      j.events.filter((e) => e.via === 'Qwen Code').map((e) => e.tool),
      [
        'start_injection',
        'localize_flash',
        'report_inspection',
        'pick_product',
        'place_product',
        'request_process_check',
      ],
    )
    assert.equal(j.rows[0].bin, 'NG')
    await shot('photoMAS')
    console.log(j.rows[0].reason)
  }
  assert.deepEqual(errors, [])
  console.log('PASS')
} catch (e) {
  await shot('photoFail')
  throw e
} finally {
  await browser.close()
}
