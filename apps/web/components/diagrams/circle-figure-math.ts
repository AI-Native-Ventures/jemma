import { angleAt, figureGeometry, type FigurePoint } from '@jemma/profiling/logic'
import type { CircleFigureSpec } from '@jemma/profiling/schemas'
import { boxHitsSegment, boxOf, hitsAny, type Box as Rect } from './label-clear'
import { labelWidth } from './math-label'

/**
 * P205: where everything of a circle figure goes on the screen, as pure functions: no React, no browser.
 *
 * `figureGeometry` (the profiling package) says where the names are in a circle of radius 1 with y going up. Here the whole figure (the circle, the points
 * outside it, the tangents) is scaled to fit its box, turned over for the screen (y goes down), and every name, label, tick, arc and square is placed.
 */

export type Px = { x: number; y: number }
export type Box = { x0: number; y0: number; x1: number; y1: number }
export type Anchor = 'start' | 'middle' | 'end'
export type Placed = { at: Px; anchor: Anchor }
export type Labelled = Placed & { text: string }

export type PlacedName = { name: string; dot: Px | null; at: Px; kind: 'centre' | 'circle' | 'inside' | 'outside' | 'end' }
export type PlacedLine = { from: Px; to: Px; dashed: boolean; ticks: [Px, Px][]; label: Labelled | null }
export type PlacedTangent = { a: Px; b: Px; label: Labelled | null }
export type PlacedAngle = {
  at: string
  size: number
  arc: string | null
  right: string | null
  /** The middle of its arc or square. */
  mark: Px
  label: Labelled | null
}
export type CircleFigureLayout = {
  centre: Px
  r: number
  names: PlacedName[]
  lines: PlacedLine[]
  tangents: PlacedTangent[]
  angles: PlacedAngle[]
}

const RAD = Math.PI / 180
export const NAME_GAP = 17
const LABEL_GAP = 13
const ARC = 16
const SQUARE = 11
const TICK = 8
const TICK_GAP = 4

const sub = (a: Px, b: Px): Px => ({ x: a.x - b.x, y: a.y - b.y })
const add = (p: Px, v: Px, k: number): Px => ({ x: p.x + v.x * k, y: p.y + v.y * k })
const mix = (a: Px, b: Px, f: number): Px => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
const len = (v: Px) => Math.hypot(v.x, v.y)
const unit = (v: Px, fallback: Px = { x: 0, y: -1 }): Px => {
  const l = len(v)
  return l < 1e-6 ? fallback : { x: v.x / l, y: v.y / l }
}
const r2 = (n: number) => Math.round(n * 100) / 100
const anchorOf = (n: Px): Anchor => (n.x > 0.35 ? 'start' : n.x < -0.35 ? 'end' : 'middle')

/** The place of a label that sits beside the point `at` of a line, on the side `n` (a unit vector) of it. */
const beside = (at: Px, n: Px, gap: number): Placed => ({ at: add(at, n, gap), anchor: anchorOf(n) })

/** Does the line from `a` to `b` run through `c` (within 3 px of it), with `c` between its ends and neither end on it? A diameter does. */
function runsThrough(a: Px, b: Px, c: Px): boolean {
  const l = len(sub(b, a))
  if (l < 1e-6 || len(sub(a, c)) < 3 || len(sub(b, c)) < 3) return false
  const along = ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / l
  const across = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / l
  return across < 3 && along > 0 && along < l
}

/** The order the name of the centre tries: below its dot first, then the other ways round (screen directions, y down). */
const CENTRE_SPOTS: Px[] = [
  { x: 0, y: 1 },
  { x: 0.7, y: 0.7 },
  { x: -0.7, y: 0.7 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0.7, y: -0.7 },
  { x: -0.7, y: -0.7 },
  { x: 0, y: -1 },
]

