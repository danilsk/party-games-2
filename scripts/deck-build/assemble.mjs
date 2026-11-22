// Writes src/content/bank/headsup.<lang>.js from .deck-build/state. Prints counts only.
// Usage: node assemble.mjs [--partial]   (--partial skips topics that are not built yet)
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TOPICS, ANYTHING, CAPS } from './topics.mjs'
import { norm } from './norm.mjs'

const ROOT = path.resolve(import.meta.dirname, '../..')
const STATE = path.join(ROOT, '.deck-build/state')
const partial = process.argv.includes('--partial')

async function levels(lang, topic) {
  const caps = CAPS[topic.tier]
  const seen = new Set()
  const out = []
  for (const l of [1, 2, 3]) {
    const file = path.join(STATE, lang, `${topic.id}.${l}.json`)
    if (!existsSync(file)) return null
    const { kept, audit } = JSON.parse(await readFile(file, 'utf8'))
    const flagged = new Set((audit?.flags || []).map((f) => f.w))
    const words = kept
      .filter((k) => !flagged.has(k.w))
      .map((k, i) => ({ ...k, i }))
      .sort((a, b) => b.fame - a.fame || a.i - b.i)
      .map((k) => k.w)
      .filter((w) => !seen.has(norm(w)) && seen.add(norm(w)))
      .slice(0, caps[l - 1])
    out.push(words)
  }
  return out
}

for (const lang of ['en', 'ru', 'es']) {
  const anything = await levels(lang, ANYTHING)
  const topics = {}
  const missing = []
  for (const t of TOPICS.filter((x) => !x.langs || x.langs.includes(lang))) {
    const lv = await levels(lang, t)
    if (lv) topics[t.id] = lv
    else missing.push(t.id)
  }
  if ((missing.length || !anything) && !partial) {
    console.log(`${lang}: not built yet: ${[!anything && 'anything', ...missing].filter(Boolean).join(', ')}`)
    process.exitCode = 1
    continue
  }
  const bank = { anything: anything || [[], [], []], topics }
  await writeFile(path.join(ROOT, `src/content/bank/headsup.${lang}.js`), `export default ${JSON.stringify(bank)}\n`)
  const n = (lv) => lv.map((x) => x.length).join('/')
  const total = bank.anything.flat().length + Object.values(topics).flat(2).length
  console.log(`${lang}: anything ${n(bank.anything)}, ${Object.keys(topics).length} topics, ${total} words${missing.length ? `, ${missing.length} topics not built` : ''}`)
}
