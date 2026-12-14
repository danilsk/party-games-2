import { chromium, webkit } from 'playwright'
import { serve } from './server.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const ENGINE = process.env.PW_BROWSER === 'webkit' ? 'webkit' : 'chromium'
const EXE =
  ENGINE === 'webkit'
    ? process.env.PW_WEBKIT || '/Users/dan/Library/Caches/ms-playwright/webkit-2359/pw_run.sh'
    : process.env.PW_CHROME ||
      '/Users/dan/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const BASE = '/party-games-2/'
const DRIVER = readFileSync(join(HERE, 'tilt-driver.js'), 'utf8')

let pass = 0
let fail = 0
const results = []
async function section(name, fn) {
  try {
    await fn()
  } catch (e) {
    fail++
    results.push(`  ✖ [${name} setup] ${String(e.message).split('\n')[0]}`)
  }
}
let skipped = 0
async function skip(name) {
  skipped++
  results.push(`  – ${name} (not supported on ${ENGINE})`)
}
async function check(name, fn) {
  try {
    await fn()
    pass++
    results.push(`  ✔ ${name}`)
  } catch (e) {
    fail++
    results.push(`  ✖ ${name}\n      ${String(e.message).split('\n')[0]}`)
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const score = async (page) => Number((await page.textContent('.hu-score')).replace(/\D/g, ''))

const { server, port } = await serve(join(HERE, '..', '..', 'dist'), BASE)
const ORIGIN = `http://localhost:${port}`
const URL_ = `${ORIGIN}${BASE}`
const browser = await (ENGINE === 'webkit' ? webkit : chromium).launch({ executablePath: EXE })

let batchNo = 0
/** Canned OpenRouter responses: unique every batch so dedup never starves a test. */
async function mockApi(ctx) {
  await ctx.route(
    (url) => url.hostname === 'openrouter.ai',
    async (route) => {
    const body = JSON.parse(route.request().postData() || '{}')
    const prompt = body.messages?.[1]?.content || ''
    const n = ++batchNo
    const content = /"pairs"/.test(prompt)
      ? JSON.stringify({ pairs: Array.from({ length: 14 }, (_, i) => [`Civ${n}x${i}`, `Spy${n}x${i}`]) })
      : JSON.stringify({ items: Array.from({ length: 30 }, (_, i) => `Word${n}x${i}`) })
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ choices: [{ message: { content } }] }),
      })
    }
  )
}

async function newPage({ motion = false, offline = false, apiKey = true, sw = false, fullscreen = true, settings = null } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  })
  if (fullscreen) {
    // The gate covers the app until the document is fullscreen; pretend it already is.
    await ctx.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenElement', {
        get: () => document.documentElement,
        configurable: true,
      })
    })
  }
  if (!sw) {
    // A controlled page routes fetches through the service worker, which bypasses
    // Playwright's interception in WebKit and lets the mocked API escape to the network.
    await ctx.addInitScript(() => {
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('sw disabled for tests'))
    })
  }
  if (settings) {
    await ctx.addInitScript((extra) => {
      const cur = JSON.parse(localStorage.getItem('pg2:settings') || '{}')
      if (!cur.seeded) localStorage.setItem('pg2:settings', JSON.stringify({ ...cur, ...extra, seeded: true }))
    }, settings)
  }
  if (apiKey) {
    await ctx.addInitScript(() => {
      try {
        const cur = JSON.parse(localStorage.getItem('pg2:settings') || '{}')
        // Seed once: a reload must not clobber a key the test just typed.
        if (!cur.apiKey)
          localStorage.setItem('pg2:settings', JSON.stringify({ ...cur, apiKey: 'sk-or-v1-e2e', sound: false, haptics: false }))
      } catch (e) {}
    })
    await mockApi(ctx)
  }
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const requests = []
  page.on('requestfailed', (r) => requests.push(`${r.url()} ${r.failure()?.errorText}`))
  if (motion) await page.addInitScript(DRIVER)
  if (offline) await ctx.setOffline(true)
  page.__errors = errors
  page.__failed = requests
  page.__ctx = ctx
  return page
}

console.log(`\nServing dist at ${URL_}  [${ENGINE}]\n`)

