// Usage: node build-charades.mjs --step=build|audit|topup|panel|assemble [--level=2] [--langs=en,ru,es] [--lanes=1] [--cap=525,525,315] [--max-batches=N] [--retry-dry] [--redo] [--effort=medium]
// Output is counts only: deck words live in .deck-build/charades and must never be printed.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { CAPS, AREAS, REASONS, GEN_SCHEMA, JUDGE_SCHEMA, AUDIT_SCHEMA, TOP_JUDGE_SCHEMA, PANEL_SCHEMA, genPrompt, judgePrompt, auditPrompt, topGenPrompt, topJudgePrompt, panelPrompt } from './charades.mjs'
import { norm } from './norm.mjs'
import { ROOT, MODEL, stats, opts, log, ask, setLog } from './claude.mjs'

const STATE = path.join(ROOT, 'charades')
const BANK = path.resolve(ROOT, '../src/content/bank')
const BATCH = 25
const MIN_RATE = 0.25
const STRIKES = 3
const CHUNK = 100
const LV = [1, 2, 3]
const TOP = { min: 4, strikes: 2, max: 10, anchors: 40, panel: 50 }

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const step = args.step || 'build'
const langs = (args.langs || 'en,ru,es').split(',')
const lanes = Number(args.lanes || 1)
const effort = args.effort || 'medium'
const caps = args.cap ? args.cap.split(',').map(Number) : CAPS.map((c) => Math.round(c * 1.05))

const tidy = (w) => typeof w === 'string' && w.trim() === w && w.length > 0 && w.length <= 40
const file = (lang, level) => path.join(STATE, `${lang}.${level}.json`)
const load = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : { kept: [], rejected: [], batches: [], strikes: 0, stop: null, next: 0 })

const writes = new Map()
function save(f, st) {
  const p = (writes.get(f) || Promise.resolve()).then(() => writeFile(f, JSON.stringify(st)))
  writes.set(f, p)
  return p
}

async function lane(lang, level, cells, k) {
  const st = cells[level]
  const cap = caps[level - 1]
  const maxBatches = Number(args['max-batches'] || Math.ceil(cap / BATCH) * 4 + 2)
  const tag = `${lang} charades L${level}${lanes > 1 ? `.${k}` : ''}`
  while (!st.stop) {
    const b = st.next++
    const areas = Array.from({ length: 4 }, (_, i) => AREAS[(b * 4 + i + level * 9 + k * 13) % AREAS.length])
    const deck = LV.flatMap((l) => cells[l].kept.map((x) => x.w))
    const rejected = LV.flatMap((l) => cells[l].rejected)
    const gen = await ask(genPrompt({ lang, level, deck, rejected, areas }), GEN_SCHEMA, `${tag} gen`, 'medium')
    if (!gen) { st.stop = 'error'; break }
    if (st.stop) break
    const known = new Set([...LV.flatMap((l) => cells[l].kept.map((x) => x.w)), ...LV.flatMap((l) => cells[l].rejected)].map(norm))
    const fresh = []
    for (const w of (gen.items || []).map((x) => String(x).trim())) {
      if (!tidy(w) || known.has(norm(w))) continue
      known.add(norm(w))
      fresh.push(w)
    }
    let keptNow = 0
    if (fresh.length) {
      const now = LV.flatMap((l) => cells[l].kept.map((x) => x.w))
      const verdict = await ask(judgePrompt({ lang, level, deck: now, candidates: fresh }), JUDGE_SCHEMA, `${tag} judge`, 'medium')
      if (!verdict) { st.stop = 'error'; break }
      const have = new Set(LV.flatMap((l) => cells[l].kept.map((x) => norm(x.w))))
      const byN = new Map((verdict.verdicts || []).map((v) => [v.n, v]))
      fresh.forEach((w, i) => {
        const v = byN.get(i + 1)
        if (!v || have.has(norm(w))) return
        if (v.keep && v.fame >= 4 && v.act >= 4) { st.kept.push({ w, fame: v.fame, act: v.act }); have.add(norm(w)); keptNow++ } else st.rejected.push(w)
      })
    }
    const rate = fresh.length ? keptNow / fresh.length : 0
    st.batches.push({ gen: (gen.items || []).length, fresh: fresh.length, kept: keptNow })
    st.strikes = rate < MIN_RATE ? st.strikes + 1 : 0
    if (st.kept.length >= cap) st.stop = 'cap'
    else if (st.strikes >= STRIKES) st.stop ||= 'dry'
    else if (st.batches.length >= maxBatches) st.stop ||= 'max'
    await save(file(lang, level), st)
    await log(`${tag} b${st.batches.length}: gen ${(gen.items || []).length} new ${fresh.length} kept ${keptNow} -> ${st.kept.length}/${cap}${st.stop ? ` [${st.stop}]` : ''}`)
  }
}

