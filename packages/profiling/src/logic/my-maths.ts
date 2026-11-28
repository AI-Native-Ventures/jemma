// "My maths": what a learner sees of their own work in a subject. One pure function: no database, no clock but the `now` it is given.
//
// A score is `{ right, asked }`, the learner's OWN answers: never a percent, never a grade, never anything about another learner.
// What counts: the learner's marked answers in class tests the teacher has shared (a paper of no test counts too; a paper still being read
// or waiting in Needs you does not), and the Try answers of the sessions the learner finished (never the warm-up). Past years' records count
// nowhere: they belong to the Long view, which the learner never sees. They are an input only to pick a suggestion (`history`).

import { orderOpenGaps, pickPractice } from './practice'
import type { PracticeInput, PracticePick } from './practice'
import type { LevelVerdict } from './level-check'
import { canonicalFamily, canonicalSubject, strandLabel, strandOrder } from './strands'
import type { Stage } from './types'

export type Score = { right: number; asked: number }

/** What a screen says for a score: "No score yet" when nothing was asked, else "5 of 6 right". */
export const scoreText = (s: Score): string => (s.asked === 0 ? 'No score yet' : `${s.right} of ${s.asked} right`)

export type MyMathsInput = {
  now: Date
  /** The subject of the learner's class. */
  subject: string
  /** The grade of the learner's class. A senior class (Mathematics, Grades 7 to 12) with an approved map lists the families of that map. Not known: the list as it always was. */
  grade?: number | null
  /** The topics of this year's approved maps of the classes the learner is in. */
  topics: { id: string; name: string; family: string; term: number; position: number; prerequisiteIds: string[] }[]
  /** The learner's gaps, open and fixed. */
  gaps: { topicId: string | null; topicName: string; stage: Stage; createdAt: string; fixedAt: string | null }[]
  /** The learner's marked answers, each with the state of its paper and whether its test is still held (null: the paper has no test). */
  answers: { topicId: string | null; topicName: string; family: string | null; correct: boolean; paperStatus: string; testHeld: boolean | null }[]
  /** The learner's sessions with their items (every phase: only `try` counts). Only a session with status `done` counts. */
  sessions: { topicId: string | null; topicName: string | null; family: string | null; status: string; finishedAt: string | null; items: { phase: string; correct: boolean }[] }[]
  /** The strands of the past records by term (the Long view's table). Used only to pick a suggestion when the learner has no gap. */
  history: PracticeInput['strands']
  /**
   * P202: the topic results of the learner's newest finished level check, in the order the topics were asked (id, or the name when the check has no
   * id, and the verdict). Absent or empty: the suggestions are exactly what they were. It only chooses among suggestions: no list, count or gap changes.
   */
  levelCheck?: { topicId: string | null; topicName: string; verdict: LevelVerdict }[]
}

export type MyMathsTopic = { id: string; name: string; family: string; term: number; position: number; score: Score; gap: Stage | null }
export type MyMathsStrand = { family: string; label: string; score: Score; topics: MyMathsTopic[] }
export type MyMathsGap = { topicId: string | null; topicName: string; family: string | null; stage: Stage; score: Score }
export type MyMathsSuggestion = {
  topicId: string | null
  topicName: string
  family: string
  why: 'new' | 'practising' | 'fixed' | 'history' | 'map' | 'level'
  /** The reason in plain words. */
  reason: 'To fix' | 'Practising' | 'Keep it fixed' | 'A good next step' | 'Your level check says start here' | 'Your level check could not tell yet'
  score: Score
}
export type MyMaths = { subject: string; strands: MyMathsStrand[]; gaps: MyMathsGap[]; suggestions: MyMathsSuggestion[] }

/** The most the screen suggests. */
const MAX_SUGGESTIONS = 3

/** A senior class: Mathematics, Grades 7 to 12. Its map has algebra, functions, trigonometry and the like, not the six strands of primary school. */
const SENIOR_GRADES = { from: 7, to: 12 }

