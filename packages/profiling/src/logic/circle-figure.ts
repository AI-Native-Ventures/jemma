import type { CircleFigureSpec } from '../schemas/diagram'

/**
 * P205: a circle with named points, lines, tangents and angles (`circle_figure`), as pure functions: no React, no browser.
 *
 * The drawing happens in a circle of radius 1 with its centre at (0, 0) and y going UP (the screen turns it over). `figureGeometry` says where every name is
 * and where every tangent runs; `angleAt` measures an angle from those places; `circleFigureProblem` is the save gate: it refuses a figure that is drawn
 * wrongly or that says something it does not draw, with a short plain reason that teaches the rule.
 */

export type FigurePoint = { x: number; y: number }

export type TangentGeometry = {
  /** The name of the point of the circle where it touches. */
  at: string
  /** That point's place on the circle, in degrees. */
  angle: number
  foot: FigurePoint
  /** The two ends: the counter-clockwise one first. An end that reaches an outside point IS that point. */
  ends: [FigurePoint, FigurePoint]
  /** The name of the outside point each end reaches, or null when it is a plain end 0.9 radii out. */
  reached: [string | null, string | null]
  label?: string
}

export type FigureGeometry = {
  /** Where each name is: the centre, the points, and the named ends of a tangent. */
  positions: Map<string, FigurePoint>
  tangents: TangentGeometry[]
}

export const FIGURE_NAME = /^[A-Z][0-9']?$/
export const TANGENT_REACH = 0.9
const RAD = Math.PI / 180
/** An outside point is on a tangent when it is this close (in radii) to its line. */
const ON_TANGENT = 0.03
/** Between ON_TANGENT and this, an outside point is almost on a tangent: the picture would show it floating off the line. */
const NEAR_TANGENT = 0.2
const MIN_GAP = 15
const SAME_SPOT = 0.1
const RIGHT_TOLERANCE = 1
/** Two directions closer than this, or further than 180 minus it, make no angle that can be drawn. */
const FLAT = 3

const MAX_POINTS = 8
const MAX_LINES = 10
const MAX_TANGENTS = 2
const MAX_ANGLES = 6
const MAX_LINE_LABEL = 12
const MAX_ANGLE_LABEL = 8

const onCircle = (degrees: number): FigurePoint => ({ x: Math.cos(degrees * RAD), y: Math.sin(degrees * RAD) })

/** Where every name of the figure is, and where each tangent runs. Anything that cannot be placed (a name that is not there) is left out: the gate refuses it. */
export function figureGeometry(spec: CircleFigureSpec): FigureGeometry {
  const positions = new Map<string, FigurePoint>()
  const angles = new Map<string, number>()
  if (typeof spec.centre === 'string') positions.set(spec.centre, { x: 0, y: 0 })
  const placed = new Map<string, FigurePoint>()
  const outside = new Map<string, FigurePoint>()
  for (const p of spec.points ?? []) {
    let at: FigurePoint | null = null
    if (typeof p.at === 'number') {
      at = onCircle(p.at)
      angles.set(p.name, p.at)
    } else if (p.mid) {
      const a = placed.get(p.mid[0])
      const b = placed.get(p.mid[1])
      if (a && b) at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    } else if (p.out) {
      const d = onCircle(p.out.at)
      at = { x: d.x * p.out.far, y: d.y * p.out.far }
      outside.set(p.name, at)
    }
    if (at) {
      placed.set(p.name, at)
      positions.set(p.name, at)
    }
  }
  const tangents: TangentGeometry[] = []
  for (const t of spec.tangents ?? []) {
    const angle = angles.get(t.at)
    if (angle === undefined) continue
    const u = onCircle(angle)
    const v = { x: -u.y, y: u.x }
    const foot = u
    const ends: [FigurePoint, FigurePoint] = [
      { x: foot.x + v.x * TANGENT_REACH, y: foot.y + v.y * TANGENT_REACH },
      { x: foot.x - v.x * TANGENT_REACH, y: foot.y - v.y * TANGENT_REACH },
    ]
    const reached: [string | null, string | null] = [null, null]
    const far: [number, number] = [0, 0]
    for (const [name, p] of outside) {
      if (Math.abs(p.x * u.x + p.y * u.y - 1) > ON_TANGENT) continue
      const along = (p.x - foot.x) * v.x + (p.y - foot.y) * v.y
      const side = along > 0 ? 0 : 1
      if (Math.abs(along) > far[side]) {
        far[side] = Math.abs(along)
        reached[side] = name
        ends[side] = p
      }
    }
    if (t.ends) {
      if (!reached[0]) positions.set(t.ends[0], ends[0])
      if (!reached[1]) positions.set(t.ends[1], ends[1])
    }
    tangents.push({ at: t.at, angle, foot, ends, reached, label: t.label })
  }
  return { positions, tangents }
}

/** The angle at `at` between the directions to `from` and `to`, in degrees from 0 to 180, or null when a name is missing or on the same spot as `at`. */
export function angleAt(positions: Map<string, FigurePoint>, at: string, from: string, to: string): number | null {
  const o = positions.get(at)
  const a = positions.get(from)
  const b = positions.get(to)
  if (!o || !a || !b) return null
  const ax = a.x - o.x
  const ay = a.y - o.y
  const bx = b.x - o.x
  const by = b.y - o.y
  const la = Math.hypot(ax, ay)
  const lb = Math.hypot(bx, by)
  if (la < 1e-9 || lb < 1e-9) return null
  return Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) / RAD
}