/* ------------------------------- app shell -------------------------------- */
await section('app shell', async () => {
  const page = await newPage()
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto(URL_, { waitUntil: 'networkidle' })

  await check('home renders all three games', async () => {
    const names = await page.$$eval('.game-card .name', (els) => els.map((e) => e.textContent))
    assert(names.join(',') === 'Heads Up,Charades,Undercover', `got ${names}`)
  })
  await check('no page errors or failed requests on load', async () => {
    assert(page.__errors.length === 0, page.__errors.join('; '))
    assert(page.__failed.length === 0, page.__failed.join('; '))
  })
  await check('every asset resolves under the GitHub Pages base path', async () => {
    const offBase = urls.filter((u) => u.startsWith(ORIGIN) && !u.startsWith(URL_))
    assert(offBase.length === 0, `off-base: ${offBase.join(', ')}`)
  })
  await check('built HTML references no path that skips the base', async () => {
    const html = await page.content()
    const bad = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)]
      .map((m) => m[1])
      .filter((p) => !p.startsWith(BASE))
    assert(bad.length === 0, `missing base: ${bad.join(', ')}`)
  })
  await check('manifest and all icons are reachable', async () => {
    const man = await page.evaluate(async (b) => {
      const r = await fetch(b + 'manifest.webmanifest')
      return { ok: r.ok, json: await r.json() }
    }, URL_)
    assert(man.ok, 'manifest 404')
    assert(man.json.display === 'fullscreen', 'not fullscreen')
    assert(man.json.start_url === './', 'start_url should be relative')
    for (const icon of man.json.icons) {
      const st = await page.evaluate(
        async ([b, s]) => (await fetch(new URL(s, b + 'manifest.webmanifest'))).status,
        [URL_, icon.src]
      )
      assert(st === 200, `${icon.src} -> ${st}`)
    }
    assert(man.json.icons.some((i) => i.purpose === 'maskable'), 'no maskable icon')
  })
  const POLISH = { language: 'custom', customLanguage: 'Polish' }
  await check('with no API key, built-in words play straight away', async () => {
    const p6 = await newPage({ apiKey: false })
    const calls = []
    p6.on('request', (r) => { if (r.url().includes('openrouter.ai')) calls.push(r.url()) })
    await p6.goto(`${URL_}#/g/charades`, { waitUntil: 'networkidle' })
    await p6.waitForFunction(() => /ready/.test(document.querySelector('.feed-status')?.textContent || ''), { timeout: 5000 })
    assert(!(await p6.$('.banner')), 'key banner shown although built-in words exist')
    await p6.click('.setup .btn-primary')
    await p6.waitForSelector('.ch-word', { timeout: 5000 })
    assert(calls.length === 0, 'called OpenRouter without a key')
    await p6.__ctx.close()
  })
  await check('with no API key, a language without built-in words gates behind a key prompt', async () => {
    const p3 = await newPage({ apiKey: false, settings: POLISH })
    await p3.goto(`${URL_}#/g/charades`, { waitUntil: 'networkidle' })
    await p3.waitForSelector('.btn-primary', { timeout: 5000 })
    const label = await p3.textContent('.btn-primary')
    assert(/OpenRouter key/i.test(label), `start button said "${label}"`)
    assert(await p3.$('.banner'), 'no explanation banner')
    await p3.waitForFunction(() => /Needs an OpenRouter key/i.test(document.querySelector('.feed-status')?.textContent || ''), { timeout: 5000 })
    await p3.click('.btn-primary')
    await p3.waitForSelector('.sheet', { timeout: 3000 })
    assert(await p3.$('input[aria-label="OpenRouter API key"]'), 'settings did not open on the key field')
    await p3.__ctx.close()
  })

  await check('deep links into a game work on a cold load', async () => {
    const p2 = await newPage()
    await p2.goto(`${URL_}#/g/undercover`, { waitUntil: 'networkidle' })
    await p2.waitForSelector('.uc-count', { timeout: 5000 })
    assert((await p2.textContent('.topbar h2')).includes('Undercover'))
    await p2.__ctx.close()
  })
  await check('an unknown route falls back to home', async () => {
    await page.goto(`${URL_}#/nope/nope`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.game-card', { timeout: 5000 })
  })
  await check('a cold load of an unknown route falls back to home', async () => {
    for (const hash of ['#/nope', '#/g/not-a-game']) {
      const p4 = await newPage()
      await p4.goto(`${URL_}${hash}`, { waitUntil: 'networkidle' })
      await p4.waitForSelector('.game-card', { timeout: 5000 })
      assert((await p4.evaluate(() => location.hash)) === '#/', `hash stuck at ${hash}`)
      await p4.__ctx.close()
    }
  })
  await check('a key added from inside a game unblocks the start button', async () => {
    const p5 = await newPage({ apiKey: false, settings: POLISH })
    await mockApi(p5.__ctx)
    await p5.goto(`${URL_}#/g/charades`, { waitUntil: 'networkidle' })
    await p5.waitForFunction(() => /OpenRouter key/.test(document.querySelector('.setup .btn-primary')?.textContent || ''), { timeout: 5000 })
    await p5.click('.setup .btn-primary')
    await p5.waitForSelector('.sheet', { timeout: 3000 })
    await p5.fill('input[aria-label="OpenRouter API key"]', 'sk-or-v1-late')
    await p5.click('.sheet-backdrop')
    await p5.waitForFunction(() => !/Needs an OpenRouter key/.test(document.querySelector('.feed-status')?.textContent || ''), { timeout: 8000 })
    await p5.click('.setup .btn-primary')
    await p5.waitForSelector('.ch-word', { timeout: 8000 })
    await p5.__ctx.close()
  })
  await page.__ctx.close()
})

