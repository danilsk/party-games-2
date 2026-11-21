import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bankPool } from '../src/content/bank.js'

const fill = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i}`)
const bank = { anything: [[], [], []], topics: { t: [fill('e', 50), fill('m', 30), fill('h', 5)] } }
const from = (pool, p) => pool.filter((w) => w.startsWith(p)).length

test('a thin level is topped up from the nearest level first', () => {
  const pool = bankPool('words', bank, { topic: 't', levels: [3] })
  assert.equal(from(pool, 'h'), 5)
  assert.equal(from(pool, 'm'), 30)
  assert.equal(from(pool, 'e'), 50)
})

test('a level with enough words is not topped up', () => {
  const pool = bankPool('words', bank, { topic: 't', levels: [1] })
  assert.equal(pool.length, 50)
})

test('ties between neighbours prefer the harder level', () => {
  const pool = bankPool('words', bank, { topic: 't', levels: [2] })
  assert.equal(from(pool, 'h'), 5)
  assert.equal(from(pool, 'e'), 50)
})
