import { describe, expect, test } from 'vitest'
import { buildMyMaths, type MyMathsInput } from '../../src/logic'

// P202: the level check steers what "My maths" suggests. buildMyMaths takes the topic results of the learner's newest finished check
// (`levelCheck`) and puts them between the open gaps and today's fallback. Pure: no database.

const NOW = new Date('2026-11-13T15:00:00.000Z')

const topics = [
  { id: 't-count', name: 'Counting to 100', family: 'whole_numbers', term: 1, position: 1, prerequisiteIds: [] },
  { id: 't-add', name: 'Adding past 10', family: 'whole_numbers', term: 1, position: 2, prerequisiteIds: [] },
  { id: 't-half', name: 'Halves and quarters', family: 'fractions', term: 2, position: 1, prerequisiteIds: [] },
  { id: 't-shape', name: 'Flat shapes', family: 'shapes', term: 2, position: 2, prerequisiteIds: [] },
  { id: 't-length', name: 'Length', family: 'measurement', term: 3, position: 1, prerequisiteIds: [] },
  { id: 't-tally', name: 'Tally marks', family: 'data', term: 4, position: 1, prerequisiteIds: [] },
]

const base: MyMathsInput = { now: NOW, subject: 'Mathematics', grade: 2, topics, gaps: [], answers: [], sessions: [], history: [] }
const input = (over: Partial<MyMathsInput>): MyMathsInput => ({ ...base, ...over })

type Level = NonNullable<MyMathsInput['levelCheck']>
const check: Level = [
  { topicId: 't-count', topicName: 'Counting to 100', verdict: 'solid' },
  { topicId: 't-add', topicName: 'Adding past 10', verdict: 'start' },
  { topicId: 't-half', topicName: 'Halves and quarters', verdict: 'unsure' },
  { topicId: 't-shape', topicName: 'Flat shapes', verdict: 'start' },
  { topicId: 't-length', topicName: 'Length', verdict: 'unsure' },
  { topicId: 't-tally', topicName: 'Tally marks', verdict: 'solid' },
]

type Session = MyMathsInput['sessions'][number]
const practised = (topicId: string, topicName: string, tries: boolean[]): Session => ({
  topicId, topicName, family: null, status: 'done', finishedAt: '2026-11-10T16:00:00Z', items: tries.map((correct) => ({ phase: 'try', correct })),
})
type Gap = MyMathsInput['gaps'][number]
const gap = (topicName: string, stage: Gap['stage'], over: Partial<Gap> = {}): Gap => ({
  topicId: null, topicName, stage, createdAt: '2026-10-01T08:00:00Z', fixedAt: stage === 'fixed' ? '2026-10-20T08:00:00Z' : null, ...over,
})
const names = (out: ReturnType<typeof buildMyMaths>) => out.suggestions.map((s) => s.topicName)

describe('no level check: exactly as it was', () => {
  test('an absent or empty levelCheck changes nothing, for a learner with no gap, an open gap and a fixed gap', () => {
    const worlds: Partial<MyMathsInput>[] = [
      {},
      { gaps: [gap('Length', 'practising')] },
      { gaps: [gap('Flat shapes', 'fixed')] },
      { gaps: [gap('Adding past 10', 'new'), gap('Length', 'fixed')], sessions: [practised('t-length', 'Length', [true, false])] },
    ]
    for (const w of worlds) {
      const without = buildMyMaths(input(w))
      expect(buildMyMaths(input({ ...w, levelCheck: [] }))).toEqual(without)
      expect(buildMyMaths(input({ ...w, levelCheck: undefined }))).toEqual(without)
    }
  })
})

