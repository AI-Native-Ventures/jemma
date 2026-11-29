import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { renderPrompt } from '../src/ai/prompt-variants'
import { makeClassContext } from '../src/ai/subject-profile'
import { angleAt, figureGeometry } from '../src/logic/circle-figure'
import { pictureProblem } from '../src/logic/picture'
import { isSeniorQuestion } from '../src/logic/answers/quantity'
import { seniorCircleShapeProblem } from '../src/logic/circle-figure'
import { PrimaryPictureSpecSchema, SeniorDiagramSpecSchema, type CircleFigureSpec, type SeniorDiagramSpec } from '../src/schemas/diagram'
import { TeachingDiagramSchema } from '../src/schemas/teaching'
import { answerProblem, seniorLessonPictureProblem } from '../src/tools/save/save-lesson'
import type { Question } from '../src/schemas/lesson'

// P205: a circle picture that draws chords, tangents and angles. 22 stored lesson pictures were a plain `shape_2d` circle with sentences under it.

type Entry = { lesson: string; path: string; use: string; labels: string[]; after: CircleFigureSpec | null }
const ENTRIES = JSON.parse(readFileSync(new URL('./fixtures/p205-circle-figures.json', import.meta.url), 'utf8')) as Entry[]
const REDRAWS = ENTRIES.filter((e) => e.after)
const PLAIN = ENTRIES.filter((e) => !e.after)

const fig = (over: Record<string, unknown> = {}) =>
  ({ kind: 'circle_figure', centre: 'O', points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }], ...over }) as unknown as CircleFigureSpec
const problem = (over: Record<string, unknown> = {}) => pictureProblem(fig(over))
const near = (a: number, b: number, digits = 6) => expect(a).toBeCloseTo(b, digits)
const ABC = [{ name: 'A', at: 210 }, { name: 'B', at: 330 }, { name: 'C', at: 90 }]

describe('the schema: a senior picture, never a primary one', () => {
  test('the wide reader takes it, the primary reader and the Grade 1 to 6 prompt do not', () => {
    const spec = fig({ lines: [{ from: 'A', to: 'B' }] })
    expect(SeniorDiagramSpecSchema.safeParse(spec).success).toBe(true)
    expect(TeachingDiagramSchema.safeParse(spec).success).toBe(true)
    expect(PrimaryPictureSpecSchema.safeParse(spec).success).toBe(false)
    expect(isSeniorQuestion({ answerKind: 'whole', diagram: spec })).toBe(true)
  })

  test('every redrawn stored picture parses with the wide reader and passes the gate', () => {
    expect(REDRAWS).toHaveLength(16)
    for (const e of REDRAWS) {
      expect(SeniorDiagramSpecSchema.safeParse(e.after).success, e.use).toBe(true)
      expect(pictureProblem(e.after as SeniorDiagramSpec), e.use).toBeNull()
    }
  })
})

