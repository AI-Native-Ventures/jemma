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

describe('a set with a label that is not a length is never refused on its lengths', () => {
  test.each([
    ['2√3 cm', 'x', '4 cm'],
    ['x√3', '2', '4'],
    ['1', '√x', '2'],
    ['√3/2', '1', '2'],
    ['AB = √5', '2', '1'],
  ])('%s, %s, %s', (a, b, c) => {
    for (const rightAngleAt of [0, 1, 2]) expect(triangleSidesProblem(triangle({ rightAngleAt, sides: [a, b, c] }))).toBeNull()
  })
})
