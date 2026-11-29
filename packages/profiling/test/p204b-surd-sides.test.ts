import { describe, expect, test } from 'vitest'
import { pictureProblem } from '../src/logic/picture'
import { parseLength, repairTriangleSides, triangleSidesProblem } from '../src/logic/triangle-sides'
import type { SeniorDiagramSpec, TriangleSpec } from '../src/schemas/diagram'

// P204b: the side check also reads square-root labels (a surd such as √97, 2√3 cm, sqrt(2), 2sqrt(13)).

const triangle = (over: Record<string, unknown> = {}) => ({ kind: 'triangle', vertices: ['A', 'B', 'C'], ...over }) as TriangleSpec

describe('parseLength reads a surd as a length', () => {
  test.each([
    ['√97', Math.sqrt(97), ''],
    ['2√3 cm', 2 * Math.sqrt(3), 'cm'],
    ['sqrt(2)', Math.sqrt(2), ''],
    ['2sqrt(13)', 2 * Math.sqrt(13), ''],
    ['√(65)', Math.sqrt(65), ''],
    ['3 √2 m', 3 * Math.sqrt(2), 'm'],
    ['SQRT(5)', Math.sqrt(5), ''],
    ['1,5√2', 1.5 * Math.sqrt(2), ''],
    ['2.5 sqrt 8 units', 2.5 * Math.sqrt(8), 'units'],
    ['√2 cm', Math.sqrt(2), 'cm'],
    ['√(2) cm', Math.sqrt(2), 'cm'],
  ])('%s is a length', (text, value, unit) => {
    const got = parseLength(text)
    expect(got).not.toBeNull()
    expect(got!.value).toBeCloseTo(value, 9)
    expect(got!.unit).toBe(unit)
  })

  test('the values from the brief', () => {
    expect(parseLength('√97')!.value).toBeCloseTo(9.8489, 4)
    expect(parseLength('2√3 cm')!.value).toBeCloseTo(3.4641, 4)
    expect(parseLength('sqrt(2)')!.value).toBeCloseTo(1.4142, 4)
    expect(parseLength('2sqrt(13)')!.value).toBeCloseTo(7.2111, 4)
    expect(parseLength('√(65)')!.value).toBeCloseTo(8.0623, 4)
    expect(parseLength('3 √2 m')!.value).toBeCloseTo(4.2426, 4)
  })

  test.each(['x√3', '√x', '√', '1/√2', '√3/2', 'AB = √5', 'sqrt', 'sqrt()', '√(3', '√3)', '2x√3', '√3 x', '√-3', '2 √ 3 cm2'])('%s is not a length', (text) =>
    expect(parseLength(text)).toBeNull(),
  )
})

describe('the gate and the repair with surd labels', () => {
  type Case = { name: string; vertices: string[]; rightAngleAt: number; angles?: number[]; wrong: string[]; right: string[] }
  const CASES: Case[] = [
    { name: '1, √3, 2', vertices: ['P', 'Q', 'R'], rightAngleAt: 2, angles: [30, 60, 90], wrong: ['1', '√3', '2'], right: ['2', '1', '√3'] },
    { name: '4, √97, 9', vertices: ['P', 'Q', 'R'], rightAngleAt: 1, wrong: ['4', '√97', '9'], right: ['9', '4', '√97'] },
    { name: '4, √65, 7', vertices: ['A', 'B', 'C'], rightAngleAt: 1, wrong: ['4', '√65', '7'], right: ['7', '4', '√65'] },
    { name: '4, 6, 2sqrt(13)', vertices: ['A', 'B', 'C'], rightAngleAt: 2, wrong: ['4', '6', '2sqrt(13)'], right: ['2sqrt(13)', '4', '6'] },
    { name: '1, 1, sqrt(2)', vertices: ['A', 'B', 'C'], rightAngleAt: 2, angles: [45, 45, 90], wrong: ['1', '1', 'sqrt(2)'], right: ['sqrt(2)', '1', '1'] },
  ]
  const spec = (c: Case, sides: string[]) => triangle({ vertices: c.vertices, rightAngleAt: c.rightAngleAt, ...(c.angles ? { angles: c.angles } : {}), sides })

  test.each(CASES)('$name: the wrong order is refused', (c) => {
    expect(triangleSidesProblem(spec(c, c.wrong))).not.toBeNull()
    expect(pictureProblem(spec(c, c.wrong) as SeniorDiagramSpec)).not.toBeNull()
  })

  test.each(CASES)('$name: the right order is accepted', (c) => {
    expect(triangleSidesProblem(spec(c, c.right))).toBeNull()
    expect(pictureProblem(spec(c, c.right) as SeniorDiagramSpec)).toBeNull()
  })

  test.each(CASES)('$name: the repair turns the wrong order into the right one', (c) => {
    const before = spec(c, c.wrong)
    const result = repairTriangleSides(before)
    expect(result.verdict).toBe('fixed')
    expect(result.spec.sides).toEqual(c.right)
    expect(before.sides).toEqual(c.wrong)
  })

  test.each(CASES)('$name: the right order is left alone and marked fine', (c) => {
    const good = spec(c, c.right)
    const result = repairTriangleSides(good)
    expect(result.verdict).toBe('fine')
    expect(result.spec).toBe(good)
  })

  test('a surd set that is not a right triangle is refused', () => {
    expect(triangleSidesProblem(triangle({ rightAngleAt: 1, sides: ['3', '4', '√26'] }))).toMatch(/right triangle/)
  })

  test('units that differ are not compared', () => {
    expect(triangleSidesProblem(triangle({ rightAngleAt: 1, sides: ['4 cm', '√97 m', '9 cm'] }))).toBeNull()
  })
})