describe('the gate accepts one figure for each stored use', () => {
  test.each([
    ['a perpendicular from the centre to a chord', fig({ points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }], lines: [{ from: 'A', to: 'B' }, { from: 'O', to: 'M' }], angles: [{ at: 'M', from: 'O', to: 'B', right: true }] })],
    ['the angle at the centre and the angle at the circle', fig({ points: ABC, lines: [{ from: 'O', to: 'A' }, { from: 'O', to: 'B' }, { from: 'C', to: 'A' }, { from: 'C', to: 'B' }], angles: [{ at: 'O', from: 'A', to: 'B', label: '120°' }, { at: 'C', from: 'A', to: 'B', label: 'x' }] })],
    ['the angle in a semicircle', fig({ points: [{ name: 'A', at: 180 }, { name: 'B', at: 0 }, { name: 'C', at: 70 }], lines: [{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }, { from: 'C', to: 'B' }], angles: [{ at: 'C', from: 'A', to: 'B', right: true }] })],
    ['a cyclic quadrilateral', fig({ centre: undefined, points: [{ name: 'A', at: 90 }, { name: 'B', at: 160 }, { name: 'C', at: 260 }, { name: 'D', at: 350 }], lines: [{ from: 'A', to: 'B' }, { from: 'B', to: 'C' }, { from: 'C', to: 'D' }, { from: 'D', to: 'A' }], angles: [{ at: 'A', from: 'D', to: 'B', label: '95°' }] })],
    ['a tangent and a radius', fig({ points: [{ name: 'T', at: 0 }, { name: 'S', out: { at: 48.19, far: 1.5 } }], lines: [{ from: 'O', to: 'T' }], tangents: [{ at: 'T' }], angles: [{ at: 'T', from: 'O', to: 'S', right: true }] })],
    ['a tangent and a chord with the angle in the alternate segment', fig({ centre: undefined, points: [{ name: 'B', at: 270 }, { name: 'A', at: 340 }, { name: 'C', at: 120 }], lines: [{ from: 'A', to: 'B' }, { from: 'C', to: 'A' }, { from: 'C', to: 'B' }], tangents: [{ at: 'B', ends: ['T', 'S'] }], angles: [{ at: 'B', from: 'T', to: 'A', label: '35°' }, { at: 'C', from: 'A', to: 'B', label: 'x' }] })],
    ['two tangents from an outside point', fig({ points: [{ name: 'A', at: 60 }, { name: 'B', at: 300 }, { name: 'P', out: { at: 0, far: 2 } }], lines: [{ from: 'O', to: 'A' }, { from: 'O', to: 'B' }], tangents: [{ at: 'A' }, { at: 'B' }], angles: [{ at: 'P', from: 'A', to: 'B', label: '60°' }, { at: 'A', from: 'O', to: 'P', right: true }] })],
    ['equal lengths with marks', fig({ points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }], lines: [{ from: 'A', to: 'M', ticks: 1 }, { from: 'M', to: 'B', ticks: 1 }, { from: 'O', to: 'B', ticks: 2, dashed: true, label: 'r' }] })],
    ['no centre at all', fig({ centre: undefined })],
  ])('%s', (_name, spec) => expect(pictureProblem(spec)).toBeNull())

  test('the stored uses that are drawn as plain circles are not circle figures', () => {
    expect(PLAIN.map((e) => e.labels.join(' | '))).toContain('centre | radius | arc | circumference')
  })
})

