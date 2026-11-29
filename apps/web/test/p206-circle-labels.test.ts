import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CircleFigureSpec } from '@jemma/profiling/schemas'
import { labelBox, layoutCircleFigure, type Px } from '../components/diagrams/circle-figure-math'
import { boxHitsSegment, type Box as Rect } from '../components/diagrams/label-clear'

// P206: a label of a line or a tangent stays clear of every other line. The fault seen live: the "13 cm" of OA sat against the line OM and read as OM = 13.
// react-dom free: pure layout, no browser.

type Entry = { source: string; spec: CircleFigureSpec }
const ENTRIES = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../packages/profiling/test/fixtures/p206-circle-specs.json'), 'utf8')) as Entry[]
/** The room CircleFigure.tsx gives the figure. */
const BOX = { x0: 50, y0: 44, x1: 270, y1: 216 }
const MARGIN = 2

type Seg = { a: Px; b: Px; what: string }

/** The distance from the point to the segment. */
function distance(p: Px, s: Seg): number {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const l2 = dx * dx + dy * dy
  const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2))
  return Math.hypot(p.x - (s.a.x + dx * t), p.y - (s.a.y + dy * t))
}

/** Independent of the code under test: walk along the segment in small steps and see whether a step is inside the box grown by the margin. */
function crosses(box: Rect, s: Seg): boolean {
  const steps = 400
  for (let i = 0; i <= steps; i++) {
    const x = s.a.x + ((s.b.x - s.a.x) * i) / steps
    const y = s.a.y + ((s.b.y - s.a.y) * i) / steps
    if (x > box.l - MARGIN && x < box.r + MARGIN && y > box.t - MARGIN && y < box.b + MARGIN) return true
  }
  return false
}

type Check = { source: string; what: string; crossed: string[]; nearer: string | null }

/** Every line and tangent label of a spec: the segments its box crosses, and the other segment its middle is nearer than its own (if any). */
function inspect(spec: CircleFigureSpec): Check[] {
  const l = layoutCircleFigure(spec, BOX)
  const segs: (Seg & { label: { text: string; at: Px; anchor: 'start' | 'middle' | 'end' } | null })[] = [
    ...l.lines.map((x, i) => ({ a: x.from, b: x.to, what: `line ${spec.lines![i]!.from}${spec.lines![i]!.to}`, label: x.label })),
    ...l.tangents.map((x, i) => ({ a: x.a, b: x.b, what: `tangent ${i}`, label: x.label })),
  ]
  const out: Check[] = []
  segs.forEach((own, i) => {
    if (!own.label) return
    const box = labelBox(own.label.text, own.label.at, own.label.anchor)
    const middle = { x: (box.l + box.r) / 2, y: (box.t + box.b) / 2 }
    const others = segs.filter((_, j) => j !== i)
    const crossed = others.filter((o) => crosses(box, o)).map((o) => o.what)
    const near = others.find((o) => distance(middle, o) < distance(middle, own))
    out.push({ source: '', what: `${own.what} "${own.label.text}"`, crossed, nearer: near ? near.what : null })
  })
  return out
}

describe('the 47 stored circle figures: every line and tangent label is clear of every other line', () => {
  it('lays out all 47, and the fixture holds the figures the live look found', () => {
    expect(ENTRIES).toHaveLength(47)
    expect(ENTRIES.filter((e) => e.spec.lines?.some((x) => x.label) || e.spec.tangents?.some((t) => t.label)).length).toBeGreaterThan(20)
  })

  it('no label box crosses another line or tangent (2 px margin)', () => {
    const failures = ENTRIES.flatMap((e) => inspect(e.spec).filter((c) => c.crossed.length).map((c) => `${e.source}: ${c.what} crosses ${c.crossed.join(', ')}`))
    expect(failures).toEqual([])
  })

  it('every label middle is nearer its own line than any other', () => {
    const failures = ENTRIES.flatMap((e) => inspect(e.spec).filter((c) => c.nearer).map((c) => `${e.source}: ${c.what} is nearer ${c.nearer}`))
    expect(failures).toEqual([])
  })
})

