export const AUDIENCE = {
  en: {
    language: 'English',
    who: 'English-speaking adults aged about 20 to 50 from a mix of countries (mostly the US, UK, Canada and Australia)',
    note: 'Prefer things known across the English-speaking world, not just in one country.',
  },
  ru: {
    language: 'Russian (Русский)',
    who: 'Russian-speaking adults aged about 20 to 50 from Russia and other post-Soviet countries',
    note: 'Use what this audience really knows and says: their own films, stars, food and sayings as well as world-famous things. Never transliterate English words or translate English idioms.',
  },
  es: {
    language: 'Latin American Spanish as spoken in Mexico (Español)',
    who: 'adults aged about 20 to 50 in Mexico',
    note: 'Use what this audience really knows and the words Mexicans really say: their own films, stars, food and sayings as well as world-famous things. Never translate English idioms.',
  },
}

export const LEVELS = {
  1: 'EASY — the first things anyone thinks of; one or two obvious clues get it.',
  2: 'MEDIUM — still famous, but it takes a few good clues to get it across.',
  3: 'HARD — still famous, but tricky to describe: no single obvious clue, or easily mixed up with something close.',
}

const ANYTHING_HARD = ' Up to a third can be well-known abstract ideas, feelings or situations.'

export function levelText(topic, level) {
  return LEVELS[level] + (topic.tier === 'anything' && level === 3 ? ANYTHING_HARD : '')
}

export function bar(topic) {
  if (topic.tier === 'anything') return 'practically every adult at the party knows it at once, whatever their interests'
  if (topic.place) return `a local, or a foreigner who has lived in ${topic.place} for at least a month, knows it at once`
  return 'about 9 in 10 adults at the party know it at once. Picture ordinary people who picked this topic for fun — not fans, not experts'
}

export const who = (a, topic) => topic.place
  ? `people who know ${topic.place} well: locals, or ${a.who} who have lived in ${topic.place} for at least a month`
  : a.who

export const placeRule = (topic) => topic.place
  ? `Every card must be specific to ${topic.place}: something people connect with ${topic.place} in particular. A general thing that merely also exists there (an everyday food, a common landscape, an ordinary object) does not count.`
  : ''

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
          keep: { type: 'boolean' },
        },
        required: ['n', 'fame', 'keep'],
      },
    },
  },
  required: ['verdicts'],
}

export const GAME = 'Heads Up, a party guessing game: one player holds a card to their forehead and guesses it while friends describe it without saying it, about a minute per round'

export function genPrompt({ lang, topic, level, deck, rejected, areas }) {
  const a = AUDIENCE[lang]
  return {
    system: `You write word cards for ${GAME}. You reply with JSON only.`,
    user: `Write up to 25 NEW cards.

Language: ${a.language}. Write every card the way this audience says it (for a foreign film or book, the title as it is known here).
Audience: ${who(a, topic)}. ${a.note}
Topic: ${topic.name} — ${topic.scope}.${areas ? `\nThis batch: draw mostly from these areas, spread across them: ${areas.join('; ')}.` : ''}
Level: ${levelText(topic, level)}
${placeRule(topic)}
The rule that matters most: ${bar(topic)}. Difficulty is how hard a card is to describe, never how rare it is. No trivia, no deep cuts, no niche or specialist items.

It is fine to return fewer than 25, or none. When you run out of truly famous items, stop: return only the cards you are sure about. A few great cards beat many weak ones.

- The natural name a native speaker would say: mostly one or two words, never more than four.
- Guessable from spoken clues within a minute.
- Nothing offensive, gruesome or politically divisive: no wars, disasters, atrocities or current politics.
- Every card new: not on the lists below and not a close variant of them (plural, synonym, sub-type, the same thing reworded).

Already in the deck for this topic: ${list(deck)}

Already rejected, do not offer again: ${list(rejected)}

Reply as {"items": ["card", "card"]}.`,
  }
}

export function judgePrompt({ lang, topic, level, deck, candidates }) {
  const a = AUDIENCE[lang]
  return {
    system: `You are a strict quality judge for word cards in ${GAME}. You reply with JSON only.`,
    user: `Judge each numbered candidate card.

Language: ${a.language}
Audience: ${who(a, topic)}.
Topic: ${topic.name} — ${topic.scope}.
Target level: ${levelText(topic, level)}

For each card give:
- fame, 1 to 5, for how widely THIS audience knows it: 5 = everyone; 4 = about 9 in 10; 3 = most but clearly not all; 2 = mainly fans or enthusiasts; 1 = experts only, or obscure. Judge by this audience, not by what you know. Minor characters, deep cuts, items famous only for a news story, and regional things the wider audience does not know score 3 or lower.
- keep: true ONLY if all of these hold:
  1. fame is 4 or 5 — the bar is that ${bar(topic)}. When in doubt, reject.
  2. It clearly belongs to the topic, not just loosely relates to it. ${placeRule(topic)}
  3. It is not clearly easier or harder than the target level (borderline is fine).
  4. Friends can get it across with spoken clues within a minute.
  5. It is the natural name a native speaker uses, correctly written in ${a.language}.
  6. Nothing offensive, gruesome or politically divisive.
  7. Not a duplicate or close variant (plural, synonym, sub-type, reworded) of a card already in the deck or of an earlier candidate in this list.

Already in the deck: ${list(deck)}

Candidates:
${candidates.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Reply as {"verdicts": [{"n": 1, "fame": 5, "keep": true}, ...]} with one verdict per candidate.`,
  }
}
