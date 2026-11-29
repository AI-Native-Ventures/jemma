import type { TriangleSpec } from '../schemas/diagram'

/**
 * P204: where the side labels of a triangle picture go.
 *
 * The picture draws side i from corner i to corner i + 1 (side 2 runs from the last corner back to the first). So side i faces corner (i + 2) % 3,
 * and in a right triangle with the right angle at corner k the hypotenuse, the side that does not touch the right angle, is side (k + 1) % 3.
 * The lesson writer often wrote side i as the side opposite corner i instead. `triangleSidesProblem` is the save gate for that (it only refuses on
 * what it can check, never on a guess), and `repairTriangleSides` moves the labels of a stored picture from the opposite-corner order to this one.
 */

type Sides = Pick<TriangleSpec, 'angles' | 'sides' | 'rightAngleAt'> & { vertices?: string[] }

/** The three angles add up to 180 within this many degrees (the same half a degree the picture gate and the drawing use). */
const ANGLE_SUM_TOLERANCE = 0.5
/** A set of lengths fits a right triangle when the hypotenuse is within this share of the one the two legs give. */
const FIT = 0.01

const UNIT = '(cm|mm|m|km|units?)'
const NUMBER = '\\d+(?:[.,]\\d+)?'
const PLAIN_LENGTH = new RegExp(`^\\s*(${NUMBER})\\s*${UNIT}?\\s*$`, 'i')
/** A surd: an optional coefficient, `√` or `sqrt`, a number (optionally in parentheses), then an optional unit: `√97`, `2√3 cm`, `sqrt(2)`, `2sqrt(13)`, `√(65)`. */
const SURD_LENGTH = new RegExp(`^\\s*(?:(${NUMBER})\\s*)?(?:√|sqrt)\\s*(?:\\(\\s*(${NUMBER})\\s*\\)|(${NUMBER}))\\s*${UNIT}?\\s*$`, 'i')

/**
 * A label that is a number or a square-root number with an optional unit: `5`, `5 cm`, `9,43 cm`, `4 units`, `√97`, `2√3 cm`, `sqrt(2)`.
 * Anything else (`x`, `?`, `AB = 6`, `x√3`, `√x`, `√3/2`, a word) is not a plain length.
 */
export function parseLength(label: string): { value: number; unit: string } | null {
  const toNumber = (text: string) => Number(text.replace(',', '.'))
  const unitOf = (raw: string | undefined) => {
    const unit = (raw ?? '').toLowerCase()
    return unit === 'unit' ? 'units' : unit
  }
  const plain = PLAIN_LENGTH.exec(label)
  if (plain) return { value: toNumber(plain[1]!), unit: unitOf(plain[2]) }
  const surd = SURD_LENGTH.exec(label)
  if (!surd) return null
  const coefficient = surd[1] === undefined ? 1 : toNumber(surd[1])
  return { value: coefficient * Math.sqrt(toNumber((surd[2] ?? surd[3])!)), unit: unitOf(surd[4]) }
}

/** A label that names the hypotenuse: "hypotenuse", "hyp", "side hyp", in any case. */
const HYPOTENUSE = /\bhyp(?:ot[h]?enuse)?\b/i

/** Side i faces this corner. */
const faces = (i: number) => (i + 2) % 3

/** The three lengths of a set of labels, when all three are plain lengths in the same unit. */
function lengthsOf(sides: string[]): number[] | null {
  const parsed = sides.map(parseLength)
  if (parsed.some((p) => p === null)) return null
  const units = new Set(parsed.map((p) => p!.unit))
  return units.size === 1 ? parsed.map((p) => p!.value) : null
}

function anglesOf(s: Sides): number[] | null {
  const a = s.angles
  if (!a || a.length !== 3 || !a.every((v) => Number.isFinite(v) && v > 0)) return null
  return Math.abs(a[0]! + a[1]! + a[2]! - 180) <= ANGLE_SUM_TOLERANCE ? a : null
}

/** The order of the labels, in plain words, with the place of the hypotenuse for this right angle. */
const order = (k: number, h: number) =>
  `sides[0] runs from corner 0 to corner 1, sides[1] from corner 1 to corner 2 and sides[2] from corner 2 back to corner 0, so a side is not opposite the corner with its number. ` +
  `The hypotenuse is the side that does not touch the right angle: with rightAngleAt ${k} it is sides[${h}]`

const hypotenuseProblem = (k: number, h: number) => `a label that says hypotenuse must be on the side opposite the right angle. ${order(k, h)}`
const longestProblem = (k: number, h: number) => `the longest side of a right triangle is the hypotenuse, and it must be on the side opposite the right angle. ${order(k, h)}`
const fitProblem = 'the three side lengths do not make a right triangle: the two shorter sides squared must add up to the longest side squared'
const angleProblem =
  'a longer side must face a bigger angle. sides[i] runs from corner i to corner i + 1 (sides[2] runs back to corner 0), so it faces corner (i + 2) % 3: ' +
  'sides[0] faces corner 2, sides[1] faces corner 0 and sides[2] faces corner 1'