describe('the gate refuses, one rule at a time, and the message teaches', () => {
  const tangent = (over: Record<string, unknown> = {}) => ({ points: [{ name: 'T', at: 0 }, { name: 'S', out: { at: 48.19, far: 1.5 } }], tangents: [{ at: 'T' }], ...over })
  test.each([
    ['a name of two letters', { points: [{ name: 'AB', at: 10 }] }, /one capital letter/],
    ['a lower case name', { points: [{ name: 'a', at: 10 }] }, /one capital letter/],
    ['a name with a digit and a prime is fine but two digits are not', { points: [{ name: 'A12', at: 10 }] }, /one capital letter/],
    ['a bad centre name', { centre: 'centre' }, /one capital letter/],
    ['a name used twice', { points: [{ name: 'A', at: 10 }, { name: 'A', at: 100 }] }, /used twice/],
    ['the centre name used for a point', { points: [{ name: 'O', at: 10 }] }, /used twice/],
    ['a tangent end named like a point', { points: [{ name: 'B', at: 270 }, { name: 'T', at: 90 }], tangents: [{ at: 'B', ends: ['T', 'S'] }] }, /used twice/],
    ['no point', { points: [] }, /1 to 8 points/],
    ['nine points', { points: Array.from({ length: 9 }, (_, i) => ({ name: 'ABCDEFGHI'[i], at: i * 40 })) }, /1 to 8 points/],
    ['a point with no place', { points: [{ name: 'A' }] }, /exactly one of at, mid or out/],
    ['a point with two places', { points: [{ name: 'A', at: 10, out: { at: 20, far: 2 } }] }, /exactly one of at, mid or out/],
    ['an at above 360', { points: [{ name: 'A', at: 400 }] }, /0 to 360/],
    ['a negative at', { points: [{ name: 'A', at: -10 }] }, /0 to 360/],
    ['a far of 1', { points: [{ name: 'A', at: 0 }, { name: 'P', out: { at: 40, far: 1 } }] }, /1\.2 to 2\.5/],
    ['a far of 3', { points: [{ name: 'A', at: 0 }, { name: 'P', out: { at: 40, far: 3 } }] }, /1\.2 to 2\.5/],
    ['a mid that names a point listed after it', { points: [{ name: 'M', mid: ['A', 'B'] }, { name: 'A', at: 150 }, { name: 'B', at: 30 }] }, /listed before/],
    ['a mid of a name that does not exist', { points: [{ name: 'A', at: 150 }, { name: 'M', mid: ['A', 'Z'] }] }, /listed before/],
    ['two points on the circle 10 degrees apart', { points: [{ name: 'A', at: 100 }, { name: 'B', at: 110 }] }, /15 degrees/],
    ['two points across the 360 mark, 10 degrees apart', { points: [{ name: 'A', at: 355 }, { name: 'B', at: 5 }] }, /15 degrees/],
    ['a line to a name that does not exist', { lines: [{ from: 'A', to: 'Z' }] }, /Z is not in the picture/],
    ['a line from a name to itself', { lines: [{ from: 'A', to: 'A' }] }, /joins A to itself/],
    ['eleven lines', { lines: Array.from({ length: 11 }, () => ({ from: 'A', to: 'B' })) }, /at most 10 lines/],
    ['a line label of 13 characters', { lines: [{ from: 'A', to: 'B', label: '1234567890123' }] }, /12 characters/],
    ['ticks of 0', { lines: [{ from: 'A', to: 'B', ticks: 0 }] }, /1 to 3 ticks/],
    ['ticks of 4', { lines: [{ from: 'A', to: 'B', ticks: 4 }] }, /1 to 3 ticks/],
    ['a tangent at a point that is not on the circle', { points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }], tangents: [{ at: 'M' }] }, /on the circle/],
    ['a tangent at a name that does not exist', { tangents: [{ at: 'Z' }] }, /Z is not in the picture/],
    ['three tangents', { points: [{ name: 'A', at: 0 }, { name: 'B', at: 120 }, { name: 'C', at: 240 }], tangents: [{ at: 'A' }, { at: 'B' }, { at: 'C' }] }, /at most 2 tangents/],
    ['an angle at a name that does not exist', { angles: [{ at: 'Z', from: 'A', to: 'B' }] }, /Z is not in the picture/],
    ['an angle to a name that does not exist', { angles: [{ at: 'O', from: 'A', to: 'Z' }] }, /Z is not in the picture/],
    ['an angle of three names that are not different', { angles: [{ at: 'O', from: 'A', to: 'A' }] }, /three different/],
    ['an angle label of 9 characters', { angles: [{ at: 'O', from: 'A', to: 'B', label: '123456789' }] }, /8 characters/],
    ['seven angles', { angles: Array.from({ length: 7 }, () => ({ at: 'O', from: 'A', to: 'B' })) }, /at most 6 angles/],
    ['a right angle that is 120 degrees', { angles: [{ at: 'O', from: 'A', to: 'B', right: true }] }, /not a right angle/],
    ['a right angle at the circle that is 60 degrees', { points: ABC, angles: [{ at: 'C', from: 'A', to: 'B', right: true }] }, /not a right angle/],
    ['an end of a tangent that is also where an outside point is', tangent({ tangents: [{ at: 'T', ends: ['U', 'V'] }] }), /no ends/],
    ['an outside point that is almost on a tangent', tangent({ points: [{ name: 'T', at: 0 }, { name: 'S', out: { at: 48.19, far: 1.62 } }] }), /almost on the tangent/],
    ['two names on the same spot', { points: [{ name: 'A', at: 180 }, { name: 'B', at: 0 }, { name: 'M', mid: ['A', 'B'] }] }, /same spot/],
    ['a straight angle', { points: [{ name: 'A', at: 180 }, { name: 'B', at: 0 }], angles: [{ at: 'O', from: 'A', to: 'B' }] }, /straight/],
  ])('%s', (_name, over, words) => {
    const message = problem(over as Record<string, unknown>)
    expect(message).not.toBeNull()
    expect(message).toMatch(words)
  })

  test('a right angle that is 90 degrees in the drawing is fine, and 89.5 is too (within 1 degree)', () => {
    expect(problem({ points: [{ name: 'A', at: 0 }, { name: 'B', at: 90 }], angles: [{ at: 'O', from: 'A', to: 'B', right: true }] })).toBeNull()
    expect(problem({ points: [{ name: 'A', at: 0 }, { name: 'B', at: 89.5 }], angles: [{ at: 'O', from: 'A', to: 'B', right: true }] })).toBeNull()
    expect(problem({ points: [{ name: 'A', at: 0 }, { name: 'B', at: 92 }], angles: [{ at: 'O', from: 'A', to: 'B', right: true }] })).toMatch(/not a right angle/)
  })

  test('the largest figure the gate takes: 8 points, 10 lines, 2 tangents, 6 angles', () => {
    const points = [0, 45, 90, 135, 180, 225, 270, 315].map((at, i) => ({ name: 'ABCDEFGH'[i]!, at }))
    const lines = Array.from({ length: 10 }, (_, i) => ({ from: 'ABCDEFGH'[i % 8]!, to: 'ABCDEFGH'[(i + 3) % 8]! }))
    const angles = Array.from({ length: 6 }, (_, i) => ({ at: 'ABCDEFGH'[i]!, from: 'ABCDEFGH'[(i + 2) % 8]!, to: 'ABCDEFGH'[(i + 5) % 8]! }))
    expect(problem({ points, lines, tangents: [{ at: 'A' }, { at: 'C' }], angles })).toBeNull()
  })
})