const ROUND = (n: number) => Math.round(n * 100) / 100
const gap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return Math.min(d, 360 - d)
}

/**
 * The save gate of a circle figure: null when it is drawn right, else a plain reason. Counts, names, places, the lines, the tangents and the angles are all
 * checked here (the schema only says what shapes the pieces have), so a slip costs one picture and not the whole lesson.
 */
export function circleFigureProblem(s: CircleFigureSpec): string | null {
  const points = s.points ?? []
  const lines = s.lines ?? []
  const tangents = s.tangents ?? []
  const angles = s.angles ?? []

  if (points.length < 1 || points.length > MAX_POINTS) return `a circle figure has 1 to ${MAX_POINTS} points`
  if (lines.length > MAX_LINES) return `a circle figure has at most ${MAX_LINES} lines`
  if (tangents.length > MAX_TANGENTS) return `a circle figure has at most ${MAX_TANGENTS} tangents`
  if (angles.length > MAX_ANGLES) return `a circle figure has at most ${MAX_ANGLES} angles`

  // Names: the centre, the points and the ends of a tangent. One capital letter (with a digit or a prime if needed), each used once.
  const names = [...(s.centre === undefined ? [] : [s.centre]), ...points.map((p) => p.name), ...tangents.flatMap((t) => t.ends ?? [])]
  const seen = new Set<string>()
  for (const name of names) {
    if (typeof name !== 'string' || !FIGURE_NAME.test(name)) return `"${name}" is not a name: a name is one capital letter, with a digit or a prime if you need more (A, M, A1, A')`
    if (seen.has(name)) return `the name ${name} is used twice: every name in the picture is used once (the centre, the points and the ends of a tangent)`
    seen.add(name)
  }

  // Where each point is: exactly one of at, mid or out.
  const before = new Set<string>()
  const circle: { name: string; at: number }[] = []
  for (const p of points) {
    const given = [p.at !== undefined, p.mid !== undefined, p.out !== undefined].filter(Boolean).length
    if (given !== 1) return `point ${p.name} needs exactly one of at, mid or out`
    if (p.at !== undefined) {
      if (!(p.at >= 0 && p.at <= 360)) return `point ${p.name} is on the circle at 0 to 360 degrees (0 at the right, 90 at the top)`
      for (const other of circle) {
        if (gap(other.at, p.at) < MIN_GAP) return `points ${other.name} and ${p.name} are less than ${MIN_GAP} degrees apart on the circle: they would be drawn on top of each other`
      }
      circle.push({ name: p.name, at: p.at })
    } else if (p.mid) {
      if (!before.has(p.mid[0]) || !before.has(p.mid[1])) return `point ${p.name} is the midpoint of ${p.mid[0]} and ${p.mid[1]}, so both must be points listed before it`
      if (p.mid[0] === p.mid[1]) return `point ${p.name} is the midpoint of two different points`
    } else if (p.out) {
      if (!(p.out.at >= 0 && p.out.at <= 360)) return `point ${p.name} is outside the circle in a direction of 0 to 360 degrees`
      if (!(p.out.far >= 1.2 && p.out.far <= 2.5)) return `point ${p.name} is outside the circle: far is 1.2 to 2.5 radii from the centre`
    }
    before.add(p.name)
  }

  const { positions, tangents: drawn } = figureGeometry(s)
  const missing = (name: string) => `${name} is not in the picture: a line, a tangent and an angle use names of the centre, the points or the ends of a tangent`

  // No two names on the same spot (the midpoint of a diameter is the centre).
  const spots = [...positions]
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i]![1]
      const b = spots[j]![1]
      if (Math.hypot(a.x - b.x, a.y - b.y) < SAME_SPOT) return `${spots[i]![0]} and ${spots[j]![0]} are on the same spot: two names would be drawn on top of each other`
    }
  }

  for (const l of lines) {
    for (const end of [l.from, l.to]) if (!positions.has(end)) return missing(end)
    if (l.from === l.to) return `a line joins two different names, and this one joins ${l.from} to itself`
    if (l.label !== undefined && l.label.trim().length > MAX_LINE_LABEL) return `a line label is at most ${MAX_LINE_LABEL} characters`
    if (l.ticks !== undefined && !(Number.isInteger(l.ticks) && l.ticks >= 1 && l.ticks <= 3)) return 'a line has 1 to 3 ticks, to show equal lengths'
  }

  const atOf = new Map(circle.map((c) => [c.name, c.at]))
  for (const t of tangents) {
    if (!positions.has(t.at)) return missing(t.at)
    if (!atOf.has(t.at)) return `a tangent touches at a point on the circle, and ${t.at} is not one (it needs an at)`
    if (t.label !== undefined && t.label.trim().length > MAX_LINE_LABEL) return `a tangent label is at most ${MAX_LINE_LABEL} characters`
  }
  for (const [i, t] of tangents.entries()) {
    const angle = atOf.get(t.at)!
    const u = onCircle(angle)
    for (const p of points) {
      if (!p.out) continue
      const q = { x: onCircle(p.out.at).x * p.out.far, y: onCircle(p.out.at).y * p.out.far }
      const radial = q.x * u.x + q.y * u.y
      const off = Math.abs(radial - 1)
      if (off <= ON_TANGENT) {
        if (t.ends && drawn[i]?.reached.some((r) => r === p.name)) return `the tangent at ${t.at} reaches ${p.name}, so it has no ends: name its far end ${p.name}`
      } else if (off <= NEAR_TANGENT && radial > 0) {
        const turn = Math.acos(1 / p.out.far) / RAD
        const exact = [angle + turn, angle - turn].map((d) => ((d % 360) + 360) % 360).sort((a, b) => gap(a, p.out!.at) - gap(b, p.out!.at))[0]!
        return `${p.name} is almost on the tangent at ${t.at}, and the picture would show it off the line: to put it on the tangent, use at ${ROUND(exact)} for far ${p.out.far}`
      }
    }
  }

  for (const a of angles) {
    for (const end of [a.at, a.from, a.to]) if (!positions.has(end)) return missing(end)
    if (new Set([a.at, a.from, a.to]).size !== 3) return `an angle has three different names (the corner, then one on each line), and this one has ${a.at}, ${a.from} and ${a.to}`
    if (a.label !== undefined && a.label.trim().length > MAX_ANGLE_LABEL) return `an angle label is at most ${MAX_ANGLE_LABEL} characters, like x, 35° or 2x`
    const size = angleAt(positions, a.at, a.from, a.to)
    if (size === null || size < FLAT || size > 180 - FLAT) return `the angle at ${a.at} between ${a.from} and ${a.to} has no angle to draw: the two lines run the same way or make a straight line`
    if (a.right && Math.abs(size - 90) > RIGHT_TOLERANCE) return `the angle at ${a.at} between ${a.from} and ${a.to} is about ${Math.round(size)} degrees in the drawing, not a right angle: draw the square only on an angle of 90 degrees`
  }
  return null
}

/**
 * Senior work only (Grades 7 to 12): a `shape_2d` circle draws a circle, its centre and one radius, and prints its labels under it. A label that names a chord, a tangent,
 * two lettered points or an angle describes what that picture cannot draw, so the save gate refuses it and the writer uses `circle_figure`. Never part of
 * `pictureProblem`: the pictures already stored must keep drawing until they are replaced.
 */
export const CIRCLE_SHAPE_REFUSAL = 'a shape_2d circle draws only a circle, its centre and one radius; for chords, tangents, named points or angles use circle_figure'
export function seniorCircleShapeProblem(spec: unknown): string | null {
  if (!spec || typeof spec !== 'object') return null
  const s = spec as { kind?: unknown; shape?: unknown; labels?: unknown }
  if (s.kind !== 'shape_2d' || s.shape !== 'circle' || !Array.isArray(s.labels)) return null
  const describes = s.labels.some((l) => typeof l === 'string' && (/\b[A-Z]{2}\b/.test(l) || /chord|tangent|cyclic|diameter|angle/i.test(l)))
  return describes ? CIRCLE_SHAPE_REFUSAL : null
}
