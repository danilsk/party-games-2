import { lsGet, lsSet } from './storage.js'
import { TOPIC_BY_ID, MOVED_TOPICS, resolveTopic } from '../content/packs/topics.js'
import { bankLanguage } from '../content/bank.js'

export const DEFAULTS = {
  apiKey: '',
  model: 'openai/gpt-6.1-sol',
  effort: 'low',
  language: 'en',
  customLanguage: '',
  levels: [1],
  topic: 'mixed',
  customTopic: '',
  sound: true,
  haptics: true,
  theme: 'auto',
  roundSeconds: 60,
  invertTilt: false,
  headsUpSensitivity: 'normal',
}

const OLD_DEFAULT_MODELS = ['openai/gpt-5.6-luna', 'openai/gpt-6-luna', 'openai/gpt-6-sol']

const state = { ...DEFAULTS, ...lsGet('settings', {}) }
if (OLD_DEFAULT_MODELS.includes(state.model)) state.model = DEFAULTS.model
if (state.topic !== 'custom') state.topic = TOPIC_BY_ID[MOVED_TOPICS[state.topic] || state.topic]?.id || 'mixed'
const subs = new Set()

export const settings = {
  get all() {
    return { ...state }
  },
  get(key) {
    return state[key]
  },
  set(patch) {
    let changed = false
    for (const [k, v] of Object.entries(patch)) {
      if (state[k] !== v) {
        state[k] = v
        changed = true
      }
    }
    if (!changed) return
    lsSet('settings', state)
    for (const fn of subs) fn(state)
  },
  subscribe(fn) {
    subs.add(fn)
    return () => subs.delete(fn)
  },
  reset() {
    settings.set({ ...DEFAULTS, apiKey: state.apiKey })
  },
}

export function activeLanguage() {
  return state.language === 'custom' ? state.customLanguage.trim() || 'English' : state.language
}

export function languageLabel() {
  const l = activeLanguage()
  return { en: 'English', ru: 'Русский', es: 'Español' }[l] || l
}

export function activeTopic() {
  if (state.topic === 'custom') return state.customTopic.trim()
  return resolveTopic(state.topic, bankLanguage(activeLanguage()))
}