describe('the geometry', () => {
  test('a point on the circle: 0 at the right, counter-clockwise, 90 at the top; the centre is the middle', () => {
    const g = figureGeometry(fig({ points: [{ name: 'A', at: 0 }, { name: 'B', at: 90 }, { name: 'C', at: 180 }, { name: 'D', at: 270 }] }))
    const at = (n: string) => g.positions.get(n)!
    near(at('A').x, 1)
    near(at('A').y, 0)
    near(at('B').x, 0)
    near(at('B').y, 1)
    near(at('C').x, -1)
    near(at('D').y, -1)
    expect(at('O')).toEqual({ x: 0, y: 0 })
  })

  test('the midpoint of a chord is halfway, and OM is at right angles to AB', () => {
    const spec = fig({ points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }] })
    const g = figureGeometry(spec)
    const m = g.positions.get('M')!
    near(m.x, 0)
    near(m.y, 0.5)
    near(angleAt(g.positions, 'M', 'O', 'B')!, 90)
    near(angleAt(g.positions, 'M', 'A', 'B')!, 180)
  })

  test('an outside point is far radii from the centre in its direction', () => {
    const g = figureGeometry(fig({ points: [{ name: 'P', out: { at: 90, far: 2 } }] }))
    near(g.positions.get('P')!.x, 0)
    near(g.positions.get('P')!.y, 2)
  })

  test('the tangent is at right angles to the radius, 0.9 radii each way, and its ends are named counter-clockwise first', () => {
    const g = figureGeometry(fig({ points: [{ name: 'B', at: 270 }, { name: 'A', at: 340 }], tangents: [{ at: 'B', ends: ['T', 'S'] }] }))
    const t = g.tangents[0]!
    near(t.ends[0].x, 0.9)
    near(t.ends[0].y, -1)
    near(t.ends[1].x, -0.9)
    near(angleAt(g.positions, 'B', 'O', 'T')!, 90)
    near(angleAt(g.positions, 'B', 'O', 'S')!, 90)
    expect(g.positions.get('T')).toEqual(t.ends[0])
    near(angleAt(g.positions, 'B', 'T', 'A')!, 35, 1)
  })

  test('the tangent from an outside point reaches it, and the two tangents of one point make the angle between them', () => {
    const g = figureGeometry(fig({ points: [{ name: 'A', at: 60 }, { name: 'B', at: 300 }, { name: 'P', out: { at: 0, far: 2 } }], tangents: [{ at: 'A' }, { at: 'B' }] }))
    expect(g.tangents[0]!.reached[0] ?? g.tangents[0]!.reached[1]).toBe('P')
    expect(g.tangents[1]!.reached[0] ?? g.tangents[1]!.reached[1]).toBe('P')
    near(angleAt(g.positions, 'P', 'A', 'B')!, 60, 4)
    near(angleAt(g.positions, 'A', 'O', 'P')!, 90, 4)
  })

  test('the angle in a semicircle is 90 and the angle at the centre is twice the angle at the circle', () => {
    const half = figureGeometry(fig({ points: [{ name: 'A', at: 180 }, { name: 'B', at: 0 }, { name: 'C', at: 70 }] }))
    near(angleAt(half.positions, 'C', 'A', 'B')!, 90, 4)
    const arc = figureGeometry(fig({ points: ABC }))
    near(angleAt(arc.positions, 'O', 'A', 'B')!, 120)
    near(angleAt(arc.positions, 'C', 'A', 'B')!, 60)
  })

  test('the redrawn pictures draw the angles their labels say', () => {
    const measured = (path: string, at: string, from: string, to: string) => {
      const e = REDRAWS.find((r) => r.lesson.startsWith('7ba2edca') && r.path === path)!
      return angleAt(figureGeometry(e.after as SeniorDiagramSpec & CircleFigureSpec).positions, at, from, to)!
    }
    near(measured('blocks.5.diagram', 'B', 'T', 'A'), 35, 1)
    near(measured('blocks.5.diagram', 'C', 'A', 'B'), 35, 1)
    near(measured('blocks.15.diagram', 'B', 'T', 'A'), 40, 1)
    near(measured('blocks.19.diagram', 'O', 'A', 'B'), 70, 1)
  })
})

