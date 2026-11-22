// Second opinion on kept cards. Usage: node audit.mjs --topics=anything,animals --langs=en,ru,es [--effort=high] [--redo]
// Saves flags into each state file; prints counts only.
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TOPICS, ANYTHING } from './topics.mjs'
import { AUDIENCE, placeRule, bar, who } from './prompts.mjs'
import { ROOT, stats, log, ask, pool, setLog } from './claude.mjs'

const STATE = path.join(ROOT, 'state')
const REASONS = ['obscure', 'off-topic', 'level', 'wording', 'unplayable', 'duplicate', 'sensitive']
const LEVEL = { 1: 'EASY', 2: 'MEDIUM', 3: 'HARD' }
const CHUNK = 100

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const langs = (args.langs || 'en,ru,es').split(',')
const all = [ANYTHING, ...TOPICS]
const topics = args.topics ? args.topics.split(',').map((id) => all.find((t) => t.id === id)) : all
const effort = args.effort || 'high'

const SCHEMA = {
  type: 'object',
  properties: {
    flags: {
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'integer' }, why: { type: 'string', enum: REASONS } },
        required: ['n', 'why'],
      },
    },
  },
  required: ['flags'],
}

function prompt(lang, topic, level, cards, others) {
  const a = AUDIENCE[lang]
  return {
    system: 'You audit word decks for Heads Up, a party guessing game where one player guesses the card on their forehead while friends describe it. You reply with JSON only.',
    user: `Audit this deck and flag every card that fails a check. It was filtered once already; your job is to catch what slipped through. Be tough, but do not flag good cards just to find something.

Language: ${a.language}
Audience: ${who(a, topic)}.
Topic: ${topic.name} — ${topic.scope}.
Level: ${LEVEL[level]} (difficulty means how hard the card is to describe, not how rare it is).

Checks:
- obscure: fails this bar: ${bar(topic)}. Picture a random group of them at a party.
- off-topic: does not clearly belong to the topic; loosely related is not enough. ${placeRule(topic)}
- level: clearly the wrong level (far too easy or far too hard).
- wording: not the natural name a native speaker uses, misspelled, a translation or transliteration, or too long to say naturally.
- unplayable: friends cannot get it across with spoken clues within a minute.
- duplicate: the same thing as, or a close variant of, an earlier card: one in the list of earlier cards below, or one higher up in this list.
- sensitive: offensive, gruesome or politically divisive.

Earlier cards in this deck, for the duplicate check only: ${others.join(', ') || '(none)'}

Cards to audit:
${cards.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"flags": [{"n": 3, "why": "obscure"}]}, listing only failing cards; an empty list if none fail.`,
  }
}

const totals = Object.fromEntries(REASONS.map((r) => [r, 0]))
let cardsSeen = 0

async function auditCell(lang, topic, level) {
  const file = path.join(STATE, lang, `${topic.id}.${level}.json`)
  if (!existsSync(file)) return
  const st = JSON.parse(await readFile(file, 'utf8'))
  if (st.audit && !('redo' in args)) return
  const earlierLevels = []
  for (let l = 1; l < level; l++) {
    const f = path.join(STATE, lang, `${topic.id}.${l}.json`)
    if (existsSync(f)) earlierLevels.push(...JSON.parse(await readFile(f, 'utf8')).kept.map((k) => k.w))
  }
  const cards = st.kept.map((k) => k.w)
  if (!cards.length) return
  const flags = []
  for (let i = 0; i < cards.length; i += CHUNK) {
    const chunk = cards.slice(i, i + CHUNK)
    const earlier = [...earlierLevels, ...cards.slice(0, i)]
    const res = await ask(prompt(lang, topic, level, chunk, earlier), SCHEMA, `${lang} ${topic.id} L${level}.${i / CHUNK + 1} audit`, effort)
    if (!res) return
    flags.push(...(res.flags || []).filter((f) => chunk[f.n - 1]).map((f) => ({ w: chunk[f.n - 1], why: f.why })))
  }
  st.audit = { effort, flags }
  await writeFile(file, JSON.stringify(st))
  const by = {}
  for (const f of flags) { by[f.why] = (by[f.why] || 0) + 1; totals[f.why]++ }
  cardsSeen += cards.length
  await log(`${lang} ${topic.id} L${level}: ${cards.length} cards, ${flags.length} flagged ${JSON.stringify(by)}`)
}

await setLog('audit.log')
const jobs = topics.flatMap((t) => langs.filter((l) => !t.langs || t.langs.includes(l)).flatMap((l) => [1, 2, 3].map((lv) => [l, t, lv])))
await log(`AUDIT START ${jobs.length} cells @ ${effort}`)
await pool(jobs, Number(args.concurrency || 8), ([l, t, lv]) => auditCell(l, t, lv))
const flagged = Object.values(totals).reduce((a, b) => a + b, 0)
await log(`AUDIT DONE ${cardsSeen} cards, ${flagged} flagged (${((100 * flagged) / Math.max(1, cardsSeen)).toFixed(1)}%) ${JSON.stringify(totals)} calls ${stats.calls} failures ${stats.failures}`)
