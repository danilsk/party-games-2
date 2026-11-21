import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TiltProcessor, SENSITIVITY, gravityFromOrientation } from '../src/games/headsup/tilt-core.js'
import { poseGravity, mulberry } from './helpers/simulate.js'
import { attitude, upInDevice, build, keyframes, smooth, lerp } from './helpers/pose3d.js'

const N = -8
const LEVELS = Object.entries(SENSITIVITY)
const tilts = (evs) => evs.filter((e) => e.type === 'tilt')
const dirs = (evs) => tilts(evs).map((e) => e.dir[0]).join('')

function run(proc, trace, onEvent) {
  const evs = []
  for (const s of trace) {
    proc.updateOrientation(s.beta, s.gamma, s.t)
    for (const e of proc.update(s)) {
      evs.push({ ...e, t: s.t })
      onEvent?.(e)
    }
  }
  return evs
}

function playing(cfg = {}, { gyro = true, seed = 1 } = {}) {
  const p = new TiltProcessor(cfg)
  run(p, build({ duration: 1500, pose: () => [0, N, 0], gyro, seed }))
  p.setMode('playing')
  return p
}

const pitchOnly = (fn) => (t) => [0, fn(t), 0]

test('the 3D pose helper agrees with poseGravity', () => {
  for (const [p, r] of [[0, 0], [-30, 0], [20, 10], [10, 180]]) {
    const u = upInDevice(attitude(77, p, r))
    const g = poseGravity(p, r)
    assert.ok(Math.hypot(u[0] - g.x, u[1] - g.y, u[2] - g.z) < 1e-9, `pose ${p},${r}`)
  }
})

test('spec-range Euler angles (beta near 180 when the screen tips down) give the same gravity', () => {
  for (let b = -179; b < 180; b += 7) {
    for (let c = -179; c < 180; c += 7) {
      if (c >= -90 && c < 90) continue
      const b2 = 180 - b >= 180 ? -180 - b : 180 - b
      const c2 = c >= 90 ? c - 180 : c + 180
      const g1 = gravityFromOrientation(b, c)
      const g2 = gravityFromOrientation(b2, c2)
      assert.ok(Math.hypot(g1.x - g2.x, g1.y - g2.y, g1.z - g2.z) < 1e-9, `${b},${c}`)
    }
  }
})

test('lifting the phone from the hands to the forehead neither arms early nor keeps a wrong neutral', () => {
  const bad = []
  for (const [level, cfg] of LEVELS) {
    for (const read of [25, 35, 45]) {
      for (const head of [-10, 0, 15]) {
        for (const roll of [0, 180]) {
          for (const sign of [1, -1]) {
            const p = new TiltProcessor(cfg)
            p.setAccelSignPrior(sign)
            p.setMode('arming')
            const lift = (t) => smooth((t - 1500) / 800)
            const arm = keyframes([[4500, 0], [4750, -40], [5650, -40], [5900, 0]])
            const trace = build({
              duration: 6500,
              pose: (t) => [lerp(180, 0, lift(t)), lerp(read, head, lift(t)) + arm(t), roll],
              pos: (t) => [0, 0, 0.5 * lift(t)],
              sign,
            })
            let neutralBeforeArm = null
            const armed = []
            for (const s of trace) {
              if (neutralBeforeArm == null && s.t >= 4450) neutralBeforeArm = p.neutral
              p.updateOrientation(s.beta, s.gamma, s.t)
              for (const e of p.update(s)) {
                if (e.type !== 'armed') continue
                armed.push(s.t)
                p.setMode('idle')
              }
            }
            const tag = `${level} ${read}->${head} roll${roll} sign${sign}`
            if (armed.length !== 1 || armed[0] < 4500) bad.push(`${tag}: armed at ${armed.map(Math.round)}`)
            else if (Math.abs(neutralBeforeArm - head) > 4) bad.push(`${tag}: neutral ${neutralBeforeArm}`)
          }
        }
      }
    }
  }
  assert.deepEqual(bad, [])
})

test('coming back short of level still lets the next tilt count', () => {
  const backs = { easy: [14, 16], normal: [14, 18, 21], strict: [14, 18, 21] }
  for (const [level, cfg] of LEVELS) {
    for (const back of backs[level]) {
      for (const dir of [-1, 1]) {
        const p = playing(cfg)
        const mid = N + dir * back
        const path = keyframes([
          [2300, N], [2500, N + dir * 55], [2700, N + dir * 55], [2900, mid],
          [3600, mid], [3800, mid + dir * 45], [4000, mid + dir * 45], [4200, mid],
        ])
        const evs = run(p, build({ duration: 3000, t0: 2000, pose: pitchOnly((t) => path(t) + Math.sin(t / 130)) }))
        const want = dir < 0 ? 'dd' : 'uu'
        assert.equal(dirs(evs), want, `${level} back ${back} dir ${dir}`)
      }
    }
  }
})

test('pausing half-way back does not leave a hair trigger once the player is level again', () => {
  for (const [level, cfg] of LEVELS) {
    for (const dir of [-1, 1]) {
      for (const mid of [15, 20]) {
        const p = playing(cfg)
        const path = keyframes([
          [2300, N], [2500, N + dir * 55], [2700, N + dir * 55], [2900, N + dir * mid], [3500, N + dir * mid],
          [3700, N], [4500, N], [4650, N - 12], [4800, N], [5400, N], [5550, N + 12], [5700, N],
        ])
        const evs = run(p, build({ duration: 4500, t0: 2000, pose: pitchOnly((t) => path(t) + Math.sin(t / 130)) }))
        assert.equal(tilts(evs).length, 1, `${level} dir ${dir} pause at ${mid}`)
      }
    }
  }
})

