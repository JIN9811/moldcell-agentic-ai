import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = process.env.EVIDENCE || 'review'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1198, height: 859 } })
const select = (name, v) =>
  page.getByLabel(name, { exact: true }).selectOption(v)
const run = () =>
  page
    .getByRole('button', { name: 'Run', exact: true })
    .click({ timeout: 5000 })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
try {
  await page.goto(pathToFileURL('MoldCell.html').href + '?batch=1')
  await page.waitForSelector('canvas[data-triangles]')
  const destination = page.locator('.leads g').last()
  assert.ok(!(await destination.isVisible()))
  const points = []
  for (const [condition, code] of [
    ['OK', 'OK'],
    ['FLASH', 'NG'],
    ['HOLD', 'HOLD'],
  ]) {
    await select('Condition', condition)
    await select('Mode', 'repeat')
    await run()
    const read = async (i) =>
      page
        .locator('.a2')
        .getByText(code + ' · Nest ' + i + '/6')
        .waitFor({ timeout: 12500 })
    await read(5)
    await select('Mode', 'single')
    await run()
    await read(6)
    await page.waitForTimeout(300)
    await page.screenshot({ path: dir + '/jig-' + code + '.png' })
    const x = Number(
      await destination.locator('circle').first().getAttribute('cx'),
    )
    points.push(x)
    console.log(code, x)
  }
  assert.ok(points[2] > points[1] && points[1] > points[0] && points[0] > 0)
  assert.deepEqual(await page.locator('.totals b').allTextContents(), [
    '6',
    '6',
    '6',
  ])
  await select('View', 'Sorting jigs')
  await page.waitForTimeout(350)
  await page.screenshot({ path: dir + '/all-jigs.png' })
  await run()
  await page
    .locator('.a2')
    .getByText('HOLD · Nest 1/6')
    .waitFor({ timeout: 5000 })
  assert.deepEqual(await page.locator('.totals b').allTextContents(), [
    '6',
    '6',
    '7',
  ])
  await page.waitForTimeout(350)
  await page.screenshot({ path: dir + '/exchanged.png' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS all 18 product positions, three plate anchors, selective exchange and counts',
  )
} finally {
  await browser.close()
}