/* -------------------------------- charades -------------------------------- */
await section('charades', async () => {
  const page = await newPage()
  await page.goto(`${URL_}#/g/charades`, { waitUntil: 'networkidle' })
  await page.click('text=Start')
  await page.waitForSelector('.ch-word', { timeout: 5000 })

  let firstWord = ''
  await check('charades shows the word immediately on Next', async () => {
    firstWord = (await page.textContent('.ch-word')).trim()
    assert(firstWord.length > 0, 'no word')
  })
  await check('the word auto-hides after about two seconds', async () => {
    await sleep(900)
    assert(await page.$('.ch-word'), 'hidden too early (before 0.9s)')
    await page.waitForSelector('.ch-hidden', { timeout: 2500 })
    assert(!(await page.$('.ch-word')), 'word still visible')
  })
  await check('press-and-hold reveals it again and release hides it', async () => {
    const box = await (await page.$('.ch-card')).boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForSelector('.ch-word', { timeout: 2000 })
    assert((await page.textContent('.ch-word')).trim() === firstWord, 'different word on peek')
    await sleep(600)
    assert(await page.$('.ch-word'), 'word vanished while still held')
    await page.mouse.up()
    await page.waitForSelector('.ch-hidden', { timeout: 2000 })
  })
  await check('Next advances to a different word', async () => {
    await page.click('.ch-next')
    await page.waitForSelector('.ch-word', { timeout: 3000 })
    const second = (await page.textContent('.ch-word')).trim()
    assert(second !== firstWord, `repeated "${second}"`)
    assert((await page.textContent('.ch-count')).startsWith('2'), 'counter did not advance')
  })
  await check('charades produced no errors', async () => {
    assert(page.__errors.length === 0, page.__errors.join('; '))
  })
  await page.__ctx.close()
})

