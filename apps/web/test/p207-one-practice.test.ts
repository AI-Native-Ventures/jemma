// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

// P207: a practice the learner chose, for a topic that already has an unstarted practice today (its lesson written), opens that one. It sends no
// new event, so a second tap does not write a second practice of one topic. The database is a double that applies the filters it is given.

type Row = Record<string, unknown>

const state = vi.hoisted(() => ({
  sessions: [] as Record<string, unknown>[],
  lessons: [] as Record<string, unknown>[],
  /** Every filter of every query, to prove what was asked. */
  queries: [] as { table: string; filters: string[] }[],
  allowanceReads: 0,
  rules: {
    mapTopics: [{ id: 't-dec', name: 'Adding decimals', family: 'decimals' }],
    gaps: [{ topicId: null, topicName: 'Mental sums' }],
    subject: 'Mathematics' as string | null,
  },
}))

const TODAY = new Date().toISOString().slice(0, 10)

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServer: async () => ({}) }))
vi.mock('@/lib/agent', () => ({ sendEvent: vi.fn(async () => 'new-event'), retryEvent: vi.fn(async () => undefined) }))
vi.mock('@/lib/payfast', () => ({ payfastEnv: () => ({ merchantId: 'm', merchantKey: 'k', passphrase: 'p', sandbox: true }) }))
vi.mock('@/lib/allowance', () => ({
  allowanceFor: async () => {
    state.allowanceReads += 1
    return { kind: 'free', left: 2, limit: 2 }
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdmin: () => ({
    from: (table: string) => {
      const filters: string[] = []
      const tests: ((r: Row) => boolean)[] = []
      const chain = {
        select: () => chain,
        update: () => chain,
        order: () => chain,
        limit: () => chain,
        gte: () => chain,
        eq: (key: string, value: unknown) => (filters.push(`${key}=${String(value)}`), tests.push((r) => r[key] === value), chain),
        not: (key: string, op: string, value: unknown) => (filters.push(`${key} not ${op} ${String(value)}`), tests.push((r) => r[key] !== value), chain),
        in: (key: string, values: unknown[]) => (filters.push(`${key} in ${values.join(',')}`), tests.push((r) => values.includes(r[key])), chain),
        then: (resolve: (v: unknown) => unknown) => {
          state.queries.push({ table, filters })
          const rows = table === 'sessions' ? state.sessions : table === 'lessons' ? state.lessons : []
          return Promise.resolve({ data: rows.filter((r) => tests.every((t) => t(r))), error: null }).then(resolve)
        },
      }
      return chain
    },
  }),
}))
vi.mock('@jemma/profiling/orchestrator', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@jemma/profiling/orchestrator')>()),
  loadChoiceRules: async () => state.rules,
}))
vi.mock('@/lib/data/p27', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/data/p27')>()),
  loadLearnerSessions: async () => [],
  tonightFrom: async () => null,
  newestPracticeEvent: async () => null,
  myChild: async () => ({ supabase: {}, child: { id: 'child-1', first_name: 'Amina' } }),
}))

import { revalidatePath } from 'next/cache'
import { sendEvent } from '@/lib/agent'
import { startPractice } from '../app/k/actions'

const session = (over: Row = {}): Row => ({
  id: 's-1',
  child_id: 'child-1',
  status: 'planned',
  planned_for: TODAY,
  topic_id: 't-dec',
  topic_name: 'Adding decimals',
  lesson_id: 'l-1',
  ...over,
})
const written = (id = 'l-1'): Row => ({ id, content: { questions: [{ id: 'q1' }] } })
const placeholder = (id = 'l-1'): Row => ({ id, content: { questions: [] } })

beforeEach(() => {
  state.sessions = []
  state.lessons = []
  state.queries = []
  state.allowanceReads = 0
  vi.mocked(sendEvent).mockClear()
  vi.mocked(revalidatePath).mockClear()
})

