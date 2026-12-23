import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const folder = process.env.EVIDENCE || 'review'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1198, height: 859 } })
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
try {
  await page.goto(
    'http://127.0.0.1:' + process.env.MOLDCELL_PORT + '/?workspace=1',
  )
  await page.getByText('MCP connected').waitFor({ timeout: 10000 })
  await shot('hud')
  const path = page.locator('.leads path').first()
  const original = await path.getAttribute('d')
  await page.getByLabel('View', { exact: true }).selectOption('Front')
  await page.waitForTimeout(300)
  assert.notEqual(original, await path.getAttribute('d'))
  await page.getByLabel('View', { exact: true }).selectOption('Cell overview')
  await click('Show decision overlay')
  assert.equal(await page.locator('.anchor').count(), 0)
  await click('Show decision overlay')
  await page.getByLabel('Controller', { exact: true }).selectOption('rules')
  await shot('automated')
  assert.match(await page.locator('.hud').innerText(), /Routing rule/)
  await page.getByLabel('Controller', { exact: true }).selectOption('local')
  await click('Run')
  await page.locator('.a1.on').waitFor({ timeout: 10000 })
  await shot('inspecting')
  await page.locator('.a2.on').waitFor({ timeout: 60000 })
  await shot('routing')
  assert.ok(await page.locator('.a1 q').textContent())
  assert.ok((await page.locator('.mask rect').count()) >= 1)
  assert.equal(await page.locator('.leads g').last().isVisible(), false)
  await page.locator('.a0.on').waitFor({ timeout: 60000 })
  await shot('proposing')
  await page.getByText(/Python verified recovery/).waitFor({ timeout: 110000 })
  await shot('recovered')
  assert.match(await page.locator('.a0').innerText(), /195.*240/)
  const job = await page.evaluate(() =>
    fetch('/api/status').then((r) => r.json()),
  )
  const reply = job.events.find(
    (e) => e.tool === 'propose_trial' && e.via === 'Qwen Code',
  )
  assert.ok(reply.args.reason)
  assert.equal(await page.locator('.a0 q').textContent(), reply.args.reason)
  const reports = job.events.filter(
    (e) => e.tool === 'report_inspection' && e.via === 'Qwen Code',
  )
  assert.deepEqual(
    reports.map((e) => e.args.findings),
    [['SHORT'], []],
  )
  assert.equal(
    await page.locator('.a1 q').textContent(),
    reports[1].args.reason,
  )
  assert.ok(job.rows.every((r) => r.agreement))
  const samples = job.events.filter((e) => e.tool === 'read_wrist_metrics')
  assert.equal(samples.length, 2)
  assert.ok(
    samples.every((e) => !('findings' in e.result) && !('bin' in e.result)),
  )
  console.log('Native proposal confirmed', reply.args)
  assert.match(await page.locator('.a2').innerText(), /OK/)
  assert.deepEqual(errors, [])
  console.log(
    'PASS projection, toggle, actor changes, MCP roles, proposal and verified outcome',
  )
} finally {
  await browser.close()
}