async function build(lang) {
  const cells = {}
  for (const l of LV) {
    cells[l] = await load(file(lang, l))
    if (cells[l].stop && (cells[l].stop !== 'dry' || 'retry-dry' in args) && cells[l].kept.length < caps[l - 1]) Object.assign(cells[l], { stop: null, strikes: 0 })
  }
  await Promise.all(LV.flatMap((l) => Array.from({ length: lanes }, (_, k) => lane(lang, l, cells, k))))
  for (const l of LV) await save(file(lang, l), cells[l])
  await log(`DONE ${lang} charades: ${LV.map((l) => `${cells[l].kept.length}/${caps[l - 1]} ${cells[l].stop}`).join(' | ')}`)
}

const totals = Object.fromEntries(REASONS.map((r) => [r, 0]))
let audited = 0

async function audit(lang, level) {
  const f = file(lang, level)
  if (!existsSync(f)) return
  const st = JSON.parse(await readFile(f, 'utf8'))
  if ('redo' in args || !st.audit) st.audit = { flags: [], upto: 0 }
  const before = []
  for (let l = 1; l < level; l++) if (existsSync(file(lang, l))) before.push(...JSON.parse(await readFile(file(lang, l), 'utf8')).kept.map((x) => x.w))
  const cards = st.kept.map((x) => x.w)
  const from = st.audit.upto
  const by = {}
  for (let i = from; i < cards.length; i += CHUNK) {
    const chunk = cards.slice(i, i + CHUNK)
    const res = await ask(auditPrompt({ lang, level, cards: chunk, earlier: [...before, ...cards.slice(0, i)] }), AUDIT_SCHEMA, `${lang} charades L${level}@${i} audit`, effort)
    if (!res) break
    const flags = (res.flags || []).filter((x) => chunk[x.n - 1]).map((x) => ({ w: chunk[x.n - 1], why: x.why }))
    st.audit.flags.push(...flags)
    st.audit.upto = i + chunk.length
    await writeFile(f, JSON.stringify(st))
    for (const x of flags) { by[x.why] = (by[x.why] || 0) + 1; totals[x.why]++ }
  }
  audited += st.audit.upto - from
  await log(`${lang} charades L${level}: audited ${from}..${st.audit.upto} of ${cards.length}, flagged ${JSON.stringify(by)}`)
}

function anchorsOf(kept) {
  const old = kept.filter((x) => !x.top)
  const pool = old.slice(0, Math.ceil(old.length / 2)).filter((x) => x.fame === 5)
  const n = Math.min(TOP.anchors, pool.length)
  return Array.from({ length: n }, (_, i) => pool[Math.floor((i * pool.length) / n)].w)
}

const usable = (st) => {
  const flagged = new Set((st.audit?.flags || []).map((x) => x.w))
  return st.kept.filter((x) => !flagged.has(x.w)).length
}

async function topup(lang, level) {
  const cells = {}
  for (const l of LV) cells[l] = await load(file(lang, l))
  const st = cells[level]
  const t = (st.top ||= { batches: [], strikes: 0, stop: null })
  if (t.stop === 'error') t.stop = null
  const anchors = anchorsOf(st.kept)
  const tag = `${lang} charades L${level} topup`
  while (!t.stop) {
    if (usable(st) >= CAPS[level - 1]) { t.stop = 'cap'; break }
    if (t.batches.length >= TOP.max) { t.stop = 'max'; break }
    const deck = LV.flatMap((l) => cells[l].kept.map((x) => x.w))
    const rejected = LV.flatMap((l) => cells[l].rejected)
    const gen = await ask(topGenPrompt({ lang, level, deck, rejected, anchors }), GEN_SCHEMA, `${tag} gen`, effort)
    if (!gen) { t.stop = 'error'; break }
    const known = new Set([...deck, ...rejected].map(norm))
    const fresh = []
    for (const w of (gen.items || []).map((x) => String(x).trim())) {
      if (!tidy(w) || known.has(norm(w))) continue
      known.add(norm(w))
      fresh.push(w)
    }
    let keptNow = 0
    if (fresh.length) {
      const verdict = await ask(topJudgePrompt({ lang, level, deck, candidates: fresh, anchors }), TOP_JUDGE_SCHEMA, `${tag} judge`, effort)
      if (!verdict) { t.stop = 'error'; break }
      const byN = new Map((verdict.verdicts || []).map((v) => [v.n, v]))
      fresh.forEach((w, i) => {
        const v = byN.get(i + 1)
        if (v?.keep && v.fame >= 4 && v.act >= 4 && v.fun >= 4 && v.bar !== 'below') {
          st.kept.push({ w, fame: v.fame, act: v.act, fun: v.fun, top: true })
          keptNow++
        } else st.rejected.push(w)
      })
    }
    t.batches.push({ gen: (gen.items || []).length, fresh: fresh.length, kept: keptNow })
    t.strikes = keptNow < TOP.min ? t.strikes + 1 : 0
    if (t.strikes >= TOP.strikes) t.stop = 'dry'
    await save(file(lang, level), st)
    await log(`${tag} b${t.batches.length}: gen ${(gen.items || []).length} new ${fresh.length} kept ${keptNow} -> ${usable(st)}/${CAPS[level - 1]}${t.stop ? ` [${t.stop}]` : ''}`)
  }
  await save(file(lang, level), st)
  await log(`DONE ${tag}: +${st.kept.filter((x) => x.top).length} new, ${usable(st)}/${CAPS[level - 1]} usable, ${t.stop}`)
}