describe('the redraw of the stored cyclic quadrilaterals and chords is to scale', () => {
  const find = (path: string, label: string) => REDRAWS.find((r) => r.path === path && r.labels.some((l) => l.includes(label)))!.after as unknown as SeniorDiagramSpec & CircleFigureSpec
  test('angle A 95 and angle C 85 (supplementary)', () => {
    const g = figureGeometry(find('blocks.4.diagram', '95'))
    near(angleAt(g.positions, 'A', 'D', 'B')!, 95, 0)
    near(angleAt(g.positions, 'C', 'B', 'D')!, 85, 0)
  })
  test('angle A 120 and angle C 60 (3x and x + 20 at x = 40)', () => {
    const g = figureGeometry(find('blocks.12.diagram', '3x'))
    near(angleAt(g.positions, 'A', 'D', 'B')!, 120, 0)
    near(angleAt(g.positions, 'C', 'B', 'D')!, 60, 0)
  })
  test('radius 13, OT 5, PQ 24, PR 10 and OS 12', () => {
    const g = figureGeometry(find('blocks.12.diagram', 'OS'))
    const dist = (a: string, b: string) => Math.hypot(g.positions.get(a)!.x - g.positions.get(b)!.x, g.positions.get(a)!.y - g.positions.get(b)!.y) * 13
    near(dist('O', 'T'), 5, 1)
    near(dist('P', 'Q'), 24, 1)
    near(dist('P', 'R'), 10, 1)
    near(dist('O', 'S'), 12, 1)
  })
})

function shape(labels: string[], shape = 'circle'): SeniorDiagramSpec {
  return { kind: 'shape_2d', shape, labels } as SeniorDiagramSpec
}

describe('the save rule: a shape_2d circle draws only a circle, its centre and one radius (senior work only)', () => {
  const CHORDS = ENTRIES.filter((e) => e.after)
  test('every stored label set that describes a chord, a tangent, a named point or an angle is refused', () => {
    for (const e of CHORDS) {
      const refused = seniorCircleShapeProblem(shape(e.labels))
      expect(refused, e.labels.join(' | ')).toBe('a shape_2d circle draws only a circle, its centre and one radius; for chords, tangents, named points or angles use circle_figure')
    }
    expect(CHORDS).toHaveLength(16)
  })

  test('the plain circles of the stored lessons are not refused', () => {
    for (const e of PLAIN) expect(seniorCircleShapeProblem(shape(e.labels)), e.labels.join(' | ')).toBeNull()
    expect(seniorCircleShapeProblem(shape(['centre', 'radius', 'circumference']))).toBeNull()
  })

  test.each([
    ['two capitals side by side', ['AB']],
    ['OT', ['radius OT']],
    ['the word chord in any case', ['A Chord']],
    ['tangent', ['TANGENT']],
    ['cyclic', ['cyclic quadrilateral']],
    ['diameter', ['the diameter']],
    ['angle', ['Angle x']],
  ])('%s is refused', (_name, labels) => expect(seniorCircleShapeProblem(shape(labels))).toMatch(/use circle_figure/))

  test.each([
    ['a one capital label', ['O']],
    ['a capital in a word', ['Radius r = 7 cm']],
    ['a rectangle is never looked at', ['AB']],
  ])('%s is fine', (_name, labels) => expect(seniorCircleShapeProblem(shape(labels, labels[0] === 'AB' ? 'rectangle' : 'circle'))).toBeNull())

  test('any other picture is never looked at', () => {
    expect(seniorCircleShapeProblem({ kind: 'triangle', vertices: ['A', 'B', 'C'] })).toBeNull()
    expect(seniorCircleShapeProblem(fig())).toBeNull()
    expect(seniorCircleShapeProblem(undefined)).toBeNull()
    expect(seniorCircleShapeProblem({ kind: 'shape_2d', shape: 'circle' })).toBeNull()
  })

  test('pictureProblem does not use it: a stored plain circle keeps drawing until it is replaced', () => {
    for (const e of ENTRIES) expect(pictureProblem(shape(e.labels))).toBeNull()
  })

  const question = (over: Partial<Question> = {}): Question => ({
    prompt: 'O is the centre. Find x.',
    render: 'text',
    answer: '55',
    answerKind: 'number',
    steps: ['The angle at the centre is twice the angle at the circle.', 'x = 110° ÷ 2 = 55°'],
    difficulty: 2,
    why: 'The angle at the centre is twice the angle at the circle on the same arc.',
    rightWay: 'x = 55°',
    ...over,
  })

  test('a senior question with such a circle is a bad question at save; with circle_figure it is fine', () => {
    const bad = question({ diagram: shape(['O is the centre', 'angle AOB = 110°']) })
    expect(answerProblem(bad)).toMatch(/^picture: a shape_2d circle draws only a circle/)
    const good = question({ diagram: fig({ points: ABC, angles: [{ at: 'O', from: 'A', to: 'B', label: '110°' }] }) })
    expect(answerProblem(good)).toBeNull()
  })

  test('a Grade 1 to 6 question (no steps, no senior kind) is never checked by it', () => {
    const primary = question({ steps: undefined, answerKind: 'whole', diagram: shape(['radius OA', 'diameter BC']) })
    expect(isSeniorQuestion(primary)).toBe(false)
    expect(answerProblem(primary)).toBeNull()
  })

  test('a senior lesson holding such a picture in a step is refused; a primary lesson never is', () => {
    const step = (labels: string[]) => ({ caption: 'c', diagram: shape(labels) })
    const seniorQs = [question()]
    const primaryQs = [question({ steps: undefined, answerKind: 'whole' })]
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(['Chord AB'])] }, questions: seniorQs, warmup: [] })).toMatch(/^diagram step 1: a shape_2d circle/)
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(['centre']), step(['Chord AB'])] }, questions: seniorQs, warmup: [] })).toMatch(/^diagram step 2/)
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(['centre'])] }, questions: seniorQs, warmup: [] })).toBeNull()
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(['Chord AB'])] }, questions: primaryQs, warmup: [] })).toBeNull()
    expect(seniorLessonPictureProblem({ questions: seniorQs, warmup: [] })).toBeNull()
  })
})