/* ------------------------------- undercover ------------------------------- */
await section('undercover', async () => {
  const page = await newPage()
  await page.goto(`${URL_}#/g/undercover`, { waitUntil: 'networkidle' })

  await check('defaults to four players and can change the count', async () => {
    assert((await page.textContent('.uc-count .n')) === '4', 'default not 4')
    await page.click('button[aria-label="Fewer players"]')
    assert((await page.textContent('.uc-count .n')) === '4', 'went below the minimum')
    await page.click('button[aria-label="More players"]')
    assert((await page.textContent('.uc-count .n')) === '5')
    assert((await page.$$('.uc-names input')).length === 5)
  })
  await check('player names are editable', async () => {
    await page.fill('.uc-names input >> nth=0', 'Dan')
    assert((await page.inputValue('.uc-names input >> nth=0')) === 'Dan')
  })
  await check('undercover offers no topic or level options, only the language', async () => {
    assert(!(await page.$('.topic-btn')), 'topic shown')
    assert(!(await page.$('[aria-label="Levels"]')), 'levels shown')
    assert(await page.$('[role="group"][aria-label="Language"]'), 'no language control')
  })

  await page.click('text=Deal words')
  await page.waitForSelector('.uc-player', { timeout: 5000 })

  const holdReveal = async (i) => {
    const el = await page.$(`.uc-player .hold >> nth=${i}`)
    const box = await el.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForSelector('.uc-secret', { timeout: 4000 })
    const word = (await page.textContent('.uc-secret .word')).trim()
    await page.mouse.up()
    await page.waitForSelector('.uc-secret', { state: 'detached', timeout: 3000 })
    return word
  }

  let words = []
  await check('a quick tap does not leak the secret word', async () => {
    await page.click('.uc-player .hold >> nth=0', { delay: 120 })
    await sleep(250)
    assert(!(await page.$('.uc-secret')), 'word revealed by a tap')
  })
  await check('a player cannot be knocked out before they have looked', async () => {
    assert(await page.isDisabled('.uc-player .kill >> nth=0'), 'kill button live before the reveal')
  })
  await check('holding a row reveals that player word, hidden again on release', async () => {
    for (let i = 0; i < 5; i++) words.push(await holdReveal(i))
    assert(words.every(Boolean), 'a word failed to show')
    assert(!(await page.$('.uc-secret')), 'secret overlay stuck open')
  })
  await check('exactly one player holds the odd word', async () => {
    const counts = {}
    for (const w of words) counts[w] = (counts[w] || 0) + 1
    const vals = Object.values(counts).sort((a, b) => b - a)
    assert(vals.length === 2 && vals[0] === 4 && vals[1] === 1, `distribution ${JSON.stringify(counts)}`)
  })
  await check('the same word can be read again after everyone has looked', async () => {
    assert((await page.textContent('.tiny.dim.center')).includes('5 still in'))
    assert((await holdReveal(0)) === words[0], 're-reading gave a different word')
  })
  await check('knocking a player out runs the confirm flow and is reversible', async () => {
    // Knocking out the spy would correctly end the round, so pick a known civilian.
    const counts = {}
    for (const w of words) counts[w] = (counts[w] || 0) + 1
    const civilian = words.findIndex((w) => counts[w] > 1)
    await page.click(`.uc-player .kill >> nth=${civilian}`)
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await page.click('.sheet .btn-danger')
    await page.waitForSelector('.uc-player.out', { timeout: 3000 })
    await page.click('.uc-player.out .kill.back')
    await sleep(300)
    assert(!(await page.$('.uc-player.out')), 'player was not brought back')
  })
  await check('showing the words ends the round without declaring a winner', async () => {
    await page.click('text=Spy comes forward')
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await page.click('text=Show them')
    await page.waitForSelector('.uc-reveal', { timeout: 4000 })
    const shown = await page.$$eval('.uc-words .w', (els) => els.map((e) => e.textContent.trim()))
    assert(shown.length === 2, 'both words not shown')
    assert(shown.every((w) => words.includes(w)), `revealed ${JSON.stringify(shown)} not in ${JSON.stringify(words)}`)
    const body = await page.textContent('.uc-reveal')
    assert(!/wins?\b/i.test(body), `a winner was declared: ${body}`)
    assert(/was the spy/.test(body), 'the spy was not named')
  })
  await check('undercover produced no errors', async () => {
    assert(page.__errors.length === 0, page.__errors.join('; '))
  })
  await page.__ctx.close()
})

/* --------------------------- undercover: blind spy ------------------------ */
await section('undercover blind spy', async () => {
  const page = await newPage()
  await page.goto(`${URL_}#/g/undercover`, { waitUntil: 'networkidle' })
  await page.click('.uc-mode .switch')
  await page.click('text=Deal words')
  await page.waitForSelector('.uc-player', { timeout: 5000 })

  const peeks = []
  for (let i = 0; i < 4; i++) {
    const box = await (await page.$(`.uc-player .hold >> nth=${i}`)).boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForSelector('.uc-secret', { timeout: 4000 })
    peeks.push(await page.$eval('.uc-secret', (el) => ({
      word: el.querySelector('.word').textContent.trim(),
      keep: el.querySelector('.keep').textContent.trim(),
      tell: el.classList.contains('spy') || !!el.querySelector('.badge'),
    })))
    await page.mouse.up()
    await page.waitForSelector('.uc-secret', { state: 'detached', timeout: 3000 })
  }

  await check('one player still holds the odd word', async () => {
    const counts = {}
    for (const { word } of peeks) counts[word] = (counts[word] || 0) + 1
    const vals = Object.values(counts).sort((a, b) => b - a)
    assert(vals.length === 2 && vals[0] === 3 && vals[1] === 1, `distribution ${JSON.stringify(counts)}`)
  })
  await check('no screen hints at who the spy is', async () => {
    assert(peeks.every((x) => !x.tell), 'the spy was told')
    assert(new Set(peeks.map((x) => x.keep)).size === 1, `peek copy differed: ${JSON.stringify(peeks.map((x) => x.keep))}`)
  })
  await check('the reveal still names the spy and both words', async () => {
    await page.click('text=Show the words')
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await page.click('text=Show them')
    await page.waitForSelector('.uc-reveal', { timeout: 4000 })
    const shown = await page.$$eval('.uc-words .w', (els) => els.map((e) => e.textContent.trim()))
    assert(shown.length === 2, 'both words not shown')
    assert(/was the spy/.test(await page.textContent('.uc-reveal')), 'the spy was not named')
  })
  await check('the mode choice is remembered', async () => {
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.uc-mode', { timeout: 4000 })
    assert((await page.getAttribute('.uc-mode .switch', 'aria-checked')) === 'true', 'toggle did not persist')
  })
  await check('blind undercover produced no errors', async () => {
    assert(page.__errors.length === 0, page.__errors.join('; '))
  })
  await page.__ctx.close()
})

