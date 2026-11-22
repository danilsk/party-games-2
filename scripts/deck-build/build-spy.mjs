// Usage: node build-spy.mjs --step=build|audit|assemble [--langs=en,ru,es] [--lanes=2] [--cap=880] [--max-batches=N] [--retry-dry] [--redo] [--effort=medium]
// Output is counts only: deck words live in .deck-build/spy and must never be printed.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { CAP, KINDS, REASONS, GEN_SCHEMA, JUDGE_SCHEMA, AUDIT_SCHEMA, GUESS_SCHEMA, genPrompt, judgePrompt, auditPrompt, guessPrompt } from './spy.mjs'
import { ANYTHING_AREAS as AREAS } from './topics.mjs'
import { norm } from './norm.mjs'
import { ROOT, MODEL, stats, opts, log, ask, setLog } from './claude.mjs'

const STATE = path.join(ROOT, 'spy')
const BANK = path.resolve(ROOT, '../src/content/bank')
const BATCH = 20
const MIN_RATE = 0.15
const STRIKES = 4
const CHUNK = 100
const kinds = Object.keys(KINDS)

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const step = args.step || 'build'
const langs = (args.langs || 'en,ru,es').split(',')
const lanes = Number(args.lanes || 2)
const cap = Number(args.cap || Math.round(CAP * 1.1))
const effort = args.effort || 'medium'

const tidy = (w) => typeof w === 'string' && w.trim() === w && w.length > 0 && w.length <= 40
const file = (lang) => path.join(STATE, `${lang}.json`)
const load = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : { kept: [], rejected: [], batches: [], strikes: 0, stop: null, next: 0 })
const pairKey = (a, b) => [norm(a), norm(b)].sort().join('|')
const byKind = (kept) => Object.fromEntries(kinds.map((k) => [k, kept.filter((p) => p.kind === k).length]))

const writes = new Map()
function save(f, st) {
  const p = (writes.get(f) || Promise.resolve()).then(() => writeFile(f, JSON.stringify(st)))
  writes.set(f, p)
  return p
}

function quota(kept, n) {
  const have = byKind(kept)
  let want = kinds.map((k) => [k, Math.max(0, KINDS[k][0] * cap - have[k])])
  if (!want.some(([, x]) => x)) want = kinds.map((k) => [k, KINDS[k][0]])
  const sum = want.reduce((s, [, x]) => s + x, 0)
  const raw = want.map(([k, x]) => [k, (x / sum) * n])
  const q = Object.fromEntries(raw.map(([k, x]) => [k, Math.floor(x)]))
  const left = n - Object.values(q).reduce((s, x) => s + x, 0)
  raw.sort((a, b) => (b[1] % 1) - (a[1] % 1)).slice(0, left).forEach(([k]) => q[k]++)
  return q
}

function near(guess, word) {
  const x = norm(String(guess))
  const y = norm(word)
  if (x === y) return true
  const m = Math.min(x.length, y.length)
  if (m < 5 || Math.abs(x.length - y.length) > 3) return false
  let i = 0
  while (i < m && x[i] === y[i]) i++
  return i >= m - 2
}

async function guessed(lang, list, tag) {
  if (!list.length) return []
  const [ga, gb] = await Promise.all(['a', 'b'].map((side) =>
    ask(guessPrompt({ lang, words: list.map((p) => p[side]) }), GUESS_SCHEMA, `${tag} guess`, 'low')))
  if (!ga || !gb) return null
  const top = (res) => new Map((res.guesses || []).map((x) => [x.n, (x.words || []).slice(0, 3)]))
  const fromA = top(ga)
  const fromB = top(gb)
  return list.map((p, i) => (fromA.get(i + 1) || []).some((w) => near(w, p.b)) || (fromB.get(i + 1) || []).some((w) => near(w, p.a)))
}

async function lane(lang, st, k) {
  const maxBatches = Number(args['max-batches'] || Math.ceil(cap / BATCH) * 5)
  const tag = `${lang} spy${lanes > 1 ? `.${k}` : ''}`
  while (!st.stop) {
    const b = st.next++
    const areas = Array.from({ length: 5 }, (_, i) => AREAS[(b * 5 + i + k * 11) % AREAS.length])
    const deck = st.kept.map((p) => [p.a, p.b])
    const gen = await ask(genPrompt({ lang, quota: quota(st.kept, BATCH), areas, deck, rejected: st.rejected }), GEN_SCHEMA, `${tag} gen`, 'medium')
    if (!gen) { st.stop = 'error'; break }
    if (st.stop) break
    const used = new Set(st.kept.flatMap((p) => [norm(p.a), norm(p.b)]))
    const tried = new Set(st.rejected.map(([a, b]) => pairKey(a, b)))
    const fresh = []
    for (const p of gen.pairs || []) {
      const a = String(p.a).trim()
      const b = String(p.b).trim()
      if (!tidy(a) || !tidy(b) || norm(a) === norm(b) || used.has(norm(a)) || used.has(norm(b)) || tried.has(pairKey(a, b))) continue
      used.add(norm(a))
      used.add(norm(b))
      fresh.push([a, b])
    }
    let keptNow = 0
    const why = { fame: 0, obvious: 0, far: 0, close: 0, other: 0, guessed: 0 }
    if (fresh.length) {
      const now = st.kept.map((p) => [p.a, p.b])
      const verdict = await ask(judgePrompt({ lang, deck: now, candidates: fresh }), JUDGE_SCHEMA, `${tag} judge`, 'high')
      if (!verdict) { st.stop = 'error'; break }
      const byN = new Map((verdict.verdicts || []).map((v) => [v.n, v]))
      const passed = []
      fresh.forEach(([a, b], i) => {
        const v = byN.get(i + 1)
        if (!v) return
        if (v.keep && v.fame >= 4 && v.obvious <= 3 && v.blend >= 2 && v.blend <= 4) passed.push({ a, b, kind: v.kind, fame: v.fame, obvious: v.obvious, blend: v.blend })
        else {
          st.rejected.push([a, b])
          why[v.fame < 4 ? 'fame' : v.obvious > 3 ? 'obvious' : v.blend < 2 ? 'far' : v.blend > 4 ? 'close' : 'other']++
        }
      })
      const hit = await guessed(lang, passed, tag)
      if (!hit) { st.stop = 'error'; break }
      const have = new Set(st.kept.flatMap((p) => [norm(p.a), norm(p.b)]))
      passed.forEach((p, i) => {
        if (have.has(norm(p.a)) || have.has(norm(p.b))) return
        if (hit[i]) { st.rejected.push([p.a, p.b]); why.guessed++; return }
        st.kept.push(p)
        have.add(norm(p.a))
        have.add(norm(p.b))
        keptNow++
      })
    }
    const rate = fresh.length ? keptNow / fresh.length : 0
    st.batches.push({ gen: (gen.pairs || []).length, fresh: fresh.length, kept: keptNow, why })
    st.strikes = rate < MIN_RATE ? st.strikes + 1 : 0
    if (st.kept.length >= cap) st.stop = 'cap'
    else if (st.strikes >= STRIKES) st.stop ||= 'dry'
    else if (st.batches.length >= maxBatches) st.stop ||= 'max'
    await save(file(lang), st)
    await log(`${tag} b${st.batches.length}: gen ${(gen.pairs || []).length} new ${fresh.length} kept ${keptNow} ${JSON.stringify(why)} -> ${st.kept.length}/${cap}${st.stop ? ` [${st.stop}]` : ''}`)
  }
}