/** The box a text takes up, drawn at 13 px with its middle line at `at.y` (the text itself sits 4 px below it). */
export const labelBox = (text: string, at: Px, anchor: Anchor): Rect => boxOf(at.x, at.y + 4, anchor, labelWidth(text, 13) + 4, 11, 5)
const nameBox = (at: Px): Rect => boxOf(at.x, at.y + 5, 'middle', 13, 12, 5)
const spotBox = (p: Px, half: number): Rect => ({ l: p.x - half, r: p.x + half, t: p.y - half, b: p.y + half })

export function layoutCircleFigure(spec: CircleFigureSpec, box: Box): CircleFigureLayout {
  const geo = figureGeometry(spec)

  // The room the figure needs: the circle, every name, the ends of every tangent.
  const taken: FigurePoint[] = [{ x: -1, y: -1 }, { x: 1, y: 1 }, ...geo.positions.values(), ...geo.tangents.flatMap((t) => [t.ends[0], t.ends[1], t.foot])]
  const minX = Math.min(...taken.map((p) => p.x))
  const maxX = Math.max(...taken.map((p) => p.x))
  const minY = Math.min(...taken.map((p) => p.y))
  const maxY = Math.max(...taken.map((p) => p.y))
  const boxW = box.x1 - box.x0
  const boxH = box.y1 - box.y0
  const scale = Math.min(boxW / (maxX - minX), boxH / (maxY - minY))
  const left = box.x0 + (boxW - (maxX - minX) * scale) / 2
  const top = box.y0 + (boxH - (maxY - minY) * scale) / 2
  // y goes down on the screen: flip it.
  const px = (p: FigurePoint): Px => ({ x: left + (p.x - minX) * scale, y: top + (maxY - p.y) * scale })
  const centre = px({ x: 0, y: 0 })
  const r = scale

  const at = new Map<string, Px>()
  for (const [name, p] of geo.positions) at.set(name, px(p))
  const where = (name: string) => at.get(name)!

  // What each name is, for its dot and the side its name goes on.
  const kinds = new Map<string, PlacedName['kind']>()
  for (const p of spec.points) kinds.set(p.name, p.at !== undefined ? 'circle' : p.mid ? 'inside' : 'outside')
  for (const t of spec.tangents ?? []) for (const e of t.ends ?? []) kinds.set(e, 'end')
  if (spec.centre !== undefined) kinds.set(spec.centre, 'centre')

  // The side of a line a label goes on: away from the centre; when the line runs through the centre, above it (or to the right of an upright one).
  const sideOf = (spot: Px, normal: Px): Px => {
    const away = (spot.x - centre.x) * normal.x + (spot.y - centre.y) * normal.y
    const flip = Math.abs(away) > 1.5 ? away < 0 : normal.y > 0.001 || (Math.abs(normal.y) <= 0.001 && normal.x < 0)
    return flip ? { x: -normal.x, y: -normal.y } : normal
  }

  // Lines first, with their labels beside their middles; a label that lands on a name or a mark is moved along its line further down.
  const lineLabels: { text: string; spots: Labelled[] }[] = []
  const lines = (spec.lines ?? []).map((l, i): PlacedLine => {
    const a = where(l.from)
    const b = where(l.to)
    const mid = mix(a, b, 0.5)
    const along = unit(sub(b, a), { x: 1, y: 0 })
    const normal = { x: -along.y, y: along.x }
    // A line through the centre (a diameter) has its middle at the centre, where the dot and its name are: its label sits a quarter of the way along instead.
    const fractions = runsThrough(a, b, centre) ? [0.25, 0.75, 0.12, 0.88] : [0.5, 0.3, 0.7, 0.18, 0.82]
    const text = l.label?.trim() ?? ''
    // P206: at each place along the line, the side away from the centre first, then the other side, before the next place along (a label that is only clear
    // on the other side of a line stays near the middle instead of sliding along to where other lines meet).
    const spots = fractions.flatMap((f): Labelled[] => {
      const spot = mix(a, b, f)
      const n = sideOf(spot, normal)
      return [1, -1].map((side) => ({ text, ...beside(spot, { x: n.x * side, y: n.y * side }, LABEL_GAP) }))
    })
    lineLabels[i] = { text, spots }
    const n = l.ticks ?? 0
    const ticks = Array.from({ length: n }, (_, k): [Px, Px] => {
      const c = add(mid, along, (k - (n - 1) / 2) * TICK_GAP)
      return [add(c, normal, TICK / 2), add(c, normal, -TICK / 2)]
    })
    return { from: a, to: b, dashed: !!l.dashed, ticks, label: text ? spots[0]! : null }
  })

  const tangentLabels: { text: string; spots: Labelled[] }[] = []
  const tangents = geo.tangents.map((t, i): PlacedTangent => {
    const a = px(t.ends[0])
    const b = px(t.ends[1])
    const foot = px(t.foot)
    const out = unit(sub(foot, centre))
    const text = spec.tangents?.[i]?.label?.trim() ?? ''
    // The label sits 60% of the way from the point of contact to the end that reaches an outside point (else the counter-clockwise end), on the side away from the circle.
    const end = t.reached[1] && !t.reached[0] ? b : a
    const spots = [0.6, 0.85, 0.4, 0.95].map((f): Labelled => ({ text, ...beside(mix(foot, end, f), out, LABEL_GAP) }))
    tangentLabels[i] = { text, spots }
    return { a, b, label: text ? spots[0]! : null }
  })

  const angles = (spec.angles ?? []).map((a): PlacedAngle => {
    const v = where(a.at)
    const u1 = unit(sub(where(a.from), v))
    const u2 = unit(sub(where(a.to), v))
    const size = angleAt(geo.positions, a.at, a.from, a.to) ?? 0
    const bis = unit({ x: u1.x + u2.x, y: u1.y + u2.y }, { x: -u1.y, y: u1.x })
    const half = Math.max(0.12, Math.sin((size * RAD) / 2))
    const text = a.label?.trim()
    // The label is on the bisector, far enough from the corner for it to sit between the two lines.
    const need = text ? labelWidth(text, 13) / (2 * half) + 8 : 0
    const distance = Math.min(64, Math.max(28, Math.min(46, ARC + 14 / half), need))
    let arc: string | null = null
    let right: string | null = null
    if (a.right) {
      const p1 = add(v, u1, SQUARE)
      const m = add(p1, u2, SQUARE)
      const p2 = add(v, u2, SQUARE)
      right = `M${r2(p1.x)} ${r2(p1.y)} L${r2(m.x)} ${r2(m.y)} L${r2(p2.x)} ${r2(p2.y)}`
    } else {
      const p1 = add(v, u1, ARC)
      const p2 = add(v, u2, ARC)
      const sweep = u1.x * u2.y - u1.y * u2.x > 0 ? 1 : 0
      arc = `M${r2(p1.x)} ${r2(p1.y)} A${ARC} ${ARC} 0 0 ${sweep} ${r2(p2.x)} ${r2(p2.y)}`
    }
    return { at: a.at, size, arc, right, mark: add(v, bis, a.right ? SQUARE : ARC), label: text ? { text, at: add(v, bis, distance), anchor: 'middle' } : null }
  })

  // The names. Away from the centre, along the radius: outside the circle for a point on it, further out for a point outside it (and for the end of a tangent), and
  // further in-line for a point inside it. A point inside, close under the edge, puts its name just outside the circle so that it does not sit on the edge.
  const names: PlacedName[] = []
  for (const [name, p] of at) {
    const kind = kinds.get(name) ?? 'inside'
    if (kind === 'centre') continue
    const away = unit(sub(p, centre))
    let place = add(p, away, NAME_GAP)
    if (kind === 'inside' && len(sub(place, centre)) > r - 9 && len(sub(place, centre)) < r + 9) place = add(centre, away, r + 15)
    names.push({ name, dot: kind === 'end' ? null : p, at: place, kind })
  }

  // What a label must stay clear of: every name and dot, the mark and the label of every angle.
  const taken2: Rect[] = [
    ...names.flatMap((n) => [nameBox(n.at), ...(n.dot ? [spotBox(n.dot, 4)] : [])]),
    ...angles.flatMap((a) => [spotBox(a.mark, 9), ...(a.label ? [labelBox(a.label.text, a.label.at, a.label.anchor)] : [])]),
    ...(spec.centre !== undefined ? [spotBox(centre, 4)] : []),
  ]
  // P206: and clear of every other line and tangent. Every segment of the figure, the lines first, then the tangents.
  const segments: [Px, Px][] = [...lines.map((l): [Px, Px] => [l.from, l.to]), ...tangents.map((t): [Px, Px] => [t.a, t.b])]
  const SEGMENT_MARGIN = 2
  const distanceTo = (p: Px, [a, b]: [Px, Px]) => {
    const d = sub(b, a)
    const l2 = d.x * d.x + d.y * d.y
    const k = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / l2))
    return len(sub(p, add(a, d, k)))
  }
  const settle = (spots: Labelled[], own: number): Labelled => {
    const others = segments.filter((_, k) => k !== own)
    const boxes = spots.map((s) => labelBox(s.text, s.at, s.anchor))
    const clearOfLines = (box: Rect) => !others.some(([a, b]) => boxHitsSegment(box, a, b, SEGMENT_MARGIN))
    // How much nearer its own segment the middle of the label is than the nearest other segment (negative: another line is nearer).
    const score = (box: Rect) => {
      const middle = { x: (box.l + box.r) / 2, y: (box.t + box.b) / 2 }
      return Math.min(...others.map((o) => distanceTo(middle, o)), Infinity) - distanceTo(middle, segments[own]!)
    }
    const isClear = (box: Rect) => !hitsAny(box, taken2) && clearOfLines(box)
    // The first spot that is clear and reads as the label of its own line; else the first that is clear; else the one nearest its own segment compared with the nearest other.
    let pick = boxes.findIndex((box) => isClear(box) && score(box) > 0)
    if (pick < 0) pick = boxes.findIndex(isClear)
    if (pick < 0) {
      const scores = boxes.map(score)
      pick = scores.indexOf(Math.max(...scores))
    }
    const fine = spots[pick]!
    taken2.push(boxes[pick]!)
    return fine
  }
  lines.forEach((line, i) => {
    if (line.label) line.label = settle(lineLabels[i]!.spots, i)
  })
  tangents.forEach((t, i) => {
    if (t.label) t.label = settle(tangentLabels[i]!.spots, lines.length + i)
  })

  if (spec.centre !== undefined) {
    // Below its dot, unless something is there (a line that leaves the centre, the mark of an angle at the centre, a label beside a line): then the next way round
    // that stays clear of them.
    const arms: Rect[] = []
    const along = (to: Px) => [8, 17, 26, 35, 44].map((k) => spotBox(add(centre, unit(sub(to, centre)), k), 4))
    for (const l of lines) {
      for (const [from, to] of [[l.from, l.to], [l.to, l.from]] as const) if (len(sub(from, centre)) < 3) arms.push(...along(to))
      if (runsThrough(l.from, l.to, centre)) arms.push(...along(l.from), ...along(l.to))
    }
    const blocked = [...taken2, ...arms]
    const free = (d: Px) => !hitsAny(nameBox(add(centre, d, NAME_GAP)), blocked)
    const best = CENTRE_SPOTS.find(free) ?? CENTRE_SPOTS[0]!
    names.push({ name: spec.centre, dot: centre, at: add(centre, best, NAME_GAP), kind: 'centre' })
  }
  return { centre, r, names, lines, tangents, angles }
}
