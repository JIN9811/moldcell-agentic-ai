import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
const folder = process.env.EVIDENCE || 'review'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1586, height: 992 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const shot = async (n) => {
    await page.waitForTimeout(500)
    await page.screenshot({ path: folder + '/' + n + '.png', fullPage: true })
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const choose = (name, opt) =>
    page.getByLabel(name, { exact: true }).selectOption(opt)
  const check = async () => {
    assert.equal(
      await page.evaluate(() =>
        /[\uac00-\ud7a3]/.test(document.body.textContent),
      ),
      false,
    )
    assert(
      await page.evaluate(() =>
        [...document.querySelectorAll('.toolbar select,.toolbar button')].every(
          (v) => v.getBoundingClientRect().right <= innerWidth,
        ),
      ),
    )
  }
  await page.goto(pathToFileURL('MoldCell.html').href + '?batch=1')
  await page.waitForSelector('canvas[data-triangles]')
  await choose('Condition', 'COLD')
  await shot('offline')
  await check()
  await click('Enlarge viewport')
  await click('Enlarge viewport')
  await click('Enlarge camera')
  await click('Exit camera')
  await click('Measurement regions')
  await shot('masks')
  await click('Measurement regions')
  await click('Edit settings')
  await page.getByRole('spinbutton').last().fill('204')
  await click('Apply')
  await click('Run')
  await page.waitForFunction(
    () => document.querySelectorAll('.totals b')[1].innerText === '1',
  )
  await click('Reset')
  await choose('Condition', 'FIVE')
  await click('Run')
  await page.waitForFunction(() =>
    document.body.innerText.includes('Five-part sequence complete'),
  )
  assert.deepEqual(await page.locator('.totals b').allTextContents(), [
    '1',
    '3',
    '1',
  ])
  await click('Inspection history')
  assert.equal(await page.locator('.history tbody tr').count(), 5)
  await shot('offline-five')
  await click('Comparison')
  assert.equal(await page.locator('.pairs tbody tr').count(), 16)
  await click('Different first action (3)')
  assert.equal(await page.locator('.pairs tbody tr').count(), 3)
  await click('T01')
  assert(
    (await page.locator('.detail').innerText()).includes(
      'Adjustment limit reached',
    ),
  )
  const download = page.waitForEvent('download')
  await click('CSV')
  await (await download).saveAs(folder + '/observations.csv')
  await click('Monitor')
  await click('Reset')
  for (const view of ['Wrist mount', 'Cell layout', 'Press', 'Cell overview']) {
    await choose('View', view)
    await shot(view.split(' ').join('_'))
  }
  for (const [width, height] of [
    [1280, 720],
    [800, 920],
    [680, 820],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await shot('offline-' + width)
    await check()
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline monitor, three bins, five frames, custom settings, paired comparison, export, views and four widths',
  )
} finally {
  await browser.close()
}