/* --------------------------- heads up: fallback --------------------------- */
await section('headsup fallback', async () => {
  const page = await newPage()
  await page.goto(`${URL_}#/g/headsup`, { waitUntil: 'networkidle' })
  await page.click('text=Start round')
  await page.waitForSelector('.hu-stage', { timeout: 8000 })

  await check('falls back to on-screen buttons with no motion sensors', async () => {
    await page.waitForSelector('.hu-fallback', { timeout: 4000 })
    const title = await page.textContent('.hu-overlay h2')
    assert(title.match(/No motion detected|denied/), `no explanation shown: "${title}"`)
    assert(await page.$('text=Try motion again'), 'no retry affordance')
  })
  await check('the fallback buttons score and advance words', async () => {
    await page.click('.hu-overlay button')
    await page.waitForSelector('.hu-word span', { timeout: 8000 })
    const w1 = await page.textContent('.hu-word span')
    await page.click('.hu-fallback .ok')
    await sleep(250)
    assert((await score(page)) === 1, 'score did not go up')
    const w2 = await page.textContent('.hu-word span')
    assert(w1 !== w2, 'word did not change')
    await page.click('.hu-fallback .no')
    await sleep(250)
    assert((await score(page)) === 1, 'skip should not score')
  })
  await check('ending the round shows results', async () => {
    await page.click('button[aria-label="End round"]')
    await page.waitForSelector('.big-score', { timeout: 4000 })
    assert((await page.textContent('.big-score')) === '1')
    assert((await page.$$('.result-row')).length === 3, 'both words and the unfinished one should be listed')
  })
  await check('the unfinished word is marked as time up and not scored', async () => {
    const rows = await page.$$('.result-row')
    const last = rows[rows.length - 1]
    assert(await last.evaluate((el) => el.classList.contains('last')), 'last row is not marked')
    assert(!(await last.evaluate((el) => el.classList.contains('correct'))), 'last word should not count')
    assert(await last.$('.time-up'), 'no time-up label')
  })
  await check('result words can be selected', async () => {
    const ok = await page.evaluate(() => {
      const w = document.querySelector('.result-row .w')
      const allowed = getComputedStyle(w).userSelect !== 'none'
      const ev = new Event('selectstart', { bubbles: true, cancelable: true })
      w.firstChild.dispatchEvent(ev)
      return allowed && !ev.defaultPrevented
    })
    assert(ok, 'word text is not selectable')
  })
  await page.__ctx.close()
})

/* ------------------------ heads up: real motion path ---------------------- */
await section('headsup motion', async () => {
  const page = await newPage({ motion: true })
  await page.goto(`${URL_}#/g/headsup`, { waitUntil: 'networkidle' })
  await check('the injected sensor stream is actually reaching the page', async () => {
    await sleep(300)
    assert((await page.evaluate(() => window.__tilt.count)) > 5, 'no motion events dispatched')
  })

  await page.click('text=Start round')
  await page.waitForSelector('.hu-stage', { timeout: 8000 })

  const setPitch = (p) => page.evaluate((v) => { window.__tilt.pitch = v }, p)
  const ramp = async (from, to, ms = 220) => {
    const steps = 12
    for (let i = 1; i <= steps; i++) {
      await setPitch(from + ((to - from) * i) / steps)
      await sleep(ms / steps)
    }
  }

  await check('prompts for a horizontal hold and calibrates', async () => {
    await page.waitForFunction(
      () => document.querySelector('.hu-overlay h2')?.textContent?.includes('Tilt forward'),
      { timeout: 6000 }
    )
  })
  await check('a sustained forward tilt arms and starts the round', async () => {
    await ramp(-8, -60, 260)
    await sleep(550)
    await page.waitForSelector('.hu-countdown', { timeout: 4000 })
    await ramp(-60, -8, 200)
    await page.waitForSelector('.hu-word span', { timeout: 8000 })
  })
  await check('tilting forward scores and tilting back skips', async () => {
    await sleep(400)
    const w1 = await page.textContent('.hu-word span')
    await ramp(-8, -62, 200)
    await sleep(220)
    await ramp(-62, -8, 200)
    await sleep(300)
    assert((await score(page)) === 1, `score ${await page.textContent('.hu-score')}`)
    assert((await page.textContent('.hu-word span')) !== w1, 'word did not advance')

    await ramp(-8, 46, 200)
    await sleep(220)
    await ramp(46, -8, 200)
    await sleep(300)
    assert((await score(page)) === 1, 'skip must not score')
  })
  await check('shaking the phone does not score anything', async () => {
    const before = await score(page)
    for (let i = 0; i < 24; i++) {
      await setPitch(-8 + (i % 2 ? 22 : -22))
      await sleep(60)
    }
    await setPitch(-8)
    await sleep(400)
    assert((await score(page)) === before, 'shaking scored')
  })
  await check('turning the phone upright warns the player', async () => {
    await page.evaluate(() => { window.__tilt.roll = 88 })
    await page.waitForFunction(
      () => document.querySelector('.hu-overlay h2')?.textContent?.includes('horizontal'),
      { timeout: 5000 }
    )
    await page.evaluate(() => { window.__tilt.roll = 0 })
  })
  await check('heads up produced no errors', async () => {
    assert(page.__errors.length === 0, page.__errors.join('; '))
  })
  await page.__ctx.close()
})

