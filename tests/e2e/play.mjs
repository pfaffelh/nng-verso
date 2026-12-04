// Plays the levels of the REPL edition with the sample proofs of nng4 (solutions.json), line by line as
// a player types them, and takes screenshots. Usage: BASE=http://127.0.0.1:8004/nng-repl/ BACKEND=http://127.0.0.1:8092 node play.mjs [shots-dir]
import { chromium } from 'playwright-core'
const base = (process.env.BASE ?? 'http://127.0.0.1:8004/nng-repl/').replace(/\/?$/, '/')
const shots = process.argv[2]
import fs from 'node:fs'
// the sample proofs of nng4 (solutions.py); WORLDS=Tutorial,Addition plays only these
const SOL = JSON.parse(fs.readFileSync(new URL('./solutions.json', import.meta.url)))
const only = process.env.WORLDS ? new Set(process.env.WORLDS.split(',')) : null
// LEVELS=3: only the first three levels of each world (against a game server: little load)
const upTo = Number(process.env.LEVELS ?? 1e9)
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true })
let failures = 0
// the page of each world: from the links of the table of contents and the titles of the worlds
const front = await browser.newPage()
await front.goto(base)
const pages = await front.evaluate(() => {
  const map = JSON.parse(document.querySelector('[data-map]').dataset.map)
  const links = [...document.querySelectorAll('#toc .split-toc.book a')].map(a => [a.textContent.trim(), a.getAttribute('href').replace(/#.*$/, '')])
  return Object.fromEntries(map.map(w => [w.world, links.find(l => l[0] === w.title)?.[1]]))
})
await front.close()
for (const [world, proofs] of Object.entries(SOL)) {
  if (only && !only.has(world)) continue
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
  page.on('pageerror', e => { failures++; console.log('PAGEERROR', e.message) })
  // (requests to a game server, with their answers: that each instance is stopped)
  if (process.env.LOG_SERVER) page.on('requestfinished', async r => { if (/\/api\/lean\//.test(r.url())) console.log('  server', r.method(), r.url().replace(/.*\/api\/lean\//, ''), (await r.response())?.status()) })
  await page.goto(base)
  await page.evaluate(b => { localStorage.clear(); localStorage.setItem('nng:tips', 'off'); if (b) localStorage.setItem('nng:backend', b) }, process.env.BACKEND ?? '')
  for (const [k, lines] of Object.entries(proofs).sort((a, b) => a[0] - b[0]).map(([n, l]) => [Number(n) - 1, l]).filter(([k]) => k < upTo)) {
    await page.goto(`${base}${pages[world]}#level-${k + 1}`); await page.reload()
    const lvl = page.locator('.pg-level:not([hidden])')
    const idle = () => page.waitForFunction(() => !document.querySelector('.pg-level:not([hidden]) .pg-check[disabled]') || /🎉/.test(document.querySelector('.pg-status')?.textContent ?? ''), null, { timeout: 60000 })
    await page.waitForTimeout(500); await idle()
    for (const line of lines) {
      const input = lvl.locator('.pg-proof-input textarea')
      await input.fill(line); await input.press('Enter')
      await page.waitForTimeout(250); await idle()
      const err = await lvl.locator('.pg-proof-error').innerText().catch(() => '')
      if (err.trim()) { console.log(`FAIL ${world} ${k + 1}: "${line}": ${err.trim().split('\n').slice(0, 3).join(' | ')}`); break }
    }
    const status = await page.locator('.pg-status').innerText()
    const ok = /🎉/.test(status)
    if (!ok) failures++
    console.log(`${world} ${k + 1}: ${ok ? 'solved' : 'NOT solved: ' + status}`)
    if (shots && world === 'Addition' && k === 0) {
      // the proof before its last line, for a picture with the steps and a goal
      await lvl.locator('.pg-step-x').last().click(); await page.waitForTimeout(400); await idle()
      await page.screenshot({ path: `${shots}/nng-desktop.png` })
    }
  }
  await page.close()
}
if (shots) {
  for (const [name, w, h] of [['phone', 390, 844], ['desktop-tip', 1366, 800]]) {
    const phone = w < 800
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone })).newPage()
    await page.goto(base); await page.evaluate(b => { localStorage.clear(); localStorage.setItem('nng:lang', 'de'); if (b) localStorage.setItem('nng:backend', b) }, process.env.BACKEND ?? '')
    await page.goto(`${base}${pages.Addition}`); await page.waitForTimeout(2500)
    if (phone) { await page.locator('.pg-tip-x').click().catch(() => {}); await page.waitForTimeout(300); await page.locator('.pg-tip-x').click().catch(() => {}); await page.waitForTimeout(1500) }
    await page.screenshot({ path: `${shots}/nng-${name}.png` })
    await page.close()
  }
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
  await page.goto(base); await page.evaluate(() => localStorage.setItem('nng:lang', 'de')); await page.reload(); await page.waitForTimeout(800)
  await page.screenshot({ path: `${shots}/nng-front.png` })
}
console.log('failures:', failures)
await browser.close()