// With no right angle, or with the unknown at the hypotenuse place, a set with a label that is not a length is not refused on its lengths (rule b2 below
// is the one rule that reads two lengths and an unknown).
describe('a set with a label that is not a length is not refused on its lengths', () => {
  test.each([
    ['2√3 cm', 'x', '4 cm'],
    ['x√3', '2', '4'],
    ['1', '√x', '2'],
    ['√3/2', '1', '2'],
    ['AB = √5', '2', '1'],
  ])('%s, %s, %s', (a, b, c) => {
    expect(triangleSidesProblem(triangle({ sides: [a, b, c] }))).toBeNull()
  })

  test('the unknown at the hypotenuse place is not refused', () => {
    expect(triangleSidesProblem(triangle({ rightAngleAt: 0, sides: ['2√3 cm', 'x', '4 cm'] }))).toBeNull()
    expect(triangleSidesProblem(triangle({ rightAngleAt: 2, sides: ['x√3', '2', '4'] }))).toBeNull()
  })
})

// Rule b2: two lengths and one label that is not a length, with a right angle. The length at the hypotenuse place must be the bigger one. When the other
// label is at the hypotenuse place nothing can be checked.
describe('rule b2: two lengths and one unknown', () => {
  const t = (vertices: string[], rightAngleAt: number, sides: string[]) => triangle({ vertices, rightAngleAt, sides })
  const ABC = ['A', 'B', 'C']

  test.each([
    ['6, 8, h at k=2', t(ABC, 2, ['6', '8', 'h']), t(ABC, 2, ['h', '6', '8'])],
    ['3, x, 5 at k=2', t(ABC, 2, ['3', 'x', '5']), t(ABC, 2, ['5', '3', 'x'])],
    ['x, 13, 5 at k=1', t(['P', 'Q', 'R'], 1, ['x', '13', '5']), t(['P', 'Q', 'R'], 1, ['5', 'x', '13'])],
    ['5 m, d, 4,5 m at k=1', t(['T', 'G', 'W'], 1, ['5 m', 'd', '4,5 m']), t(['T', 'G', 'W'], 1, ['4,5 m', 'd', '5 m'])],
  ])('%s is refused, and the fixed form is accepted', (_name, wrong, right) => {
    expect(triangleSidesProblem(wrong)).toMatch(/longest side of a right triangle is the hypotenuse/)
    expect(triangleSidesProblem(wrong)).toContain('sides[')
    expect(pictureProblem(wrong as SeniorDiagramSpec)).not.toBeNull()
    expect(triangleSidesProblem(right)).toBeNull()
    expect(pictureProblem(right as SeniorDiagramSpec)).toBeNull()
  })

  test('7 cm, 6 cm, ? is not refused: both could be legs', () => {
    expect(triangleSidesProblem(t(ABC, 2, ['7 cm', '6 cm', '?']))).toBeNull()
  })

  test('units that differ are not compared', () => {
    expect(triangleSidesProblem(t(ABC, 2, ['3 cm', 'x', '5 m']))).toBeNull()
  })

  test('without a right angle there is nothing to check', () => {
    expect(triangleSidesProblem(triangle({ sides: ['6', '8', 'h'] }))).toBeNull()
  })

  test('the unknown at the hypotenuse place is never refused', () => {
    for (const k of [0, 1, 2]) {
      const sides = ['6', '8', '10']
      sides[(k + 1) % 3] = 'x'
      sides[(k + 2) % 3] = '9'
      expect(triangleSidesProblem(t(ABC, k, sides))).toBeNull()
    }
  })

  test('a surd counts as a length', () => {
    expect(triangleSidesProblem(t(ABC, 2, ['2', '√13', 'x']))).not.toBeNull()
    expect(triangleSidesProblem(t(ABC, 2, ['√13', '2', 'x']))).toBeNull()
  })
})