/* ------------------- heads up: leaving mid-countdown ---------------------- */
await section('headsup teardown', async () => {
  const page = await newPage()
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await page.click('.game-card[data-game="headsup"]')
  await page.click('text=Start round')

  await check('leaving while the round is getting ready does not hijack the screen', async () => {
    await page.click('.topbar .icon-btn[aria-label="Back"]')
    await page.waitForSelector('.game-card', { timeout: 5000 })
    await sleep(4000)
    assert(!(await page.$('.hu-stage')), 'the round surface took over the home screen')
    assert((await page.$$('.game-card')).length === 3, 'home screen was replaced')
  })

  await check('an abandoned countdown does not run a hidden round', async () => {
    await page.click('.game-card[data-game="headsup"]')
    await page.click('text=Start round')
    await page.waitForSelector('text=Play with buttons', { timeout: 10000 })
    await page.click('text=Play with buttons')
    await page.waitForSelector('.hu-countdown', { timeout: 4000 })
    await page.evaluate(() => { location.hash = '#/' })
    await page.waitForSelector('.game-card', { timeout: 5000 })
    await sleep(6000)
    assert(!(await page.$('.hu-clock')), 'a hidden round kept running')
    assert(!(await page.$('.big-score')), 'results took over the home screen')
    assert((await page.$$('.game-card')).length === 3, 'home screen was replaced')
  })
  await page.__ctx.close()
})

/* ------------------------------ pwa / offline ----------------------------- */
await section('pwa offline', async () => {
  const page = await newPage({ sw: true })
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await check('the service worker registers and takes control', async () => {
    const ok = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      return !!reg.active
    })
    assert(ok, 'no active service worker')
  })
  // Playwright's WebKit intercepts navigations ahead of the service worker, so SW offline
  // behaviour cannot be observed there. Chromium emulates it correctly.
  const offlineCheck = ENGINE === 'webkit' ? skip : check
  await offlineCheck('the app shell still loads with the network cut', async () => {
    await sleep(900)
    await page.__ctx.setOffline(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.game-card', { timeout: 8000 })
    const names = await page.$$eval('.game-card .name', (e) => e.map((x) => x.textContent))
    assert(names.length === 3, `offline home showed ${names.length} cards`)
  })
  await offlineCheck('offline, built-in words still play', async () => {
    // Last route registered wins: make the API genuinely unreachable, not mocked.
    await page.__ctx.route(
      (url) => url.hostname === 'openrouter.ai',
      (route) => route.abort()
    )
    await page.goto(`${URL_}#/g/charades`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => /ready/.test(document.querySelector('.feed-status')?.textContent || ''), { timeout: 8000 })
    await page.click('.setup .btn-primary')
    await page.waitForSelector('.ch-word', { timeout: 5000 })
  })
  await offlineCheck('offline, a language without built-in words says so instead of hanging', async () => {
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('pg2:settings') || '{}')
      localStorage.setItem('pg2:settings', JSON.stringify({ ...s, language: 'custom', customLanguage: 'Polish' }))
    })
    await page.goto(URL_, { waitUntil: 'domcontentloaded' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.goto(`${URL_}#/g/charades`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.setup .btn-primary', { timeout: 8000 })
    await page.click('.setup .btn-primary')
    await page.waitForFunction(
      () => /unavailable|could not|failed|network/i.test(document.body.innerText),
      { timeout: 20000 }
    )
    assert(!(await page.$('.ch-word')), 'must not show a word with no network')
  })
  await page.__ctx.close()
})