const PROMPT = readFileSync(new URL('../src/jobs/write_lesson.md', import.meta.url), 'utf8')
const klass = (grade: number) => makeClassContext({ classId: 'c', subject: 'Mathematics', grade, country: 'ZA' })
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

describe('the senior writer is told, the Grade 1 to 6 writer is not', () => {
  test('the senior prompt carries the sentence, the example and the rule', () => {
    const senior = renderPrompt('write_lesson', PROMPT, klass(11))
    expect(senior).toContain('Use `circle_figure` for a circle with named points')
    expect(senior).toContain('Never use a `shape_2d` circle for chords, tangents, named points or angles: use `circle_figure`.')
    expect(readFileSync(new URL('../src/ai/prompt-variants.ts', import.meta.url), 'utf8')).toContain('// P205')
  })

  test('the worked example in the prompt is itself a figure that passes the gate', () => {
    const senior = renderPrompt('write_lesson', PROMPT, klass(11))
    const start = senior.indexOf('{ "kind": "circle_figure"')
    expect(start).toBeGreaterThan(0)
    let depth = 0
    let end = start
    for (let i = start; i < senior.length; i++) {
      if (senior[i] === '{') depth++
      if (senior[i] === '}') depth--
      if (depth === 0) {
        end = i + 1
        break
      }
    }
    const spec = JSON.parse(senior.slice(start, end)) as SeniorDiagramSpec
    expect(SeniorDiagramSpecSchema.safeParse(spec).success).toBe(true)
    expect(pictureProblem(spec)).toBeNull()
  })

  // Computed on develop 0329c5e, before P205: the Grade 1 to 6 prompt (and the demo class's own text) does not move by one character.
  test.each([
    [1, '986362dec93ca26b59c2dbaa79c276f20fdb8c4bb45bc697b839278d7de6e509'],
    [3, '3a2e4e7fccd925301aba2fc22a46602d8ad7f912113c144830c857760465f03e'],
    [4, '31df9004019642a4e9babf76b7479129132fbfcfe15df85c441a7badf99adb60'],
    [5, 'ef3a180bc2929900a568cc549f153751d3708010ccbeaba21d6592181dac9760'],
    [6, '5e6509ff623e055a9a5cb1f41736690c2c013691ef971a40e0f84b8507b2b315'],
  ])('the Grade %i prompt is byte for byte what it was', (grade, hash) => {
    const text = renderPrompt('write_lesson', PROMPT, klass(grade))
    expect(text).not.toContain('circle_figure')
    expect(sha(text)).toBe(hash)
  })
})