describe('the exact live case: O is the centre, OM is at right angles to AB, AB = 24 cm, OA = 13 cm', () => {
  const live = {
    kind: 'circle_figure',
    centre: 'O',
    points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }],
    lines: [{ from: 'A', to: 'B', label: '24 cm' }, { from: 'O', to: 'M' }, { from: 'O', to: 'A', label: '13 cm' }],
    angles: [{ at: 'M', from: 'O', to: 'B', right: true }],
  } as unknown as CircleFigureSpec

  it('"13 cm" is not against OM: it is nearer OA than OM, and its box crosses neither OM nor AB', () => {
    const l = layoutCircleFigure(live, BOX)
    const [ab, om, oa] = l.lines
    expect(oa!.label!.text).toBe('13 cm')
    const box = labelBox('13 cm', oa!.label!.at, oa!.label!.anchor)
    const middle = { x: (box.l + box.r) / 2, y: (box.t + box.b) / 2 }
    const seg = (x: { from: Px; to: Px }, what: string): Seg => ({ a: x.from, b: x.to, what })
    expect(crosses(box, seg(om!, 'OM'))).toBe(false)
    expect(crosses(box, seg(ab!, 'AB'))).toBe(false)
    expect(distance(middle, seg(oa!, 'OA'))).toBeLessThan(distance(middle, seg(om!, 'OM')))
    expect(distance(middle, seg(oa!, 'OA'))).toBeLessThan(distance(middle, seg(ab!, 'AB')))
  })

  it('"24 cm" stays above AB, away from the centre, and every label of the figure is clear and nearer its own line', () => {
    const l = layoutCircleFigure(live, BOX)
    const [ab] = l.lines
    expect(inspect(live).every((c) => c.crossed.length === 0 && c.nearer === null)).toBe(true)
    expect(ab!.label!.at.y).toBeLessThan(ab!.from.y)
  })
})

describe('boxHitsSegment: a pure test of a box against a segment', () => {
  const box: Rect = { l: 10, r: 30, t: 10, b: 20 }
  it('a segment through the box, ending inside it, or along its edge hits it', () => {
    expect(boxHitsSegment(box, { x: 0, y: 15 }, { x: 40, y: 15 }, 0)).toBe(true)
    expect(boxHitsSegment(box, { x: 20, y: 15 }, { x: 20, y: 100 }, 0)).toBe(true)
    expect(boxHitsSegment(box, { x: 0, y: 0 }, { x: 40, y: 30 }, 0)).toBe(true)
    expect(boxHitsSegment(box, { x: 15, y: 12 }, { x: 25, y: 18 }, 0)).toBe(true)
  })
  it('a segment that passes beside it or stops short does not', () => {
    expect(boxHitsSegment(box, { x: 0, y: 0 }, { x: 40, y: 5 }, 0)).toBe(false)
    expect(boxHitsSegment(box, { x: 0, y: 15 }, { x: 8, y: 15 }, 0)).toBe(false)
    expect(boxHitsSegment(box, { x: 0, y: 60 }, { x: 60, y: 0 }, 0)).toBe(false)
    expect(boxHitsSegment(box, { x: 0, y: 40 }, { x: 40, y: 0 }, 0)).toBe(true)
  })
  it('the margin grows the box', () => {
    expect(boxHitsSegment(box, { x: 0, y: 8 }, { x: 40, y: 8 }, 0)).toBe(false)
    expect(boxHitsSegment(box, { x: 0, y: 8 }, { x: 40, y: 8 }, 2.5)).toBe(true)
    expect(boxHitsSegment(box, { x: 0, y: 7 }, { x: 40, y: 7 }, 2)).toBe(false)
  })
})
