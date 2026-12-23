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
const button = (name) => page.getByRole('button', { name, exact: true })
const click = async (n) => button(n).click({ timeout: 4000 })
const shot = async (n) => {
  await page.waitForTimeout(330)
  await page.screenshot({ path: folder + '/' + n + '.png' })
  console.log(
    n,
    await page.evaluate(() =>
      Array.from(
        document.querySelectorAll('.labHead,.inlab,.steps,.scan,.trace'),
      ).map((e) => [
        e.className,
        e.clientWidth,
        e.scrollWidth,
        e.clientHeight,
        e.scrollHeight,
      ]),
    ),
  )
}
try {
  await page.goto(
    'http://127.0.0.1:' +
      process.env.MOLDCELL_PORT +
      '/?agents=1' +
      (process.env.SLOW ? '' : '&batch=1'),
  )
  await page.getByText('MCP connected').waitFor({ timeout: 10000 })
  await page.getByText('MAS · linked', { exact: true }).last().waitFor()
  await shot('agents')
  await click('Restore corner fill')
  await click('MAS · message withheld / Restore corner fill')
  await shot('masked')
  await click('Compare inputs')
  await shot('audit')
  assert.match(
    await page.locator('.audit').innerText(),
    /byte-for-byte identical/,
  )
  await click('Close audit')
  assert.match(await page.locator('.finding').innerText(), /Target remains/)
  await page.locator('.stepLabel').filter({ hasText: 'Process agent' }).click()
  assert.match(
    await page.locator('.proof').innerText(),
    /Priority message: null/,
  )
  await page.locator('.proof .native summary').last().click()
  await page.locator('.proof details[open] pre').scrollIntoViewIfNeeded()
  await shot('payload')
  await click('Method')
  await click('Close method')
  await click('Goal-aware rules / Restore corner fill')
  await shot('rules')
  assert.match(await page.locator('.trace').innerText(), /0 model sessions/)
  await click('MAS · linked / Remove flash')
  for (const [width, height] of [
    [1586, 992],
    [1280, 720],
    [680, 840],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await shot('agent-' + width)
    if (width < 981)
      assert(
        await page.evaluate(
          () =>
            document.querySelector('.traceEnd').getBoundingClientRect()
              .bottom <=
            document.querySelector('.comparisonGrid').getBoundingClientRect()
              .top +
              1,
        ),
      )
  }
  await page.setViewportSize({ width: 1198, height: 859 })
  if (process.env.LIVE) {
    await click('Run live')
    await page
      .getByText('Live trial', { exact: true })
      .waitFor({ timeout: 8500 })
    await shot('running')
    await page
      .getByText('Last live trial', { exact: true })
      .waitFor({ timeout: 145000 })
    await shot('finished')
    const data = await page.evaluate(
      async () => await (await fetch('/api/status')).json(),
    )
    assert.equal(data.error, '')
    assert.equal(data.rows.length, 2)
    assert.equal(data.sessions.length, 6)
    assert(data.sessions.every((s) => s.status === 'complete'))
    assert(
      data.events
        .filter((e) => e.via === 'Qwen Code')
        .every((e) => e.session && e.call_id),
    )
    assert.equal(data.dispatch.delivered, data.dispatch.selected)
    console.log(
      'LIVE',
      data.result,
      data.dispatch,
      data.rows.map((r) => r.code),
    )
    await click('Monitor')
    await click('Decisions')
    await shot('decisions')
    await click('Agent lab')
    await click('Saved trial')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