// Rule d: a label that starts with two corner letters names a side, and must be on it. Side i runs from corner i to corner i + 1, in either order.
describe('rule d: a label that names a side by its corners is on that side', () => {
  const t = (vertices: string[], rightAngleAt: number | undefined, sides: string[]) => triangle({ vertices, ...(rightAngleAt === undefined ? {} : { rightAngleAt }), sides })
  const ABC = ['A', 'B', 'C']

  test.each([
    ['OA = ?, OM = 3, MA = 4', t(['O', 'M', 'A'], 1, ['OA = ?', 'OM = 3', 'MA = 4']), t(['O', 'M', 'A'], 1, ['OM = 3', 'MA = 4', 'OA = ?'])],
    ['BC, AC, AB', t(ABC, 1, ['BC', 'AC', 'AB']), t(ABC, 1, ['AB', 'BC', 'AC'])],
    ['AB = 6 cm, AC = 5 cm, BC = 5 cm (no right angle)', t(ABC, undefined, ['AB = 6 cm', 'AC = 5 cm', 'BC = 5 cm']), t(ABC, undefined, ['AB = 6 cm', 'BC = 5 cm', 'AC = 5 cm'])],
  ])('%s is refused, and the fixed form is accepted', (_name, wrong, right) => {
    const problem = triangleSidesProblem(wrong)
    expect(problem).not.toBeNull()
    expect(problem).toContain('sides[0]')
    expect(problem).toContain('sides[2]')
    expect(pictureProblem(wrong as SeniorDiagramSpec)).not.toBeNull()
    expect(triangleSidesProblem(right)).toBeNull()
    expect(pictureProblem(right as SeniorDiagramSpec)).toBeNull()
  })

  test('the message names the label, its place and the corners, with the real corner names', () => {
    const problem = triangleSidesProblem(t(ABC, undefined, ['AB = 6 cm', 'AC = 5 cm', 'BC = 5 cm']))!
    expect(problem).toContain("'AC = 5 cm'")
    expect(problem).toContain('sides[1]')
    expect(problem).toContain('from B to C')
    expect(problem).toContain('sides[0] = AB, sides[1] = BC, sides[2] = CA')
    const other = triangleSidesProblem(t(['O', 'M', 'A'], undefined, ['OA = ?', 'OM = 3', 'MA = 4']))!
    expect(other).toContain('sides[0] = OM, sides[1] = MA, sides[2] = AO')
  })

  test('x, 10, AB is refused: AB is on sides[2], which runs from C to A', () => {
    const problem = triangleSidesProblem(t(ABC, 1, ['x', '10', 'AB']))
    expect(problem).toContain("'AB'")
    expect(problem).toContain('from C to A')
  })

  test('either order of the two letters is the same side', () => {
    expect(triangleSidesProblem(t(ABC, undefined, ['BA = 6', 'CB = 5', 'AC = 5']))).toBeNull()
  })

  test.each([
    ['single letters', ['x', 'h', 'r']],
    ['words', ['Hypotenuse', 'Base', 'Height']],
    ['letters that are not corners', ['XY = 3', 'PQ = 4', 'ZW = 5']],
    ['one corner letter only', ['AX = 3', 'B', 'C']],
    ['three letters in a row', ['ABC', 'BCA', 'CAB']],
    ['lower case', ['bc', 'ca', 'ab']],
  ])('%s are not corner-named', (_name, sides) => {
    expect(triangleSidesProblem(t(ABC, undefined, sides))).toBeNull()
  })
})
