import { AUDIENCE } from './prompts.mjs'

export const CAPS = [500, 500, 300]

export const LEVELS = {
  1: 'EASY — one obvious gesture or pose gives it away; a child could act it out.',
  2: 'MEDIUM — needs a short scene or a few gestures in a row.',
  3: 'HARD — needs a clever multi-step performance and is easy to mistake for something close, yet a decent player still gets it across.',
}

export const AREAS = [
  'everyday actions and routines', 'household chores', 'cooking and eating', 'sports', 'jobs and trades',
  'animals', 'feelings and moods the face and body show', 'hobbies and pastimes', 'music, instruments and dance',
  'transport and travel', 'weather and nature moments', 'the body, health and the doctor',
  'school and office life', 'holidays, parties and celebrations', 'famous fictional characters',
  'well-known films, cartoons and fairy tales', 'famous people', 'everyday mishaps and awkward moments',
  'using tools, gadgets and everyday objects', 'well-known sayings and idioms', 'shopping and city life',
  'beach, camping and the outdoors', 'fantasy, magic and superheroes', 'babies, kids and family life',
  'games and toys', 'dating and romance', 'the gym and fitness', 'restaurants, cafes and bars',
]

const GAME = 'Charades, a party game: one player acts a card out in silence while their team guesses, about a minute per card'
const list = (words) => (words.length ? words.join(', ') : '(none yet)')

export const GEN_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: { type: 'string' }, maxItems: 30 } },
  required: ['items'],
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
          fame: { type: 'integer', minimum: 1, maximum: 5 },
          act: { type: 'integer', minimum: 1, maximum: 5 },
          keep: { type: 'boolean' },
        },
        required: ['n', 'fame', 'act', 'keep'],
      },
    },
  },
  required: ['verdicts'],
}

export const REASONS = ['obscure', 'unplayable', 'level', 'wording', 'duplicate', 'sensitive']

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

export function genPrompt({ lang, level, deck, rejected, areas }) {
  const a = AUDIENCE[lang]
  return {
    system: `You write cards for ${GAME}. You reply with JSON only.`,
    user: `Write up to 25 NEW cards.

Language: ${a.language}. Write every card the way this audience says it (for a foreign film or book, the title as it is known here).
Audience: ${a.who}. ${a.note}
This batch: draw mostly from these areas, spread across them: ${areas.join('; ')}.
Level: ${LEVELS[level]}
Difficulty is how hard a card is to act out, never how rare it is.

Every card must:
- be known at once by practically every adult at the party, whatever their interests. No trivia, no niche or specialist items.
- be possible to act out in silence with body, hands and face only: no talking, no sounds, no props.
- be guessable by the team within a minute.
- be the natural name a native speaker would say, one to four words; a well-known title or saying may be a little longer.
- be nothing offensive, gruesome or politically divisive.
- be new: not on the lists below and not a close variant of them (plural, synonym, another form of the same action, the same thing reworded).

No pure abstractions. An object is fine only when using it is a clear action.

It is fine to return fewer than 25, or none. A few great cards beat many weak ones.

Already in the deck: ${list(deck)}

Already rejected, do not offer again: ${list(rejected)}

Reply as {"items": ["card", "card"]}.`,
  }
}

export function judgePrompt({ lang, level, deck, candidates }) {
  const a = AUDIENCE[lang]
  return {
    system: `You are a strict quality judge for cards in ${GAME}. You reply with JSON only.`,
    user: `Judge each numbered candidate card.

Language: ${a.language}
Audience: ${a.who}.
Target level: ${LEVELS[level]}

For each card give:
- fame, 1 to 5, for how widely THIS audience knows it: 5 = everyone; 4 = about 9 in 10; 3 = most but clearly not all; 2 = mainly fans or enthusiasts; 1 = experts only, or obscure. Judge by this audience, not by what you know.
- act, 1 to 5: can a decent player act it out in silence (body, hands and face only, no sounds, no props) so their team gets it within a minute? 5 = almost always; 4 = usually; 3 = about half the time; 2 = rarely; 1 = practically never.
- keep: true ONLY if all of these hold:
  1. fame is 4 or 5: practically every adult at the party knows it, whatever their interests. When in doubt, reject.
  2. act is 4 or 5.
  3. It is not clearly easier or harder than the target level (borderline is fine). Difficulty is how hard it is to act out, not how rare it is.
  4. It is the natural name a native speaker uses, correctly written in ${a.language}.
  5. Nothing offensive, gruesome or politically divisive.
  6. Not a duplicate or close variant (plural, synonym, another form of the same action, the same thing reworded) of a card in the deck or of an earlier candidate in this list.

Already in the deck: ${list(deck)}

Candidates:
${candidates.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"verdicts": [{"n": 1, "fame": 5, "act": 4, "keep": true}, ...]} with one verdict per candidate.`,
  }
}

export const TOP_JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          fame: { type: 'integer', minimum: 1, maximum: 5 },
          act: { type: 'integer', minimum: 1, maximum: 5 },
          fun: { type: 'integer', minimum: 1, maximum: 5 },
          bar: { type: 'string', enum: ['below', 'equal', 'above'] },
          keep: { type: 'boolean' },
        },
        required: ['n', 'fame', 'act', 'fun', 'bar', 'keep'],
      },
    },
  },
  required: ['verdicts'],
}