/** A label that starts with two corner letters ("AB", "AB = 6 cm", "OM = ?"). */
const CORNER_NAMED = /^\s*([A-Z])\s*([A-Z])\b/

/** The first label that names a side by its corners and is not on that side, in plain words, or null. Side i runs from corner i to corner i + 1. */
function cornerNamedProblem(vertices: string[] | undefined, sides: string[]): string | null {
  if (!vertices || vertices.length !== 3) return null
  for (let i = 0; i < 3; i++) {
    const m = CORNER_NAMED.exec(sides[i]!)
    if (!m || m[1] === m[2] || !vertices.includes(m[1]!) || !vertices.includes(m[2]!)) continue
    const from = vertices[i]!
    const to = vertices[(i + 1) % 3]!
    if ((m[1] === from && m[2] === to) || (m[1] === to && m[2] === from)) continue
    const places = [0, 1, 2].map((j) => `sides[${j}] = ${vertices[j]}${vertices[(j + 1) % 3]}`).join(', ')
    return `the label '${sides[i]!.trim()}' is on sides[${i}], which runs from ${from} to ${to}; put each named side at its place: ${places}`
  }
  return null
}

/** What is wrong with the side labels, and whether anything could be checked at all. */
function inspect(s: Sides): { problem: string | null; checked: boolean } {
  const sides = s.sides
  if (!sides || sides.length !== 3) return { problem: null, checked: false }
  const k = s.rightAngleAt
  const h = k === undefined ? undefined : (k + 1) % 3
  let checked = false
  if (k !== undefined && h !== undefined) {
    const named = sides.flatMap((label, i) => (HYPOTENUSE.test(label) ? [i] : []))
    if (named.length) {
      checked = true
      if (named.some((i) => i !== h)) return { problem: hypotenuseProblem(k, h), checked }
    }
  }
  const lengths = lengthsOf(sides)
  if (lengths) {
    if (k !== undefined && h !== undefined) {
      checked = true
      const c = lengths[h]!
      if (lengths.some((v, i) => i !== h && v >= c)) return { problem: longestProblem(k, h), checked }
      const legs = lengths.filter((_, i) => i !== h)
      if (Math.abs(Math.sqrt(legs[0]! ** 2 + legs[1]! ** 2) - c) / c > FIT) return { problem: fitProblem, checked }
    }
    const angles = anglesOf(s)
    if (angles) {
      checked = true
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (lengths[i]! > lengths[j]! && !(angles[faces(i)]! > angles[faces(j)]!)) return { problem: angleProblem, checked }
    }
  }
  if (k !== undefined && h !== undefined) {
    // Two lengths and one label that is not a length (an unknown, a letter): when the unknown is not at the hypotenuse place, the length there is the
    // longest of the two. When the unknown is at the hypotenuse place nothing can be said (7 and 6 could both be legs).
    const parsed = sides.map(parseLength)
    const unknown = parsed.flatMap((p, i) => (p === null ? [i] : []))
    const known = parsed.filter((p) => p !== null)
    if (unknown.length === 1 && known.length === 2 && known[0]!.unit === known[1]!.unit && unknown[0] !== h) {
      checked = true
      const other = parsed[3 - h - unknown[0]!]!
      if (!(parsed[h]!.value > other.value)) return { problem: longestProblem(k, h), checked }
    }
  }
  const named = cornerNamedProblem(s.vertices, sides)
  if (named) return { problem: named, checked: true }
  return { problem: null, checked }
}

/** Why the side labels of a triangle are on the wrong sides, or null (nothing wrong that can be checked). Used by the picture gate. */
export function triangleSidesProblem(s: Sides): string | null {
  return inspect(s).problem
}

/** A side label that is one lower-case letter, alone or followed by "=" and a value: `a`, `b = 9 cm`. */
const SIDE_LETTER = /^\s*([a-z])\s*(?:=\s*\S.*)?$/

/**
 * P206: the save rule for side letters. A side is named after the corner it faces (side a is opposite corner A), but `sides[i]` runs from corner i to corner i + 1,
 * so side a is `sides[1]` for corners A, B, C. A letter on a side that has that corner as one of its own two ends is on the wrong side. 35 stored triangles were written the
 * other way round. Only a letter that names a corner is looked at (a number, `x`, `?`, `h` are never refused), and only when the three corners are single capital letters.
 *
 * Used by the save path only (`questionPictureOf`, `seniorLessonPictureProblem`), never by `pictureProblem`: a stored picture keeps drawing until its data is fixed.
 */