async function build(lang) {
  const st = await load(file(lang))
  if (st.stop && (st.stop !== 'dry' || 'retry-dry' in args) && st.kept.length < cap) Object.assign(st, { stop: null, strikes: 0 })
  await Promise.all(Array.from({ length: lanes }, (_, k) => lane(lang, st, k)))
  await save(file(lang), st)
  await log(`DONE ${lang} spy: ${st.kept.length}/${cap} ${st.stop} kinds ${JSON.stringify(byKind(st.kept))}`)
}

const totals = Object.fromEntries(REASONS.map((r) => [r, 0]))
let audited = 0

async function audit(lang) {
  if (!existsSync(file(lang))) return
  const st = JSON.parse(await readFile(file(lang), 'utf8'))
  if ('redo' in args || !st.audit) st.audit = { flags: [], upto: 0 }
  const all = st.kept.map((p) => [p.a, p.b])
  const from = st.audit.upto
  const by = {}
  for (let i = from; i < all.length; i += CHUNK) {
    const chunk = all.slice(i, i + CHUNK)
    const res = await ask(auditPrompt({ lang, chunk, earlier: all.slice(0, i) }), AUDIT_SCHEMA, `${lang} spy@${i} audit`, effort)
    if (!res) break
    const flags = (res.flags || []).filter((x) => chunk[x.n - 1]).map((x) => ({ key: pairKey(...chunk[x.n - 1]), why: x.why }))
    st.audit.flags.push(...flags)
    st.audit.upto = i + chunk.length
    await writeFile(file(lang), JSON.stringify(st))
    for (const x of flags) { by[x.why] = (by[x.why] || 0) + 1; totals[x.why]++ }
  }
  audited += st.audit.upto - from
  await log(`${lang} spy: audited ${from}..${st.audit.upto} of ${all.length}, flagged ${JSON.stringify(by)}`)
}

async function assemble(lang) {
  if (!existsSync(file(lang))) return console.log(`${lang}: not built`)
  const st = JSON.parse(await readFile(file(lang), 'utf8'))
  const flagged = new Set((st.audit?.flags || []).map((x) => x.key))
  const used = new Set()
  const keep = st.kept
    .filter((p) => !flagged.has(pairKey(p.a, p.b)))
    .map((p, i) => ({ ...p, i }))
    .sort((x, y) => x.obvious - y.obvious || y.fame - x.fame || x.i - y.i)
    .filter((p) => !used.has(norm(p.a)) && !used.has(norm(p.b)) && used.add(norm(p.a)) && used.add(norm(p.b)))
    .slice(0, CAP)
    .sort((x, y) => x.i - y.i)
  await writeFile(path.join(BANK, `undercover.${lang}.js`), `export default ${JSON.stringify(keep.map((p) => [p.a, p.b]))}\n`)
  console.log(`${lang}: spy ${keep.length} pairs, kinds ${JSON.stringify(byKind(keep))}`)
}

await mkdir(STATE, { recursive: true })
if (step === 'build') {
  await setLog('spy.log')
  await log(`START spy ${langs.join(',')}, ${lanes} lane(s), cap ${cap}, ${MODEL}`)
  await Promise.all(langs.map(build))
  await log(`ALL DONE calls ${stats.calls}, failures ${stats.failures}, avg ${(stats.secs / Math.max(1, stats.calls)).toFixed(0)}s/call`)
} else if (step === 'audit') {
  await setLog('spy-audit.log')
  opts.stopOnLimit = true
  await Promise.all(langs.map(audit))
  const n = Object.values(totals).reduce((a, b) => a + b, 0)
  await log(`AUDIT DONE ${audited} pairs, ${n} flagged ${JSON.stringify(totals)} calls ${stats.calls} failures ${stats.failures}`)
} else if (step === 'assemble') {
  for (const lang of langs) await assemble(lang)
}
