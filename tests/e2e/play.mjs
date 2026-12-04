// Plays levels of the REPL edition with sample proofs, line by line as a player types them, and
// takes screenshots. Usage: BASE=http://127.0.0.1:8004/nng-repl/ BACKEND=http://127.0.0.1:8092 node play.mjs [shots-dir]
import { chromium } from 'playwright-core'
const base = (process.env.BASE ?? 'http://127.0.0.1:8004/nng-repl/').replace(/\/?$/, '/')
const shots = process.argv[2]
const PROOFS = {
  'Tutorial-World': [
    ['rfl'],
    ['rw [h]', 'rfl'],
    ['rw [two_eq_succ_one]', 'rw [one_eq_succ_zero]', 'rfl'],
    ['rw [← one_eq_succ_zero]', 'rw [← two_eq_succ_one]', 'rfl'],
    ['rw [add_zero]', 'rw [add_zero]', 'rfl'],
    ['rw [add_zero c]', 'rw [add_zero b]', 'rfl'],
    ['rw [one_eq_succ_zero]', 'rw [add_succ]', 'rw [add_zero]', 'rfl'],
    ['nth_rewrite 2 [two_eq_succ_one]', 'rw [add_succ]', 'rw [one_eq_succ_zero]', 'rw [add_succ, add_zero]', 'rw [four_eq_succ_three, three_eq_succ_two]', 'rfl'],
  ],
  'Addition-World': [
    ['induction n with d hd', 'rw [add_zero]', 'rfl', 'rw [add_succ, hd]', 'rfl'],
  ],
}
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true })
let failures = 0
for (const [world, proofs] of Object.entries(PROOFS)) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
  page.on('pageerror', e => { failures++; console.log('PAGEERROR', e.message) })
  await page.goto(base)
  await page.evaluate(b => { localStorage.clear(); localStorage.setItem('nng:tips', 'off'); if (b) localStorage.setItem('nng:backend', b) }, process.env.BACKEND ?? '')
  for (const [k, lines] of proofs.entries()) {
    await page.goto(`${base}${world}/#level-${k + 1}`); await page.reload()
    const lvl = page.locator('.pg-level:not([hidden])')
    const idle = () => page.waitForFunction(() => { const s = document.querySelector('.pg-status')?.textContent ?? ''; return !/Lean (prüft|is checking)/.test(s) && !document.querySelector('.pg-level:not([hidden]) .pg-check[disabled]:not(.pg-x)') || /🎉/.test(s) }, null, { timeout: 60000 })
    await page.waitForTimeout(500); await idle()
    for (const line of lines) {
      const input = lvl.locator('.pg-proof-input textarea')
      await input.fill(line); await input.press('Enter')
      await page.waitForTimeout(300); await idle()
      const err = await lvl.locator('.pg-proof-error').innerText().catch(() => '')
      if (err.trim()) { failures++; console.log(`FAIL ${world} ${k + 1}: "${line}": ${err.trim().split('\n').slice(0, 3).join(' | ')}`); break }
    }
    const status = await page.locator('.pg-status').innerText()
    const ok = /🎉/.test(status)
    if (!ok) failures++
    console.log(`${world} ${k + 1}: ${ok ? 'solved' : 'NOT solved: ' + status}`)
    if (shots && world === 'Addition-World' && k === 0) {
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
    await page.goto(`${base}Addition-World/`); await page.waitForTimeout(2500)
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
