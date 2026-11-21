// Full 3D phone pose -> DeviceMotion samples, including yaw (head turns) and travel (lifting).
import { mulberry } from './simulate.js'

const G = 9.80665
const RAD = 180 / Math.PI
const D = Math.PI / 180

const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]))
const tr = (A) => [0, 1, 2].map((i) => [A[0][i], A[1][i], A[2][i]])
const mv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
const rotY = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]]
const rotZ = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]]
const LANDSCAPE = [[0, 0, -1], [0, 1, 0], [1, 0, 0]]

// Device-to-world rotation. pitch/roll match poseGravity() in simulate.js; yaw turns about world up.
export function attitude(yaw, pitch, roll) {
  return mm(mm(rotZ(yaw * D), LANDSCAPE), mm(rotY(pitch * D), rotZ(-roll * D)))
}

export const upInDevice = (M) => mv(tr(M), [0, 0, 1])

/** `pose(t)` -> [yaw, pitch, roll] in degrees; `pos(t)` -> world position in metres. */
export function build({
  duration,
  t0 = 0,
  hz = 60,
  times,
  pose,
  pos = () => [0, 0, 0],
  sign = 1,
  gyro = true,
  noiseG = 0.012,
  seed = 3,
}) {
  const rnd = mulberry(seed)
  const ts = times || Array.from({ length: Math.floor((duration * hz) / 1000) + 1 }, (_, i) => t0 + (i * 1000) / hz)
  const h = 4
  return ts.map((t) => {
    const M = attitude(...pose(t))
    const Mn = attitude(...pose(t + h))
    const Mp = attitude(...pose(t - h))
    const W = mm(tr(M), Mn.map((row, i) => row.map((v, j) => (v - Mp[i][j]) / ((2 * h) / 1000))))
    const w = [(W[2][1] - W[1][2]) / 2, (W[0][2] - W[2][0]) / 2, (W[1][0] - W[0][1]) / 2]
    const acc = [0, 1, 2].map((k) => (pos(t + h)[k] - 2 * pos(t)[k] + pos(t - h)[k]) / (h / 1000) ** 2)
    const f = mv(tr(M), [acc[0], acc[1], acc[2] + G])
    const n = () => (rnd() - 0.5) * 2 * noiseG * G
    const up = upInDevice(M)
    const s = {
      t,
      ax: (f[0] + n()) * sign,
      ay: (f[1] + n()) * sign,
      az: (f[2] + n()) * sign,
      beta: Math.asin(Math.max(-1, Math.min(1, up[1]))) * RAD,
      gamma: Math.atan2(-up[0], up[2]) * RAD,
    }
    if (gyro) {
      s.rx = w[0] * RAD + (rnd() - 0.5) * 1.5
      s.ry = w[1] * RAD + (rnd() - 0.5) * 1.5
      s.rz = w[2] * RAD + (rnd() - 0.5) * 1.5
    }
    return s
  })
}

export const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
export const lerp = (a, b, k) => a + (b - a) * k

/** Piecewise pitch path through [time, pitch] keyframes with eased segments. */
export function keyframes(points) {
  return (t) => {
    if (t <= points[0][0]) return points[0][1]
    for (let i = 1; i < points.length; i++) {
      const [ta, va] = points[i - 1]
      const [tb, vb] = points[i]
      if (t < tb) return lerp(va, vb, smooth((t - ta) / (tb - ta)))
    }
    return points[points.length - 1][1]
  }
}