export const PANEL_SCHEMA = {
  type: 'object',
  properties: { flags: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'] } } },
  required: ['flags'],
}

const FUN = 'fun to play: acting it out is a good laugh or a satisfying puzzle, and the team gets a clear "got it!" moment'
const bar = (anchors) => `The bar: these cards from the deck show the quality we want. A new card must be at least as good as a typical one of them: as well known, as easy to act out and as much fun.
${anchors.join(', ')}`

export function topGenPrompt({ lang, level, deck, rejected, anchors }) {
  const a = AUDIENCE[lang]
  return {
    system: `You write cards for ${GAME}. You reply with JSON only.`,
    user: `Write up to 15 NEW cards.

Language: ${a.language}. Write every card the way this audience says it (for a foreign film or book, the title as it is known here).
Audience: ${a.who}. ${a.note}
Level: ${LEVELS[level]}
Difficulty is how hard a card is to act out, never how rare it is.

${bar(anchors)}

Every card must:
- be known at once by practically every adult at the party, whatever their interests. No trivia, no niche or specialist items.
- be possible to act out in silence with body, hands and face only: no talking, no sounds, no props.
- be guessable by the team within a minute.
- be ${FUN}.
- be the natural name a native speaker would say, one to four words; a well-known title or saying may be a little longer.
- be nothing offensive, gruesome or politically divisive.
- be new: not on the lists below and not a close variant of them (plural, synonym, another form of the same action, the same thing reworded).

No pure abstractions. An object is fine only when using it is a clear action.
Ideas can come from any area of life, for example: ${AREAS.join('; ')}.

The deck is already large, so the easy ideas are taken. Think of many ideas first, then return only those that clear the bar. Most ideas will fail, and that is expected. Never stretch to fill the batch: no obscure items, no awkward wordings, no variants of cards already in the deck. Returning a few cards, or none, is a good answer when nothing great is left.

Already in the deck (all levels): ${list(deck)}

Already rejected, do not offer again: ${list(rejected)}

Reply as {"items": ["card", "card"]}.`,
  }
}

export function topJudgePrompt({ lang, level, deck, candidates, anchors }) {
  const a = AUDIENCE[lang]
  return {
    system: `You are a strict quality judge for cards in ${GAME}. You reply with JSON only.`,
    user: `Judge each numbered candidate card. The deck is already large, so be strict: a weak card spoils a round, while a missing card costs nothing.

Language: ${a.language}
Audience: ${a.who}.
Target level: ${LEVELS[level]}

${bar(anchors)}

For each card give:
- fame, 1 to 5, for how widely THIS audience knows it: 5 = everyone; 4 = about 9 in 10; 3 = most but clearly not all; 2 = mainly fans or enthusiasts; 1 = experts only, or obscure. Judge by this audience, not by what you know.
- act, 1 to 5: can a decent player act it out in silence (body, hands and face only, no sounds, no props) so their team gets it within a minute? 5 = almost always; 4 = usually; 3 = about half the time; 2 = rarely; 1 = practically never.
- fun, 1 to 5: is it ${FUN}? 5 = a highlight of the night; 4 = good fun; 3 = fine but flat; 2 = dull or awkward; 1 = no fun.
- bar: compared with a typical card in the bar list above, is it below, equal or above?
- keep: true ONLY if all of these hold:
  1. fame is 4 or 5. When in doubt, reject.
  2. act is 4 or 5.
  3. fun is 4 or 5.
  4. bar is equal or above.
  5. It is not clearly easier or harder than the target level (borderline is fine).
  6. It is the natural name a native speaker uses, correctly written in ${a.language}.
  7. Nothing offensive, gruesome or politically divisive.
  8. Not a duplicate or close variant (plural, synonym, another form of the same action, the same thing reworded) of a card in the deck or of an earlier candidate in this list.

Already in the deck (all levels): ${list(deck)}

Candidates:
${candidates.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"verdicts": [{"n": 1, "fame": 5, "act": 4, "fun": 4, "bar": "equal", "keep": true}, ...]} with one verdict per candidate.`,
  }
}

export function panelPrompt({ lang, level, cards, anchors }) {
  const a = AUDIENCE[lang]
  return {
    system: `You playtest cards for ${GAME}. You reply with JSON only.`,
    user: `Picture a real party: a mixed group of this audience, a little tired, a few drinks in. For each card below, picture someone drawing it and acting it out.

Language: ${a.language}
Audience: ${a.who}.
Level: ${LEVELS[level]}

${bar(anchors)}

Flag every card that would fall flat: someone in the group has never heard of it, the actor would stand there stuck, the team would not get it within a minute, it is dull to act or watch, the wording is not what people say, or it is clearly weaker than the bar cards. Do not flag a card just to find something: a card as good as the bar cards stays.

Cards to check:
${cards.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"flags": [{"n": 3}]}, listing only the cards that would fall flat; an empty list if none.`,
  }
}

export function auditPrompt({ lang, level, cards, earlier }) {
  const a = AUDIENCE[lang]
  return {
    system: `You audit the card deck for ${GAME}. You reply with JSON only.`,
    user: `Audit this deck and flag every card that fails a check. It was filtered once already; your job is to catch what slipped through. Be tough, but do not flag good cards just to find something.

Language: ${a.language}
Audience: ${a.who}.
Level: ${LEVELS[level]}

Checks:
- obscure: not known at once by practically every adult in this audience, whatever their interests. Picture a random group of them at a party.
- unplayable: a decent player cannot act it out in silence (body, hands and face only, no sounds, no props) so their team gets it within a minute.
- level: clearly the wrong level (far too easy or far too hard to act out).
- wording: not the natural name a native speaker uses, misspelled, a translation or transliteration, or too long to say naturally.
- duplicate: the same thing as, or a close variant of, an earlier card: one in the list of earlier cards below, or one higher up in this list.
- sensitive: offensive, gruesome or politically divisive.

Earlier cards in this deck, for the duplicate check only: ${earlier.join(', ') || '(none)'}

Cards to audit:
${cards.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"flags": [{"n": 3, "why": "obscure"}]}, listing only failing cards; an empty list if none fail.`,
  }
}
