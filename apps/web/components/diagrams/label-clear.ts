// P134: a label on a number line or a graph never sits on top of the numbers (or of another label). Boxes are rough: the width comes from `labelWidth`
// (the estimate that gives a fraction its box), the height from the size of the letters. Pure functions: no screen here.

export type Box = { l: number; r: number; t: number; b: number }
export type Anchor = 'start' | 'middle' | 'end'

/** The box of a text of `width` px that is drawn at (x, baseline y) with the given anchor, `up` px of it above the baseline and `down` px below. */
export function boxOf(x: number, y: number, anchor: Anchor, width: number, up: number, down: number): Box {
  const l = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { l, r: l + width, t: y - up, b: y + down }
}

/** Do the two boxes cover some of the same ground? Boxes that only touch do not. */
export const hits = (a: Box, b: Box): boolean => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t

/** Is `box` inside `frame`? */
export const within = (box: Box, frame: Box): boolean => box.l >= frame.l && box.r <= frame.r && box.t >= frame.t && box.b <= frame.b

/**
 * P206: does the segment from `a` to `b` run through `box` grown by `margin` on every side (a segment that ends inside it does; one that only touches its grown edge does not)?
 * Liang-Barsky: the part of the segment inside the grown box, if any.
 */
export function boxHitsSegment(box: Box, a: { x: number; y: number }, b: { x: number; y: number }, margin: number): boolean {
  const l = box.l - margin
  const r = box.r + margin
  const t = box.t - margin
  const bo = box.b + margin
  const dx = b.x - a.x
  const dy = b.y - a.y
  let t0 = 0
  let t1 = 1
  for (const [p, q] of [[-dx, a.x - l], [dx, r - a.x], [-dy, a.y - t], [dy, bo - a.y]] as const) {
    if (p === 0) {
      if (q <= 0) return false
    } else {
      const k = q / p
      if (p < 0) t0 = Math.max(t0, k)
      else t1 = Math.min(t1, k)
      if (t0 >= t1) return false
    }
  }
  return true
}

/** Does `box` cover ground of any of `others`? */
export const hitsAny = (box: Box, others: Box[]): boolean => others.some((o) => hits(box, o))
