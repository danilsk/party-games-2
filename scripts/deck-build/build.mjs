// Usage: node build.mjs --topics=anything,animals --langs=en,ru,es --concurrency=8 [--anything-cap=100,100,100]
// Output is counts only: deck words live in .deck-build/state and must never be printed.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TOPICS, ANYTHING, ANYTHING_AREAS, CAPS } from './topics.mjs'
import { genPrompt, judgePrompt, GEN_SCHEMA, JUDGE_SCHEMA } from './prompts.mjs'
import { norm } from './norm.mjs'
import { ROOT, MODEL, stats, log, ask, pool } from './claude.mjs'

const STATE = path.join(ROOT, 'state')
const EFFORT = 'medium'
const BATCH = 25
const MIN_RATE = 0.4
const STRIKES = 2

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const langs = (args.langs || 'en,ru,es').split(',')
const all = [ANYTHING, ...TOPICS]
const topics = args.topics ? args.topics.split(',').map((id) => all.find((t) => t.id === id) || fail(`unknown topic ${id}`)) : all
const concurrency = Number(args.concurrency || 8)
const anythingCap = args['anything-cap']?.split(',').map(Number)

function fail(msg) { console.error(msg); process.exit(1) }

const tidy = (w) => typeof w === 'string' && w.trim() === w && w.length > 0 && w.length <= 40

async function loadCell(file) {
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'))
  return { kept: [], rejected: [], batches: [], strikes: 0, stop: null }
}

async function runCell(lang, topic, level, cap, cells) {
  const file = path.join(STATE, lang, `${topic.id}.${level}.json`)
  const st = cells[level]
  if (st.stop === 'cap' && st.kept.length < cap) st.stop = null
  const maxBatches = Math.ceil(cap / BATCH) * 4 + 2
  const tag = `${lang} ${topic.id} L${level}`
  while (!st.stop) {
    const deck = [1, 2, 3].flatMap((l) => cells[l].kept.map((k) => k.w))
    const known = new Set([...deck, ...[1, 2, 3].flatMap((l) => cells[l].rejected)].map(norm))
    const areas = topic.tier === 'anything'
      ? Array.from({ length: 4 }, (_, i) => ANYTHING_AREAS[(st.batches.length * 4 + i + level * 7) % ANYTHING_AREAS.length])
      : null
    const gen = await ask(genPrompt({ lang, topic, level, deck, rejected: [1, 2, 3].flatMap((l) => cells[l].rejected), areas }), GEN_SCHEMA, `${tag} gen`, EFFORT)
    if (!gen) { st.stop = 'error'; break }
    const fresh = []
    for (const w of (gen.items || []).map((x) => String(x).trim())) {
      if (!tidy(w) || known.has(norm(w))) continue
      known.add(norm(w))
      fresh.push(w)
    }
    let keptNow = 0
    if (fresh.length) {
      const verdict = await ask(judgePrompt({ lang, topic, level, deck, candidates: fresh }), JUDGE_SCHEMA, `${tag} judge`, EFFORT)
      if (!verdict) { st.stop = 'error'; break }
      const byN = new Map((verdict.verdicts || []).map((v) => [v.n, v]))
      fresh.forEach((w, i) => {
        const v = byN.get(i + 1)
        if (!v) return
        if (v.keep && v.fame >= 4) { st.kept.push({ w, fame: v.fame }); keptNow++ } else st.rejected.push(w)
      })
    }
    const rate = fresh.length ? keptNow / fresh.length : 0
    st.batches.push({ gen: (gen.items || []).length, fresh: fresh.length, kept: keptNow })
    st.strikes = rate < MIN_RATE ? st.strikes + 1 : 0
    if (st.kept.length >= cap) st.stop = 'cap'
    else if (st.strikes >= STRIKES) st.stop = 'dry'
    else if (st.batches.length >= maxBatches) st.stop = 'max'
    await writeFile(file, JSON.stringify(st))
    await log(`${tag} b${st.batches.length}: gen ${(gen.items || []).length} new ${fresh.length} kept ${keptNow} -> ${st.kept.length}/${cap}${st.stop ? ` [${st.stop}]` : ''}`)
  }
  await writeFile(file, JSON.stringify(st))
}

async function runJob(lang, topic) {
  await mkdir(path.join(STATE, lang), { recursive: true })
  const caps = topic.tier === 'anything' && anythingCap ? anythingCap : CAPS[topic.tier]
  const cells = {}
  for (const l of [1, 2, 3]) cells[l] = await loadCell(path.join(STATE, lang, `${topic.id}.${l}.json`))
  for (const l of [1, 2, 3]) await runCell(lang, topic, l, caps[l - 1], cells)
  await log(`DONE ${lang} ${topic.id}: ${[1, 2, 3].map((l) => `${cells[l].kept.length}/${caps[l - 1]} ${cells[l].stop}`).join(' | ')}`)
}

await mkdir(STATE, { recursive: true })
const jobs = topics.flatMap((t) => langs.filter((l) => !t.langs || t.langs.includes(l)).map((l) => [l, t]))
await log(`START ${jobs.length} jobs, concurrency ${concurrency}, ${MODEL} @ ${EFFORT}`)
await pool(jobs, concurrency, ([l, t]) => runJob(l, t))
await log(`ALL DONE calls ${stats.calls}, failures ${stats.failures}, avg ${(stats.secs / Math.max(1, stats.calls)).toFixed(0)}s/call, tokens in ${stats.inTok} out ${stats.outTok}`)
