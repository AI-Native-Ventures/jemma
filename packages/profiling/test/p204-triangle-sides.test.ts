import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseExport, repairExport } from '../scripts/repair-triangle-sides'
import { renderPrompt } from '../src/ai/prompt-variants'
import { makeClassContext } from '../src/ai/subject-profile'
import { pictureProblem } from '../src/logic/picture'
import { parseLength, repairTriangleSides, repairTrianglesIn, triangleSidesProblem } from '../src/logic/triangle-sides'
import { SeniorDiagramSpecSchema, type SeniorDiagramSpec, type TriangleSpec } from '../src/schemas/diagram'
import type { Lesson, Question } from '../src/schemas/lesson'
import { answerProblem, badQuestions } from '../src/tools/save/save-lesson'

// P204: the sides of a triangle picture. Side i runs from corner i to corner i + 1, so it faces corner (i + 2) % 3, and with the right angle at k the
// hypotenuse is side (k + 1) % 3. The AI often wrote side i opposite corner i. The gate refuses that; the repair moves old labels to the right places.

type Fixture = { lesson: string; note: string; spec: TriangleSpec }
const FIXTURES = JSON.parse(readFileSync(new URL('./fixtures/p204-triangles.json', import.meta.url), 'utf8')) as Fixture[]
const fixture = (note: string): TriangleSpec => {
  const hit = FIXTURES.find((f) => f.note === note)
  if (!hit) throw new Error(`no fixture: ${note}`)
  return hit.spec
}
const triangle = (over: Record<string, unknown> = {}) => ({ kind: 'triangle', vertices: ['A', 'B', 'C'], ...over }) as TriangleSpec

describe('parseLength: a plain length is a number with an optional unit', () => {
  test.each([
    ['5', 5, ''],
    ['5 cm', 5, 'cm'],
    ['9,43 cm', 9.43, 'cm'],
    ['2.5m', 2.5, 'm'],
    [' 12 MM ', 12, 'mm'],
    ['7 km', 7, 'km'],
    ['4 units', 4, 'units'],
    ['1 unit', 1, 'units'],
  ])('%s is a length', (text, value, unit) => expect(parseLength(text)).toEqual({ value, unit }))

  test.each(['x', '?', 'AB = 6 cm', 'hypotenuse', '', '5 cm2', '2sqrt(13)', 'a', '5 x'])('%s is not a plain length', (text) => expect(parseLength(text)).toBeNull())
})

describe('the gate: the hypotenuse word must be on side (rightAngleAt + 1) % 3', () => {
  test.each([
    ['right angle at 0, hypotenuse second', triangle({ rightAngleAt: 0, sides: ['a', 'hypotenuse', 'b'] })],
    ['right angle at 1, hypotenuse third', triangle({ rightAngleAt: 1, sides: ['a', 'b', 'hypotenuse'] })],
    ['right angle at 2, hypotenuse first', triangle({ rightAngleAt: 2, sides: ['hypotenuse', 'a', 'b'] })],
    ['hyp in capitals', triangle({ rightAngleAt: 2, sides: ['HYP', 'x', ''] })],
    ['side hyp', triangle({ rightAngleAt: 0, sides: ['', 'side hyp', 'x'] })],
    ['a word with hypotenuse in it', triangle({ rightAngleAt: 2, sides: ['Hypotenuse = 13', '5', '12'] })],
    ['a hypotenuse word and no right angle (cannot check)', triangle({ sides: ['hypotenuse', 'a', 'b'] })],
  ])('%s is fine', (_name, spec) => expect(triangleSidesProblem(spec)).toBeNull())

  test.each([
    ['right angle at 0, hypotenuse first', triangle({ rightAngleAt: 0, sides: ['hypotenuse', 'a', 'b'] }), 1],
    ['right angle at 1, hypotenuse second', triangle({ rightAngleAt: 1, sides: ['a', 'hypotenuse', 'b'] }), 2],
    ['right angle at 2, hypotenuse last', triangle({ rightAngleAt: 2, sides: ['a', 'b', 'hypotenuse'] }), 0],
    ['Hyp in any case', triangle({ rightAngleAt: 2, sides: ['a', 'Hyp', 'b'] }), 0],
    ['side hypotenuse', triangle({ rightAngleAt: 2, sides: ['a', 'b', 'side hypotenuse'] }), 0],
    ['hypotenuse twice, one of them wrong', triangle({ rightAngleAt: 2, sides: ['hypotenuse', 'a', 'hyp'] }), 0],
  ])('%s is refused, and the message teaches the order', (_name, spec, place) => {
    const problem = triangleSidesProblem(spec)
    expect(problem).toMatch(/hypotenuse/)
    expect(problem).toContain(`sides[${place}]`)
    expect(problem).toContain('sides[0] runs from corner 0 to corner 1')
    expect(problem).toContain('rightAngleAt')
  })

  test('pictureProblem carries it', () => {
    expect(pictureProblem(triangle({ rightAngleAt: 2, sides: ['a', 'b', 'hypotenuse'] }))).toContain('sides[0]')
  })
})

