import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
try {
  const url = 'http://127.0.0.1:' + process.env.MOLDCELL_PORT
  await page.goto(url + '/?batch=1&ssal=1')
  await page.getByText('MCP connected').waitFor({ timeout: 20000 })
  const dir = process.env.EVIDENCE || 'review'
  await mkdir(dir, { recursive: true })
  await promisify(execFile)(
    'python',
    [
      '-m',
      'jupyter',
      'nbconvert',
      '--to',
      'notebook',
      '--execute',
      '--ExecutePreprocessor.timeout=540',
      '--output-dir=' + dir,
      fileURLToPath(new URL('../../notebooks/studies/SSAL_Workcell.ipynb', import.meta.url)),
    ],
    { timeout: 650000 },
  )
  const j = await (await fetch(url + '/api/status')).json()
  assert.equal(j.rows.length, 5)
  assert.deepEqual(j.rows.at(-1).counts, [0, 2, 3])
  assert.equal(
    j.events.filter((e) => e.via === 'Qwen Code').length,
    j.mode === 'rules' ? 0 : 30,
  )
  await page.screenshot({ path: dir + '/notebookResult.png' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    j.mode,
    j.rows.map((r) => [r.specimen, r.bin, r.change]),
  )
} finally {
  await browser.close()
}
