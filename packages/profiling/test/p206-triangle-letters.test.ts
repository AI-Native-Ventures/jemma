import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { pictureProblem } from '../src/logic/picture'
import { triangleLetterProblem } from '../src/logic/triangle-sides'
import type { Question } from '../src/schemas/lesson'
import { answerProblem, questionPictureOf, seniorLessonPictureProblem } from '../src/tools/save/save-lesson'

// P206: a side letter of a triangle picture on the wrong side. sides[i] runs from corner i to corner i + 1, so the side opposite corner c is sides[(c + 1) % 3].
// The library holds 35 triangles written the other way round. The rule is a save rule only: a stored picture keeps drawing.

type Spec = { kind: 'triangle'; vertices: string[]; sides?: string[]; angles?: number[]; angleLabels?: string[]; rightAngleAt?: number }
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/p206-triangle-letters.json', import.meta.url), 'utf8')) as { refused: Spec[]; accepted: Spec[] }
const triangle = (over: Record<string, unknown> = {}) => ({ kind: 'triangle', vertices: ['A', 'B', 'C'], ...over })

describe('the rule: a side letter that names one of its own corners is refused', () => {
  test('the fixture holds 35 refused and 3 accepted triangles', () => {
    expect(FIXTURE.refused).toHaveLength(35)
    expect(FIXTURE.accepted).toHaveLength(3)
  })

  test('all 35 stored triangles with a letter on the wrong side are refused', () => {
    for (const spec of FIXTURE.refused) expect(triangleLetterProblem(spec), JSON.stringify(spec.sides)).toEqual(expect.stringMatching(/is opposite corner/))
  })

  test('the 3 stored triangles with the letters right are not refused', () => {
    for (const spec of FIXTURE.accepted) expect(triangleLetterProblem(spec), JSON.stringify(spec.sides)).toBeNull()
  })

  test('the message teaches the order and names the right place for each corner', () => {
    // a is opposite A, so it goes in sides[1] (B to C); b opposite B: sides[2] (C to A); c opposite C: sides[0] (A to B)
    const a = triangleLetterProblem(triangle({ sides: ['a', '', ''] }))!
    expect(a).toContain('side a is opposite corner A, so it goes in sides[1] (from B to C)')
    expect(a).toContain('sides[0] runs from corner 0 to corner 1, sides[1] from corner 1 to corner 2, sides[2] from corner 2 to corner 0')
    expect(triangleLetterProblem(triangle({ sides: ['', 'b', ''] }))).toContain('side b is opposite corner B, so it goes in sides[2] (from C to A)')
    expect(triangleLetterProblem(triangle({ sides: ['', '', 'c'] }))).toContain('side c is opposite corner C, so it goes in sides[0] (from A to B)')
    expect(triangleLetterProblem(triangle({ sides: ['b = 9 cm', '', ''] }))).toContain('side b is opposite corner B, so it goes in sides[2] (from C to A)')
  })

  test('other corner names: P, Q and R', () => {
    const pqr = { vertices: ['P', 'Q', 'R'] }
    expect(triangleLetterProblem(triangle({ ...pqr, sides: ['p', 'q', 'r'] }))).toContain('side p is opposite corner P, so it goes in sides[1] (from Q to R)')
    expect(triangleLetterProblem(triangle({ ...pqr, sides: ['r', 'p', 'q'] }))).toBeNull()
    expect(triangleLetterProblem(triangle({ vertices: ['X', 'Y', 'Z'], sides: ['x', '', ''] }))).toContain('goes in sides[1] (from Y to Z)')
  })

  test.each([
    ['letters in the right places', ['c', 'a', 'b']],
    ['right places, with values', ['c = 5 cm', 'a = ?', 'b = 7 cm']],
    ['numbers only', ['5 cm', '7 cm', '9 cm']],
    ['an unknown', ['x', '?', '']],
    ['an unknown and a height', ['5', 'h', '?']],
    ['a letter that names no corner', ['d', 'e = 4', 'f']],
    ['empty labels', ['', '', '']],
    ['a word', ['hypotenuse', 'base', 'side']],
    ['a capital letter', ['AB', 'BC', 'CA']],
    ['two letters', ['ab', 'bc', 'ca']],
  ] as [string, string[]][])('%s is not touched', (_name, sides) => expect(triangleLetterProblem(triangle({ sides }))).toBeNull())

  test('a triangle that has no side labels, or whose corners are not single capitals, is not touched', () => {
    expect(triangleLetterProblem(triangle())).toBeNull()
    expect(triangleLetterProblem(triangle({ vertices: ['A', 'B', ''], sides: ['a', 'b', 'c'] }))).toBeNull()
    expect(triangleLetterProblem(triangle({ vertices: ['A', 'B', 'AB'], sides: ['a', 'b', 'c'] }))).toBeNull()
    expect(triangleLetterProblem(triangle({ vertices: ['a', 'b', 'c'], sides: ['a', 'b', 'c'] }))).toBeNull()
    expect(triangleLetterProblem(triangle({ vertices: ['A', 'B'], sides: ['a', 'b', 'c'] }))).toBeNull()
    expect(triangleLetterProblem(triangle({ sides: ['a', 'b'] }))).toBeNull()
  })

  test('anything that is not a triangle, or not an object, is not touched', () => {
    for (const spec of [undefined, null, 'triangle', 7, [], { kind: 'shape_2d', shape: 'circle', labels: ['a'] }, { kind: 'circle_figure' }]) expect(triangleLetterProblem(spec)).toBeNull()
  })

  test('the first wrong side is the one named', () => {
    expect(triangleLetterProblem(triangle({ sides: ['a', 'b', 'c'] }))).toContain('side a is opposite corner A')
    expect(triangleLetterProblem(triangle({ sides: ['c', 'b', 'a'] }))).toContain('side b is opposite corner B')
  })
})

