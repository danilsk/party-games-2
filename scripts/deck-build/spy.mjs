import { AUDIENCE } from './prompts.mjs'

export const CAP = 800

export const KINDS = {
  family: [0.3, 'two members of the same big family of things, so big that the partner is just one of many options'],
  general: [0.15, 'a general notion and one particular kind or case of it'],
  scene: [0.15, 'two things, people or actions from the same place or occasion that play different parts there'],
  job: [0.1, 'two different kinds of thing that do the same job or meet the same need'],
  trait: [0.1, 'two things from different worlds that share one striking trait: a shape, colour, sound, texture, or way of moving or behaving'],
  moments: [0.1, 'two everyday activities, moments or situations'],
  ideas: [0.05, 'two feelings, qualities or ideas that people describe in similar ways'],
  famous: [0.05, 'two famous people, characters or places with a lot in common'],
}

export const REASONS = ['obscure', 'obvious', 'too-close', 'too-far', 'wording', 'duplicate', 'pattern', 'sensitive']

export const GAME = `How the game works: each player secretly gets a word. Everyone gets the same word except one spy, who gets the other word of the pair. The pair is shuffled, so either word can be the spy's. In turn, players give short clues about their word without saying it, then vote out whoever seems to have a different word. In some games the spy does not know they are the spy.`
export const NAME = 'Spy (also called Undercover), a party game'
const kindLines = Object.entries(KINDS).map(([k, [, text]]) => `- ${k}: ${text}`).join('\n')
const pairs = (list) => (list.length ? list.map(([a, b]) => `${a} / ${b}`).join('; ') : '(none yet)')
const kinds = Object.keys(KINDS)

export const GEN_SCHEMA = {
  type: 'object',
  properties: {
    pairs: {
      type: 'array',
      maxItems: 30,
      items: {
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' }, kind: { type: 'string', enum: kinds } },
        required: ['a', 'b', 'kind'],
      },
    },
  },
  required: ['pairs'],
}

export const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          kind: { type: 'string', enum: kinds },
          fame: { type: 'integer', minimum: 1, maximum: 5 },
          obvious: { type: 'integer', minimum: 1, maximum: 5 },
          blend: { type: 'integer', minimum: 1, maximum: 5 },
          keep: { type: 'boolean' },
        },
        required: ['n', 'kind', 'fame', 'obvious', 'blend', 'keep'],
      },
    },
  },
  required: ['verdicts'],
}