describe('the order of the suggestions', () => {
  test('start topics come first, in the order of the check, then the unsure ones, at most three', () => {
    const out = buildMyMaths(input({ levelCheck: check }))
    expect(names(out)).toEqual(['Adding past 10', 'Flat shapes', 'Halves and quarters'])
    expect(out.suggestions.map((s) => s.reason)).toEqual(['Your level check says start here', 'Your level check says start here', 'Your level check could not tell yet'])
    expect(out.suggestions.map((s) => s.why)).toEqual(['level', 'level', 'level'])
    expect(out.suggestions[0]).toMatchObject({ topicId: 't-add', family: 'whole_numbers', score: { right: 0, asked: 0 } })
  })

  test('with two start topics and two unsure ones the unsure ones are cut at three', () => {
    expect(names(buildMyMaths(input({ levelCheck: [...check].reverse() })))).toEqual(['Flat shapes', 'Adding past 10', 'Length'])
  })

  test('open gaps stay first: practice is newer evidence than the check', () => {
    const out = buildMyMaths(input({ levelCheck: check, gaps: [gap('Length', 'practising')] }))
    expect(names(out)).toEqual(['Length', 'Adding past 10', 'Flat shapes'])
    expect(out.suggestions.map((s) => s.reason)).toEqual(['Practising', 'Your level check says start here', 'Your level check says start here'])
  })

  test('three open gaps fill all the places: the check adds nothing', () => {
    const gaps = [gap('Length', 'practising'), gap('Tally marks', 'new'), gap('Flat shapes', 'practising')]
    expect(names(buildMyMaths(input({ levelCheck: check, gaps })))).toEqual(names(buildMyMaths(input({ gaps }))))
  })

  test('a topic is never suggested twice: an open gap on a start topic is shown once, as the gap', () => {
    const out = buildMyMaths(input({ levelCheck: check, gaps: [gap('adding past 10 ', 'new')] }))
    expect(names(out)).toEqual(['adding past 10 ', 'Flat shapes', 'Halves and quarters'])
    // P203: not practised yet, so the gap says what the check said (this line was 'To fix' in P202).
    expect(out.suggestions[0]!.reason).toBe('Your level check says start here')
  })

  test('a fixed gap is today\'s fallback and comes after the check topics, while there is room', () => {
    const levelCheck: Level = [{ topicId: 't-add', topicName: 'Adding past 10', verdict: 'start' }]
    const out = buildMyMaths(input({ levelCheck, gaps: [gap('Length', 'fixed')] }))
    expect(names(out)).toEqual(['Adding past 10', 'Length'])
    expect(out.suggestions[1]).toMatchObject({ why: 'fixed', reason: 'Keep it fixed' })
  })

  test('with no gap, the first topic of the term follows the check topics when there is room', () => {
    const levelCheck: Level = [
      { topicId: 't-count', topicName: 'Counting to 100', verdict: 'solid' },
      { topicId: 't-shape', topicName: 'Flat shapes', verdict: 'start' },
    ]
    const out = buildMyMaths(input({ levelCheck }))
    expect(names(out)).toEqual(['Flat shapes', 'Tally marks'])
    expect(out.suggestions[1]).toMatchObject({ why: 'map', reason: 'A good next step' })
  })
})

describe('P203: an open gap on a start topic that is not practised yet', () => {
  // A finished check turns each start topic into a new gap, so the start topics arrive as open gaps.
  const startGaps = [gap('Adding past 10', 'new', { topicId: 't-add' }), gap('Flat shapes', 'new', { topicId: 't-shape' })]
  // The check without its unsure topics, so the lists below are only the gaps.
  const starts = check.filter((c) => c.verdict !== 'unsure')

  test('says "Your level check says start here", in the same places as before', () => {
    const out = buildMyMaths(input({ levelCheck: starts, gaps: startGaps }))
    expect(names(out)).toEqual(['Adding past 10', 'Flat shapes'])
    expect(out.suggestions.map((s) => s.reason)).toEqual(['Your level check says start here', 'Your level check says start here'])
    // Only the words change: the list of gaps, the strands and the order are what they were without a check.
    const without = buildMyMaths(input({ gaps: startGaps }))
    expect(names(out)).toEqual(names(without))
    expect(out.gaps).toEqual(without.gaps)
    expect(out.strands).toEqual(without.strands)
  })

  test('once practised (any score of the learner) it is an ordinary gap again', () => {
    const out = buildMyMaths(input({ levelCheck: starts, gaps: startGaps, sessions: [practised('t-add', 'Adding past 10', [true, false])] }))
    expect(out.suggestions.map((s) => [s.topicName, s.reason])).toEqual([
      ['Adding past 10', 'To fix'],
      ['Flat shapes', 'Your level check says start here'],
    ])
  })

  test('a gap on a topic the check found solid or unsure, or with no check, keeps its own reason', () => {
    const gaps = [gap('Tally marks', 'new', { topicId: 't-tally' }), gap('Length', 'new', { topicId: 't-length' }), gap('Flat shapes', 'practising', { topicId: 't-shape' })]
    const out = buildMyMaths(input({ levelCheck: check, gaps }))
    expect(out.suggestions.map((s) => [s.topicName, s.reason])).toEqual([
      ['Tally marks', 'To fix'],
      ['Length', 'To fix'],
      ['Flat shapes', 'Your level check says start here'],
    ])
    expect(buildMyMaths(input({ gaps: startGaps })).suggestions.map((s) => s.reason)).toEqual(['To fix', 'To fix'])
  })

  test('finds the topic by the same name when the gap or the check has no id', () => {
    const levelCheck: Level = [{ topicId: null, topicName: ' adding PAST 10', verdict: 'start' }]
    const out = buildMyMaths(input({ levelCheck, gaps: [gap('Adding past 10', 'new')] }))
    expect(out.suggestions[0]!.reason).toBe('Your level check says start here')
  })
})

