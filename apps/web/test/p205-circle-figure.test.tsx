import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CircleFigureSpec, SeniorDiagramSpec } from '@jemma/profiling/schemas'
import { DiagramView } from '../components/diagrams'
import { describeCircleFigure } from '../components/diagrams/CircleFigure'
import { layoutCircleFigure } from '../components/diagrams/circle-figure-math'

// P205: a circle that draws chords, tangents and angles. react-dom only: no server, no browser.

type Entry = { lesson: string; path: string; use: string; labels: string[]; after: CircleFigureSpec | null }
const ENTRIES = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../packages/profiling/test/fixtures/p205-circle-figures.json'), 'utf8')) as Entry[]
const REDRAWS = ENTRIES.filter((e) => e.after)
const BOX = { x0: 50, y0: 44, x1: 270, y1: 216 }

const fig = (over: Record<string, unknown> = {}) => ({ kind: 'circle_figure', centre: 'O', points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }], ...over }) as unknown as CircleFigureSpec
const CHORD = fig({
  points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }, { name: 'M', mid: ['A', 'B'] }],
  lines: [{ from: 'A', to: 'B', label: '8' }, { from: 'O', to: 'M', label: 'd', ticks: 2 }],
  angles: [{ at: 'M', from: 'O', to: 'B', right: true }],
})
const TANGENT = fig({
  points: [{ name: 'T', at: 0 }, { name: 'S', out: { at: 48.19, far: 1.5 } }],
  lines: [{ from: 'O', to: 'T', label: 'radius' }],
  tangents: [{ at: 'T', label: 'tangent' }],
  angles: [{ at: 'T', from: 'O', to: 'S', right: true }],
})
const ALTERNATE = fig({
  centre: undefined,
  points: [{ name: 'B', at: 270 }, { name: 'A', at: 340 }, { name: 'C', at: 120 }],
  lines: [{ from: 'A', to: 'B' }, { from: 'C', to: 'A' }, { from: 'C', to: 'B' }],
  tangents: [{ at: 'B', ends: ['T', 'S'] }],
  angles: [{ at: 'B', from: 'T', to: 'A', label: '35°' }, { at: 'C', from: 'A', to: 'B', label: 'x' }],
})

const draw = (spec: unknown, variant: 'question' | 'card' = 'card') => {
  document.body.innerHTML = ''
  render(<DiagramView spec={spec} variant={variant} />)
  return document.querySelector('svg[role="img"]')
}

const angleBetween = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const ax = a.x - o.x
  const ay = a.y - o.y
  const bx = b.x - o.x
  const by = b.y - o.y
  return (Math.acos((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))) * 180) / Math.PI
}

