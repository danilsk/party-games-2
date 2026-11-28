// Party playtest of every kept card in every mode, against a bar of each deck's own best cards.
// Usage: node judge-all.mjs [--modes=headsup,charades,spy] [--langs=en,ru,es] [--concurrency=4] [--effort=medium] [--dry]
// Flags land in each state file's audit.flags (why 'weak'), so the assemble steps drop them. Prints counts only.
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TOPICS, ANYTHING } from './topics.mjs'
import { AUDIENCE, GAME as HU_GAME, levelText, bar as huBar, who, placeRule } from './prompts.mjs'
import { PANEL_SCHEMA, panelPrompt } from './charades.mjs'
import { GAME as SPY_GAME, NAME as SPY_NAME } from './spy.mjs'
import { norm } from './norm.mjs'
import { ROOT, MODEL, stats, opts, log, ask, pool, setLog } from './claude.mjs'

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const modes = (args.modes || 'headsup,charades,spy').split(',')
const langs = (args.langs || 'en,ru,es').split(',')
const effort = args.effort || 'medium'
const CHUNK = { headsup: 200, charades: 100, spy: 100 }
const pairKey = (a, b) => [norm(a), norm(b)].sort().join('|')

const PARTY = 'Picture a real party: a mixed group of this audience, a little tired, a few drinks in.'
const FAIR = 'Do not flag anything just to find something: one as good as the bar stays.'
const numbered = (xs) => xs.map((c, i) => `${i + 1}. ${c}`).join('\n')

function anchorsOf(kept, good, max) {
  const old = kept.filter((x) => !x.top)
  const pool = old.slice(0, Math.ceil(old.length / 2)).filter(good)
  const n = Math.min(max, pool.length)
  return Array.from({ length: n }, (_, i) => pool[Math.floor((i * pool.length) / n)])
}

function headsupPrompt({ lang, topic, chunk }) {
  const a = AUDIENCE[lang]
  let n = 0
  const sections = [1, 2, 3].map((level) => {
    const items = chunk.filter((c) => c.p.level === level)
    if (!items.length) return ''
    return `${levelText(topic, level)}
The bar for this level: ${items[0].p.anchors.join(', ')}
${items.map((c) => `${++n}. ${c.x.w}`).join('\n')}`
  }).filter(Boolean)
  return {
    order: [1, 2, 3].flatMap((level) => chunk.filter((c) => c.p.level === level)),
    system: `You playtest word cards for ${HU_GAME}. You reply with JSON only.`,
    user: `${PARTY} For each card below, picture one player holding it to their forehead while friends describe it without saying it.

Language: ${a.language}
Audience: ${who(a, topic)}.
Topic: ${topic.name} — ${topic.scope}.
The cards are grouped by level. Difficulty means how hard a card is to describe, not how rare it is. Each level has its own bar: cards from this deck that show the quality we want at that level.

Flag every card that would fall flat:
- it fails this bar: ${huBar(topic)};
- friends would struggle to describe it, or the guesser would not get it within a minute (harder levels take more clues, but still fit in a minute);
${topic.tier === 'anything' ? '' : `- it does not clearly belong to the topic. ${placeRule(topic)}\n`}- it is dull, or the wording is not what people say;
- it is clearly weaker than the bar cards of its level.
${FAIR}

${sections.join('\n\n')}

Reply as {"flags": [{"n": 3}]}, listing only the cards that would fall flat; an empty list if none.`,
  }
}

function spyPrompt({ lang, cards, anchors }) {
  const a = AUDIENCE[lang]
  return {
    system: `You playtest word pairs for ${SPY_NAME}. You reply with JSON only.`,
    user: `${SPY_GAME}

${PARTY} For each pair below, picture a round played with it.

Language: ${a.language}
Audience: ${a.who}.

The bar: these pairs from this deck show the quality we want: ${anchors.join('; ')}

Flag every pair that would fall flat:
- someone in the group has never heard of one of the words;
- the words are so close, or such near-synonyms, that clues cannot tell them apart and the round goes nowhere;
- the words are so far apart that the spy is exposed by the first clue;
- one word gives the other away: always said together, opposites, an obvious counterpart;
- it is dull to give clues about, or the wording is not what people say;
- it is clearly weaker than the bar pairs.
${FAIR}

Pairs to check:
${numbered(cards)}

Reply as {"flags": [{"n": 3}]}, listing only the pairs that would fall flat; an empty list if none.`,
  }
}