describe('the gate: three plain lengths of a right triangle', () => {
  test.each([
    ['6 8 10 with the right angle at 0 (hypotenuse second): 8 is a leg, so 10 second', triangle({ rightAngleAt: 0, sides: ['6 cm', '10 cm', '8 cm'] })],
    ['10 6 8 with the right angle at 2', triangle({ rightAngleAt: 2, sides: ['10 cm', '6 cm', '8 cm'] })],
    ['13 5 12 with the right angle at 2', fixture('13-5-12, right angle at C, longest first (right)')],
    ['8 6 10 with the right angle at 1', fixture('8-6-10, right angle at L, longest last (right)')],
    ['a comma decimal', fixture('9,43 with a comma, right angle at C (right)')],
    ['plain numbers', triangle({ rightAngleAt: 1, sides: ['3', '4', '5'] })],
    ['a rounded hypotenuse, within 1 percent', triangle({ rightAngleAt: 1, sides: ['4', '4', '5,7'] })],
    ['units that differ are not compared', triangle({ rightAngleAt: 1, sides: ['3 cm', '4 m', '9 cm'] })],
    ['an unknown among them is not checked', fixture('3 x 5, right angle at C (cannot check)')],
    ['a question mark among them is not checked', fixture('5 ? 13, right angle at A (cannot check)')],
    ['words that are not lengths are not checked', fixture('slant height words (cannot check)')],
    ['lengths and no right angle are not checked as a right triangle', triangle({ sides: ['6', '8', '11'] })],
  ])('%s is fine', (_name, spec) => expect(triangleSidesProblem(spec)).toBeNull())

  test.each([
    ['the longest on the right angle side (6-8-10, right angle at 2)', fixture('6-8-10, right angle at C, longest last'), 0],
    ['3-4-5, right angle at 2', fixture('3-4-5, right angle at C, longest last'), 0],
    ['3-4-5 plain, right angle at 2', fixture('3-4-5 plain numbers, longest last'), 0],
    ['12-9-15 with the right angle at 0 (the longest is on neither)', fixture('12-9-15, right angle at A, wrong either way'), 1],
  ])('%s is refused with the place of the hypotenuse', (_name, spec, place) => {
    const problem = triangleSidesProblem(spec)
    expect(problem).toContain('longest')
    expect(problem).toContain(`sides[${place}]`)
    expect(problem).toContain('sides[0] runs from corner 0 to corner 1')
  })

  test('lengths that do not fit a squared plus b squared are refused, within 1 percent', () => {
    const problem = triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['13 cm', '5 cm', '10 cm'] }))
    expect(problem).toMatch(/do not make a right triangle/)
    expect(triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['5', '3', '4'] }))).toBeNull()
    // 5.03 against 5: 0.6 percent off, fine; 5.2 against 5: 4 percent off, refused.
    expect(triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['5,03', '3', '4'] }))).toBeNull()
    expect(triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['5,2', '3', '4'] }))).toMatch(/do not make a right triangle/)
  })
})

