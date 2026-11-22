// Headless Claude calls on the subscription (no API key), with retries. Logs never include deck words.
import { spawn } from 'node:child_process'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '../../.deck-build')
export const LOGS = path.join(ROOT, 'logs')
export const MODEL = 'claude-opus-5-5'
export const stats = { calls: 0, failures: 0, inTok: 0, outTok: 0, secs: 0 }
export const opts = { stopOnLimit: false }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let logFile = 'build.log'
export const setLog = async (name) => { logFile = name; await mkdir(LOGS, { recursive: true }) }

export function log(line) {
  const s = `${new Date().toISOString().slice(11, 19)} ${line}`
  console.log(s)
  return appendFile(path.join(LOGS, logFile), s + '\n')
}

function callClaude({ system, user, schema, effort }) {
  return new Promise((resolve) => {
    const env = { ...process.env }
    delete env.ANTHROPIC_API_KEY
    const p = spawn('claude', [
      '-p', '--safe-mode', '--tools', '', '--no-session-persistence',
      '--model', MODEL, '--effort', effort, '--output-format', 'json',
      '--system-prompt', system, '--json-schema', JSON.stringify(schema),
    ], { cwd: ROOT, env, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    const timer = setTimeout(() => p.kill('SIGKILL'), 10 * 60e3)
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }) })
    p.stdin.end(user)
  })
}

export async function ask(prompt, schema, tag, effort = 'medium') {
  for (let attempt = 1; ; attempt++) {
    const t0 = Date.now()
    const r = await callClaude({ ...prompt, schema, effort })
    let j = null
    try { j = JSON.parse(r.out) } catch {}
    if (j && !j.is_error && j.structured_output) {
      stats.calls++
      stats.secs += (Date.now() - t0) / 1000
      stats.inTok += (j.usage?.input_tokens || 0) + (j.usage?.cache_read_input_tokens || 0) + (j.usage?.cache_creation_input_tokens || 0)
      stats.outTok += j.usage?.output_tokens || 0
      return j.structured_output
    }
    stats.failures++
    const reason = j?.api_error_status || j?.subtype || `exit ${r.code}`
    await appendFile(path.join(LOGS, 'errors.log'), `${new Date().toISOString()} ${tag} ${reason}\n${r.out.slice(0, 3000)}\n${r.err.slice(0, 3000)}\n\n`)
    const limited = /limit|429|529|overload|rate/i.test(`${reason} ${j?.is_error ? j?.result : ''} ${r.err}`)
    await log(`${tag}: call failed (${String(reason).slice(0, 40)}${limited ? ', rate/usage limit' : ''}), try ${attempt}`)
    if ((limited && opts.stopOnLimit) || (!limited && attempt >= 6)) return null
    await sleep(limited ? Math.min(15 * 60e3, 60e3 * attempt) : 15e3 * attempt)
  }
}

export async function pool(jobs, concurrency, run) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++]
      try { await run(job) } catch (e) {
        await appendFile(path.join(LOGS, 'errors.log'), `${JSON.stringify(job.slice?.(0, 1) ?? '')} ${e.stack}\n\n`)
        await log(`JOB ERROR: ${e.name}`)
      }
    }
  }))
}