describe('practice takes over', () => {
  test('a topic with a score of the learner drops out of the check suggestions', () => {
    const out = buildMyMaths(input({ levelCheck: check, sessions: [practised('t-add', 'Adding past 10', [true, false])] }))
    expect(names(out)).toEqual(['Flat shapes', 'Halves and quarters', 'Length'])
  })

  test('a marked answer counts as practice too, found by name when it has no topic id', () => {
    const answers: MyMathsInput['answers'] = [{ topicId: null, topicName: ' FLAT shapes', family: null, correct: false, paperStatus: 'marked', testHeld: false }]
    expect(names(buildMyMaths(input({ levelCheck: check, answers })))).toEqual(['Adding past 10', 'Halves and quarters', 'Length'])
  })

  test('a warm-up answer or a session still going is not practice', () => {
    const warm: Session = { topicId: 't-add', topicName: 'Adding past 10', family: null, status: 'done', finishedAt: '2026-11-10T16:00:00Z', items: [{ phase: 'warmup', correct: true }] }
    const going: Session = { ...practised('t-shape', 'Flat shapes', [true]), status: 'in_progress', finishedAt: null }
    expect(names(buildMyMaths(input({ levelCheck: check, sessions: [warm, going] })))).toEqual(['Adding past 10', 'Flat shapes', 'Halves and quarters'])
  })
})

describe('matching a check topic to the map', () => {
  test('by the same name when the id is not on the map (trimmed, lower case)', () => {
    const levelCheck: Level = [{ topicId: null, topicName: '  adding PAST 10', verdict: 'start' }]
    const out = buildMyMaths(input({ levelCheck }))
    expect(out.suggestions[0]).toMatchObject({ topicId: 't-add', topicName: 'Adding past 10', family: 'whole_numbers' })
  })

  test('a check topic that is not on the map shown (another grade) is not suggested', () => {
    const levelCheck: Level = [{ topicId: 'other', topicName: 'Fractions of amounts', verdict: 'start' }]
    expect(buildMyMaths(input({ levelCheck }))).toEqual(buildMyMaths(input({})))
  })
})

describe('a topic the check found solid', () => {
  test('is never the first topic of the term while another topic exists', () => {
    // November is term 4: Tally marks is the only topic of the term, and it is solid.
    const levelCheck: Level = [{ topicId: 't-tally', topicName: 'Tally marks', verdict: 'solid' }]
    const out = buildMyMaths(input({ levelCheck }))
    expect(names(out)).toEqual(['Counting to 100'])
    expect(buildMyMaths(input({})).suggestions.map((s) => s.topicName)).toEqual(['Tally marks'])
  })

  test('is not the fixed gap picked when another fixed gap is there', () => {
    const levelCheck: Level = [{ topicId: 't-length', topicName: 'Length', verdict: 'solid' }]
    const gaps = [gap('Length', 'fixed', { fixedAt: '2026-10-01T08:00:00Z' }), gap('Flat shapes', 'fixed', { fixedAt: '2026-10-20T08:00:00Z' })]
    expect(names(buildMyMaths(input({ gaps })))).toEqual(['Length'])
    expect(names(buildMyMaths(input({ gaps, levelCheck })))).toEqual(['Flat shapes'])
  })

  test('is still suggested when it is the only choice there is', () => {
    const one = [topics[0]!]
    const levelCheck: Level = [{ topicId: 't-count', topicName: 'Counting to 100', verdict: 'solid' }]
    expect(names(buildMyMaths(input({ topics: one, levelCheck })))).toEqual(['Counting to 100'])
    expect(names(buildMyMaths(input({ gaps: [gap('Counting to 100', 'fixed')], levelCheck })))).toEqual(['Counting to 100'])
  })

  test('is not added as a filler after the check topics when nothing else is left', () => {
    const two = [topics[0]!, topics[1]!]
    const levelCheck: Level = [
      { topicId: 't-count', topicName: 'Counting to 100', verdict: 'solid' },
      { topicId: 't-add', topicName: 'Adding past 10', verdict: 'start' },
    ]
    expect(names(buildMyMaths(input({ topics: two, levelCheck })))).toEqual(['Adding past 10'])
  })

  test('every topic solid: today\'s first topic of the term, nothing else changes', () => {
    const levelCheck: Level = topics.map((t) => ({ topicId: t.id, topicName: t.name, verdict: 'solid' as const }))
    expect(buildMyMaths(input({ levelCheck }))).toEqual(buildMyMaths(input({})))
  })

  test('the lists of topics, strands and gaps do not change', () => {
    const without = buildMyMaths(input({ gaps: [gap('Length', 'practising')] }))
    const withCheck = buildMyMaths(input({ gaps: [gap('Length', 'practising')], levelCheck: check }))
    expect(withCheck.strands).toEqual(without.strands)
    expect(withCheck.gaps).toEqual(without.gaps)
  })
})

describe('words', () => {
  test('the reasons are plain and have no dash', () => {
    const reasons = buildMyMaths(input({ levelCheck: check })).suggestions.map((s) => s.reason)
    for (const r of reasons) expect(r).not.toContain(String.fromCharCode(0x2014))
  })
})