describe('where it is called: the save path only', () => {
  const question = (over: Partial<Question> = {}): Question => ({
    prompt: 'Find the side marked a.',
    render: 'text',
    answer: '55',
    answerKind: 'number',
    steps: ['Use the sine rule.', 'a = 55'],
    difficulty: 2,
    why: 'The sine rule links each side to the angle opposite it.',
    rightWay: 'a = 55',
    ...over,
  })
  const wrong = triangle({ sides: ['a', 'b = 9 cm', 'c = 13 cm'], angleLabels: ['35°', 'B', 'C'] }) as unknown
  const right = triangle({ sides: ['c = 13 cm', 'a', 'b = 9 cm'], angleLabels: ['35°', 'B', 'C'] }) as unknown

  test('a senior question with a letter on the wrong side is a bad question at save; with the letters right it is fine', () => {
    expect(questionPictureOf(question({ diagram: wrong as never }))).toMatch(/side a is opposite corner A, so it goes in sides\[1\]/)
    expect(answerProblem(question({ diagram: wrong as never }))).toMatch(/^picture: side a is opposite corner A/)
    expect(questionPictureOf(question({ diagram: right as never }))).toBeNull()
    expect(answerProblem(question({ diagram: right as never }))).toBeNull()
  })

  test('every refused fixture is refused for a senior question', () => {
    for (const spec of FIXTURE.refused) {
      const problem = questionPictureOf(question({ diagram: spec as never }))
      // The picture gate may refuse a few of them first, for its own reason; the letter rule must never let one through.
      expect(problem, JSON.stringify(spec.sides)).not.toBeNull()
    }
    const byLetter = FIXTURE.refused.filter((spec) => pictureProblem(spec as never) === null)
    expect(byLetter.length).toBeGreaterThan(0)
    for (const spec of byLetter) expect(questionPictureOf(question({ diagram: spec as never }))).toMatch(/is opposite corner/)
  })

  test('the accepted fixtures and a triangle with numbers only pass the save gate', () => {
    for (const spec of FIXTURE.accepted) expect(questionPictureOf(question({ diagram: spec as never })) ?? '').not.toMatch(/is opposite corner/)
    expect(questionPictureOf(question({ diagram: triangle({ sides: ['5 cm', '7 cm', '9 cm'] }) as never })) ?? '').not.toMatch(/is opposite corner/)
  })

  test('pictureProblem does not use it: a stored picture keeps drawing', () => {
    for (const spec of FIXTURE.refused) expect(pictureProblem(spec as never) ?? '').not.toMatch(/is opposite corner/)
  })

  test('a senior lesson holding such a triangle in a step or in the contrast is refused; a Grade 1 to 6 lesson never is', () => {
    const step = (diagram: unknown) => ({ caption: 'c', diagram })
    const seniorQs = [question()]
    const primaryQs = [question({ steps: undefined, answerKind: 'whole' })]
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(wrong)] }, questions: seniorQs, warmup: [] })).toMatch(/^diagram step 1: side a is opposite corner A/)
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(right), step(wrong)] }, questions: seniorQs, warmup: [] })).toMatch(/^diagram step 2: side a/)
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(right)], contrast: { diagram: wrong } }, questions: seniorQs, warmup: [] })).toMatch(/^diagram contrast: side a/)
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(right)], contrast: { diagram: right } }, questions: seniorQs, warmup: [] })).toBeNull()
    expect(seniorLessonPictureProblem({ diagram: { steps: [step(wrong)] }, questions: primaryQs, warmup: [] })).toBeNull()
  })
})
