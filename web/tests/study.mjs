import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } })
  await page.goto('http://127.0.0.1:' + process.env.MOLDCELL_PORT + '/?batch=1')
  await page.waitForSelector('canvas[data-triangles]')
  await page.getByRole('button', { name: 'Run', exact: true }).waitFor()
  await page.waitForFunction(
    async () => (await (await fetch('/health')).json()).tabs === 1,
  )
  const proc = spawn(
    'python',
    ['-u', fileURLToPath(new URL('../../notebooks/studies/collect_study.py', import.meta.url)), process.argv[2] || 'replication-study.json'],
    { stdio: 'inherit' },
  )
  const [code] = await once(proc, 'exit')
  if (code !== 0) throw Error('Batch exit ' + code)
} finally {
  await browser.close()
}
