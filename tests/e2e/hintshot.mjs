// A level with a hint of nng4, as a bubble at the goal: on a large screen and on a phone, in German.
// Usage: BASE=… node hintshot.mjs <shots-dir>
import { chromium } from 'playwright-core'
const base = (process.env.BASE ?? 'http://127.0.0.1:8004/nng-repl/').replace(/\/?$/, '/')
const out = process.argv[2]
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true })
for (const [name, w, h] of [['desktop', 1366, 800], ['phone', 390, 844]]) {
  const phone = w < 800
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone })).newPage()
  page.on('pageerror', e => console.log('PAGEERROR', e.message))
  await page.goto(base)
  await page.evaluate(b => { localStorage.clear(); localStorage.setItem('nng:lang', 'de'); localStorage.setItem('nng:Addition:1:tip', '1'); if (b) localStorage.setItem('nng:backend', b) }, process.env.BACKEND ?? '')
  await page.goto(`${base}Addition-World/#level-1`); await page.reload()
  await page.waitForSelector('.pg-tip-card', { timeout: 30000 })
  await page.waitForTimeout(800)
  console.log(name, (await page.locator('.pg-tip-card').innerText()).replace(/\n+/g, ' / ').slice(0, 200))
  await page.screenshot({ path: `${out}/nng-hint-${name}.png` })
  await page.close()
}
await browser.close()