async function jobs() {
  const out = []
  if (modes.includes('headsup')) {
    for (const lang of langs) for (const topic of [ANYTHING, ...TOPICS]) {
      const files = [1, 2, 3].map((level) => ({ level, file: path.join(ROOT, 'state', lang, `${topic.id}.${level}.json`) })).filter((f) => existsSync(f.file))
      if (!files.length) continue
      out.push({
        mode: 'headsup', tag: `${lang} ${topic.id}`, files,
        flag: (x) => ({ w: x.w, why: 'weak' }),
        anchors: (kept) => anchorsOf(kept, (x) => x.fame === 5, Math.min(15, Math.floor(kept.length / 3))).map((x) => x.w),
        prompt: (chunk) => headsupPrompt({ lang, topic, chunk }),
      })
    }
  }
  if (modes.includes('charades')) {
    for (const lang of langs) for (const level of [1, 2, 3]) {
      const file = path.join(ROOT, 'charades', `${lang}.${level}.json`)
      if (!existsSync(file)) continue
      out.push({
        mode: 'charades', tag: `${lang} charades L${level}`, files: [{ level, file }],
        flag: (x) => ({ w: x.w, why: 'weak' }),
        anchors: (kept) => anchorsOf(kept, (x) => x.fame === 5, 40).map((x) => x.w),
        prompt: (chunk) => panelPrompt({ lang, level, cards: chunk.map((c) => c.x.w), anchors: chunk[0].p.anchors }),
      })
    }
  }
  if (modes.includes('spy')) {
    for (const lang of langs) {
      const file = path.join(ROOT, 'spy', `${lang}.json`)
      if (!existsSync(file)) continue
      out.push({
        mode: 'spy', tag: `${lang} spy`, files: [{ level: 0, file }],
        flag: (x) => ({ key: pairKey(x.a, x.b), why: 'weak' }),
        anchors: (kept) => anchorsOf(kept, (x) => x.fame === 5 && x.obvious <= 2, 30).map((x) => `${x.a} / ${x.b}`),
        prompt: (chunk) => spyPrompt({ lang, cards: chunk.map((c) => `${c.x.a} / ${c.x.b}`), anchors: chunk[0].p.anchors }),
      })
    }
  }
  return out
}

const totals = {}
const add = (mode, k, n) => { totals[mode] ||= { judged: 0, flagged: 0 }; totals[mode][k] += n }

async function load(job) {
  const parts = []
  for (const f of job.files) {
    const st = JSON.parse(await readFile(f.file, 'utf8'))
    st.audit ||= { flags: [], upto: 0 }
    parts.push({ ...f, st, anchors: job.anchors(st.kept) })
  }
  return { parts, todo: parts.flatMap((p) => p.st.kept.filter((x) => x.panel === undefined).map((x) => ({ x, p }))) }
}

async function run(job) {
  const { todo } = await load(job)
  const size = CHUNK[job.mode]
  let flagged = 0
  let done = 0
  for (let i = 0; i < todo.length; i += size) {
    const chunk = todo.slice(i, i + size)
    const prompt = job.prompt(chunk)
    const order = prompt.order || chunk
    const res = await ask(prompt, PANEL_SCHEMA, `${job.tag} judge@${i}`, effort)
    if (!res) break
    const bad = new Set((res.flags || []).map((x) => x.n))
    order.forEach(({ x, p }, j) => {
      x.panel = !bad.has(j + 1)
      if (!x.panel) { p.st.audit.flags.push(job.flag(x)); flagged++ }
    })
    done += chunk.length
    for (const p of new Set(chunk.map((c) => c.p))) await writeFile(p.file, JSON.stringify(p.st))
  }
  add(job.mode, 'judged', done)
  add(job.mode, 'flagged', flagged)
  if (todo.length) await log(`${job.tag}: judged ${done} of ${todo.length}, flagged ${flagged}`)
}

const all = await jobs()
if ('dry' in args) {
  const by = {}
  for (const job of all) {
    const n = (await load(job)).todo.length
    by[job.mode] ||= { jobs: 0, items: 0, calls: 0 }
    by[job.mode].jobs++
    by[job.mode].items += n
    by[job.mode].calls += Math.ceil(n / CHUNK[job.mode])
  }
  console.log(JSON.stringify(by))
} else {
  await setLog('judge-all.log')
  opts.stopOnLimit = true
  await log(`START judge-all ${modes.join(',')} ${langs.join(',')}, ${all.length} files, ${MODEL}, ${effort}`)
  await pool(all, Number(args.concurrency || 4), run)
  const pct = (t) => `${t.flagged}/${t.judged} (${((100 * t.flagged) / Math.max(1, t.judged)).toFixed(1)}%)`
  await log(`JUDGE DONE ${Object.entries(totals).map(([m, t]) => `${m} ${pct(t)}`).join(', ')}; calls ${stats.calls}, failures ${stats.failures}`)
}
