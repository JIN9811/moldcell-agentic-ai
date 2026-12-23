import { chromium } from 'playwright-core'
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
const pic = async (key) => {
  await p.waitForTimeout(400)
  await p.screenshot({ path: dir + '/' + key + '.png' })
  console.log(key)
}
const click = async (name) =>
  await p.getByRole('button', { name, exact: true }).click({ timeout: 6000 })
const read = async () => await (await fetch(url + '/api/status')).json()
try {
  await p.goto(url + '/?batch=1&lesson=1')
  await p.getByText('MCP connected').waitFor({ timeout: 18000 })
  await pic('start')
  await click('Inspect one part')
  await click('Send instruction')
  await p
    .getByText('Operator', { exact: true })
    .first()
    .waitFor({ timeout: 6000 })
  for (const width of [684, 390, 1198]) {
    await p.setViewportSize({ width, height: 859 })
    await pic('screen' + width)
  }
  await p.waitForFunction(
    () => document.body.innerText.includes('deposits verified'),
    null,
    { timeout: 105000 },
  )
  await pic('received')
  const j = await read()
  assert.equal(j.rows[0].bin, 'NG')
  assert(j.rows[0].frame)
  assert.equal(j.rows[0].findings[0], 'FLASH')
  await p.locator('.shotRow').first().click()
  await pic('record')
  await click('Close shot')
  await click('Inspect session 3')
  await pic('scope')
  await click('Agent chat')
  await p
    .getByLabel('Message coordinator')
    .fill('From now on send flash to HOLD. Sort another flash part now.')
  await click('Send instruction')
  await p.waitForFunction(
    () =>
      (document.querySelectorAll('.shotRow').length === 2 &&
        document.querySelectorAll('.harnessLine').length >= 4) ||
      document.querySelector('.chatError'),
    null,
    { timeout: 105000 },
  )
  await pic('reassigned')
  const r = await read()
  assert.equal(r.rows[1].bin, 'HOLD')
  assert.deepEqual(errors, [])
  console.log('PASS')
} catch (e) {
  await pic('failure')
  console.log((await p.locator('body').innerText()).slice(-720))
  throw e
} finally {
  await b.close()
}