test('quick flicks count; Strict still wants a deeper one', () => {
  const flick = (peak) => keyframes([[2300, N], [2390, N + peak], [2480, N]])
  for (const [level, cfg] of LEVELS) {
    for (const peak of [-45, 45, -60, 60]) {
      const p = playing(cfg)
      const evs = run(p, build({ duration: 1200, t0: 2000, pose: pitchOnly(flick(peak)) }))
      const want = level === 'strict' && Math.abs(peak) < 60 ? 0 : 1
      assert.equal(tilts(evs).length, want, `${level} flick ${peak}`)
    }
  }
})

test('leaning back mid-round re-centres instead of skewing one direction', () => {
  for (const level of ['easy', 'normal']) {
    for (const gyro of [true, false]) {
      const lean = 15
      const p = playing(SENSITIVITY[level], { gyro })
      const path = keyframes([
        [2000, N], [3000, lean], [5000, lean], [5200, lean - 45], [5450, lean - 45], [5650, lean],
        [6200, lean], [6400, lean + 40], [6650, lean + 40], [6850, lean],
      ])
      const evs = run(p, build({ duration: 6000, t0: 2000, pose: pitchOnly(path), gyro }))
      assert.equal(dirs(evs), 'du', `${level} gyro=${gyro}`)
      assert.ok(tilts(evs)[0].t > 5000, 'leaning back must not score')
    }
  }
})

test('very slow deliberate tilts still fire on every level', () => {
  for (const [level, cfg] of LEVELS) {
    for (const gyro of [true, false]) {
      for (const dir of [-1, 1]) {
        const p = playing(cfg, { gyro })
        const path = keyframes([[2300, N], [4800, N + dir * 42], [5300, N + dir * 42], [7800, N]])
        const evs = run(p, build({ duration: 6500, t0: 2000, pose: pitchOnly(path), gyro }))
        assert.equal(tilts(evs).length, 1, `${level} gyro=${gyro} dir ${dir}`)
      }
    }
  }
})

test('head turns, ear-to-shoulder rolls and laughing never score', () => {
  const moves = {
    turn: (t) => [70 * Math.sin(t / 250), N, 0],
    fastTurn: (t) => [80 * Math.sin(t / 90), N, 0],
    earToShoulder: (t) => [0, N, 25 * Math.sin(t / 200)],
    mixed: (t) => [60 * Math.sin(t / 200), N + 6 * Math.sin(t / 150), 20 * Math.sin(t / 310)],
    lookAround: (t) => [90 * Math.sin(t / 600), N + 18 * Math.sin(t / 380), 10 * Math.sin(t / 500)],
    laugh: (t) => [5 * Math.sin(t / 60), N - 6 + 12 * Math.sin(t / 45), 4 * Math.sin(t / 70)],
  }
  for (const [level, cfg] of LEVELS) {
    for (const [name, pose] of Object.entries(moves)) {
      for (let seed = 1; seed <= 3; seed++) {
        const p = playing(cfg, { seed })
        const pos = name === 'laugh' ? (t) => [0, 0, 0.01 * Math.sin(t / 40)] : undefined
        const evs = run(p, build({ duration: 8000, t0: 2000, pose, pos, seed }))
        assert.equal(tilts(evs).length, 0, `${level} ${name} seed ${seed}`)
      }
    }
  }
})

test('sensor hiccups of 80-200ms do not lose or reorder tilts', () => {
  const peaks = [-55, 45, -50, 50, -60, 42]
  const path = (t) => {
    for (let i = 0; i < peaks.length; i++) {
      const s = 2500 + i * 1000
      if (t >= s && t < s + 610) return keyframes([[s, N], [s + 180, peaks[i]], [s + 430, peaks[i]], [s + 610, N]])(t)
    }
    return N
  }
  for (const [level, cfg] of LEVELS) {
    for (let seed = 1; seed <= 5; seed++) {
      const rnd = mulberry(seed * 31)
      const times = []
      for (let t = 0; t < 9000; t += rnd() < 0.015 ? 80 + rnd() * 120 : 10 + rnd() * 15) times.push(t)
      const p = new TiltProcessor(cfg)
      const trace = build({ times, pose: pitchOnly(path), seed })
      run(p, trace.filter((s) => s.t < 2000))
      p.setMode('playing')
      const evs = run(p, trace.filter((s) => s.t >= 2000))
      assert.equal(dirs(evs), 'dududu', `${level} seed ${seed}`)
    }
  }
})

test('sensitivity levels are clearly apart', () => {
  const minAngle = (cfg, dir) => {
    for (let off = 10; off <= 60; off++) {
      const p = playing(cfg)
      const path = keyframes([[2300, N], [2600, N + dir * off], [3000, N + dir * off], [3300, N]])
      if (tilts(run(p, build({ duration: 1800, t0: 2000, pose: pitchOnly(path) }))).length) return off
    }
    return Infinity
  }
  for (const dir of [-1, 1]) {
    const [easy, normal, strict] = ['easy', 'normal', 'strict'].map((l) => minAngle(SENSITIVITY[l], dir))
    assert.ok(normal - easy >= 5 && strict - normal >= 5, `dir ${dir}: ${easy} / ${normal} / ${strict}`)
  }
})
