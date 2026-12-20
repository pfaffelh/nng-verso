// The Natural Number Game on the stage of the probability game (~/Code/lean/probability-game,
// ProbGame/game.js; the parts that are not about probability taken over, adapted to nng4).
//
// A world's page shows one level at a time on a stage as high as the screen: on top the world, the
// level and a dot per level; on the left the statement and the proof, line by line (each line with
// the goal after it), the goals now and the input; on the right the keys and the inventory (the
// tactics and theorems of the level, a tap puts one into the input); below a line that says what to
// do, and the tool bar: Undo, Start over, Tips, Next. No text above the level: the texts of the world
// and of the level come as tips (once, by themselves; again with Tips), the conclusion of a level
// when it is solved.
//
// Lean: the Lean REPL behind the bridge of the probability game (`server/bridge.py`), which has
// nng4 loaded (`import Game`). A level starts with `/start` (the context `context.lean` and the
// statement) and the proof is checked as a whole with `/check` after each line. The rules of the
// level (the tactics allowed, the theorems still locked) are the page's: `refuse`.
(function () {
  'use strict'

  let LANG = 'en'
  try { LANG = (['nng:lang', 'home:lang', 'pg:lang', 'fg:lang', 'ag:lang', 'nng:lang'].map(k => localStorage.getItem(k)).find(v => v === 'de' || v === 'en') ?? ((navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en')) } catch {}
  const DE = {
    'Tips': 'Tipps', 'Tip': 'Tipp', 'Got it': 'Verstanden', 'Close': 'Schließen', 'Restart': 'Neu', 'Next': 'Weiter', 'Next ›': 'Weiter ›',
    'Next world ›': 'Nächste Welt ›', 'Undo': 'Zurück', 'Start over': 'Neu anfangen', 'Proof': 'Beweis', 'Run': 'Ausführen',
    'Inventory': 'Inventar', 'Tactics': 'Taktiken', 'Theorems': 'Sätze', 'New in this level': 'Neu in diesem Level', 'This world': 'Diese Welt',
    'no goals': 'keine Ziele', '+ {n} more': '+ {n} weitere', 'the statement': 'die Aussage', 'goal 1 of {n}': 'Ziel 1 von {n}', 'goal {i} of {n}': 'Ziel {i} von {n}',
    '→ {n} goals': '→ {n} Ziele', '✓ goal closed, {n} left': '✓ Ziel geschlossen, noch {n}', 'Remove the proof from this line on': 'Den Beweis ab dieser Zeile entfernen',
    'goal 1 of {n}: the next line works on this one': 'Ziel 1 von {n}: die nächste Zeile arbeitet an diesem',
    'backwards (in rw)': 'rückwärts (in rw)', 'An argument in parentheses': 'Ein Argument in Klammern',
    'at an assumption: rw [t] at h': 'an einer Annahme: rw [t] at h', 'with names: cases h with c hc': 'mit Namen: cases h with c hc',
    'Delete the last word': 'Das letzte Wort löschen', 'Clear the input': 'Die Eingabe leeren', 'Keyboard': 'Tastatur', 'No keyboard': 'Keine Tastatur',
    'Type a tactic, or tap one in the inventory.': 'Tippe eine Taktik ein, oder tippe eine im Inventar an.', 'One goal left.': 'Noch ein Ziel.', '{n} goals left.': 'Noch {n} Ziele.',
    'Lean is thinking …': 'Lean denkt nach …', 'Lean is checking …': 'Lean prüft …', 'goals accomplished 🎉': 'Beweis fertig 🎉',
    'a tactic, e.g. rfl': 'eine Taktik, z. B. rfl', 'a tactic, e.g. rw [h]': 'eine Taktik, z. B. rw [h]',
    'Lean cannot be reached: {e}': 'Lean ist nicht erreichbar: {e}', 'What Lean says': 'Was Lean sagt',
    '`sorry` is not allowed.': '`sorry` ist nicht erlaubt.', 'The tactic {x} is not available in this level.': 'Die Taktik {x} gibt es in diesem Level nicht.',
    'The theorem {x} is not available in this level.': 'Den Satz {x} gibt es in diesem Level noch nicht.',
    'Level {i} of {n}': 'Level {i} von {n}', 'Level {i}': 'Level {i}', 'Worlds': 'Welten',
    'Start the game over': 'Spiel neu beginnen', 'Yes, delete': 'Ja, löschen', No: 'Nein', 'Delete all progress in this browser?': 'Allen Fortschritt in diesem Browser löschen?',
    '▶ Start': '▶ Start', '▶ Continue': '▶ Weiterspielen', 'Continue: {w}': 'Weiter: {w}',
    'No variable in this goal for induction.': 'In diesem Ziel gibt es keine natürliche Zahl für eine Induktion.',
    'Which?': 'Welche?', 'Show statements': 'Aussagen zeigen', 'Hide statements': 'Aussagen verbergen',
    'Hint': 'Hinweis', 'More help': 'Mehr Hilfe',
    'The game server is busy at the moment. Please try again later.': 'Der Spielserver ist gerade ausgelastet. Bitte versuche es später noch einmal.',
    'Too many requests. Please wait a moment.': 'Zu viele Anfragen. Bitte warte einen Moment.',
    'The proof needs Lean, which cannot be reached here.': 'Der Beweis braucht Lean, das hier nicht erreichbar ist.',
  }
  const DE_TITLES = { 'Natural Number Game': 'Spiel der natürlichen Zahlen', 'Table of Contents': 'Inhalt', 'Contents': 'Inhalt' }
  // a screen large enough for the stage's two columns (as in game.css)
  const WIDE = window.matchMedia('(min-width: 761px) and (min-height: 501px)')
  const tr = (s, vars = {}) => (LANG === 'de' ? DE[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k])
  const applyLang = () => {
    document.documentElement.classList.toggle('pg-de', LANG === 'de')
    document.documentElement.lang = LANG
  }
  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text !== undefined) e.textContent = text
    return e
  }
  const svg = (tag, attrs = {}, text) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
    if (text !== undefined) e.textContent = text
    return e
  }
  const store = {
    get: k => { try { return localStorage.getItem(k) } catch { return null } },
    set: (k, v) => { try { localStorage.setItem(k, v) } catch {} },
  }

  // The worlds of the game, with their titles in both languages and the worlds they need
  // (`data-map`, Level.lean).
  // (read in init: this script may run before the page's body is there)
  let MAP = []
  const readMap = () => { try { MAP = JSON.parse(document.querySelector('[data-map]')?.dataset.map ?? '[]') } catch { MAP = [] } }
  const worldTitle = w => (LANG === 'de' && w.titleDe) || w.title

  // Headings of the site, which come from Verso: in German, the titles of the worlds from nng4's translations.
  function translatePage() {
    if (LANG !== 'de') return
    const titles = { ...DE_TITLES }
    for (const w of MAP) if (w.titleDe && w.titleDe !== w.title) titles[w.title] = w.titleDe
    const keys = Object.keys(titles).sort((a, b) => b.length - a.length)
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement?.closest('.pg-level, .pg-lang')) continue
      for (const en of keys) if (n.nodeValue.includes(en)) { n.nodeValue = n.nodeValue.replace(en, titles[en]); break }
    }
    for (const en of keys) if (document.title.includes(en)) { document.title = document.title.replace(en, titles[en]); break }
    document.querySelectorAll('input[placeholder="Search..."]').forEach(i => { i.placeholder = 'Suchen …' })
  }
  // The switch in the header: EN | DE. Changing the language reloads the page; progress is kept.
  // The die top left, the mark of the whole site: back to the start page with all games (the user,
  // 2026-12-16). In the place of Verso's logo; on a phone, where Verso hides that place, after the menu.
  function homeButton() {
    // (and the title of the game: back to its front page, the progress stays, the user)
    const title = document.querySelector('header .header-title')
    if (title) title.title = LANG === 'de' ? 'Zurück zum Anfang dieses Spiels. Dein Spielstand bleibt erhalten.' : 'Back to the start of this game. Your progress is kept.'
    const spot = document.querySelector('header .header-logo-wrapper')
    if (!spot || spot.querySelector('.pg-home')) return
    const a = document.createElement('a')
    a.className = 'pg-home'; a.href = '/'
    a.title = LANG === 'de' ? 'Alle Spiele. Dein Spielstand bleibt erhalten.' : 'All games. Your progress is kept.'
    a.setAttribute('aria-label', a.title)
    a.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="4" y="4" width="56" height="56" rx="12" fill="#f6f7fa" stroke="#2b3a55" stroke-width="4"/>'
      + '<g fill="#2b3a55"><circle cx="19" cy="19" r="6"/><circle cx="45" cy="19" r="6"/><circle cx="32" cy="32" r="6"/><circle cx="19" cy="45" r="6"/><circle cx="45" cy="45" r="6"/></g></svg>'
    spot.append(a)
  }
  function languageSwitch() {
    const header = document.querySelector('header')
    if (!header || header.querySelector('.pg-langs')) return
    const box = el('div', 'pg-langs')
    for (const l of ['en', 'de']) {
      const b = el('button', 'pg-langbtn' + (LANG === l ? ' pg-current' : ''), l.toUpperCase())
      b.type = 'button'
      b.setAttribute('aria-pressed', l === LANG)
      b.addEventListener('click', () => { if (l === LANG) return; for (const k of ['home:lang', 'pg:lang', 'fg:lang', 'ag:lang', 'nng:lang']) store.set(k, l); location.reload() })
      box.append(b)
    }
    header.append(box)
  }

  // Lean: the bridge at `lean/` beside the site on the server; on this computer the one on port 8092
  // (`?backend=…` in the address sets another, kept; `?backend=` switches back; only on a page of this
  // computer: on the public site a link with ?backend= would send a visitor's proofs elsewhere, for good)
  const BACKEND = (() => {
    const local = !/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
    const served = local ? 'http://127.0.0.1:8092' : new URL('lean/', document.baseURI).href
    if (!local) return served
    try {
      const q = new URLSearchParams(location.search).get('backend')
      if (q !== null) { if (q) localStorage.setItem('nng:backend', q); else localStorage.removeItem('nng:backend') }
      return localStorage.getItem('nng:backend') ?? served
    } catch { return served }
  })()

  // Or Lean on a leangame server (lean4game, its REST API: `doc/server/api.md`), when the site is built
  // with `NNG_SERVER` (`data-server` on the levels, e.g. the proxy https://lean.mathematik.uni-freiburg.de/hhu
  // of the Lean Game Server of the HHU; `data-game`, e.g. leanprover-community/nng4). One Lean instance
  // for the page, started with the first check; a keepalive once a minute while the page is visible
  // and the player active (the server stops an instance after 5 minutes without one), and a stop when
  // the page is left: every instance is a Lean process on the server. A check answered with 404 (the
  // instance is gone) starts a new one.
  const server = () => {
    const r = document.querySelector('.pg-level')
    return r?.dataset.server ? { base: r.dataset.server.replace(/\/$/, ''), game: r.dataset.game || 'leanprover-community/nng4' } : null
  }
  const HHU = () => !!server()
  const LEAN = () => HHU() || !!BACKEND
  const api = path => `${server().base}/api${path}`
  class HttpError extends Error { constructor(status, text) { super(`${status}${text ? ': ' + text : ''}`); this.status = status } }
  async function postJson(path, body) {
    const r = await fetch(api(path), body === undefined ? { method: 'POST' } :
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!r.ok) { let text = ''; try { text = (await r.json()).error ?? '' } catch {}; throw new HttpError(r.status, text) }
    return r.json()
  }
  const KEEPALIVE_MS = 60 * 1000, IDLE_MS = 25 * 60 * 1000
  let instance = null, instanceId = null, lastActivity = Date.now()
  function getInstance() {
    if (instance) return instance
    const p = postJson(`/lean/start/${server().game}`).then(r => { if (instance === p) instanceId = r.id; else stopById(r.id); return r.id })
    instance = p
    p.catch(() => { if (instance === p) instance = null })
    return p
  }
  const forgetInstance = id => { if (instanceId === id) { instance = null; instanceId = null } }
  function stopById(id) {
    const url = api(`/lean/instances/${id}/stop`)
    if (!navigator.sendBeacon(url)) fetch(url, { method: 'POST', keepalive: true }).catch(() => {})
  }
  function stopInstance() { const id = instanceId; instance = null; instanceId = null; if (id) stopById(id) }
  function keepalive() {
    const id = instanceId
    if (!id || document.visibilityState !== 'visible' || Date.now() - lastActivity > IDLE_MS) return
    postJson(`/lean/instances/${id}/keepalive`).catch(e => { if (e.status === 404) forgetInstance(id) })
  }
  async function checkProof(input) {
    for (let attempt = 0; ; attempt++) {
      const id = await getInstance()
      try { return await postJson(`/lean/instances/${id}/check`, input) }
      catch (e) { if (e.status !== 404 || attempt > 0) throw e; forgetInstance(id) }
    }
  }
  function serverLifecycle() {
    if (!HHU()) return
    setInterval(keepalive, KEEPALIVE_MS)
    for (const ev of ['keydown', 'pointerdown']) document.addEventListener(ev, () => { lastActivity = Date.now() }, { capture: true, passive: true })
    document.addEventListener('visibilitychange', keepalive)
    window.addEventListener('pagehide', stopInstance)
  }
  // A proof checked by the server, in the form the game knows from the bridge: for each step the
  // goals as Lean prints them and their errors; for the last step the goals with hovers (the server's
  // tagged text and popups, as the bridge's `game_hovers` gives them) and the hints of each goal.
  async function serverCheck(world, level, lines) {
    let r
    try { r = await checkProof({ world, level, difficulty: 1, inventory: [], tactics: lines, hovers: true, language: LANG }) }
    catch (e) {
      return { error: { message: e.status === 503 ? tr('The game server is busy at the moment. Please try again later.')
        : e.status === 429 ? tr('Too many requests. Please wait a moment.') : tr('Lean cannot be reached: {e}', { e: e.message ?? String(e) }) } }
    }
    const docs = r.hoverDocs ?? []
    const text = g => [...(g.userName ? [`case ${g.userName}`] : []),
      ...g.hyps.map(h => `${h.names.join(' ')} : ${h.type}${h.value != null ? ' := ' + h.value : ''}`), `⊢ ${g.type}`].join('\n')
    const steps = r.steps.map(st => ({ goals: st.goals.map(text), diags: st.diagnostics.map(d => ({ severity: d.severity, message: { text: d.message } })) }))
    const last = r.steps[r.steps.length - 1]
    steps[steps.length - 1].hovers = {
      goals: last.goals.map(g => ({ case: g.userName ?? null, type: g.typeWithHover ?? { text: g.type },
        hyps: g.hyps.map(h => ({ names: h.names, type: h.typeWithHover ?? { text: h.type }, value: h.value != null ? h.valueWithHover ?? { text: h.value } : null })) })),
      hovers: (r.hovers ?? []).map(h => ({ type: h.type ?? null, expr: h.expr ?? null, doc: h.doc != null ? (docs[h.doc] ?? '').split('\n\n')[0] : null })),
    }
    steps[steps.length - 1].info = last.goals.map(g => g.hints ?? [])
    return { steps, completed: r.completed }
  }

  // Lean's names as the player sees them: without the namespace of the game
  const leanText = m => String(m).replace(/\bMyNat\./g, '')
  const cleanGoal = g => g

  // Lean's messages are precise but terse; these explain the most common ones to beginners (as in
  // nng-verso's level.js, in both languages).
  const ADVICE = [
    [/unexpected identifier; expected '\['/, 'With rw, the equations go in square brackets, for example rw [h].', 'Bei rw stehen die Gleichungen in eckigen Klammern, zum Beispiel rw [h].'],
    [/expected '\]'/, 'The closing bracket ] is missing.', 'Die schließende Klammer ] fehlt.'],
    [/Did not find an occurrence of the pattern/, 'The left side of the equation does not occur in the goal as it stands.', 'Die linke Seite der Gleichung kommt im Ziel so nicht vor.'],
    [/motive is not type correct/, 'rw cannot rewrite here.', 'rw kann hier nicht umschreiben.'],
    [/The rfl tactic failed|Tactic `rfl` failed|rfl.*failed/, 'rfl only works if both sides are exactly the same. Rewrite the goal with rw first.', 'rfl geht nur, wenn beide Seiten genau gleich sind. Schreib das Ziel erst mit rw um.'],
    [/[Nn]o goals/, 'There is no goal left.', 'Es ist kein Ziel mehr übrig.'],
    [/Unknown (identifier|constant)/, 'Lean does not know this name.', 'Diesen Namen kennt Lean nicht.'],
    [/type mismatch|Type mismatch/, 'This does not have the type that is needed here.', 'Das hat nicht den Typ, der hier gebraucht wird.'],
    [/unexpected token|expected/, 'Lean cannot read this line: a typo?', 'Lean kann diese Zeile nicht lesen: ein Tippfehler?'],
  ]
  const advice = m => { const a = ADVICE.find(([r]) => r.test(m)); return a ? (LANG === 'de' ? a[2] : a[1]) : '' }

  // On a phone the proof is played without the keyboard (it would cover the screen): the input line is
  // put together by taps (inventory, names of the goal, ⌫), unless the player asks for the keyboard (⌨).
  const PHONE = () => matchMedia('(max-width: 700px)').matches
  const TOUCH = () => matchMedia('(pointer: coarse)').matches || PHONE()
  let KEYBOARD = false
  addEventListener('resize', () => document.querySelectorAll('.pg-proof-input textarea').forEach(i => { i.style.height = 'auto'; i.style.height = `${i.scrollHeight + i.offsetHeight - i.clientHeight}px` }))
  // a small Markdown for the texts of items: `code` and $math$
  const mdNodes = text => String(text ?? '').split(/(`[^`]*`|\$[^$]*\$)/).map((p, k) => k % 2 ? el('code', '', p.slice(1, -1)) : document.createTextNode(p))
  // a text with paragraphs (an empty line between), `code` and $math$
  const mdBlock = text => String(text ?? '').split(/\n\s*\n/).map(p => { const e = el('p'); e.append(...mdNodes(p.replace(/\n/g, ' '))); return e })

  // The hints of nng4 (`Hint` in its levels) come from Lean in English, with the player's names; the
  // German text from nng4's translations (`nng-i18n.json`, see Level.lean), looked up as lean4game
  // does: code spans and math are replaced by placeholders `§n`, and `«{x}»` by the player's names.
  let catalogue = {}
  const loadCatalogue = () => LANG === 'de' ? fetch(new URL('-verso-data/nng-i18n.json', document.baseURI)).then(r => r.ok ? r.json() : {}).then(c => { catalogue = c }).catch(() => {}) : Promise.resolve()
  function translate(text) {
    const blocks = []
    const key = text.replace(/((?<!\\)(`+|\${1,2})([\s\S]*?)\2)/g, m => { blocks.push(m); return `§${blocks.length - 1}` })
    const t = [key.replace(/\\/g, '\\\\'), key, text].map(k => catalogue[k]).find(x => x)
    return t ? t.replace(/(?<!\\)§(\d+)/g, (_, n) => blocks[Number(n)] ?? n) : text
  }
  const hintText = h => !h.rawText ? h.text : translate(h.rawText).replace(/«\{(.*?)\}»/g, (_, v) => h.varNames?.find(x => x[0] === v)?.[1] ?? v)

  // (from the probability game: Lean's abbreviations, the box of an item on hover, the hovers of the goals, the tips)
  const ABBREV = { l: '←', leftarrow: '←', '<-': '←', r: '→', to: '→', '->': '→', rightarrow: '→', and: '∧', or: '∨', not: '¬', neg: '¬',
    ne: '≠', '=n': '≠', le: '≤', ge: '≥', top: '⊤', bot: '⊥', infty: '∞', inf: '∞', mu: 'μ', nu: 'ν', sigma: 'σ', all: '∀', forall: '∀', ex: '∃', exists: '∃',
    in: '∈', notin: '∉', circ: '∘', o: '∘', x: '×', times: '×', up: '↑', '_0': '₀', '_1': '₁', '_2': '₂', '_3': '₃', '_4': '₄' }
  // (`final`: the line is sent, an abbreviation at its end counts too; else only one followed by a space, bracket or comma)
  const unabbrev = (text, final) => text.replace(final ? /\\([A-Za-z_0-9<>=-]+)(?=[\s\[\](),]|$)/g : /\\([A-Za-z_0-9<>=-]+)(?=[\s\[\](),])/g, (m, k) => ABBREV[k] ?? m)

  let HOVER = null
  function hoverShow(chip, sig, text) {
    hoverHide()
    // (a choice bubble is open: it stays on top, no statement box over it, the user 2026-12-19)
    if ([...document.querySelectorAll('.pg-chip-pop')].some(p => p.isConnected && p.offsetParent)) return
    HOVER = document.createElement('div'); HOVER.className = 'pg-chip-peek pg-chip-hover'
    const c = document.createElement('code'); c.className = 'pg-inv-sig'; c.textContent = sig
    const d = document.createElement('div'); d.textContent = text ?? ''
    HOVER.append(c, d); HOVER.chip = chip; document.body.append(HOVER)
    const r = chip.getBoundingClientRect(), w = HOVER.offsetWidth, h = HOVER.offsetHeight
    HOVER.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px'
    HOVER.style.top = (r.bottom + 6 + h < innerHeight ? r.bottom + 6 : Math.max(8, r.top - 6 - h)) + 'px'
  }
  function hoverHide() { HOVER?.remove(); HOVER = null }

  // Hovering over a part of a goal (or tapping it) shows what Lean knows about it, as in VS Code: its
  // type, its form with the implicit arguments, and the docstring of its constant. The bridge sends the
  // goals of the last step as tagged text with these hovers (`hovers` of /check, by the tactic
  // `game_hovers` of Lean/Rules.lean). `g` is the goal as the game has it (its text, cleaned); the
  // tagged text is used only where it gives the same text, else null (the goal as plain text).
  function hoverPre(g, info, i) {
    const goal = info?.goals?.[i], hovers = info?.hovers
    if (!goal || !hovers) return null
    const segs = []
    const walk = (c, tags) => {
      if (c == null) return
      if (c.text !== undefined) segs.push({ t: c.text, tags })
      else if (c.append) c.append.forEach(x => walk(x, tags))
      else if (c.tag) walk(c.tag[1], [...tags, c.tag[0]])
    }
    if (goal.case) segs.push({ t: `case ${goal.case}\n`, tags: [] })
    for (const h of goal.hyps) {
      segs.push({ t: `${h.names.join(' ')} : `, tags: [] }); walk(h.type, [])
      if (h.value) { segs.push({ t: ' := ', tags: [] }); walk(h.value, []) }
      segs.push({ t: '\n', tags: [] })
    }
    segs.push({ t: '⊢ ', tags: [] }); walk(goal.type, [])
    const raw = segs.map(x => x.t).join(''), shown = leanText(g), clean = leanText(cleanGoal(raw))
    if (clean !== shown) return null
    // (the game's cleaning only leaves out characters: which of raw stay)
    const keep = new Uint8Array(raw.length)
    for (let k = 0, j = 0; k < raw.length && j < clean.length; k++) if (raw[k] === clean[j]) { keep[k] = 1; j++ }
    const pre = el('pre', 'pg-hv-goal')
    const open = [{ node: pre, tag: null }]
    let at = 0
    for (const x of segs) {
      let common = 0
      while (common < x.tags.length && common + 1 < open.length && open[common + 1].tag === x.tags[common]) common++
      open.length = common + 1
      for (const t of x.tags.slice(common)) {
        const span = el('span', 'pg-hv'); span.dataset.h = t
        open[open.length - 1].node.append(span); open.push({ node: span, tag: t })
      }
      let text = ''
      for (const ch of x.t) { if (keep[at]) text += ch; at += ch.length }
      if (text) open[open.length - 1].node.append(text)
    }
    pre.hovers = hovers
    return pre
  }
  // the popup, one for the page
  let hoverPop = null, hoverAt = null
  function showHover(span) {
    const h = span.closest('.pg-hv-goal')?.hovers?.[Number(span.dataset.h)]
    if (!h) return hideHover()
    hoverPop ??= document.body.appendChild(el('div', 'pg-hover-pop'))
    hoverAt?.classList.remove('pg-hv-at')
    hoverAt = span; span.classList.add('pg-hv-at')
    hoverPop.replaceChildren()
    const head = el('div', 'pg-hover-head')
    head.append(el('code', '', leanText(h.expr ?? span.textContent)))
    if (h.type) head.append(el('span', 'pg-hover-type', ' : '), el('code', '', leanText(h.type)))
    hoverPop.append(head)
    if (h.doc) {
      const doc = el('div', 'pg-hover-doc')
      h.doc.split(/(`[^`]*`)/).forEach((part, k) => doc.append(k % 2 ? el('code', '', part.slice(1, -1)) : part))
      hoverPop.append(doc)
    }
    hoverPop.hidden = false
    const r = span.getBoundingClientRect(), w = Math.min(window.innerWidth - 16, 448)
    hoverPop.style.maxWidth = `${w}px`
    hoverPop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`
    const below = r.bottom + 6, height = hoverPop.offsetHeight
    hoverPop.style.top = `${below + height < window.innerHeight - 8 ? below : Math.max(8, r.top - height - 6)}px`
  }
  function hideHover() {
    if (hoverPop) hoverPop.hidden = true
    hoverAt?.classList.remove('pg-hv-at'); hoverAt = null
  }
  // (with the mouse: after a moment over the part, as a tooltip)
  let hoverTimer = null
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return
    clearTimeout(hoverTimer)
    const span = e.target.closest?.('.pg-hv')
    if (span) hoverTimer = setTimeout(() => { if (span.isConnected && span.matches(':hover')) showHover(span) }, 300)
    else if (hoverAt) hideHover()
  })
  // (on a phone: tap a part; a tap elsewhere closes it)
  document.addEventListener('click', e => {
    const span = e.target.closest?.('.pg-hv')
    if (span && span !== hoverAt) showHover(span); else hideHover()
  })
  window.addEventListener('scroll', hideHover, { capture: true, passive: true })

  // A tip as speech bubbles, one after the other. Nothing is dimmed and the board stays playable: a
  // tap beside the bubble closes it (and still does what it does). A bubble at something of the proof
  // (an item, the gap) stands right below or above it; one at something of the board stands right
  // beside it, the thing ringed (on a large screen); a bubble with nothing to point at, and one at the board
  // on a phone, is a strip in the stage: above the board on a large screen, above the tool bar
  // on a phone; the board makes room for it. ✕ or Escape close them all; Next goes on. (a tip asked
  // for while one is open goes after it: a level in Lean only has its text, then its proof)
  let tour = null
  function tipBox(head, steps, done = () => {}) {
    steps = steps.filter(s => s.nodes.length)
    if (!steps.length) { done(); return }
    if (tour) { tour.add(steps, done); return }
    const overlay = el('div', 'pg-tip-overlay'), spot = el('div', 'pg-tip-spot'), tail = el('div', 'pg-tip-tail'), card = el('div', 'pg-tip-card')
    const top = el('div', 'pg-tip-top'), title = el('div', 'pg-tip-head'), x = el('button', 'pg-tip-x', '✕'), body = el('div', 'pg-tip-body')
    const foot = el('div', 'pg-tip-foot'), count = el('span', 'pg-tip-count'), ok = el('button', 'pg-tip-ok')
    const stage = document.querySelector('.pg-stage'), strip = el('div', 'pg-tip-strip')
    x.type = ok.type = 'button'; x.setAttribute('aria-label', tr('Close'))
    const dones = [done]
    let i = 0
    const M = 12, GAP = 14, PAD = 4
    const shown = a => !!a && !!(a.offsetParent || (a instanceof SVGElement && a.getClientRects().length))
    let moved = false
    const place = ev => {
      if (moved || (ev?.target instanceof Node && card.contains(ev.target))) return
      // (the text of a world, before its first level: the whole screen)
      card.classList.toggle('pg-tip-full', !!steps[i].full)
      overlay.classList.toggle('pg-tip-overlay-full', !!steps[i].full)
      if (steps[i].full) {
        strip.remove(); if (card.parentNode !== overlay) overlay.append(card)
        card.classList.remove('pg-tip-in-strip'); card.style.maxHeight = card.style.maxWidth = ''
        // (it covers the stage below its title and dots: the header, the map of the worlds and the dots of
        // the levels stay visible, to go elsewhere)
        const st = stage?.getBoundingClientRect(), head = stage?.querySelector(':scope > .pg-stage-top')?.getBoundingClientRect()
        card.style.left = st ? `${Math.max(0, st.left - 8)}px` : ''
        card.style.top = head ? `${Math.max(0, head.bottom + 4)}px` : ''
        spot.hidden = tail.hidden = true
        return
      }
      const a = steps[i].anchor?.(), has = shown(a)
      // (a tip in the proof, at an item, the gap or the statement: right at it, on a phone too)
      const near = has && !!a.closest('.pg-proof')
      // (the strip: where the bubble goes when it is one)
      // (an item of the inventory or a key on a large screen: the tip in the left column too, the item lit;
      // beside it, the bubble lay over the input line, the user 2026-12-19)
      const side = has && WIDE.matches && !!a.closest('.pg-inventory, .pg-keys')
      if (stage && (!has || side || (!WIDE.matches && !near))) {
        const at = WIDE.matches ? stage.querySelector(':scope > .pg-stage-top') : stage.querySelector(':scope > .pg-status')
        if (at && (WIDE.matches ? at.nextElementSibling !== strip : at.previousElementSibling !== strip)) WIDE.matches ? at.after(strip) : at.before(strip)
        if (card.parentNode !== strip) strip.append(card)
        card.classList.add('pg-tip-in-strip'); card.style.left = card.style.top = card.style.maxHeight = card.style.maxWidth = ''
        tail.hidden = true
      } else {
        strip.remove()
        if (card.parentNode !== overlay) overlay.append(card)
        card.classList.remove('pg-tip-in-strip')
      }
      const r = has ? a.getBoundingClientRect() : null
      const W = document.documentElement.clientWidth, H = innerHeight
      const on = r && r.width > 0 && r.bottom > 0 && r.top < H
      spot.hidden = !on
      if (on) Object.assign(spot.style, { left: `${r.left - PAD}px`, top: `${r.top - PAD}px`, width: `${r.width + 2 * PAD}px`, height: `${r.height + 2 * PAD}px` })
      if (card.parentNode === strip) return
      card.style.maxWidth = ''
      if (!on) {
        // (no stage, or the thing is not on the screen: in the middle)
        tail.hidden = true
        card.style.maxHeight = `${H - 2 * M}px`
        card.style.left = `${Math.max(M, (W - card.offsetWidth) / 2)}px`; card.style.top = `${Math.max(M, (H - card.offsetHeight) / 2)}px`
        return
      }
      tail.hidden = false
      // right beside the thing, where there is more room (it may cover a part of the board); else below
      // or above it
      const cy = r.top + r.height / 2, R = r.right, L = r.left
      const right = W - R - GAP - M, left = L - GAP - M
      if (!near && Math.max(right, left) >= 260) {
        const toRight = right >= left
        card.style.maxWidth = `${Math.min(576, toRight ? right : left)}px`; card.style.maxHeight = `${H - 2 * M}px`
        const w = card.offsetWidth, h = card.offsetHeight
        const y = Math.min(Math.max(M, cy - h / 2), H - M - h)
        card.style.left = `${toRight ? R + GAP : L - GAP - w}px`; card.style.top = `${y}px`
        tail.style.left = `${(toRight ? R + GAP : L - GAP) - 9}px`
        tail.style.top = `${Math.min(Math.max(y + 14, cy - 9), y + h - 32)}px`
        return
      }
      const below = H - r.bottom - GAP - M, above = r.top - GAP - M
      const down = below >= card.offsetHeight || below >= above
      card.style.maxHeight = `${Math.max(120, down ? below : above)}px`
      const w = card.offsetWidth, h = card.offsetHeight, cx = r.left + r.width / 2
      const l = Math.min(Math.max(M, cx - w / 2), W - M - w)
      card.style.left = `${l}px`; card.style.top = `${down ? r.bottom + GAP : r.top - GAP - h}px`
      tail.style.left = `${Math.min(Math.max(l + 18, cx), l + w - 18) - 9}px`
      tail.style.top = `${down ? r.bottom + GAP - 9 : r.top - GAP - 9}px`
    }
    // (a bubble beside its thing can be moved, by its title bar: it then stays where it was put, until Next)
    top.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || x.contains(ev.target) || card.parentNode === strip || card.classList.contains('pg-tip-full')) return
      ev.preventDefault()
      const r = card.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top
      top.setPointerCapture(ev.pointerId)
      const move = e => {
        moved = true; tail.hidden = true
        const W = document.documentElement.clientWidth, H = innerHeight
        card.style.left = `${Math.min(Math.max(0, e.clientX - dx), W - 40)}px`
        card.style.top = `${Math.min(Math.max(0, e.clientY - dy), H - 40)}px`
      }
      const up = () => { top.removeEventListener('pointermove', move); top.removeEventListener('pointerup', up); top.removeEventListener('pointercancel', up) }
      top.addEventListener('pointermove', move); top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up)
    })
    const show = k => {
      i = k; moved = false
      const s = steps[i]
      title.textContent = '💡 ' + (s.head ?? head)
      body.replaceChildren(...s.nodes); body.scrollTop = 0
      count.textContent = steps.length > 1 ? `${i + 1} / ${steps.length}` : ''
      ok.textContent = i < steps.length - 1 ? tr('Next ›') : tr('Got it')
      place()
      s.anchor?.()?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      place(); requestAnimationFrame(() => closed || place()); setTimeout(() => closed || place(), 250)
    }
    let closed = false
    const close = () => {
      closed = true; tour = null; overlay.remove(); strip.remove()
      document.removeEventListener('keydown', esc); document.removeEventListener('pointerdown', beside, true)
      removeEventListener('resize', place); document.removeEventListener('scroll', place, true)
      dones.forEach(f => f())
    }
    const esc = ev => { if (ev.key === 'Escape') close() }
    const beside = ev => { if (!card.contains(ev.target)) close() }
    x.addEventListener('click', close)
    ok.addEventListener('click', () => (i < steps.length - 1 ? show(i + 1) : close()))
    document.addEventListener('keydown', esc); addEventListener('resize', place); document.addEventListener('scroll', place, true)
    top.append(title, x)
    foot.append(count, ok)
    card.append(top, body, foot)
    overlay.append(spot, tail)
    document.body.append(overlay)
    tour = { add: (more, d) => { steps.push(...more); dones.push(d); show(i) } }
    show(0)
    // (the tap that opened the tip is over; from now on a tap beside it closes it)
    setTimeout(() => document.addEventListener('pointerdown', beside, true), 0)
    ok.focus({ preventScroll: true })
  }

  // ---------------------------------------------------------------- a level: its proof

  class Proof {
    constructor(root, k, onChange) {
      this.root = root; this.k = k; this.onChange = onChange
      this.world = root.dataset.world; this.levelNo = Number(root.dataset.level)
      this.key = `nng:${this.world}:${this.levelNo}`
      this.statement = root.dataset.statement ?? ''
      this.context = root.dataset.context ?? ''
      try { this.items = JSON.parse(root.dataset.items ?? '[]') } catch { this.items = [] }
      this.allowed = new Set((root.dataset.allowed ?? '').split(',').filter(Boolean))
      this.locked = new Set((root.dataset.locked ?? '').split(',').filter(Boolean))
      this.lines = []
      try { this.lines = JSON.parse(store.get(this.key + ':lines') ?? '[]') } catch {}
      this.goals = null; this.states = null; this.error = ''; this.failed = null; this.busy = false; this.session = null
      this.done = false; this.view = null; this.typed = ''
      this.box = el('section', 'pg-proof')
      root.append(this.box)
    }
    get proved() { return store.get(this.key + ':done') === '1' }
    get canUndo() { return !this.busy && this.lines.length > 0 }
    get title() { return (LANG === 'de' && this.root.dataset.titleDe) || this.root.dataset.title || '' }
    texts(kind) { return [...this.root.querySelectorAll(`:scope > .pg-text > .pg-${kind}`)].filter(e => e.lang === LANG) }
    status() {
      if (this.done) return tr('goals accomplished 🎉')
      if (this.busy) return tr('Lean is checking …')
      if (this.error) return ''
      if (!this.lines.length) return tr('Type a tactic, or tap one in the inventory.')
      const n = this.goals?.length ?? 0
      return n === 1 ? tr('One goal left.') : tr('{n} goals left.', { n })
    }
    async post(path, body) {
      let last = ''
      for (let k = 0; k < 10; k++) {
        if (k) await new Promise(res => setTimeout(res, 2000))
        try {
          const r = await fetch(BACKEND.replace(/\/$/, '') + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          if (r.status < 500) { const t = await r.text(); try { return JSON.parse(t) } catch { last = `HTTP ${r.status}` } }
          else last = `HTTP ${r.status}`
        } catch (e) { last = String(e) }
      }
      throw new Error(last)
    }
    // the statement as Lean gets it: the game knows the theorem already, so as an example
    get leanStatement() { return this.statement.replace(/^\s*(theorem|lemma)\s+\S+/, 'example') }
    async begin() {
      if (!LEAN()) { this.render(); return }
      this.busy = true; this.render()
      try {
        if (HHU()) { if (await this.check(this.lines, true) || this.states) this.session = 'server' }
        else {
          const r = await this.post('/start', { context: this.context, statement: this.leanStatement })
          if (r.error) { this.error = r.error.message; this.goals = null }
          else { this.session = r.session; this.goals = r.state.goals.map(cleanGoal); await this.check(this.lines, true) }
        }
      } catch (e) { this.error = tr('Lean cannot be reached: {e}', { e: String(e) }) }
      this.busy = false; this.render(); this.onHints?.()
    }
    // Lean on `lines`: the bridge (the REPL) or the server, in one form (steps with the goals as text)
    async leanOn(lines) {
      if (HHU()) return serverCheck(this.world, this.levelNo, lines)
      const sent = lines.join('\n')
      const info = `game_hints "${this.world}" ${this.levelNo}`
      let r = await this.post('/check', { session: this.session, proof: sent, hovers: true, info })
      // (Lean on the server has forgotten the proof, after a restart: start it anew and ask once more)
      if (r.error?.kind === 'session') {
        const s = await this.post('/start', { context: this.context, statement: this.leanStatement })
        if (s.error) return s
        this.session = s.session
        r = await this.post('/check', { session: this.session, proof: sent, hovers: true, info })
      }
      if (r.error) return r
      for (const st of r.steps) st.goals = st.goals.map(g => g.goal.text)
      return r
    }
    // Lean on the proof `lines`: on success they become the proof, else the error is shown
    async check(lines, quiet = false) {
      const r = await this.leanOn(lines)
      if (r.error) { this.error = r.error.message; return false }
      this.hoverInfo = r.steps[r.steps.length - 1].hovers ?? null
      // (the hints of nng4 for the goal now: those of the first goal; see hintText)
      this.hints = r.steps[r.steps.length - 1].info?.[0] ?? []
      const bad = r.steps.flatMap(s => s.diags.filter(d => d.severity === 1).map(d => d.message.text))
      if (bad.length) {
        this.error = bad[0]
        // (restoring saved lines: keep those before the first that fails)
        if (quiet) {
          const i = r.steps.findIndex(st => st.diags.some(d => d.severity === 1)), k = Math.max(1, i < 0 ? r.steps.length : i)
          this.lines = lines.slice(0, k - 1); this.goals = r.steps[k - 1].goals.map(g => cleanGoal(g))
          this.states = r.steps.slice(0, k).map(st => st.goals.map(g => cleanGoal(g)))
        }
        return false
      }
      this.lines = lines; this.error = ''
      this.goals = r.steps[r.steps.length - 1].goals.map(g => cleanGoal(g))
      this.states = r.steps.map(st => st.goals.map(g => cleanGoal(g)))
      if (this.view >= this.states.length - 1) this.view = null
      store.set(this.key + ':lines', JSON.stringify(lines))
      this.done = r.completed
      if (r.completed && !this.proved) { store.set(this.key + ':done', '1'); this.onChange?.() }
      return true
    }
    // the rules of the level: only its tactics, and no theorem that is still locked
    refuse(line) {
      const tactic = line.replace(/^\s*·\s*/, '').trim()
      if (!tactic || tactic.startsWith('--')) return null
      if (/\b(sorry|admit)\b/.test(tactic)) return tr('`sorry` is not allowed.')
      if (this.allowed.size) for (const part of tactic.split(/<;>|;/)) {
        const words = part.trim().split(/\s+/)
        const name = words[0] === 'repeat' && words[1] ? words[1] : words[0]
        if (name && !this.allowed.has(name)) return tr('The tactic {x} is not available in this level.', { x: name })
      }
      for (const id of tactic.match(/[A-Za-z_][\w.']*/g) ?? [])
        if (this.locked.has(id)) return tr('The theorem {x} is not available in this level.', { x: id })
      return null
    }
    async run() {
      let line = unabbrev(this.input?.value ?? '', true).trim()
      const open = (line.match(/\[/g) ?? []).length - (line.match(/\]/g) ?? []).length
      if (open > 0) line += ']'.repeat(open)
      this.choice = null
      if (!line || this.busy || this.done) return
      if (!this.session) {
        if (!LEAN()) return
        await this.begin()
        if (!this.session) { this.failed = line; this.error ||= tr('Lean cannot be reached: {e}', { e: '' }); this.render(); return }
      }
      const no = this.refuse(line)
      this.failed = null
      if (no) { this.error = no; this.failed = line; this.typed = ''; this.render(); return }
      this.busy = true; this.render()
      try { const ok = await this.check([...this.lines, line]); if (!ok) this.failed = line; this.typed = '' } catch (e) { this.error = tr('Lean cannot be reached: {e}', { e: String(e) }) }
      this.busy = false; this.render(); this.input?.focus({ preventScroll: true }); this.reveal()
      this.onHints?.()
    }
    async back() {
      if (this.busy || !this.lines.length) return
      this.busy = true; this.error = ''; this.failed = null; this.render()
      try { await this.check(this.lines.slice(0, -1)) } catch (e) { this.error = tr('Lean cannot be reached: {e}', { e: String(e) }) }
      this.done = false; this.busy = false; this.render()
    }
    async cut(k) {
      if (this.busy || k < 1 || k > this.lines.length) return
      this.busy = true; this.error = ''; this.failed = null; this.choice = null; this.view = null; this.typed = ''; this.render()
      try { await this.check(this.lines.slice(0, k - 1)) } catch (e) { this.error = tr('Lean cannot be reached: {e}', { e: String(e) }) }
      this.done = false; this.busy = false; this.render(); this.input?.focus({ preventScroll: true }); this.reveal()
    }
    async restart() {
      if (this.busy || !this.lines.length) return
      this.busy = true; this.error = ''; this.failed = null; this.typed = ''; this.render()
      try { await this.check([]) } catch (e) { this.error = tr('Lean cannot be reached: {e}', { e: String(e) }) }
      this.done = false; this.busy = false; this.render(); this.input?.focus({ preventScroll: true })
    }
    atStart() { return !this.lines.length && !this.error && !this.failed && !this.done }
    reveal() { const m = this.box.querySelector('.pg-proof-scroll'); if (m) m.scrollTop = this.atStart() ? 0 : m.scrollHeight }
    // The steps of the proof, as in the Natural Number Game: each line with the goal after it; after a
    // line that splits the goal (induction, cases), the lines on each new goal one step further in.
    steps() {
      const st = this.states ?? [], out = []
      let open = (st[0] ?? []).map(() => ({ depth: 0, fresh: false }))
      this.lines.forEach((line, j) => {
        const before = st[j] ?? [], after = st[j + 1] ?? [], g = open[0] ?? { depth: 0, fresh: false }
        const m = Math.max(0, after.length - before.length + 1)
        const kids = Array.from({ length: m }, () => ({ depth: m > 1 ? g.depth + 1 : g.depth, fresh: m > 1 }))
        const tag = /^case\s+(\S+)/.exec(before[0] ?? '')?.[1]
        out.push({ k: j + 1, line, depth: g.depth, bullet: g.fresh, tag: before.length > 1 || g.depth ? tag : null,
          of: before.length > 1 ? before.length : 0, before: before.length, after: after.length })
        open = [...kids, ...open.slice(1)]
        if (open.length !== after.length) open = after.map((_, i) => open[i] ?? { depth: 0, fresh: false })
      })
      return out
    }
    // the names in the goal now, with their types (`x y : ℕ` gives x and y)
    vars() {
      const out = []
      for (const l of String(this.goals?.[0] ?? '').split('\n')) {
        if (/^\s*⊢/.test(l)) break
        const m = /^\s*([^:⊢]+?)\s*:\s*(.+)$/.exec(l)
        if (m && !/^case\b/.test(l)) for (const n of m[1].split(/\s+/)) if (n) out.push({ name: n, type: m[2].trim() })
      }
      return out
    }
    fresh(...want) { const taken = new Set(this.vars().map(v => v.name)); return want.find(n => !taken.has(n)) ?? want[0] + '₁' }
    put(text) {
      const v = this.input?.value ?? ''
      this.choice = null; this.caret = null
      this.input.value = this.typed = /<;>\s*$/.test(v) ? v.replace(/\s*$/, ' ') + text : text
      this.render(); this.input?.focus({ preventScroll: true })
      if (/^(rfl|decide|trivial|tauto)$/.test(text)) this.run()
    }
    nothing(text) { this.choice = null; this.error = text; this.render() }
    ask(from, options) {
      if (options.length === 1) return this.put(options[0].text)
      this.choice = { from, options }; this.render()
    }
    // a tapped tactic into the input: whole when it needs nothing more, with a choice when it needs a
    // name (induction n or induction m), else its start (rw [, apply …) for the theorems to come
    tapTactic(it) {
      const vs = this.vars(), nats = vs.filter(x => /^(ℕ|MyNat)$/.test(x.type)), hyps = vs.filter(x => !/^(ℕ|MyNat|Type|Prop)$/.test(x.type))
      switch (it.name) {
        // (induction b with d hd, and with the other numbers let free: generalizing c, also all at once;
        // the agent who played it through with the mouse could not type generalizing)
        case 'induction': {
          const ns = nats.map(x => x.name), gens = o => [...o.map(y => [y]), ...(o.length > 1 ? [o] : [])]
          return ns.length ? this.ask(it.name, ns.flatMap(x => { const base = `induction ${x} with ${x === 'd' ? 'e' : 'd'} hd`; return [{ label: x, text: base }, ...gens(ns.filter(y => y !== x)).map(g => ({ label: `${x} generalizing ${g.join(' ')}`, text: `${base} generalizing ${g.join(' ')}` }))] })) : this.nothing(tr('No variable in this goal for induction.'))
        }
        // (cases with names: a number (a), ∧ and ∨ (h1 h2), ≤ and ∃ (the witness and its fact, c hc): without
        // names Lean calls them c✝, h✝, and no tap reaches them)
        case 'cases': return vs.length ? this.ask(it.name, [...hyps, ...nats].map(x => ({ label: x.name, text: `cases ${x.name}` + (/^(ℕ|MyNat)$/.test(x.type) ? ` with ${this.fresh('a', 'b', 'c')}` : /^∃|≤/.test(x.type) ? ` with ${this.fresh('c', 'e', 'k')} ${this.fresh('hc', 'he', 'hk')}` : /∧|∨/.test(x.type) ? ` with ${this.fresh('h1', 'h3')} ${this.fresh('h2', 'h4')}` : '') }))) : this.put('cases ')
        case 'intro': return this.put(`intro ${this.fresh('h', 'h2', 'h3', 'x')}`)
        case 'have': return this.put(`have ${this.fresh('h2', 'h3', 'h4')} : `)
        case 'rw': return this.put('rw [')
        case 'nth_rewrite': return this.put('nth_rewrite 2 [')
        case 'repeat': return this.put('repeat rw [')
        case 'exact': case 'apply': case 'use': case 'contrapose!': return this.put(it.name + ' ')
        default: {
          const ins = (it.insert || it.name).replace(/\$[+_\w]*.*$/, '').trimEnd()
          return this.put(ins.includes(' ') || /[\[(]$/.test(ins) ? ins + (/[\[(]$/.test(ins) ? '' : ' ') : ins)
        }
      }
    }
    // A tapped theorem: into open brackets (rw [ …), after apply or exact; else it starts a line: with
    // which tactic, the player chooses (rw, apply, exact, those of the level).
    tapRule(it) {
      const v = this.input?.value ?? '', n = it.name, t = v.replace(/\s+$/, '')
      // (the caret in open parentheses, rw [foo (▏)]: the rule goes in there, as an argument)
      if (this.caret != null && this.caret < v.length && /\([^()]*$/.test(v.slice(0, this.caret))) return this.putTerm(n)
      this.choice = null; this.caret = null
      const set = x => { this.input.value = this.typed = x; this.render(); this.input?.focus({ preventScroll: true }) }
      if (/\[[^\]]*$/.test(v)) {
        if (/[\[←]$/.test(t)) return set(t + (t.endsWith('←') ? ' ' : '') + n)
        if (/,$/.test(t)) return set(t + ' ' + n)
        if (/ $/.test(v)) return set(v + n)
        return set(t + ', ' + n)
      }
      if (/^(apply|exact|use)$/.test(t) || /:=$/.test(t)) return set(`${t} ${n}`)
      if (/\[[^\]]*\S[^\]]*\]$/.test(t)) return set(t.replace(/\s*\]$/, `, ${n}]`))
      const ways = [['rw', `rw [${n}]`], ['apply', `apply ${n}`], ['exact', `exact ${n}`]].filter(([k]) => this.allowed.has(k))
      // (at an assumption: rw [t] at h, apply t at h, one way for each assumption that is a statement; the
      // agent who played it through had to drag `at` letter by letter out of a text)
      const facts = this.vars().filter(x => /^[A-Za-z]\w*'?$/.test(x.name) && /[=≠≤<∧∨¬→∃]|^(False|True)$/.test(x.type)).map(x => x.name)
      for (const k of ['apply', 'rw']) if (this.allowed.has(k)) {
        const j = ways.findIndex(([w]) => w === k)
        ways.splice(j + 1, 0, ...facts.map(h => [`${k} at ${h}`, k === 'rw' ? `rw [${n}] at ${h}` : `apply ${n} at ${h}`]))
      }
      if (ways.length > 1) { this.choice = { from: n, options: ways.map(([label, text]) => ({ label, text })) }; return this.render() }
      this.put(ways[0]?.[1] ?? `rw [${n}]`)
    }
    choicePop() {
      hoverHide()
      const pop = el('span', 'pg-chip-pop')
      for (const o of this.choice.options) {
        const c = el('button', 'pg-chip pg-chip-choice', o.label); c.type = 'button'; c.title = o.text
        c.addEventListener('click', () => this.put(o.text))
        pop.append(c)
      }
      const x = el('button', 'pg-chip-x', '✕'); x.type = 'button'; x.addEventListener('click', () => { this.choice = null; this.render() })
      pop.append(x)
      return pop
    }
    // (at the caret: the chips and ⌫ work on what is before it and keep what is after it; no caret set, or
    // at the end: at the end)
    atCaret() { const v = this.input?.value ?? '', c = this.caret; return c == null || c >= v.length ? [v, ''] : [v.slice(0, c), v.slice(c)] }
    around(head, tail) {
      const glue = tail && head && !/\s$/.test(head) && !/^[\s\]),]/.test(tail) ? ' ' : ''
      this.input.value = this.typed = head + glue + tail; this.caret = tail ? head.length : null
      this.render(); if (tail) this.input?.focus({ preventScroll: true })
    }
    // (the key (…): parentheses for an argument after the last rule, rw [foo (▏)], exact foo (▏), the caret
    // inside, so that what is tapped next goes in there; it replaced ␣, whose parentheses came only with
    // a rule tapped after it, the user 2026-12-19)
    openArg() {
      const [v, tail] = this.atCaret(), r = v.replace(/\s+$/, '')
      this.choice = null
      if (!r) return
      const closed = !tail && /^(.*\S)\s*\]$/.exec(r)
      if (closed && /\[[^\]]*\S/.test(r) && !/[\[,←]$/.test(closed[1])) return this.around(`${closed[1]} (`, ')]')
      this.around(`${r} (`, `)${tail}`)
    }
    putTerm(t) {
      const [v, tail] = this.atCaret(), r = v.replace(/\s+$/, '')
      this.choice = null
      const set = x => this.around(x, tail)
      // (at, after rw [t: the bracket closed first, rw [t] at)
      if (t === 'at') return set((/\[[^\]]*$/.test(r) ? r.replace(/,$/, '') + ']' : r) + ' at ')
      if (t === 'with') return set(r + ' with ')
      if (t === '←') {
        if (!r) return set('rw [← ')
        if (/\[[^\]]*$/.test(v)) return set(/[\[,]$/.test(r) ? r + (r.endsWith(',') ? ' ' : '') + '← ' : r + ', ← ')
        if (/\]$/.test(r)) return set(r.replace(/\s*\]$/, ', ← '))
        return
      }
      if (t === ' ') return set(r + ' ')
      set(/(^|[\[(]|←)$/.test(r) ? r + (r.endsWith('←') ? ' ' : '') + t : r + ' ' + t)
    }
    erase() {
      const [h, tail] = this.atCaret(), rest = h.replace(/\s+$/, '').replace(/(<;>|[\w.'₀-₉!?]+|.)$/u, '').replace(/\s+$/, '')
      this.choice = null
      this.around(rest, !tail ? '' : rest ? tail.replace(/^\s*/, ' ') : tail.replace(/^\s+/, ''))
    }
    // the keys: the names of the goal, ←, a space, ⌫, clear, and on a touch screen ⌨ (the keyboard after all)
    keys() {
      const box = el('div', 'pg-keys')
      const key = (label, title, f, cls = '') => { const b = el('button', 'pg-key' + cls, label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.disabled = this.busy; b.addEventListener('click', f); box.append(b); return b }
      const names = [...new Set(this.vars().map(v => v.name).filter(n => !/^inst/.test(n) && !/✝/.test(n)))]
      for (const n of names) key(n, n, () => this.putTerm(n), ' pg-key-name')
      // (numbers, + and *, at and with: for use 0, nth_rewrite 2, have h2 : a + 1 = …, rw [t] at h, cases h with
      // c hc; the agent who played it through with the mouse found none of them as a key)
      const goal = String(this.goals?.[0] ?? '')
      const nums = [...new Set(['0', '1', ...(goal.match(/(?<![\w₀-₉.✝])\d+(?![\w₀-₉])/g) ?? [])])].sort((a, b) => a - b).slice(0, 4)
      for (const n of [...nums, '+', '*']) key(n, n, () => this.putTerm(n), ' pg-key-name')
      key('at', tr('at an assumption: rw [t] at h'), () => this.putTerm('at'), ' pg-key-name')
      key('with', tr('with names: cases h with c hc'), () => this.putTerm('with'), ' pg-key-name')
      key('←', tr('backwards (in rw)'), () => this.putTerm('←'), ' pg-key-name pg-key-back')
      key('(…)', tr('An argument in parentheses'), () => this.openArg(), ' pg-key-name')
      key('⌫', tr('Delete the last word'), () => this.erase(), ' pg-key-op')
      key('✕', tr('Clear the input'), () => { this.choice = null; this.input.value = this.typed = ''; this.render() }, ' pg-key-op')
      if (TOUCH()) key('⌨', tr(KEYBOARD ? 'No keyboard' : 'Keyboard'), () => { KEYBOARD = !KEYBOARD; this.render(); if (KEYBOARD) this.input?.focus() }, ' pg-key-op' + (KEYBOARD ? ' pg-on' : ''))
      return box
    }

    render() {
      if (HOVER && this.box.contains(HOVER.chip)) hoverHide()
      if (this.root.hidden) return
      const head = el('h3', 'pg-proof-head', tr('Proof'))
      const stmt = el('pre', 'pg-proof-statement', this.statement)
      const parts = [stmt]
      if (!LEAN()) {
        parts.push(el('div', 'pg-info pg-warn', tr('The proof needs Lean, which cannot be reached here.')))
        const main = el('div', 'pg-proof-main'); main.append(...parts); this.box.replaceChildren(main)
        return
      }
      // the lines so far, each with the goal after it, and the goals now
      const hist = el('ol', 'pg-proof-steps')
      const goalLine = g => { const t = leanText(g), i = t.indexOf('⊢'); return i < 0 ? t : t.slice(i) }
      const brief = gs => {
        const b = el('div', 'pg-step-brief')
        if (!gs.length) { b.append(el('span', 'pg-step-qed', tr('no goals'))); return b }
        b.append(el('pre', '', goalLine(gs[0])))
        if (gs.length > 1) b.append(el('span', 'pg-step-more', tr('+ {n} more', { n: gs.length - 1 })))
        return b
      }
      const full = gs => {
        const f = el('div', 'pg-step-full')
        if (!gs.length) f.append(el('span', 'pg-step-qed', tr('no goals')))
        gs.forEach((g, i) => { const b = el('div', 'pg-goal' + (i ? ' pg-goal-later' : '')); if (gs.length > 1) b.append(el('div', 'pg-goal-no', tr('goal {i} of {n}', { i: i + 1, n: gs.length }))); b.append(el('pre', '', leanText(g))); f.append(b) })
        return f
      }
      const sts = this.states ?? []
      const toggle = k => { this.view = this.view === k ? null : k; this.keepScroll = true; this.render(); this.keepScroll = false }
      if (this.lines.length && sts[0]) {
        const li = el('li', 'pg-step pg-step-start' + (this.view === 0 ? ' pg-step-open' : ''))
        const h = el('div', 'pg-step-head'); h.append(el('span', 'pg-step-no', '0'), el('span', 'pg-step-start-label', tr('the statement')))
        h.addEventListener('click', () => toggle(0))
        const b0 = this.view === 0 ? full(sts[0]) : brief(sts[0]); b0.addEventListener('click', () => toggle(0)); li.append(h, b0)
        hist.append(li)
      }
      for (const s of this.steps()) {
        const last = s.k === this.lines.length
        const li = el('li', 'pg-step' + (last ? ' pg-step-last' : '') + (this.view === s.k ? ' pg-step-open' : ''))
        li.style.setProperty('--pg-depth', String(s.depth))
        const h = el('div', 'pg-step-head')
        h.append(el('span', 'pg-step-no', String(s.k)), el('code', 'pg-step-code', (s.bullet ? '· ' : '') + s.line))
        if (s.tag) h.append(el('span', 'pg-step-tag', s.tag))
        else if (s.of) h.append(el('span', 'pg-step-tag', tr('goal 1 of {n}', { n: s.of })))
        if (s.after > s.before) h.append(el('span', 'pg-step-note', tr('→ {n} goals', { n: s.after })))
        else if (s.after < s.before && s.after > 0) h.append(el('span', 'pg-step-note pg-step-closed', tr('✓ goal closed, {n} left', { n: s.after })))
        else if (s.after === 0 && sts.length > s.k) h.append(el('span', 'pg-step-note pg-step-closed', '✓'))
        const x = el('button', 'pg-step-x', '✕'); x.type = 'button'; x.disabled = this.busy
        x.title = tr('Remove the proof from this line on'); x.setAttribute('aria-label', x.title)
        x.addEventListener('click', ev => { ev.stopPropagation(); this.cut(s.k) })
        h.append(x)
        li.append(h)
        if (!last && sts[s.k]) { h.addEventListener('click', () => toggle(s.k)); const b = this.view === s.k ? full(sts[s.k]) : brief(sts[s.k]); b.addEventListener('click', () => toggle(s.k)); li.append(b) }
        hist.append(li)
      }
      hideHover()
      const goals = el('div', 'pg-goals'), later = el('div', 'pg-goals pg-goals-later')
      if (this.done) {
        const box = el('div', 'pg-proof-done', tr('goals accomplished 🎉'))
        goals.append(box)
        const concl = this.texts('concl').map(n => { const c = n.cloneNode(true); c.classList.add('pg-concl-shown'); return c })
        if (concl.length) goals.append(...concl)
        const next = el('button', 'pg-next', tr('Next ›')); next.type = 'button'
        next.addEventListener('click', () => this.onNext?.())
        goals.append(next)
      } else if (this.goals) this.goals.forEach((g, i) => {
        const box = el(i ? 'details' : 'div', 'pg-goal' + (i ? ' pg-goal-later' : this.goals.length > 1 ? ' pg-goal-now' : ''))
        if (this.goals.length > 1) box.append(el(i ? 'summary' : 'div', 'pg-goal-no', i ? tr('goal {i} of {n}', { i: i + 1, n: this.goals.length }) : tr('goal 1 of {n}: the next line works on this one', { n: this.goals.length })))
        box.append(hoverPre(g, this.hoverInfo, i) ?? el('pre', '', leanText(g)))
        ;(i ? later : goals).append(box)
      })
      if (this.busy) goals.append(el('div', 'pg-info', tr('Lean is thinking …')))
      // an error: our sentence, and Lean's message (folded when there is a sentence)
      const err = el('div', 'pg-proof-error')
      err.hidden = !this.error
      if (this.error) {
        if (this.failed) err.append(el('code', 'pg-proof-failed', this.failed))
        const msg = leanText(this.error), say = advice(msg)
        if (say) {
          const d = el('details'), sm = el('summary', '', tr('What Lean says'))
          d.append(sm, el('pre', '', msg))
          err.append(el('div', 'pg-proof-advice', say), d)
        } else err.append(el('pre', '', msg))
      }
      // the input
      const row = el('div', 'pg-proof-input')
      this.input = el('textarea'); this.input.rows = 1; this.input.spellcheck = false; this.input.autocapitalize = 'off'; this.input.autocomplete = 'off'; this.input.enterKeyHint = 'go'; this.input.setAttribute('autocorrect', 'off')
      this.input.placeholder = this.allowed.has('rw') ? tr('a tactic, e.g. rw [h]') : tr('a tactic, e.g. rfl')
      this.input.value = this.typed ?? ''
      // (the caret where it was: the chips put their word there)
      if (this.caret != null && this.caret < this.input.value.length) { const c = this.caret, i = this.input; i.setSelectionRange(c, c); requestAnimationFrame(() => { if (i === this.input) i.setSelectionRange(c, c) }) } else this.caret = null
      for (const ev of ['click', 'keyup', 'select', 'input']) this.input.addEventListener(ev, () => { const i = this.input; this.caret = i.selectionStart != null && i.selectionStart < i.value.length ? i.selectionStart : null })
      if (TOUCH() && !KEYBOARD) { this.input.readOnly = true; this.input.inputMode = 'none' }
      const grow = () => { const i = this.input; if (!i.offsetParent) return; i.style.height = 'auto'; i.style.height = `${i.scrollHeight + i.offsetHeight - i.clientHeight}px` }
      this.input.addEventListener('input', () => {
        const i = this.input
        if (/\n/.test(i.value)) { const at = i.selectionStart; i.value = i.value.replace(/\r?\n/g, ' '); i.setSelectionRange(at, at) }
        const at = i.selectionStart ?? i.value.length, before = i.value.slice(0, at), now = unabbrev(before, false)
        if (now !== before) { i.value = now + i.value.slice(at); i.setSelectionRange(now.length, now.length) }
        this.typed = i.value
        grow()
      })
      requestAnimationFrame(grow)
      this.input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.run() } })
      const run = el('button', 'pg-check', tr('Run')); run.type = 'button'; run.disabled = this.busy || this.done
      run.addEventListener('click', () => this.run())
      row.append(this.input, run)

      // the inventory: the tactics and theorems of the level
      const inv = el('div', 'pg-inventory')
      const ihead = el('div', 'pg-moves-head', tr('Inventory'))
      const sigs = store.get('nng:sigs') === 'on'
      const st = el('button', 'pg-inv-sigs' + (sigs ? ' pg-on' : ''), tr(sigs ? 'Hide statements' : 'Show statements')); st.type = 'button'
      st.addEventListener('click', () => { store.set('nng:sigs', sigs ? 'off' : 'on'); this.render() })
      ihead.append(' ', st)
      inv.append(ihead)
      const textOf = it => (LANG === 'de' ? it.de || it.en : it.en) ?? ''
      const sigOf = it => it.kind === 'theorem' ? `${it.name}${it.sig ? ' ' + it.sig : ''}` : it.name
      for (const [kind, title] of [['tactic', tr('Tactics')], ['theorem', tr('Theorems')]]) {
        const its = this.items.filter(i => i.kind === kind)
        if (!its.length) continue
        const group = el('div', 'pg-inv-group')
        group.append(el('span', 'pg-inv-title', title + ':'))
        for (const it of its) {
          const b = el('button', 'pg-chip' + (kind === 'theorem' ? ' pg-chip-lemma' : '') + (it.new ? ' pg-chip-new' : '') + (this.busy || this.done ? ' pg-chip-off' : '') + (this.peek === it.name ? ' pg-chip-on' : ''), it.name)
          b.type = 'button'; b.dataset.item = it.name
          b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hoverShow(b, sigOf(it), leanText(textOf(it))) })
          b.addEventListener('pointerleave', hoverHide)
          // a long press shows what it says (a phone has no hover); a tap puts it into the input
          let timer = null
          const stop = () => { clearTimeout(timer); timer = null }
          b.addEventListener('pointerdown', () => { stop(); this.pressed = false; timer = setTimeout(() => { timer = null; this.pressed = true; this.peek = this.peek === it.name ? null : it.name; this.render() }, 450) })
          for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop)
          b.addEventListener('contextmenu', e => e.preventDefault())
          b.addEventListener('click', () => {
            if (this.pressed) { this.pressed = false; return }
            if (!this.busy && !this.done) (kind === 'tactic' ? this.tapTactic(it) : this.tapRule(it))
          })
          if (sigs) { const r = el('div', 'pg-inv-row'); r.append(b, el('code', 'pg-inv-sig', kind === 'theorem' ? it.sig : '')); group.append(r) } else group.append(b)
          if (this.peek === it.name) {
            const pk = el('div', 'pg-chip-peek')
            const d = el('div'); d.append(...mdNodes(leanText(textOf(it))))
            pk.append(el('code', 'pg-inv-sig', sigOf(it)), d)
            const x = el('button', 'pg-chip-x', '✕'); x.type = 'button'; x.addEventListener('click', () => { this.peek = null; this.render() })
            pk.append(x)
            group.append(pk)
          }
          if (this.choice?.from === it.name && !this.done) {
            const pop = this.choicePop(); pop.classList.add('pg-chip-pop-above'); group.append(pop)
            requestAnimationFrame(() => {
              pop.style.left = `${Math.max(0, Math.min(b.offsetLeft, group.clientWidth - pop.offsetWidth))}px`
              // (below the item, so that it never goes out of view above, the user 2026-12-19)
              pop.style.top = `${b.offsetTop + b.offsetHeight + 4}px`; pop.style.visibility = 'visible'
            })
          }
        }
        inv.append(group)
      }
      parts.push(head, hist, goals, err)
      // on the stage: the proof on the left, the keys and the inventory in a column on the right (below on phones)
      const below = PHONE()
      const main = el('div', 'pg-proof-main'), scroll = el('div', 'pg-proof-scroll'), side = el('div', 'pg-proof-side')
      scroll.append(...parts)
      const foot = el('div', 'pg-proof-foot')
      if (!this.done) foot.append(row)
      if (!this.done && later.childElementCount && !below) foot.append(later)
      main.append(scroll)
      if (below) { const rest = el('div', 'pg-side-scroll'); if (!this.done) { if (later.childElementCount) rest.append(later); rest.append(this.keys()) } rest.append(inv); side.append(foot, rest) }
      else { if (!this.done) { main.append(foot); side.append(this.keys()) } side.append(inv) }
      const top = this.box.querySelector('.pg-proof-scroll')?.scrollTop
      // (the side and the inventory stay where they were scrolled to: a new render, e.g. when the hints
      // come, threw them back to the top, the agent who played it through)
      const kept = ['.pg-proof-side', '.pg-side-scroll', '.pg-inventory'].map(q => [q, this.box.querySelector(q)?.scrollTop ?? 0])
      this.box.replaceChildren(main, side)
      for (const [q, y] of kept) { const e = this.box.querySelector(q); if (e && y) e.scrollTop = y }
      const end = () => { scroll.scrollTop = this.atStart() ? 0 : scroll.scrollHeight }
      if (this.keepScroll && top != null) scroll.scrollTop = top; else { end(); requestAnimationFrame(end) }
      this.onRendered?.()
    }
  }

  // ---------------------------------------------------------------- the stage

  function barButton(cls, icon, label, short = label) {
    const b = el('button', `pg-button ${cls}`)
    b.type = 'button'; b.title = label
    b.append(el('span', 'pg-ico', icon), el('span', 'pg-lbl', label), el('span', 'pg-short', short))
    return b
  }
  const siteRoot = () => new URL('.', document.baseURI).pathname

  function stage() {
    const roots = [...document.querySelectorAll('.pg-level')]
    if (!roots.length) return
    const levels = roots.map((r, k) => new Proof(r, k, () => refresh()))
    const stg = el('div', 'pg-stage'), top = el('div', 'pg-stage-top'), titles = el('div', 'pg-stage-titles'), dots = el('div', 'pg-dots')
    const h1 = roots[0].closest('section, main')?.querySelector('h1')
    const worldEl = document.querySelector('.nng-world[data-world]:not([data-world=""])')
    const here = MAP.find(w => w.world === worldEl?.dataset.world)
    const worldName = el('div', 'pg-stage-title', here ? worldTitle(here) : (h1?.textContent ?? '').replace('🔗', '').trim()), levelTitle = el('div', 'pg-level-title')
    titles.append(worldName, levelTitle)
    top.append(titles, dots)
    roots[0].before(stg)
    // (the headings of the levels and the text of the world: not on the stage, the world's text is a tip)
    document.querySelectorAll('main h2, main h3').forEach(h => { if (!h.closest('.pg-level')) h.hidden = true })
    if (worldEl) worldEl.hidden = true
    const status = el('div', 'pg-status'), bar = el('div', 'pg-toolbar')
    // (every level here is a proof in Lean: always in the view of its proof)
    roots.forEach(r => r.classList.add('pg-view-proof'))
    stg.append(top, ...roots, status, bar)
    if (h1) h1.hidden = true
    document.documentElement.classList.add('pg-playing')

    let current = 0
    const clone = nodes => nodes.map(n => n.cloneNode(true))
    const worldIntro = () => worldEl ? clone([...worldEl.querySelectorAll(':scope > .pg-world-intro')].filter(e => e.lang === LANG)) : []
    const introSteps = k => k === 0 && worldIntro().length ? [{ head: worldName.textContent, nodes: worldIntro(), full: true }] : []
    const visible = e => (e?.offsetParent ? e : null)
    const itemCard = it => {
      const card = el('div', 'pg-tip-item'), d = el('div')
      d.append(...mdNodes(leanText(LANG === 'de' ? it.de || it.en : it.en)))
      card.append(el('code', 'pg-inv-sig', it.kind === 'theorem' ? `${it.name} ${it.sig}` : it.name), d)
      return card
    }
    const newItems = k => levels[k].items.filter(it => it.new)
    const atItem = (k, name) => () => visible([...roots[k].querySelectorAll('.pg-chip[data-item]')].find(b => b.dataset.item === name))
    // the tip of a level: its text, and the tactics and theorems new in it, each at its chip
    const levelTip = k => {
      const its = newItems(k)
      const cards = its.length >= 4 ? [{ head: tr('New in this level'), nodes: its.map(itemCard) }]
        : its.map(it => ({ head: tr('New in this level'), nodes: [itemCard(it)], anchor: atItem(k, it.name) }))
      return [...introSteps(k), { nodes: clone(levels[k].texts('intro')) }, ...cards]
    }
    // the hints of nng4 for the goal now, at the goal: the visible ones once each by themselves, all of
    // them (the hidden ones too, as more help) with Tips
    const atGoal = k => () => visible(roots[k].querySelector('.pg-goal-now')) ?? visible(roots[k].querySelector('.pg-goals .pg-goal')) ?? visible(roots[k].querySelector('.pg-goals'))
    const hintSteps = (k, hidden) => (levels[k].done ? [] : levels[k].hints ?? []).filter(h => hidden || !h.hidden)
      .map(h => ({ head: h.hidden ? tr('More help') : tr('Hint'), nodes: mdBlock(leanText(hintText(h))), anchor: atGoal(k), raw: h.rawText }))
    const seenKey = k => levels[k].key + ':hints'
    const showHints = k => {
      if (tipsOff() || k !== current) return
      let seen = []
      try { seen = JSON.parse(store.get(seenKey(k)) ?? '[]') } catch {}
      const fresh = hintSteps(k, false).filter(s => !seen.includes(s.raw))
      if (!fresh.length) return
      store.set(seenKey(k), JSON.stringify([...seen, ...fresh.map(s => s.raw)]))
      tipBox(tr('Hint'), fresh)
    }
    const tipsOff = () => store.get('nng:tips') === 'off'
    const showTip = k => {
      if (tipsOff() || store.get(levels[k].key + ':tip')) return
      tipBox(tr('Tip'), levelTip(k), () => store.set(levels[k].key + ':tip', '1'))
    }

    const undo = barButton('pg-undo', '↶', tr('Undo')), restart = barButton('pg-restart', '⟲', tr('Start over'), tr('Restart'))
    const tips = barButton('pg-tips-button', '💡', tr('Tips')), next = barButton('pg-next-button', '›', tr('Next ›'), tr('Next'))
    const nextWorld = document.querySelector('nav.prev-next-buttons a[rel="next"]')
    undo.addEventListener('click', () => levels[current].back())
    restart.addEventListener('click', () => levels[current].restart())
    tips.addEventListener('click', () => tipBox(tr('Tips'), [...levelTip(current), ...hintSteps(current, true)]))
    const goNext = () => {
      if (current < levels.length - 1) show(current + 1)
      else if (nextWorld) location.href = nextWorld.getAttribute('href').replace(/#.*$/, '')
    }
    next.addEventListener('click', goNext)
    bar.append(undo, restart, tips, next)

    const levelName = k => levels[k].title ? `${k + 1}. ${levels[k].title}` : tr('Level {i}', { i: k + 1 })
    const refresh = () => {
      const l = levels[current]
      dots.replaceChildren(...levels.map((x, k) => {
        const d = el('button', 'pg-dot' + (x.proved ? ' pg-dot-done' : '') + (k === current ? ' pg-dot-current' : ''))
        d.type = 'button'; d.title = tr('Level {i} of {n}', { i: k + 1, n: levels.length })
        d.addEventListener('click', () => show(k))
        return d
      }))
      levelTitle.textContent = levelName(current)
      status.textContent = l.status()
      status.classList.toggle('pg-status-done', l.done)
      for (const x of levels) x.root.classList.toggle('pg-level-done', x === l && x.done)
      undo.disabled = restart.disabled = !l.canUndo
      const last = current === levels.length - 1
      next.disabled = last && !nextWorld
      for (const e of next.querySelectorAll('.pg-lbl')) e.textContent = tr(last ? 'Next world ›' : 'Next ›')
      next.classList.toggle('pg-glow', l.proved && !next.disabled)
      const n = levels.filter(x => x.proved).length
      if (n !== doneBefore) { doneBefore = n; worldMap() }
    }
    let doneBefore = -1
    levels.forEach((l, k) => { l.onRendered = () => { if (l === levels[current]) refresh() }; l.onNext = () => { if (levels[current] === l) goNext() }; l.onHints = () => showHints(k) })
    const show = k => {
      current = Math.max(0, Math.min(levels.length - 1, k))
      roots.forEach((r, i) => { r.hidden = i !== current })
      history.replaceState(null, '', `${location.pathname}${location.search}#level-${current + 1}`)
      store.set(`nng:last:${siteRoot()}`, JSON.stringify({ href: `${location.pathname}#level-${current + 1}`, title: `${worldName.textContent} · ${levelName(current)}` }))
      const l = levels[current]
      l.render()
      if (!l.session && !l.busy) l.begin()
      refresh()
      showTip(current)
      if (!document.querySelector('.pg-tip-overlay')) setTimeout(() => l.input?.focus({ preventScroll: true }), 50)
    }
    document.addEventListener('keydown', ev => {
      if (ev.target.closest?.('input, textarea') || ev.altKey || ev.ctrlKey || ev.metaKey || document.querySelector('.pg-tip-overlay')) return
      if (ev.key === 'ArrowLeft') show(current - 1)
      if (ev.key === 'ArrowRight' && !next.disabled) goNext()
    })
    const fromHash = Number(/^#level-(\d+)$/.exec(location.hash)?.[1] ?? 0) - 1
    show(fromHash >= 0 ? fromHash : Math.max(0, levels.findIndex(l => !l.proved)))
    let resizing
    const fit = () => {
      const t = stg.getBoundingClientRect().top + window.scrollY
      stg.style.height = `${Math.max(360, window.innerHeight - t - 8)}px`
    }
    window.scrollTo(0, 0)
    fit()
    window.addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { fit(); levels[current].render() }, 120) })
  }

  // ---------------------------------------------------------------- the map of the worlds

  // In place of the table of contents: a circle per world, in the order of the table of contents, with
  // the share of its levels done, and lines from the worlds it needs (a world beside the way in a
  // column of its own).
  const worldLinks = () => [...document.querySelectorAll('#toc .split-toc.book tr')].map(row => {
    const a = row.querySelector('a'); if (!a) return null
    return { a, num: row.querySelector('.num')?.textContent.trim().replace(/\.$/, '') ?? '', path: new URL(a.href).pathname }
  }).filter(Boolean)
  const solvedIn = w => { let n = 0; for (let i = 1; i <= w.size; i++) if (store.get(`nng:${w.world}:${i}:done`) === '1') n++; return n }
  function worldMap() {
    const toc = document.querySelector('#toc'), links = worldLinks()
    if (!toc || !links.length || !MAP.length) return
    // (a link of the table of contents and its world: by the title)
    const worlds = links.map(l => ({ ...l, w: MAP.find(w => w.title === l.a.textContent.trim() || w.titleDe === l.a.textContent.trim()) })).filter(x => x.w)
    const layer = w => Math.round(w.y / 250)
    const colOf = w => MAP.filter(v => layer(v) === layer(w) && v.x < w.x).length
    const r = 16, dx = 36, dy = 54, x0 = 22, y0 = 24
    const cols = Math.max(...worlds.map(x => colOf(x.w))) + 1
    const at = i => ({ x: x0 + colOf(worlds[i].w) * dx, y: y0 + i * dy })
    const lx = x0 + (cols - 1) * dx + r + 9
    const W2 = 250, H = y0 + (worlds.length - 1) * dy + 30
    const map = svg('svg', { viewBox: `0 0 ${W2} ${H}`, class: 'pg-map' })
    const finished = w => w.size > 0 && solvedIn(w) === w.size
    worlds.forEach((x, i) => {
      for (const p of x.w.preds) {
        const j = worlds.findIndex(v => v.w.world === p)
        if (j < 0) continue
        const a = at(j), b = at(i), m = (a.y + b.y) / 2
        map.append(svg('path', { class: 'pg-map-edge' + (finished(worlds[j].w) ? ' pg-map-edge-done' : ''),
          d: a.x === b.x ? `M${a.x},${a.y}L${b.x},${b.y}` : `M${a.x},${a.y}C${a.x},${m} ${b.x},${m} ${b.x},${b.y}` }))
      }
    })
    worlds.forEach((x, i) => {
      const { x: cx, y } = at(i), n = solvedIn(x.w), frac = x.w.size ? n / x.w.size : 0
      const name = worldTitle(x.w)
      const g = svg('a', { href: x.a.getAttribute('href').replace(/#.*$/, ''), class: 'pg-map-world' + (x.path === location.pathname ? ' pg-map-here' : '') + (finished(x.w) ? ' pg-map-done' : '') })
      g.append(svg('title', {}, `${name}: ${n}/${x.w.size}`))
      g.append(svg('circle', { cx, cy: y, r, class: 'pg-map-disc' }))
      if (frac > 0 && frac < 1) {
        const t = 2 * Math.PI * frac, ex = cx + r * Math.sin(t), ey = y - r * Math.cos(t)
        g.append(svg('path', { d: `M${cx},${y - r} A${r},${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${ex},${ey}`, class: 'pg-map-ring' }))
      }
      g.append(svg('text', { x: cx, y: y + 5.5, 'text-anchor': 'middle', class: 'pg-map-n' }, x.num || String(i + 1)))
      const two = name.length > 18 && name.includes(' ') ? [name.slice(0, name.indexOf(' ')), name.slice(name.indexOf(' ') + 1)] : null
      if (two) two.forEach((t, j) => g.append(svg('text', { x: lx, y: y - 8 + 13 * j, class: 'pg-map-name' }, t)))
      else g.append(svg('text', { x: lx, y: y - 1, class: 'pg-map-name' }, name))
      g.append(svg('text', { x: lx, y: two ? y + 18 : y + 13, class: 'pg-map-count' }, `${n}/${x.w.size}`))
      map.append(g)
    })
    toc.querySelector('.pg-worlds')?.remove()
    const box = el('div', 'pg-worlds')
    box.append(el('div', 'pg-worlds-title', tr('Worlds')), map)
    ;(toc.querySelector('.first') ?? toc).prepend(box)
    toc.classList.add('pg-has-map')
  }

  // ---------------------------------------------------------------- the front page

  function resetControl() {
    const wipe = el('div', 'pg-start-reset'), ask = () => {
      const b = el('button', 'pg-start-reset-button', '⟲ ' + tr('Start the game over')); b.type = 'button'
      b.addEventListener('click', () => {
        const yes = el('button', 'pg-start-reset-yes', tr('Yes, delete')), no = el('button', 'pg-start-reset-no', tr('No'))
        yes.type = no.type = 'button'
        yes.addEventListener('click', () => {
          try { for (const k of Object.keys(localStorage)) if (k.startsWith('nng:') && !/^nng:(lang|tips|sigs|backend)$/.test(k)) localStorage.removeItem(k) } catch {}
          location.href = siteRoot()
        })
        no.addEventListener('click', ask)
        wipe.replaceChildren(el('div', 'pg-start-reset-q', tr('Delete all progress in this browser?')), yes, ' ', no)
      })
      wipe.replaceChildren(b)
    }
    ask()
    return wipe
  }
  function startButton() {
    if (document.querySelector('.pg-level')) return
    const first = worldLinks()[0], h1 = document.querySelector('main h1')
    if (!first || !h1) return
    let last = null
    try { last = JSON.parse(store.get(`nng:last:${siteRoot()}`)) } catch {}
    const box = el('div', 'pg-start')
    const go = el('a', 'pg-start-button', last ? tr('▶ Continue') : tr('▶ Start'))
    go.href = last?.href ?? first.a.getAttribute('href').replace(/#.*$/, '')
    box.append(go)
    if (last) { box.append(el('div', 'pg-start-where', tr('Continue: {w}', { w: last.title }))); box.append(resetControl()) }
    h1.after(box)
    document.documentElement.classList.add('pg-front')
  }

  function init() {
    readMap()
    applyLang()
    translatePage()
    languageSwitch()
    homeButton()
    serverLifecycle()
    loadCatalogue().finally(() => {}); stage()
    startButton()
    worldMap()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()