/** The same name by the rule the planner and the profile use for topic names: trimmed, lower case. */
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

type Row = { topicId: string | null; topicName: string; family: string | null; right: number }

export function buildMyMaths(input: MyMathsInput): MyMaths {
  const { now } = input
  const subject = canonicalSubject(input.subject)
  const topics = [...input.topics].sort((a, b) => a.term - b.term || a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const familyOf = (t: { family: string }) => canonicalFamily(subject, t.family)

  // Every answer that counts is one row: one asked, and one right when it was right.
  const rows: Row[] = [
    ...input.answers
      .filter((a) => a.paperStatus === 'marked' && a.testHeld !== true)
      .map((a) => ({ topicId: a.topicId, topicName: a.topicName, family: a.family, right: a.correct ? 1 : 0 })),
    ...input.sessions
      .filter((s) => s.status === 'done')
      .flatMap((s) => s.items.filter((i) => i.phase === 'try').map((i) => ({ topicId: s.topicId, topicName: s.topicName ?? '', family: s.family, right: i.correct ? 1 : 0 }))),
  ]
  const total = (of: Row[]): Score => ({ right: of.reduce((n, r) => n + r.right, 0), asked: of.length })

  // A row belongs to one topic of the map: by id, else by the same name. A row on no map topic lands in a strand through its family or its name.
  const topicOfRow = (r: Row) => topics.find((t) => r.topicId !== null && t.id === r.topicId) ?? topics.find((t) => same(t.name, r.topicName)) ?? null
  const assigned = rows.map((r) => ({ r, topic: topicOfRow(r) }))
  const mapFamilies = topics.map(familyOf)
  const keys = [...strandOrder(subject), ...mapFamilies.filter((f, i) => !strandOrder(subject).includes(f) && mapFamilies.indexOf(f) === i)]
  const strandOfLooseRow = (r: Row): string | null => {
    const byFamily = r.family ? canonicalFamily(subject, r.family) : ''
    if (byFamily && keys.includes(byFamily)) return byFamily
    const byName = r.topicName ? canonicalFamily(subject, r.topicName) : ''
    return byName && keys.includes(byName) ? byName : null
  }

  // A gap on a topic: found by id or by the same name. An open gap wins over a fixed one.
  const gapOn = (t: { id: string; name: string }): Stage | null => {
    const mine = input.gaps.filter((g) => (g.topicId !== null && g.topicId === t.id) || same(g.topicName, t.name))
    return (mine.find((g) => g.stage !== 'fixed') ?? mine[0])?.stage ?? null
  }
  const scoreOfTopic = (t: { id: string }): Score => total(assigned.filter((a) => a.topic?.id === t.id).map((a) => a.r))

  const strands: MyMathsStrand[] = keys.map((family) => {
    const own = topics.filter((t) => familyOf(t) === family)
    const mine = assigned.filter((a) => (a.topic ? familyOf(a.topic) === family : strandOfLooseRow(a.r) === family)).map((a) => a.r)
    return {
      family,
      label: strandLabel(subject, family),
      score: total(mine),
      topics: own.map((t) => ({ id: t.id, name: t.name, family, term: t.term, position: t.position, score: scoreOfTopic(t), gap: gapOn(t) })),
    }
  })

  // The learner's gaps: open ones in the order the planner takes them, then fixed ones, the newest fixed first.
  const prerequisitesOf = (id: string) => topics.find((t) => t.id === id)?.prerequisiteIds ?? []
  const open = orderOpenGaps(
    input.gaps.filter((g) => g.stage !== 'fixed').map((g) => ({ topic_id: g.topicId, stage: g.stage, created_at: g.createdAt, gap: g })),
    prerequisitesOf,
  ).map((w) => w.gap)
  const fixed = input.gaps
    .filter((g) => g.stage === 'fixed')
    .sort((a, b) => (b.fixedAt ?? '').localeCompare(a.fixedAt ?? '') || a.topicName.localeCompare(b.topicName))
  const topicOfGap = (g: { topicId: string | null; topicName: string }) => topics.find((t) => (g.topicId !== null && t.id === g.topicId) || same(t.name, g.topicName)) ?? null
  const scoreOfGap = (g: { topicId: string | null; topicName: string }): Score =>
    total(rows.filter((r) => (g.topicId !== null && r.topicId === g.topicId) || same(r.topicName, g.topicName)))
  const toGap = (g: MyMathsInput['gaps'][number]): MyMathsGap => {
    const topic = topicOfGap(g)
    return { topicId: g.topicId ?? topic?.id ?? null, topicName: g.topicName, family: topic ? familyOf(topic) : null, stage: g.stage, score: scoreOfGap(g) }
  }
  const gaps = [...open, ...fixed].map(toGap)

  // Suggested for you, at most three: the open gaps in the planner's order, then the fixed gap pickPractice would pick, and only when the
  // learner has no gap at all, the weakest strand of the past records or the first topic of the term.
  const checked = (input.levelCheck ?? []).flatMap((r) => {
    const topic = topics.find((t) => r.topicId !== null && t.id === r.topicId) ?? topics.find((t) => same(t.name, r.topicName))
    return topic ? [{ topic, verdict: r.verdict }] : []
  })
  const sameTopic = (a: { topicId: string | null; topicName: string }, b: { topicId: string | null; topicName: string }) =>
    (a.topicId !== null && a.topicId === b.topicId) || same(a.topicName, b.topicName)
  // P203: a finished check turns each of its start topics into an open gap, so those topics arrive here as gaps. An open gap on a topic the newest check
  // found "start" that the learner has not practised yet says so ("Your level check says start here"); once practised it is an ordinary gap.
  const startsHere = (g: MyMathsGap) =>
    g.score.asked === 0 && checked.some((c) => c.verdict === 'start' && sameTopic({ topicId: c.topic.id, topicName: c.topic.name }, g))
  const suggestions: MyMathsSuggestion[] = open.slice(0, MAX_SUGGESTIONS).map((g) => {
    const gap = toGap(g)
    const base = { topicId: gap.topicId, topicName: gap.topicName, family: gap.family ?? '', score: gap.score }
    // Only the words change: the place, the kind of suggestion (`why`) and what the fallback passes over stay as they were.
    const reason = startsHere(gap) ? 'Your level check says start here' : g.stage === 'new' ? 'To fix' : 'Practising'
    return { ...base, why: g.stage === 'new' ? 'new' : 'practising', reason }
  })
  const isSolid = (t: { topicId: string | null; topicName: string }) => checked.some((c) => c.verdict === 'solid' && sameTopic({ topicId: c.topic.id, topicName: c.topic.name }, t))
  // P202: the level check comes after the open gaps (practice is newer evidence than a check) and before today's fallback. A check topic with no
  // score of the learner yet is suggested: the topics to start with first, then the ones too early to tell, each in the order of the check. A topic
  // the check found solid is left out of the fallback picks while another choice exists. A check topic that is not on the map shown is ignored.
  const fromLevel: MyMathsSuggestion[] = []
  for (const verdict of ['start', 'unsure'] as const) {
    for (const c of checked.filter((x) => x.verdict === verdict)) {
      const score = scoreOfTopic(c.topic)
      const asTopic = { topicId: c.topic.id, topicName: c.topic.name }
      if (score.asked > 0 || [...suggestions, ...fromLevel].some((s) => sameTopic(s, asTopic))) continue
      fromLevel.push({
        ...asTopic,
        family: familyOf(c.topic),
        why: 'level',
        reason: verdict === 'start' ? 'Your level check says start here' : 'Your level check could not tell yet',
        score,
      })
    }
  }
  suggestions.push(...fromLevel.slice(0, Math.max(0, MAX_SUGGESTIONS - suggestions.length)))
  const levelled = suggestions.filter((s) => s.why === 'level')
  const taken = (t: { topicId: string | null; topicName: string }) => levelled.some((s) => sameTopic(s, t))

  // Today's fallback: the fixed gap pickPractice would pick, and only when the learner has no gap at all, the weakest strand of the past records or the
  // first topic of the term. With a check, a solid topic and a topic already suggested are passed over while another choice is left.
  const practice: PracticeInput = {
    now,
    fixedGaps: fixed.map((g) => ({ topicId: g.topicId, topicName: g.topicName, fixedAt: g.fixedAt })),
    finishedSessions: input.sessions.flatMap((s) => (s.status === 'done' && s.finishedAt ? [{ topicId: s.topicId, topicName: s.topicName, finishedAt: s.finishedAt }] : [])),
    strands: input.history,
    mapTopics: topics.map((t) => ({ id: t.id, name: t.name, family: t.family, term: t.term, position: t.position })),
  }
  const fromPick = (pick: PracticePick): MyMathsSuggestion => {
    const score =
      pick.why === 'history'
        ? (strands.find((s) => s.family === pick.family)?.score ?? { right: 0, asked: 0 })
        : pick.why === 'map'
          ? (strands.flatMap((s) => s.topics).find((t) => t.id === pick.topicId)?.score ?? { right: 0, asked: 0 })
          : scoreOfGap({ topicId: pick.topicId, topicName: pick.topicName })
    return { topicId: pick.topicId, topicName: pick.topicName, family: pick.family, why: pick.why, reason: pick.why === 'fixed' ? 'Keep it fixed' : 'A good next step', score }
  }
  // A solid topic and a topic already suggested are passed over. A solid topic is the pick only when it is the one choice there is: nothing else is
  // suggested yet and nothing else is left.
  const pickedAmong = <T extends { topicId: string | null; topicName: string }>(all: T[], pick: (left: T[]) => PracticePick | null): PracticePick | null => {
    if (checked.length === 0) return pick(all)
    for (const left of [all.filter((t) => !isSolid(t) && !taken(t)), suggestions.length === 0 ? all : []]) {
      if (left.length > 0) return pick(left)
    }
    return null
  }
  if (suggestions.length < MAX_SUGGESTIONS && fixed.length > 0) {
    const fixedPick = pickedAmong(practice.fixedGaps, (left) => pickPractice({ ...practice, fixedGaps: left }))
    if (fixedPick?.why === 'fixed') suggestions.push(fromPick(fixedPick))
  }
  if (input.gaps.length === 0 && suggestions.length < MAX_SUGGESTIONS) {
    const mapPick = pickedAmong(practice.mapTopics.map((t) => ({ topicId: t.id, topicName: t.name, topic: t })), (left) =>
      pickPractice({ ...practice, fixedGaps: [], mapTopics: left.map((l) => l.topic) }),
    )
    if (mapPick) suggestions.push(fromPick(mapPick))
  }

  // A senior class (Mathematics, Grades 7 to 12) whose class has an approved map: "All of Mathematics" lists the families of that map, in the order
  // they first appear in it (term, then position), and then any of the six primary strands that holds a score of the learner. A primary strand with
  // no topic in the map and no score is left out. Everyone else has the list above: the six strands, then any other family of the map.
  const senior =
    subject === 'Mathematics' && typeof input.grade === 'number' && input.grade >= SENIOR_GRADES.from && input.grade <= SENIOR_GRADES.to && topics.length > 0
  if (!senior) return { subject, strands, gaps, suggestions }
  const ownFamilies = mapFamilies.filter((f, i) => mapFamilies.indexOf(f) === i)
  const shown = [
    ...ownFamilies.map((family) => strands.find((s) => s.family === family)!),
    ...strands.filter((s) => strandOrder(subject).includes(s.family) && !ownFamilies.includes(s.family) && s.score.asked > 0),
  ]
  return { subject, strands: shown, gaps, suggestions }
}