describe('the layout: the figure is scaled to fit its box, turned over for the screen', () => {
  it('the circle fits the box, with the circle alone', () => {
    const l = layoutCircleFigure(fig(), BOX)
    expect(l.r).toBeCloseTo((BOX.y1 - BOX.y0) / 2, 5)
    expect(l.centre.x).toBeCloseTo((BOX.x0 + BOX.x1) / 2, 5)
    expect(l.centre.y).toBeCloseTo((BOX.y0 + BOX.y1) / 2, 5)
  })

  it('a point outside and a tangent make the circle smaller so that they fit', () => {
    const plain = layoutCircleFigure(fig(), BOX)
    const l = layoutCircleFigure(TANGENT, BOX)
    expect(l.r).toBeLessThan(plain.r)
    const s = l.names.find((n) => n.name === 'S')!
    expect(s.dot!.x).toBeGreaterThanOrEqual(BOX.x0 - 0.5)
    expect(s.dot!.x).toBeLessThanOrEqual(BOX.x1 + 0.5)
    expect(s.dot!.y).toBeGreaterThanOrEqual(BOX.y0 - 0.5)
    for (const t of l.tangents) for (const p of [t.a, t.b]) expect(p.x).toBeLessThanOrEqual(BOX.x1 + 0.5)
  })

  it('a point on the circle is on it, 90 is the top (y goes down on the screen)', () => {
    const l = layoutCircleFigure(fig({ points: [{ name: 'A', at: 90 }, { name: 'B', at: 0 }] }), BOX)
    const a = l.names.find((n) => n.name === 'A')!
    const b = l.names.find((n) => n.name === 'B')!
    expect(Math.hypot(a.dot!.x - l.centre.x, a.dot!.y - l.centre.y)).toBeCloseTo(l.r, 5)
    expect(a.dot!.y).toBeLessThan(l.centre.y)
    expect(b.dot!.x).toBeGreaterThan(l.centre.x)
  })

  it('the midpoint is halfway along the chord, and OM is at right angles to AB on the screen', () => {
    const l = layoutCircleFigure(CHORD, BOX)
    const [ab, om] = l.lines
    const m = l.names.find((n) => n.name === 'M')!.dot!
    expect(m.x).toBeCloseTo((ab!.from.x + ab!.to.x) / 2, 5)
    expect(m.y).toBeCloseTo((ab!.from.y + ab!.to.y) / 2, 5)
    expect(angleBetween(m, om!.from, ab!.to)).toBeCloseTo(90, 4)
    expect(l.angles[0]!.size).toBeCloseTo(90, 4)
  })

  it('the tangent is at right angles to the radius, and reaches an outside point', () => {
    const l = layoutCircleFigure(TANGENT, BOX)
    const t = l.tangents[0]!
    const touch = l.names.find((n) => n.name === 'T')!.dot!
    expect(angleBetween(touch, l.centre, t.a)).toBeCloseTo(90, 3)
    const s = l.names.find((n) => n.name === 'S')!.dot!
    expect(Math.hypot(t.a.x - s.x, t.a.y - s.y) < 0.01 || Math.hypot(t.b.x - s.x, t.b.y - s.y) < 0.01).toBe(true)
  })

  it('a tangent with ends: the two ends are named and are 0.9 radii each way', () => {
    const l = layoutCircleFigure(ALTERNATE, BOX)
    const t = l.names.find((n) => n.name === 'T')!
    const s = l.names.find((n) => n.name === 'S')!
    expect(t.dot).toBeNull()
    expect(s.dot).toBeNull()
    const b = l.names.find((n) => n.name === 'B')!.dot!
    expect(Math.hypot(l.tangents[0]!.a.x - b.x, l.tangents[0]!.a.y - b.y)).toBeCloseTo(0.9 * l.r, 4)
  })

  it('a name is outside the circle, along the radius; the name of the centre is below its dot', () => {
    const l = layoutCircleFigure(fig({ points: [{ name: 'A', at: 150 }, { name: 'B', at: 30 }] }), BOX)
    for (const n of l.names.filter((x) => x.kind === 'circle')) expect(Math.hypot(n.at.x - l.centre.x, n.at.y - l.centre.y)).toBeGreaterThan(l.r + 12)
    const o = l.names.find((n) => n.name === 'O')!
    expect(o.at.x).toBeCloseTo(l.centre.x, 5)
    expect(o.at.y).toBeGreaterThan(l.centre.y)
  })

  it('the name of the centre moves aside when a line leaves it downwards', () => {
    const down = fig({ points: [{ name: 'A', at: 210 }, { name: 'B', at: 330 }, { name: 'M', mid: ['A', 'B'] }], lines: [{ from: 'O', to: 'M' }] })
    const l = layoutCircleFigure(down, BOX)
    const o = l.names.find((n) => n.name === 'O')!
    expect(Math.abs(o.at.x - l.centre.x)).toBeGreaterThan(8)
  })

  it('a line label sits beside the middle of its line, on the side away from the centre', () => {
    const l = layoutCircleFigure(CHORD, BOX)
    const ab = l.lines[0]!
    expect(ab.label!.text).toBe('8')
    // AB is above the centre: its label is above it.
    expect(ab.label!.at.y).toBeLessThan((ab.from.y + ab.to.y) / 2)
    // OM runs up from the centre: its label is beside it, not on it.
    const om = l.lines[1]!
    expect(Math.abs(om.label!.at.x - om.from.x)).toBeGreaterThan(8)
  })

  it('the label of a diameter is not at the centre, where its dot and name are', () => {
    const l = layoutCircleFigure(fig({ points: [{ name: 'A', at: 200 }, { name: 'B', at: 20 }], lines: [{ from: 'A', to: 'B', label: 'diameter' }] }), BOX)
    const label = l.lines[0]!.label!
    expect(Math.hypot(label.at.x - l.centre.x, label.at.y - l.centre.y)).toBeGreaterThan(30)
  })

  it('ticks: the number asked for, across their line', () => {
    const l = layoutCircleFigure(CHORD, BOX)
    expect(l.lines[0]!.ticks).toHaveLength(0)
    expect(l.lines[1]!.ticks).toHaveLength(2)
  })

  it('an angle: an arc of radius 16 with its label on the bisector; a right angle draws the square instead', () => {
    const l = layoutCircleFigure(ALTERNATE, BOX)
    const a = l.angles[0]!
    expect(a.arc).toMatch(/A16 16/)
    expect(a.right).toBeNull()
    expect(a.size).toBeCloseTo(35, 0)
    expect(a.label!.text).toBe('35°')
    const right = layoutCircleFigure(CHORD, BOX).angles[0]!
    expect(right.right).toMatch(/^M[\d. -]+ L[\d. -]+ L[\d. -]+$/)
    expect(right.arc).toBeNull()
  })
})

