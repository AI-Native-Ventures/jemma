// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyMathsInput } from '@jemma/profiling/logic'

// P202: the level check steers what "My maths" suggests. The wiring in the learner's data: the newest finished check of the learner's own space is read
// on the server and only its verdicts reach buildMyMaths. The database is a stand-in: no network, no real data.

const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  fail: false,
  asked: [] as string[],
}))

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServer: async () => ({}) }))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdmin: () => ({
    from: (table: string) => {
      world.asked.push(table)
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: async () => (world.fail ? { data: null, error: { message: 'boom' } } : { data: world.rows, error: null }),
      }
      return chain
    },
  }),
}))
vi.mock('@jemma/profiling/orchestrator', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@jemma/profiling/orchestrator')>()),
  loadMyMathsInput: async (): Promise<MyMathsInput> => ({
    now: new Date('2026-11-27T10:00:00.000Z'),
    subject: 'Mathematics',
    grade: 2,
    topics: [
      { id: 't-count', name: 'Counting to 100', family: 'whole_numbers', term: 1, position: 1, prerequisiteIds: [] },
      { id: 't-add', name: 'Adding past 10', family: 'whole_numbers', term: 1, position: 2, prerequisiteIds: [] },
      { id: 't-skip', name: 'Skip counting', family: 'whole_numbers', term: 1, position: 3, prerequisiteIds: [] },
    ],
    gaps: [],
    answers: [],
    sessions: [],
    history: [],
  }),
}))

import { levelCheckFor, myMathsOf } from '../lib/data/p27'

const question = (prompt: string) => ({ prompt, render: 'text', answer: '13', answerKind: 'whole', difficulty: 1, why: 'Because.', rightWay: 'Count on.' })
const row = (over: Record<string, unknown> = {}) => ({
  id: 'lc1',
  child_id: 'child-1',
  class_id: 'class-1',
  grade: 2,
  status: 'done',
  topics: [],
  questions: [
    { topicId: 't-count', topicName: 'Counting to 100', question: question('1') },
    { topicId: 't-count', topicName: 'Counting to 100', question: question('2') },
    { topicId: 't-add', topicName: 'Adding past 10', question: question('3') },
    { topicId: 't-add', topicName: 'Adding past 10', question: question('4') },
    { topicId: 't-skip', topicName: 'Skip counting', question: question('5') },
    { topicId: 't-skip', topicName: 'Skip counting', question: question('6') },
  ],
  answers: [true, true, false, false, true, false].map((correct, i) => ({ n: i + 1, answer: 'x', correct, skipped: false, seconds: 5 })),
  event_id: null,
  created_at: '2026-11-25T10:00:00Z',
  started_at: '2026-11-25T10:01:00Z',
  finished_at: '2026-11-25T10:10:00Z',
  ...over,
})

beforeEach(() => {
  world.rows = [row()]
  world.fail = false
  world.asked = []
})

describe('what the learner\'s data reads of the level check', () => {
  it('gives the verdict of each topic in the order asked, and nothing of the questions or answers', async () => {
    const { createSupabaseAdmin } = await import('@/lib/supabase/admin')
    const verdicts = await levelCheckFor(createSupabaseAdmin(), 'child-1')
    expect(verdicts).toEqual([
      { topicId: 't-count', topicName: 'Counting to 100', verdict: 'solid' },
      { topicId: 't-add', topicName: 'Adding past 10', verdict: 'start' },
      { topicId: 't-skip', topicName: 'Skip counting', verdict: 'unsure' },
    ])
    expect(JSON.stringify(verdicts)).not.toMatch(/prompt|answer|rightWay|why/)
  })

  it('gives nothing when there is no finished check, or when the read fails', async () => {
    const { createSupabaseAdmin } = await import('@/lib/supabase/admin')
    world.rows = []
    expect(await levelCheckFor(createSupabaseAdmin(), 'child-1')).toBeUndefined()
    world.rows = [row()]
    world.fail = true
    expect(await levelCheckFor(createSupabaseAdmin(), 'child-1')).toBeUndefined()
  })
})

describe('myMathsOf', () => {
  const names = async (...args: Parameters<typeof myMathsOf>) => (await myMathsOf(...args)).suggestions.map((s) => [s.topicName, s.reason])

  it('in the learner\'s own space the check steers: start first, then too early to tell, never the solid topic', async () => {
    expect(await names('child-1', new Date('2026-11-27T10:00:00Z'), undefined, true)).toEqual([
      ['Adding past 10', 'Your level check says start here'],
      ['Skip counting', 'Your level check could not tell yet'],
    ])
    expect(world.asked).toContain('level_checks')
  })

  it('a failed read of the check gives today\'s suggestions and does not throw', async () => {
    world.fail = true
    expect(await names('child-1', new Date('2026-11-27T10:00:00Z'), undefined, true)).toEqual([['Counting to 100', 'A good next step']])
  })

  it('outside the learner\'s own space the check is not read at all', async () => {
    expect(await names('child-1', new Date('2026-11-27T10:00:00Z'))).toEqual([['Counting to 100', 'A good next step']])
    expect(await names('child-1', new Date('2026-11-27T10:00:00Z'), 'class-1', false)).toEqual([['Counting to 100', 'A good next step']])
    expect(world.asked).not.toContain('level_checks')
  })
})
