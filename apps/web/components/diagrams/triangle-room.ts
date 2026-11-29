import type { TriangleSpec } from '@jemma/profiling/schemas'
import { plainLabel } from './math-label'
import type { TriangleLayout } from './triangle-math'

/**
 * How much room a triangle's labels need, as pure functions (no React, no browser).
 *
 * A side label sits outside its side and a long corner name sits outside its corner. The drawing is 320 wide; when the estimated edge of any of
 * them falls outside 0..320, the drawing is widened on that side by just enough, plus a small margin, so nothing is cut off.
 */

export const SIDE_SIZE = 13
export const NAME_SIZE = 16
/** Extra room kept beyond the farthest label edge. */
export const ROOM_MARGIN = 6
/** A name of this many characters or more is placed away from the shape, like a side label. */
export const LONG_NAME = 3

const CHAR = 0.6
const text = (list: readonly string[] | undefined, i: number) => list?.[i]?.trim() ?? ''

/** A generous estimate of the width of a label: 0.6 of the font size a character, counting the plain text (a fraction is over-counted). */
export const estimateWidth = (label: string, size: number): number => plainLabel(label).length * size * CHAR

/** Where the text sits against its point. */
type Anchor = 'start' | 'middle' | 'end'

/** The left and right edge of a text of this width at x. */
export const edgesOf = (x: number, width: number, anchor: Anchor): { left: number; right: number } => {
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { left, right: left + width }
}

/**
 * The anchor of corner i's name. One or two characters stay centred on their point. Three or more are anchored away from the shape: the
 * direction from the middle of the triangle to the corner decides, the same way as for a side label.
 */
export function nameAnchor(layout: TriangleLayout, i: number, name: string): Anchor {
  if (name.trim().length < LONG_NAME) return 'middle'
  const p = layout.points[i]!
  const c = { x: (layout.points[0].x + layout.points[1].x + layout.points[2].x) / 3, y: (layout.points[0].y + layout.points[1].y + layout.points[2].y) / 3 }
  const d = Math.hypot(p.x - c.x, p.y - c.y) || 1
  const ux = (p.x - c.x) / d
  return ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle'
}

/**
 * The part of the drawing that is needed, from minX across `width`. With every label inside 0..drawn it is exactly { minX: 0, width: drawn }
 * (nothing changes); a label that runs past one end widens that end to its edge plus ROOM_MARGIN.
 */
export function triangleRoom(layout: TriangleLayout, spec: Pick<TriangleSpec, 'vertices' | 'sides'>, drawn: number): { minX: number; width: number } {
  let lo = 0
  let hi = drawn
  const take = (e: { left: number; right: number }) => {
    if (e.left < 0) lo = Math.min(lo, Math.floor(e.left - ROOM_MARGIN))
    if (e.right > drawn) hi = Math.max(hi, Math.ceil(e.right + ROOM_MARGIN))
  }
  for (let i = 0; i < 3; i++) {
    const side = text(spec.sides, i)
    if (side) take(edgesOf(layout.sides[i]!.at.x, estimateWidth(side, SIDE_SIZE), layout.sides[i]!.anchor))
    const name = spec.vertices[i] ?? ''
    if (name) take(edgesOf(layout.names[i]!.x, estimateWidth(name, NAME_SIZE), nameAnchor(layout, i, name)))
  }
  return { minX: lo, width: hi - lo }
}