async function panel(lang, level) {
  const f = file(lang, level)
  if (!existsSync(f)) return
  const st = JSON.parse(await readFile(f, 'utf8'))
  st.audit ||= { flags: [], upto: 0 }
  const anchors = anchorsOf(st.kept)
  const todo = st.kept.filter((x) => x.top && x.panel === undefined)
  let done = 0
  let flagged = 0
  for (let i = 0; i < todo.length; i += TOP.panel) {
    const chunk = todo.slice(i, i + TOP.panel)
    const res = await ask(panelPrompt({ lang, level, cards: chunk.map((x) => x.w), anchors }), PANEL_SCHEMA, `${lang} charades L${level} panel@${i}`, effort)
    if (!res) break
    const bad = new Set((res.flags || []).map((x) => x.n))
    chunk.forEach((x, j) => {
      x.panel = !bad.has(j + 1)
      if (!x.panel) { st.audit.flags.push({ w: x.w, why: 'weak' }); flagged++ }
    })
    done += chunk.length
    await writeFile(f, JSON.stringify(st))
  }
  await log(`${lang} charades L${level} panel: checked ${done} of ${todo.length} new, flagged ${flagged}, usable ${usable(st)}/${CAPS[level - 1]}`)
}

async function assemble(lang) {
  const seen = new Set()
  const out = []
  for (const l of LV) {
    if (!existsSync(file(lang, l))) return console.log(`${lang}: level ${l} not built`)
    const { kept, audit: au } = JSON.parse(await readFile(file(lang, l), 'utf8'))
    const flagged = new Set((au?.flags || []).map((x) => x.w))
    out.push(kept
      .filter((x) => !flagged.has(x.w))
      .map((x, i) => ({ ...x, i }))
      .sort((a, b) => b.fame + b.act - a.fame - a.act || a.i - b.i)
      .map((x) => x.w)
      .filter((w) => !seen.has(norm(w)) && seen.add(norm(w)))
      .slice(0, CAPS[l - 1]))
  }
  await writeFile(path.join(BANK, `charades.${lang}.js`), `export default ${JSON.stringify(out)}\n`)
  console.log(`${lang}: charades ${out.map((x) => x.length).join('/')}`)
}

await mkdir(STATE, { recursive: true })
if (step === 'build') {
  await setLog('charades.log')
  await log(`START charades ${langs.join(',')}, ${lanes} lane(s) per level, ${MODEL}`)
  await Promise.all(langs.map(build))
  await log(`ALL DONE calls ${stats.calls}, failures ${stats.failures}, avg ${(stats.secs / Math.max(1, stats.calls)).toFixed(0)}s/call`)
} else if (step === 'audit') {
  await setLog('charades-audit.log')
  opts.stopOnLimit = true
  await Promise.all(langs.flatMap((lang) => LV.map((l) => audit(lang, l))))
  const n = Object.values(totals).reduce((a, b) => a + b, 0)
  await log(`AUDIT DONE ${audited} cards, ${n} flagged ${JSON.stringify(totals)} calls ${stats.calls} failures ${stats.failures}`)
} else if (step === 'topup' || step === 'panel') {
  const level = Number(args.level || 2)
  await setLog(`charades-${step}.log`)
  opts.stopOnLimit = true
  await log(`START charades ${step} L${level} ${langs.join(',')}, ${MODEL}, ${effort}`)
  await Promise.all(langs.map((lang) => (step === 'topup' ? topup : panel)(lang, level)))
  await log(`${step.toUpperCase()} DONE calls ${stats.calls}, failures ${stats.failures}`)
} else if (step === 'assemble') {
  for (const lang of langs) await assemble(lang)
}