export function triangleLetterProblem(spec: unknown): string | null {
  if (!spec || typeof spec !== 'object') return null
  const s = spec as { kind?: unknown; vertices?: unknown; sides?: unknown }
  if (s.kind !== 'triangle' || !Array.isArray(s.vertices) || s.vertices.length !== 3 || !Array.isArray(s.sides) || s.sides.length !== 3) return null
  const corners = s.vertices as unknown[]
  if (!corners.every((v): v is string => typeof v === 'string' && /^[A-Z]$/.test(v)) || new Set(corners).size !== 3) return null
  for (let i = 0; i < 3; i++) {
    const label = s.sides[i]
    const letter = typeof label === 'string' ? SIDE_LETTER.exec(label)?.[1] : undefined
    if (!letter) continue
    // The corner this letter names, when it is one of the two ends of this side.
    const named = [i, (i + 1) % 3].find((c) => corners[c]!.toLowerCase() === letter)
    if (named === undefined) continue
    const place = (named + 1) % 3
    return (
      `side ${letter} is opposite corner ${corners[named]}, so it goes in sides[${place}] (from ${corners[place]} to ${corners[(place + 1) % 3]}): ` +
      `sides[0] runs from corner 0 to corner 1, sides[1] from corner 1 to corner 2, sides[2] from corner 2 to corner 0`
    )
  }
  return null
}

export type RepairVerdict =
  /** The labels were on the wrong sides in the opposite-corner order, and now are not. */
  | 'fixed'
  /** Something was checkable and is right. */
  | 'fine'
  /** Nothing could be checked (a leg called x, a word that is not the hypotenuse): left as it is. */
  | 'unsure'
  /** Wrong, but the opposite-corner order does not explain it, or the moved labels would still fail: left as it is. */
  | 'stuck'
  /** No side labels. */
  | 'none'

/** The labels moved from the opposite-corner order to the order of the drawing: new[j] = old[(j + 2) % 3]. */
const moved = (sides: string[]) => [sides[2]!, sides[0]!, sides[1]!]

/** Does the evidence say the labels were written with side i opposite corner i? */
function readOppositeCorner(s: Sides): boolean {
  const sides = s.sides!
  const k = s.rightAngleAt
  if (k !== undefined && HYPOTENUSE.test(sides[k]!)) return true
  const lengths = lengthsOf(sides)
  if (!lengths) return false
  if (k !== undefined && lengths.every((v, i) => i === k || lengths[k]! > v)) return true
  const angles = anglesOf(s)
  if (!angles) return false
  const differs = lengths.some((v) => v !== lengths[0])
  return differs && lengths.every((a, i) => lengths.every((b, j) => !(a > b) || angles[i]! > angles[j]!))
}

/**
 * The picture with its side labels moved to the right sides, only when the evidence shows the opposite-corner order and the moved picture passes
 * the gate; anything else comes back as it was (the same object). A picture that passes the gate is never changed.
 */
export function repairTriangleSides<T extends Sides>(spec: T): { verdict: RepairVerdict; spec: T } {
  if (!spec.sides || spec.sides.length !== 3 || spec.sides.every((l) => !l.trim())) return { verdict: 'none', spec }
  const { problem, checked } = inspect(spec)
  if (!problem) return { verdict: checked ? 'fine' : 'unsure', spec }
  if (readOppositeCorner(spec)) {
    const candidate = { ...spec, sides: moved(spec.sides) }
    if (inspect(candidate).problem === null) return { verdict: 'fixed', spec: candidate }
  }
  return { verdict: 'stuck', spec }
}

export type TriangleChange = { path: string; verdict: RepairVerdict; before: string[]; after: string[]; vertices: string[]; rightAngleAt?: number; angles?: number[] }

/**
 * Walks stored lesson content (any JSON), repairs every triangle that has side labels and returns the new content, with one entry for each of those
 * triangles. The input is not changed.
 */
export function repairTrianglesIn(content: unknown): { content: unknown; changes: TriangleChange[]; changed: boolean } {
  const changes: TriangleChange[] = []
  const walk = (node: unknown, path: string): unknown => {
    if (Array.isArray(node)) return node.map((item, i) => walk(item, `${path}${path ? '/' : ''}${i}`))
    if (!node || typeof node !== 'object') return node
    const obj = node as Record<string, unknown>
    if (obj.kind === 'triangle' && Array.isArray(obj.vertices) && Array.isArray(obj.sides) && obj.sides.every((l) => typeof l === 'string')) {
      const spec = obj as unknown as TriangleSpec
      const result = repairTriangleSides(spec)
      if (result.verdict !== 'none') {
        changes.push({
          path,
          verdict: result.verdict,
          before: spec.sides!,
          after: result.spec.sides!,
          vertices: spec.vertices,
          ...(spec.rightAngleAt !== undefined ? { rightAngleAt: spec.rightAngleAt } : {}),
          ...(spec.angles ? { angles: spec.angles } : {}),
        })
      }
      return { ...obj, ...(result.verdict === 'fixed' ? { sides: result.spec.sides } : {}) }
    }
    return Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, walk(value, `${path}${path ? '/' : ''}${key}`)]))
  }
  const out = walk(content, '')
  return { content: out, changes, changed: changes.some((c) => c.verdict === 'fixed') }
}