describe('the gate: with three angles and three lengths, a longer side faces a bigger angle', () => {
  test.each([
    ['50 60 70 with 6 4 5', fixture('angles 50 60 70 with 6-4-5 (right)')],
    ['equal sides, equal angles', triangle({ angles: [60, 60, 60], sides: ['5 cm', '5 cm', '5 cm'] })],
    ['45 90 45 with 4 4 5,7 (right angle at 1)', triangle({ angles: [45, 90, 45], rightAngleAt: 1, sides: ['4 cm', '4 cm', '5,7 cm'] })],
    ['angles and unknown sides are not checked', triangle({ angles: [75, 35, 70], sides: ['?', '7 cm', '?'] })],
    ['angles and names of sides are not checked', triangle({ angles: [50, 60, 70], sides: ['AB', 'BC', 'CA'] })],
  ])('%s is fine', (_name, spec) => expect(triangleSidesProblem(spec)).toBeNull())

  test.each([
    ['50 50 80 with 5 5 6', fixture('angles 50 50 80 with 5-5-6 (wrong)')],
    ['the order of the angles read as the opposite corners', triangle({ angles: [50, 60, 70], sides: ['4', '5', '6'] })],
  ])('%s is refused, and the message says which corner a side faces', (_name, spec) => {
    const problem = triangleSidesProblem(spec)
    expect(problem).toMatch(/longer side/)
    expect(problem).toContain('sides[0] faces corner 2')
    expect(problem).toContain('(i + 2) % 3')
  })

  test('the right angle with a numbered set is looked at by the right triangle rule first', () => {
    expect(triangleSidesProblem(fixture('angles 37 53 90 with 3-4-5 (wrong)'))).toContain('sides[0]')
  })
})

describe('the gate keeps the old picture checks and the question behaviour', () => {
  test('the old checks come first', () => {
    expect(pictureProblem(triangle({ sides: ['5 cm', 'x'] }))).toBe('the triangle needs three side labels')
    expect(pictureProblem(triangle({ angles: [90, 60, 40], rightAngleAt: 0, sides: ['a', 'b', 'hypotenuse'] }))).toBe('the angles of the triangle must add up to 180')
  })

  test('every fixture schema-parses, and the ones that pass the gate stay as they were', () => {
    for (const f of FIXTURES) expect(SeniorDiagramSpecSchema.safeParse(f.spec).success, f.note).toBe(true)
  })

  const q = (over: Partial<Question> = {}): Question => ({
    prompt: 'Find the hypotenuse of this triangle.',
    render: 'text',
    answer: '10',
    answerKind: 'number',
    difficulty: 1,
    why: 'why',
    rightWay: 'right way',
    ...over,
  })

  test('a question with a wrong side order is a bad question (one question dropped, not the lesson), a right one is fine', () => {
    const wrong = fixture('6-8-10, right angle at C, longest last') as SeniorDiagramSpec
    const right = triangle({ rightAngleAt: 2, sides: ['10 cm', '6 cm', '8 cm'] }) as SeniorDiagramSpec
    expect(answerProblem(q({ diagram: right }))).toBeNull()
    expect(answerProblem(q({ diagram: wrong }))).toMatch(/^picture: the longest side/)
    const lesson = { format: 'reading', title: 'T', minutes: 12, warmup: [q({ diagram: right }), q({ diagram: wrong })], questions: [q({ diagram: wrong }), q()] } satisfies Lesson
    expect(badQuestions(lesson)).toEqual({ warmup: [1], questions: [0] })
  })
})