/* -------------------------------- settings -------------------------------- */
await section('settings', async () => {
  const page = await newPage()
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await check('settings persist across a reload', async () => {
    await page.click('button[aria-label="Settings"]')
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await page.fill('input[aria-label="OpenRouter API key"]', 'sk-or-v1-testkey')
    await page.fill('input[aria-label="Model ID"]', 'some/other-model')
    await page.click('.sheet-backdrop')
    await page.reload({ waitUntil: 'networkidle' })
    await page.click('button[aria-label="Settings"]')
    await page.waitForSelector('.sheet', { timeout: 3000 })
    assert((await page.inputValue('input[aria-label="OpenRouter API key"]')) === 'sk-or-v1-testkey')
    assert((await page.inputValue('input[aria-label="Model ID"]')) === 'some/other-model')
  })
  await check('the BYOK warning is shown next to the key field', async () => {
    const txt = await page.textContent('.sheet')
    assert(/readable by anyone/i.test(txt), 'no key-exposure warning')
  })
  await check('charades has levels but no topic; heads up has both', async () => {
    await page.mouse.click(195, 30)
    await page.waitForSelector('.sheet', { state: 'detached', timeout: 3000 })
    await page.goto(`${URL_}#/g/charades`, { waitUntil: 'networkidle' })
    await page.waitForSelector('[aria-label="Levels"]', { timeout: 5000 })
    assert(!(await page.$('.topic-btn')), 'charades shows a topic')
    await page.goto(`${URL_}#/g/headsup`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.topic-btn', { timeout: 5000 })
    assert(await page.$('[aria-label="Levels"]'), 'heads up has no levels')
  })
  await check('levels toggle independently and the last one stays on', async () => {
    const pressed = () => page.$$eval('[aria-label="Levels"] button', (bs) => bs.map((b) => b.getAttribute('aria-pressed')).join(','))
    assert((await pressed()) === 'true,false,false', `default levels ${await pressed()}`)
    await page.click('[aria-label="Levels"] >> text=Hard')
    assert((await pressed()) === 'true,false,true', 'hard did not join easy')
    await page.click('[aria-label="Levels"] >> text=Easy')
    await page.click('[aria-label="Levels"] >> text=Hard')
    assert((await pressed()) === 'false,false,true', 'the last level was switched off')
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pg2:settings')))
    assert(JSON.stringify(s.levels) === '[3]', JSON.stringify(s.levels))
  })
  await check('Spanish shows Spanish topic names', async () => {
    await page.click('[aria-label="Language"] >> text=Español')
    await page.click('.topic-btn')
    await page.waitForSelector('.topic-grid', { timeout: 3000 })
    assert(await page.$('.topic-tile:has-text("Comida y bebida")'), 'no Spanish topic names')
    await page.mouse.click(195, 30)
    await page.waitForSelector('.sheet', { state: 'detached', timeout: 3000 })
    await page.click('[aria-label="Language"] >> text=English')
  })
  await check('topic picker offers presets and a freeform topic', async () => {
    await page.click('.topic-btn')
    await page.waitForSelector('.topic-grid', { timeout: 3000 })
    assert((await page.$$('.topic-tile')).length > 20, 'too few presets')
    await page.fill('input[aria-label="Custom topic"]', 'things only a plumber would know')
    await page.click('text=Use this topic')
    await sleep(300)
    assert((await page.textContent('.topic-btn')).includes('plumber'), 'custom topic not applied')
  })
  await check('Reset brings back the default model and effort', async () => {
    await page.goto(URL_, { waitUntil: 'networkidle' })
    await page.click('button[aria-label="Settings"]')
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await page.click('[aria-label="Thinking effort"] >> text=High')
    await page.click('.sheet button:has-text("Reset")')
    assert((await page.inputValue('input[aria-label="Model ID"]')) === 'openai/gpt-6.1-sol')
    assert((await page.getAttribute('[aria-label="Thinking effort"] >> text=Low', 'aria-pressed')) === 'true')
    assert(await page.isDisabled('.sheet button:has-text("Reset")'), 'reset still enabled at defaults')
  })
  await page.__ctx.close()
})

/* ----------------------------- fullscreen gate ---------------------------- */
await section('fullscreen gate', async () => {
  const page = await newPage({ fullscreen: false })
  await page.addInitScript(() => {
    window.__fs = { el: null, requests: 0 }
    Object.defineProperty(document, 'fullscreenElement', { get: () => window.__fs.el, configurable: true })
    Element.prototype.requestFullscreen = function () {
      window.__fs.requests++
      if (window.__fs.deny) return Promise.reject(new Error('denied'))
      window.__fs.el = this
      document.dispatchEvent(new Event('fullscreenchange'))
      return Promise.resolve()
    }
  })
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await check('the gate covers the app until it is dismissed by a tap', async () => {
    await page.waitForSelector('.fs-gate', { timeout: 3000 })
    await page.click('.fs-gate')
    await page.waitForSelector('.fs-gate', { state: 'detached', timeout: 3000 })
    assert((await page.evaluate(() => window.__fs.requests)) === 1, 'fullscreen not requested')
    await page.click('[data-game="charades"].game-card')
    await page.waitForSelector('.setup')
  })
  await check('leaving fullscreen brings the gate straight back', async () => {
    await page.evaluate(() => {
      window.__fs.el = null
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    await page.waitForSelector('.fs-gate', { timeout: 3000 })
    await page.click('.fs-gate')
    await page.waitForSelector('.fs-gate', { state: 'detached', timeout: 3000 })
    assert(!!(await page.$('.setup')), 'gate reset the current screen')
  })
  await check('a blocked request keeps the gate up with a retry hint', async () => {
    await page.evaluate(() => {
      window.__fs.deny = true
      window.__fs.el = null
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    await page.waitForSelector('.fs-gate', { timeout: 3000 })
    await page.click('.fs-gate')
    await sleep(200)
    assert(!!(await page.$('.fs-gate')), 'gate left on a failed request')
    assert(/tap again/i.test(await page.textContent('.fs-gate-hint')), 'no retry hint')
    await page.evaluate(() => { window.__fs.deny = false })
    await page.click('.fs-gate')
    await page.waitForSelector('.fs-gate', { state: 'detached', timeout: 3000 })
  })
  await page.__ctx.close()
})

/* ----------------------- installed app navigation ------------------------- */
await section('installed app navigation', async () => {
  // Emulate only display-mode detection. Escape exercises the browser's real CloseWatcher;
  // these checks do not simulate Android system bars or its physical Back gesture.
  const page = await newPage()
  await page.addInitScript(() => {
    const media = window.matchMedia.bind(window)
    window.matchMedia = (query) => query.includes('display-mode:')
      ? media(query.includes('display-mode: fullscreen') ? '(min-width: 0px)' : '(max-width: 0px)')
      : media(query)
  })
  await page.goto(URL_, { waitUntil: 'networkidle' })
  await check('fullscreen install is identified correctly', async () => {
    await page.click('button[aria-label="Settings"]')
    assert((await page.textContent('.sheet')).includes('· fullscreen ·'), 'fullscreen mode not detected')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.sheet', { state: 'detached' })
  })
  await check('Back closes sheet, then round, then setup without phantom history', async () => {
    await page.click('[data-game="charades"].game-card')
    await page.getByRole('button', { name: /Start/ }).click()
    await page.waitForSelector('.ch-card')
    const length = await page.evaluate(() => history.length)
    await page.keyboard.press('Escape')
    await page.waitForSelector('.setup')
    assert(!(await page.$('.game-card')), 'Back skipped setup')
    await page.click('[aria-label="How to play"]')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.sheet', { state: 'detached' })
    assert(!!(await page.$('.setup')), 'sheet dismissal also left setup')
    assert((await page.evaluate(() => history.length)) === length, 'dismissal changed history')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.game-card')
    await page.keyboard.press('Escape')
    assert(!!(await page.$('.game-card')), 'stale watcher acted at home')
  })
  for (const game of ['headsup', 'charades', 'undercover']) {
    await check(`${game} direct launch Back returns home`, async () => {
      // Cross-document navigation resets app-owned history metadata.
      await page.goto('about:blank')
      await page.goto(`${URL_}#/g/${game}`, { waitUntil: 'networkidle' })
      await page.waitForSelector('.setup')
      await page.keyboard.press('Escape')
      await page.waitForSelector('.game-card')
    })
  }
  await check('closing a sheet by tapping does not consume the next Back', async () => {
    await page.click('[data-game="charades"].game-card')
    await page.waitForSelector('.setup')
    await page.click('[aria-label="How to play"]')
    await page.click('.sheet-backdrop', { position: { x: 5, y: 5 } })
    await page.waitForSelector('.sheet', { state: 'detached' })
    await page.keyboard.press('Escape')
    await page.waitForSelector('.game-card')
  })
  await page.__ctx.close()
})

console.log(results.join('\n'))
console.log(`\n${pass} passed, ${fail} failed${skipped ? `, ${skipped} skipped` : ''}\n`)
await browser.close()
server.close()
process.exit(fail ? 1 : 0)