describe('the picture', () => {
  it('every redrawn stored picture draws: names, labels, no "Picture missing"', () => {
    for (const e of REDRAWS) {
      const svg = draw(e.after)!
      expect(svg, e.use).not.toBeNull()
      expect(svg.getAttribute('aria-label'), e.use).not.toBe('Picture missing')
      for (const p of e.after!.points) expect(svg.querySelector(`[data-name="${p.name}"]`)?.textContent, `${e.use}: ${p.name}`).toBe(p.name)
      if (e.after!.centre) expect(svg.querySelector(`[data-name="${e.after!.centre}"]`)?.textContent).toBe(e.after!.centre)
      for (const a of e.after!.angles ?? []) if (a.label) expect(svg.textContent, e.use).toContain(a.label)
      for (const l of e.after!.lines ?? []) if (l.label) expect(svg.textContent, e.use).toContain(l.label)
      expect(svg.querySelectorAll('[data-line]')).toHaveLength((e.after!.lines ?? []).length)
      expect(svg.querySelectorAll('[data-tangent]')).toHaveLength((e.after!.tangents ?? []).length)
    }
  })

  it('names and labels of a chord figure', () => {
    const svg = draw(CHORD)!
    expect([...svg.querySelectorAll('[data-name]')].map((t) => t.textContent).sort()).toEqual(['A', 'B', 'M', 'O'])
    expect(svg.querySelector('[data-line-label="0"]')!.textContent).toBe('8')
    expect(svg.querySelector('[data-line-label="1"]')!.textContent).toBe('d')
    expect(svg.querySelectorAll('[data-tick="1"]')).toHaveLength(2)
  })

  it('a right angle draws the small square, and an angle with no right draws an arc in red', () => {
    const chord = draw(CHORD)!
    expect(chord.querySelector('[data-mark="right"]')).not.toBeNull()
    expect(chord.querySelector('[data-mark="arc"]')).toBeNull()
    const alt = draw(ALTERNATE)!
    expect(alt.querySelectorAll('[data-mark="arc"]')).toHaveLength(2)
    expect(alt.querySelector('[data-mark="right"]')).toBeNull()
    expect(alt.querySelector('[data-angle="0"]')!.textContent).toBe('35°')
    expect(alt.querySelector('[data-angle="1"]')!.textContent).toBe('x')
  })

  it('a tangent and the centre dot: only a named centre is drawn', () => {
    const svg = draw(TANGENT)!
    expect(svg.querySelectorAll('[data-tangent]')).toHaveLength(1)
    expect(svg.querySelector('[data-dot="O"]')).not.toBeNull()
    expect(svg.querySelector('[data-tangent-label="0"]')!.textContent).toBe('tangent')
    expect(draw(ALTERNATE)!.querySelector('[data-name="O"]')).toBeNull()
  })

  it('the question variant draws the same picture', () => {
    expect(draw(CHORD, 'question')!.querySelectorAll('[data-name]')).toHaveLength(4)
  })

  it('a figure that makes no sense is the "Picture missing" box, never a broken page', () => {
    document.body.innerHTML = ''
    render(<DiagramView spec={fig({ points: [{ name: 'AB', at: 10 }] })} />)
    expect(document.querySelector('[aria-label="Picture missing"]')).not.toBeNull()
    document.body.innerHTML = ''
    render(<DiagramView spec={{ kind: 'circle_figure' }} />)
    expect(document.querySelector('[aria-label="Picture missing"]')).not.toBeNull()
  })
})

describe('the spoken description', () => {
  it('lists the centre, the points, the lines, the tangents and the angles with the labels that can be seen', () => {
    const said = describeCircleFigure(CHORD)
    expect(said).toBe('A circle with centre O. A and B are on the circle. M is the midpoint of AB. Line AB is 8. Line OM is d. Line OM has 2 ticks to show equal lengths. Right angle OMB.')
    expect(describeCircleFigure(TANGENT)).toContain('A tangent touches the circle at T, labelled tangent.')
    expect(describeCircleFigure(TANGENT)).toContain('S is outside the circle.')
    const alt = describeCircleFigure(ALTERNATE)
    expect(alt).toContain('A tangent touches the circle at B, from T to S.')
    expect(alt).toContain('Angle TBA is 35°.')
    expect(alt).toContain('Angle ACB is x.')
    expect(alt).not.toContain('centre')
  })

  it('the picture carries it as its spoken label, and an angle with no label is only marked', () => {
    expect(draw(ALTERNATE)!.getAttribute('aria-label')).toBe(describeCircleFigure(ALTERNATE))
    expect(describeCircleFigure(fig({ angles: [{ at: 'O', from: 'A', to: 'B' }] }))).toContain('Angle AOB is marked.')
  })
})

describe('the circle figure is a senior picture', () => {
  it('a senior spec is read by the diagram view as a senior kind', () => {
    const spec: SeniorDiagramSpec = fig({ lines: [{ from: 'A', to: 'B' }] }) as unknown as SeniorDiagramSpec
    expect(draw(spec)).not.toBeNull()
  })
})
