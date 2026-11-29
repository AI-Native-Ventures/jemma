import type { CircleFigureSpec } from '@jemma/profiling/schemas'
import { Rich, fracLabel } from './math-label'
import { RED_TEXT, INK, SOFT, Svg, type Variant } from './shared'
import { layoutCircleFigure } from './circle-figure-math'

// P205: a circle with named points, lines, tangents and angles (chords, radii, diameters, tangents, cyclic quadrilaterals, angles in a circle), drawn from the
// places `figureGeometry` works out. Drawn like Triangle: names bold 16, labels 13 semibold, angle labels 13 bold in red, a small arc or square at an angle.

export type CircleFigureProps = CircleFigureSpec & { variant?: Variant }

const W = 320
const H = 260
/** The room left round the circle for the names and the labels. */
const BOX = { x0: 50, y0: 44, x1: 270, y1: 216 }
const r1 = (n: number) => Math.round(n * 10) / 10
const HALO = { stroke: '#FFFFFF', strokeWidth: 3, paintOrder: 'stroke' } as const

const list = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** The spoken description: the centre, the points, the lines, the tangents and the angles, with the labels that can be seen. Never an angle or a length that has no label. */
export function describeCircleFigure(spec: CircleFigureSpec): string {
  const parts = [`A circle${spec.centre ? ` with centre ${spec.centre}` : ''}.`]
  const onCircle = spec.points.filter((p) => p.at !== undefined).map((p) => p.name)
  if (onCircle.length) parts.push(`${list(onCircle)} ${onCircle.length === 1 ? 'is' : 'are'} on the circle.`)
  for (const p of spec.points) {
    if (p.mid) parts.push(`${p.name} is the midpoint of ${p.mid[0]}${p.mid[1]}.`)
    if (p.out) parts.push(`${p.name} is outside the circle.`)
  }
  for (const l of spec.lines ?? []) {
    const label = l.label?.trim()
    parts.push(`Line ${l.from}${l.to}${label ? ` is ${label}` : ''}${l.dashed ? ' (dashed)' : ''}.`)
    if (l.ticks) parts.push(`Line ${l.from}${l.to} has ${l.ticks === 1 ? 'a tick' : `${l.ticks} ticks`} to show equal lengths.`)
  }
  for (const t of spec.tangents ?? []) {
    const label = t.label?.trim()
    parts.push(`A tangent touches the circle at ${t.at}${t.ends ? `, from ${t.ends[0]} to ${t.ends[1]}` : ''}${label ? `, labelled ${label}` : ''}.`)
  }
  for (const a of spec.angles ?? []) {
    const label = a.label?.trim()
    parts.push(a.right ? `Right angle ${a.from}${a.at}${a.to}.` : `Angle ${a.from}${a.at}${a.to}${label ? ` is ${label}` : ' is marked'}.`)
    if (a.right && label) parts.push(`It is labelled ${label}.`)
  }
  return parts.join(' ')
}

function Label({ text, x, y, size, weight, fill, anchor, attrs }: { text: string; x: number; y: number; size: number; weight: number; fill: string; anchor: 'start' | 'middle' | 'end'; attrs: Record<string, string> }) {
  return (
    fracLabel({ text, x: r1(x), y: r1(y + 4), size, weight, fill, anchor, halo: true, attrs }) ?? (
      <text {...attrs} x={r1(x)} y={r1(y + 4)} fontSize={size} fontWeight={weight} fill={fill} textAnchor={anchor} {...HALO}>
        <Rich text={text} size={size} />
      </text>
    )
  )
}

export function CircleFigure(props: CircleFigureProps) {
  const l = layoutCircleFigure(props, BOX)
  return (
    <Svg width={W} height={H} label={describeCircleFigure(props)}>
      <circle data-shape="" cx={r1(l.centre.x)} cy={r1(l.centre.y)} r={r1(l.r)} fill={SOFT} stroke={INK} strokeWidth={2.2} />
      {l.tangents.map((t, i) => (
        <line key={`t${i}`} data-tangent={i} x1={r1(t.a.x)} y1={r1(t.a.y)} x2={r1(t.b.x)} y2={r1(t.b.y)} stroke={INK} strokeWidth={2} strokeLinecap="round" />
      ))}
      {l.lines.map((line, i) => (
        <g key={`l${i}`}>
          <line data-line={i} x1={r1(line.from.x)} y1={r1(line.from.y)} x2={r1(line.to.x)} y2={r1(line.to.y)} stroke={INK} strokeWidth={2} strokeLinecap="round" strokeDasharray={line.dashed ? '5 4' : undefined} />
          {line.ticks.map(([a, b], k) => (
            <line key={k} data-tick={i} x1={r1(a.x)} y1={r1(a.y)} x2={r1(b.x)} y2={r1(b.y)} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          ))}
        </g>
      ))}
      {l.angles.map((a, i) => (
        <g key={`a${i}`}>
          {a.right && <path data-mark="right" data-corner={a.at} d={a.right} fill="none" stroke={INK} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />}
          {a.arc && <path data-mark="arc" data-corner={a.at} d={a.arc} fill="none" stroke={RED_TEXT} strokeWidth={1.4} strokeLinecap="round" />}
        </g>
      ))}
      {l.names.map((n) => n.dot && <circle key={`d${n.name}`} data-dot={n.name} cx={r1(n.dot.x)} cy={r1(n.dot.y)} r={n.kind === 'centre' ? 3.6 : 3} fill={INK} />)}
      {l.names.map((n) => (
        <text key={`n${n.name}`} data-name={n.name} x={r1(n.at.x)} y={r1(n.at.y + 5)} fontSize={16} fontWeight={700} fill={INK} textAnchor="middle" {...HALO}>
          {n.name}
        </text>
      ))}
      {l.lines.map((line, i) => line.label && <Label key={`ll${i}`} text={line.label.text} x={line.label.at.x} y={line.label.at.y} size={13} weight={600} fill={INK} anchor={line.label.anchor} attrs={{ 'data-line-label': String(i) }} />)}
      {l.tangents.map((t, i) => t.label && <Label key={`tl${i}`} text={t.label.text} x={t.label.at.x} y={t.label.at.y} size={13} weight={600} fill={INK} anchor={t.label.anchor} attrs={{ 'data-tangent-label': String(i) }} />)}
      {l.angles.map((a, i) => a.label && <Label key={`al${i}`} text={a.label.text} x={a.label.at.x} y={a.label.at.y} size={13} weight={700} fill={RED_TEXT} anchor="middle" attrs={{ 'data-angle': String(i) }} />)}
    </Svg>
  )
}