export const AUDIT_SCHEMA = {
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

export function genPrompt({ lang, quota, areas, deck, rejected }) {
  const a = AUDIENCE[lang]
  const total = Object.values(quota).reduce((x, y) => x + y, 0)
  return {
    system: `You write word pairs for ${NAME}. You reply with JSON only.`,
    user: `Write ${total} NEW word pairs.

${GAME}

Language: ${a.language}. Write every word the way this audience says it.
Audience: ${a.who}. ${a.note}

This batch:
- Kinds of link, with how many pairs of each:
${Object.entries(quota).filter(([, n]) => n).map(([k, n]) => `  - ${n} × ${k}: ${KINDS[k][1]}`).join('\n')}
- Areas of life to draw from, spread across them: ${areas.join('; ')}.

What makes a great pair:
- Hidden link. From either word alone, nobody can name the partner. Pick words that have many plausible partners, and pick a partner that is not the first one people think of. No textbook twins that are always said together, no opposites, no word with its obvious counterpart.
- Shared ground. Vague clues fit both words, so the spy can hide for a while, but careful clues expose them in the end. Never synonyms or near-synonyms.
- Varied distance. Make some pairs very close and some further apart, sharing only one or two strong traits.
- Both words known at once by practically every adult at the party, and easy to give clues about.
- Natural names a native speaker uses: one to three words each.
- Nothing offensive, gruesome or politically divisive.
- Every word new. No word may already be in the deck below or in another of your pairs, not even as a variant (plural, synonym, diminutive, the same thing reworded).
- No repeated patterns. Every pair in this batch comes from a different narrow family and has a different link. If the deck already has a pair from some narrow family, or the same link between similar things, pick something else.

It is fine to return fewer pairs than asked. A few great pairs beat many weak ones.

Pairs already in the deck: ${pairs(deck)}

Pairs already rejected (their words may return in better pairs): ${pairs(rejected)}

Reply as {"pairs": [{"a": "word", "b": "word", "kind": "family"}]}.`,
  }
}

export function judgePrompt({ lang, deck, candidates }) {
  const a = AUDIENCE[lang]
  return {
    system: `You are a strict quality judge for word pairs in ${NAME}. You reply with JSON only.`,
    user: `Judge each numbered candidate pair.

${GAME}

Language: ${a.language}
Audience: ${a.who}.

Kinds of link:
${kindLines}

For each pair give:
- kind: the kind of link it really is.
- fame, 1 to 5, for how widely THIS audience knows the less known word of the two: 5 = everyone; 4 = about 9 in 10; 3 = most but clearly not all; 2 = mainly fans or enthusiasts; 1 = experts only.
- obvious, 1 to 5: give someone one word of the pair and ask them to name its partner. Try both words and score the easier way. 5 = most people name it first; 4 = most name it within three tries; 3 = some get it after several tries; 2 = few would; 1 = almost nobody.
- blend, 1 to 5: can a careful player holding one word pass among players describing the other? 1 = their first clue gives them away; 2 = they survive a clue or two; 3 = they can hide for a whole round with careful clues; 4 = it takes a few rounds of pointed clues to catch them; 5 = there is no real difference to find: synonyms, or practically the same thing.
- keep: true ONLY if all of these hold:
  1. fame is 4 or 5.
  2. obvious is 3 or lower.
  3. blend is 2, 3 or 4.
  4. Both words are easy to give clues about.
  5. Both are the natural names a native speaker uses, correctly written in ${a.language}.
  6. Nothing offensive, gruesome or politically divisive.
  7. Neither word, nor a variant of it (plural, synonym, diminutive, the same thing reworded), is in the deck or in an earlier candidate in this list.
  8. It does not repeat a pattern of a pair in the deck or of an earlier candidate in this list: the same narrow family, or the same link between similar things.
  When in doubt, reject.

Pairs already in the deck: ${pairs(deck)}

Candidates:
${candidates.map(([x, y], i) => `${i + 1}. ${x} / ${y}`).join('\n')}

Reply as {"verdicts": [{"n": 1, "kind": "family", "fame": 5, "obvious": 2, "blend": 3, "keep": true}, ...]} with one verdict per candidate.`,
  }
}

export function auditPrompt({ lang, chunk, earlier }) {
  const a = AUDIENCE[lang]
  return {
    system: `You audit the word-pair deck for ${NAME}. You reply with JSON only.`,
    user: `Audit these pairs and flag every pair that fails a check. They were filtered once already; your job is to catch what slipped through. Be tough, but do not flag good pairs just to find something.

${GAME}

Language: ${a.language}
Audience: ${a.who}.

Checks:
- obscure: a word is not known at once by practically every adult in this audience.
- obvious: a textbook pair: from either word, most people would name the partner within three tries.
- too-close: synonyms or practically the same thing, so careful clues cannot expose the spy.
- too-far: so little in common that the spy's first clue gives them away.
- wording: a word is not the natural name a native speaker uses, is misspelled, or is a translation or transliteration.
- duplicate: a word of this pair, or a variant of it (plural, synonym, diminutive, the same thing reworded), also appears in an earlier pair: one in the list of earlier pairs below, or one higher up in this list.
- pattern: the pair repeats an earlier pair's narrow family or link, so players would start to see a pattern.
- sensitive: offensive, gruesome or politically divisive.

Earlier pairs, for the duplicate and pattern checks only: ${pairs(earlier)}

Pairs to audit:
${chunk.map(([x, y], i) => `${i + 1}. ${x} / ${y}`).join('\n')}

Reply as {"flags": [{"n": 3, "why": "obvious"}]}, listing only failing pairs; an empty list if none fail.`,
  }
}

export const GUESS_SCHEMA = {
  type: 'object',
  properties: {
    guesses: {
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'integer' }, words: { type: 'array', items: { type: 'string' }, maxItems: 3 } },
        required: ['n', 'words'],
      },
    },
  },
  required: ['guesses'],
}

export function guessPrompt({ lang, words }) {
  const a = AUDIENCE[lang]
  return {
    system: `You play ${NAME}. You reply with JSON only.`,
    user: `${GAME}

You hold one word of a pair and want to work out the other. For each numbered word below, list the three words you think most likely to be its partner, most likely first. Go with your first instincts. Answer in ${a.language}, with natural single words or short names.

Words:
${words.map((w, i) => `${i + 1}. ${w}`).join('\n')}

Reply as {"guesses": [{"n": 1, "words": ["guess", "guess", "guess"]}]} with one entry per word.`,
  }
}
