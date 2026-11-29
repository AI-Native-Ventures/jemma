import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Triangle } from '@/components/diagrams/Triangle'
import { Svg } from '@/components/diagrams/shared'
import { layoutTriangle, rightCorner, triangleAngles } from '@/components/diagrams/triangle-math'
import { nameAnchor, triangleRoom } from '@/components/diagrams/triangle-room'
import type { TriangleSpec } from '@jemma/profiling/schemas'

// P204c: a long side label on the left side ran past the left edge of the picture and was cut off ("ce to chord"). The drawing now gets just enough
// extra width for every label and name, and a long corner name sits away from the shape like a side label. react-dom only: no browser, no database.

const CHORD: TriangleSpec = { vertices: ['O', 'M', 'A'], rightAngleAt: 1, angleLabels: ['', '90°', ''], sides: ['OM = distance to chord', 'MA = half chord', 'OA = radius'] } as TriangleSpec
const CENTRE: TriangleSpec = { ...CHORD, sides: ['OM = distance from centre', 'MA = half chord', 'OA = radius'] } as TriangleSpec
const CONE: TriangleSpec = { vertices: ['Apex', 'Centre', 'Edge'], rightAngleAt: 1, sides: ['perpendicular height', 'radius', 'slant height'] } as TriangleSpec
const SHORT: TriangleSpec = { vertices: ['A', 'B', 'C'], rightAngleAt: 2, sides: ['5', '3', '4'] } as TriangleSpec

const viewBox = (container: HTMLElement) => container.querySelector('svg')!.getAttribute('viewBox')!
const maxWidth = (container: HTMLElement) => (container.querySelector('svg') as SVGElement).style.maxWidth
const box = (container: HTMLElement) => viewBox(container).split(' ').map(Number) as [number, number, number, number]

/** The same generous estimate the component uses: 0.6 of the font size a character. */
const estimate = (el: Element) => {
  const size = Number(el.getAttribute('font-size'))
  const w = (el.textContent ?? '').length * size * 0.6
  const x = Number(el.getAttribute('x'))
  const anchor = el.getAttribute('text-anchor') ?? 'middle'
  const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2
  return { left, right: left + w }
}

describe('the three real cases fit inside the picture', () => {
  for (const [name, spec] of [['chord, distance to chord', CHORD], ['chord, distance from centre', CENTRE], ['cone', CONE]] as const) {
    it(`${name}: every side label and corner name is inside the viewBox`, () => {
      const { container } = render(<Triangle {...spec} />)
      const [minX, , width] = box(container)
      const texts = [...container.querySelectorAll('text[data-side], text[data-vertex]')]
      expect(texts.length).toBeGreaterThanOrEqual(6)
      for (const t of texts) {
        const { left, right } = estimate(t)
        expect(left, `${t.textContent} left`).toBeGreaterThanOrEqual(minX)
        expect(right, `${t.textContent} right`).toBeLessThanOrEqual(minX + width)
      }
      expect(maxWidth(container)).toBe(`${width}px`)
    })
  }

  it('the widened picture keeps the shape where it was, and is wider than today', () => {
    const { container } = render(<Triangle {...CHORD} />)
    const [minX, , width] = box(container)
    expect(minX).toBeLessThan(0)
    expect(width).toBeGreaterThan(320)
    expect(box(container)[3]).toBe(260)
  })
})

describe('corner names', () => {
  it('a long name is anchored away from the shape: "Edge" at the bottom right starts at its point', () => {
    const { container } = render(<Triangle {...CONE} />)
    const edge = container.querySelector('text[data-vertex="2"]')!
    expect(edge.textContent).toBe('Edge')
    expect(edge.getAttribute('text-anchor')).toBe('start')
    const apex = container.querySelector('text[data-vertex="0"]')!
    expect(['start', 'end', 'middle']).toContain(apex.getAttribute('text-anchor'))
  })

  it('a one-letter name keeps the centred placement', () => {
    const { container } = render(<Triangle {...SHORT} />)
    for (const i of [0, 1, 2]) expect(container.querySelector(`text[data-vertex="${i}"]`)!.getAttribute('text-anchor')).toBe('middle')
    const chord = render(<Triangle {...CHORD} />).container
    for (const i of [0, 1, 2]) expect(chord.querySelector(`text[data-vertex="${i}"]`)!.getAttribute('text-anchor')).toBe('middle')
  })

  it('a two-letter name keeps the centred placement too', () => {
    const angles = triangleAngles(SHORT)
    const l = layoutTriangle(angles, { x0: 76, y0: 48, x1: 244, y1: 208 }, rightCorner(angles))
    for (let i = 0; i < 3; i++) expect(nameAnchor(l, i, 'AB')).toBe('middle')
    expect([0, 1, 2].some((i) => nameAnchor(l, i, 'ABC') !== 'middle')).toBe(true)
  })
})

describe('nothing too long changes nothing', () => {
  it('a short-label triangle keeps viewBox 0 0 320 260 and maxWidth 320', () => {
    const { container } = render(<Triangle {...SHORT} />)
    expect(viewBox(container)).toBe('0 0 320 260')
    expect(maxWidth(container)).toBe('320px')
  })

  it('triangleRoom of a short triangle needs no room', () => {
    const angles = triangleAngles(SHORT)
    const l = layoutTriangle(angles, { x0: 76, y0: 48, x1: 244, y1: 208 }, rightCorner(angles))
    expect(triangleRoom(l, SHORT, 320)).toEqual({ minX: 0, width: 320 })
  })

  it('triangleRoom of a long left label adds its width plus 6 px on the left only', () => {
    const angles = triangleAngles(CHORD)
    const l = layoutTriangle(angles, { x0: 76, y0: 48, x1: 244, y1: 208 }, rightCorner(angles))
    const room = triangleRoom(l, CHORD, 320)
    const side = l.sides[0]
    expect(side.anchor).toBe('end')
    const left = side.at.x - 'OM = distance to chord'.length * 13 * 0.6
    expect(left).toBeLessThan(0)
    expect(room.minX).toBe(Math.floor(left - 6))
    expect(room.minX + room.width).toBe(320)
  })

  it('Svg without the new prop renders exactly as before', () => {
    const { container } = render(
      <Svg width={320} height={260} label="x">
        <circle r={1} />
      </Svg>,
    )
    expect(viewBox(container)).toBe('0 0 320 260')
    expect(maxWidth(container)).toBe('320px')
    expect(container.innerHTML).toBe(
      '<svg viewBox="0 0 320 260" width="100%" role="img" aria-label="x" style="display: block; max-width: 320px; height: auto; font-family: var(--font-outfit), Outfit, system-ui, -apple-system, \'Segoe UI\', sans-serif;"><circle r="1"></circle></svg>',
    )
  })

  it('Svg with viewBoxX starts the viewBox there and keeps the width', () => {
    const { container } = render(
      <Svg width={400} height={260} label="x" viewBoxX={-80}>
        <circle r={1} />
      </Svg>,
    )
    expect(viewBox(container)).toBe('-80 0 400 260')
    expect(maxWidth(container)).toBe('400px')
  })
})