describe('P207: a chosen topic with an unstarted practice today', () => {
  it('sends no event, answers ok, refreshes the home and does not even read the allowance', async () => {
    state.sessions = [session()]
    state.lessons = [written()]
    expect(await startPractice({ topicName: 'adding decimals' })).toEqual({ ok: true })
    expect(sendEvent).not.toHaveBeenCalled()
    expect(state.allowanceReads).toBe(0)
    expect(revalidatePath).toHaveBeenCalledWith('/k')
    expect(revalidatePath).toHaveBeenCalledWith('/k/maths')
  })

  it('asks only for this learner, planned (not started), planned for today, the chosen topic id, with a lesson', async () => {
    state.sessions = [session()]
    state.lessons = [written()]
    await startPractice({ topicName: 'Adding decimals' })
    const q = state.queries.find((x) => x.table === 'sessions')!
    expect(q.filters).toEqual(expect.arrayContaining(['child_id=child-1', 'status=planned', `planned_for=${TODAY}`, 'topic_id=t-dec']))
    expect(q.filters.some((f) => f.startsWith('lesson_id not'))).toBe(true)
  })

  it('is matched by name when the choice has no topic id (a gap or a strand)', async () => {
    state.sessions = [session({ topic_id: null, topic_name: 'Mental sums' })]
    state.lessons = [written()]
    expect(await startPractice({ topicName: 'mental sums' })).toEqual({ ok: true })
    expect(sendEvent).not.toHaveBeenCalled()
    expect(state.allowanceReads).toBe(0)
    const q = state.queries.find((x) => x.table === 'sessions')!
    expect(q.filters).toEqual(expect.arrayContaining(['topic_name=Mental sums']))
    expect(q.filters.some((f) => f.startsWith('topic_id='))).toBe(false)
  })

  it('counts any one of several sessions of the topic whose lesson is written', async () => {
    state.sessions = [session({ id: 's-1', lesson_id: 'l-1' }), session({ id: 's-2', lesson_id: 'l-2' })]
    state.lessons = [placeholder('l-1'), written('l-2')]
    await startPractice({ topicName: 'Adding decimals' })
    expect(sendEvent).not.toHaveBeenCalled()
  })
})

describe('P207: what does not count', () => {
  it('a lesson with no questions yet (being written, or the write failed): an event is sent as today', async () => {
    state.sessions = [session()]
    state.lessons = [placeholder()]
    expect(await startPractice({ topicName: 'Adding decimals' })).toEqual({ ok: true })
    expect(sendEvent).toHaveBeenCalledTimes(1)
    expect(sendEvent).toHaveBeenCalledWith('practice.requested', { childId: 'child-1', topicName: 'Adding decimals', topicId: 't-dec' })
    expect(state.allowanceReads).toBe(1)
  })

  it('a lesson row that is missing, or a session with no lesson: an event is sent', async () => {
    state.sessions = [session({ lesson_id: 'l-gone' }), session({ id: 's-2', lesson_id: null })]
    await startPractice({ topicName: 'Adding decimals' })
    expect(sendEvent).toHaveBeenCalledTimes(1)
  })

  it('a session in progress or done: the learner may practise the topic again', async () => {
    state.lessons = [written()]
    for (const status of ['in_progress', 'done']) {
      state.sessions = [session({ status })]
      await startPractice({ topicName: 'Adding decimals' })
    }
    expect(sendEvent).toHaveBeenCalledTimes(2)
  })

  it('a session planned for another day: an event is sent', async () => {
    state.lessons = [written()]
    for (const day of ['2000-01-01', '2999-01-01']) {
      state.sessions = [session({ planned_for: day })]
      await startPractice({ topicName: 'Adding decimals' })
    }
    expect(sendEvent).toHaveBeenCalledTimes(2)
  })

  it('a session of another topic, or of another learner: an event is sent', async () => {
    state.lessons = [written()]
    state.sessions = [session({ topic_id: 't-other', topic_name: 'Adding fractions' })]
    await startPractice({ topicName: 'Adding decimals' })
    state.sessions = [session({ child_id: 'child-2' })]
    await startPractice({ topicName: 'Adding decimals' })
    expect(sendEvent).toHaveBeenCalledTimes(2)
  })

  it('a refused choice is still refused, and the sessions are not read', async () => {
    state.sessions = [session()]
    state.lessons = [written()]
    expect(await startPractice({ topicName: 'Quadratic equations' })).toMatchObject({ ok: false })
    expect(sendEvent).not.toHaveBeenCalled()
    expect(state.queries.some((q) => q.table === 'sessions')).toBe(false)
  })

  it('a practice asked for with no choice is unchanged: the sessions are not looked at', async () => {
    state.sessions = [session()]
    state.lessons = [written()]
    expect(await startPractice()).toEqual({ ok: true })
    expect(sendEvent).toHaveBeenCalledWith('practice.requested', { childId: 'child-1' })
    expect(state.queries.some((q) => q.table === 'sessions')).toBe(false)
  })

  it('a session that cannot be read does not stop the practice: it is asked for as before', async () => {
    state.sessions = new Proxy([], { get: () => { throw new Error('boom') } }) as unknown as Row[]
    expect(await startPractice({ topicName: 'Adding decimals' })).toEqual({ ok: true })
    expect(sendEvent).toHaveBeenCalledTimes(1)
  })
})