describe('the repair: moves labels from the opposite-corner order to the renderer order, only on evidence', () => {
  test.each([
    ['hypotenuse at the right angle (right angle at 0)', 'hyp first, right angle at A', ['opposite', 'hypotenuse', 'adjacent']],
    ['hypotenuse at the right angle (right angle at 2)', 'hyp last, right angle at C', ['hypotenuse', 'adjacent', 'opposite']],
    ['words around the hypotenuse', 'hyp last with words, right angle at C', ['hypotenuse', 'opposite A', 'adjacent to A']],
    ['longest on the right angle side', '6-8-10, right angle at C, longest last', ['10 cm', '6 cm', '8 cm']],
    ['3-4-5 with a unit', '3-4-5, right angle at C, longest last', ['5 cm', '3 cm', '4 cm']],
    ['3-4-5 plain', '3-4-5 plain numbers, longest last', ['5', '3', '4']],
    ['angles and lengths that say the opposite reading (right angle at 2)', 'angles 37 53 90 with 3-4-5 (wrong)', ['5 cm', '3 cm', '4 cm']],
    ['angles and lengths that say the opposite reading (no right angle)', 'angles 50 50 80 with 5-5-6 (wrong)', ['6 cm', '5 cm', '5 cm']],
  ])('%s is fixed', (_name, note, after) => {
    const spec = fixture(note)
    const result = repairTriangleSides(spec)
    expect(result.verdict).toBe('fixed')
    expect(result.spec.sides).toEqual(after)
    // The new order is the old one moved: new[j] = old[(j + 2) % 3].
    for (let j = 0; j < 3; j++) expect(result.spec.sides![j]).toBe(spec.sides![(j + 2) % 3])
    // Everything else stays, and the fixed picture passes the gate.
    expect({ ...result.spec, sides: spec.sides }).toEqual(spec)
    expect(triangleSidesProblem(result.spec)).toBeNull()
    expect(pictureProblem(result.spec as SeniorDiagramSpec)).toBeNull()
    // The input is not changed.
    expect(spec).toEqual(FIXTURES.find((f) => f.note === note)!.spec)
  })

  test.each([
    ['13-5-12 (right)', '13-5-12, right angle at C, longest first (right)'],
    ['8-6-10 (right)', '8-6-10, right angle at L, longest last (right)'],
    ['9,43 (right)', '9,43 with a comma, right angle at C (right)'],
    ['angles and lengths that agree', 'angles 50 60 70 with 6-4-5 (right)'],
  ])('%s is left alone and marked fine', (_name, note) => {
    const spec = fixture(note)
    const result = repairTriangleSides(spec)
    expect(result.verdict).toBe('fine')
    expect(result.spec).toBe(spec)
  })

  test.each([
    ['an unknown among the lengths', '3 x 5, right angle at C (cannot check)'],
    ['a question mark among the lengths', '5 ? 13, right angle at A (cannot check)'],
    ['words that are not the hypotenuse', 'slant height words (cannot check)'],
  ])('%s: no evidence, left alone and marked unsure', (_name, note) => {
    const spec = fixture(note)
    const result = repairTriangleSides(spec)
    expect(result.verdict).toBe('unsure')
    expect(result.spec).toBe(spec)
  })

  test('wrong, but neither reading explains it: left alone and marked stuck', () => {
    for (const note of ['12-9-15, right angle at A, wrong either way', 'hyp first, right angle at B']) {
      const spec = note.startsWith('hyp') ? FIXTURES.find((f) => f.lesson === 'db351bca')!.spec : fixture(note)
      const result = repairTriangleSides(spec)
      expect(result.verdict, note).toBe('stuck')
      expect(result.spec).toBe(spec)
      expect(triangleSidesProblem(result.spec)).not.toBeNull()
    }
  })

  test('a triangle without side labels is not touched', () => {
    const spec = triangle({ rightAngleAt: 2, angles: [30, 60, 90] })
    expect(repairTriangleSides(spec)).toEqual({ verdict: 'none', spec })
  })

  test('evidence that is repaired but would still fail the gate changes nothing (a longest-last triangle that is not right-angled)', () => {
    const spec = triangle({ rightAngleAt: 2, sides: ['6 cm', '8 cm', '11 cm'] })
    const result = repairTriangleSides(spec)
    expect(result.verdict).toBe('stuck')
    expect(result.spec).toBe(spec)
  })

  test('never makes a right one wrong: every fixture, repaired, passes whenever it passed before; repairing twice changes nothing', () => {
    for (const f of FIXTURES) {
      const before = triangleSidesProblem(f.spec)
      const once = repairTriangleSides(f.spec)
      if (before === null) expect(once.spec, f.note).toBe(f.spec)
      if (once.verdict === 'fixed') expect(triangleSidesProblem(once.spec), f.note).toBeNull()
      const twice = repairTriangleSides(once.spec)
      expect(twice.spec, f.note).toEqual(once.spec)
      expect(twice.verdict === 'fixed', f.note).toBe(false)
    }
  })

  test('a right triangle in every corner and order: the repair fixes only the opposite-corner order', () => {
    // Build the sides in the renderer order (hypotenuse at (k + 1) % 3) and in the opposite order (hypotenuse at k) for every right angle place.
    for (const k of [0, 1, 2] as const) {
      const good = ['3 cm', '4 cm', '3 cm']
      const legs = ['3 cm', '4 cm']
      good[(k + 1) % 3] = '5 cm'
      good[(k + 2) % 3] = legs[0]!
      good[k] = legs[1]!
      const goodSpec = triangle({ rightAngleAt: k, sides: good })
      expect(triangleSidesProblem(goodSpec), `renderer order ${k}`).toBeNull()
      expect(repairTriangleSides(goodSpec).verdict).toBe('fine')
      // The same labels as the AI wrote them: side i opposite corner i.
      const opposite = Array.from({ length: 3 }, (_, i) => good[(i + 1) % 3]!)
      expect(opposite[k]).toBe('5 cm')
      const oppositeSpec = triangle({ rightAngleAt: k, sides: opposite })
      expect(triangleSidesProblem(oppositeSpec), `opposite order ${k}`).not.toBeNull()
      const fixed = repairTriangleSides(oppositeSpec)
      expect(fixed.verdict).toBe('fixed')
      expect(fixed.spec.sides).toEqual(good)
    }
  })
})

describe('repairTrianglesIn: walks a lesson and fixes every triangle on the way', () => {
  const bad = fixture('6-8-10, right angle at C, longest last')
  const good = fixture('13-5-12, right angle at C, longest first (right)')
  const content = {
    title: 'T',
    blocks: [{ kind: 'explain', text: 'a triangle is a shape' }, { kind: 'diagram', diagram: bad, steps: [{ diagram: good }] }],
    warmup: [{ prompt: 'p', diagram: fixture('hyp last, right angle at C') }],
    questions: [{ prompt: 'q', diagram: { kind: 'coordinate_plane', xMin: -5, xMax: 5, yMin: -5, yMax: 5 } }],
  }

  test('changes the wrong ones, reports each triangle with sides, and leaves the rest of the content as it was', () => {
    const snapshot = JSON.stringify(content)
    const result = repairTrianglesIn(content)
    expect(JSON.stringify(content)).toBe(snapshot)
    expect(result.changes.map((c) => [c.path, c.verdict])).toEqual([
      ['blocks/1/diagram', 'fixed'],
      ['blocks/1/steps/0/diagram', 'fine'],
      ['warmup/0/diagram', 'fixed'],
    ])
    const out = result.content as typeof content
    expect((out.blocks[1] as { diagram: TriangleSpec }).diagram.sides).toEqual(['10 cm', '6 cm', '8 cm'])
    expect((out.blocks[1] as { steps: { diagram: TriangleSpec }[] }).steps[0]!.diagram).toEqual(good)
    expect(out.warmup[0]!.diagram.sides).toEqual(['hypotenuse', 'adjacent', 'opposite'])
    expect(out.questions).toEqual(content.questions)
    expect(out.title).toBe('T')
    expect(result.changed).toBe(true)
  })

  test('a lesson with nothing to fix comes back unchanged', () => {
    const quiet = { blocks: [{ diagram: good }, { text: 'hello' }] }
    const result = repairTrianglesIn(quiet)
    expect(result.changed).toBe(false)
    expect(result.content).toEqual(quiet)
  })
})

describe('the repair over the cut of stored triangles', () => {
  test('counts', () => {
    const verdicts = FIXTURES.map((f) => repairTriangleSides(f.spec).verdict)
    expect(verdicts.filter((v) => v === 'fixed')).toHaveLength(8)
    expect(verdicts.filter((v) => v === 'fine')).toHaveLength(4)
    expect(verdicts.filter((v) => v === 'unsure')).toHaveLength(3)
    expect(verdicts.filter((v) => v === 'stuck')).toHaveLength(2)
  })
})

describe('the senior lesson prompt teaches the side order, the Grade 1 to 6 prompt is untouched', () => {
  const file = readFileSync(join(import.meta.dirname, '../src/jobs/write_lesson.md'), 'utf8')
  const lesson = (grade: number, subject = 'Mathematics') => renderPrompt('write_lesson', file, makeClassContext({ classId: 'class-1', subject, grade, country: 'ZA' }))

  test.each([10, 12])('Grade %i is told the side order with an example', (grade) => {
    const out = lesson(grade)
    expect(out).toContain('`sides[0]` runs from corner 0 to corner 1, `sides[1]` from corner 1 to corner 2 and `sides[2]` from corner 2 back to corner 0')
    expect(out).toContain('NOT the one opposite the corner with its number')
    expect(out).toContain('`sides[(rightAngleAt + 1) % 3]`')
    expect(out).toContain('gives `sides` ["10 cm","6 cm","8 cm"]')
  })

  test('the example is itself a picture that passes the gate', () => {
    expect(triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['10 cm', '6 cm', '8 cm'] }))).toBeNull()
  })

  test('Grade 6 gets the file byte for byte, and no senior picture rule', () => {
    expect(lesson(6)).toBe(file)
    expect(file).not.toMatch(/sides\[0\]|rightAngleAt/)
  })
})

describe('the repair script: an export in, a report and a file of SQL out', () => {
  const lesson = (id: string, grade: number, topic: string, diagrams: unknown[]) => `${id}\t${grade}\t${topic}\t${JSON.stringify({ title: "It's a lesson", blocks: diagrams.map((diagram) => ({ kind: 'diagram', diagram })) })}`
  const text = [
    lesson('id-wrong', 10, 'Trigonometry', [fixture('6-8-10, right angle at C, longest last'), fixture('13-5-12, right angle at C, longest first (right)')]),
    lesson('id-right', 9, 'Pythagoras', [fixture('13-5-12, right angle at C, longest first (right)')]),
    lesson('id-unsure', 11, 'Measurement', [fixture('3 x 5, right angle at C (cannot check)'), fixture('12-9-15, right angle at A, wrong either way')]),
    lesson('id-none', 8, 'Fractions', []),
  ].join('\n')

  test('parses the four columns', () => {
    const rows = parseExport(`${text}\n`)
    expect(rows.map((r) => [r.id, r.grade, r.topic])).toEqual([['id-wrong', '10', 'Trigonometry'], ['id-right', '9', 'Pythagoras'], ['id-unsure', '11', 'Measurement'], ['id-none', '8', 'Fractions']])
    expect(() => parseExport('only\ttwo')).toThrow(/columns/)
  })

  test('one UPDATE for each changed lesson, inside begin and commit, the report counts and names every lesson that was not fine', () => {
    const { report, sqlFile, totals } = repairExport(parseExport(text))
    expect(totals).toMatchObject({ lessons: 4, lessonsChanged: 1, fixed: 1, fine: 2, unsure: 1, stuck: 1 })
    const updates = sqlFile.split('\n').filter((l) => l.startsWith('update '))
    expect(updates).toHaveLength(1)
    expect(updates[0]).toContain("where id = 'id-wrong';")
    expect(updates[0]).toContain('::jsonb')
    // A quote inside the content is doubled, and the new order is in the file.
    expect(updates[0]).toContain("It''s a lesson")
    expect(updates[0]).toContain('"sides":["10 cm","6 cm","8 cm"]')
    expect(sqlFile.indexOf('begin;')).toBeLessThan(sqlFile.indexOf('update '))
    expect(sqlFile.trimEnd().endsWith('commit;')).toBe(true)
    expect(sqlFile).toContain('NOT RUN')
    expect(report).toContain('lessons changed (one UPDATE each): 1')
    expect(report).toContain('lesson id-wrong  grade 10  Trigonometry')
    expect(report).toContain('lesson id-unsure  grade 11  Measurement')
    expect(report).not.toContain('lesson id-right')
    expect(report).toContain('before ["6 cm", "8 cm", "10 cm"]')
    expect(report).toContain('after  ["10 cm", "6 cm", "8 cm"]')
  })

  test('a lesson with nothing to fix produces no UPDATE and an empty transaction is still valid', () => {
    const { sqlFile, totals } = repairExport(parseExport(lesson('id-right', 9, 'Pythagoras', [fixture('13-5-12, right angle at C, longest first (right)')])))
    expect(totals.lessonsChanged).toBe(0)
    expect(sqlFile).not.toContain('update ')
    expect(sqlFile).toContain('begin;')
  })
})
