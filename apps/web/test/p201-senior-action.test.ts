// @vitest-environment node
import type { Question } from '@jemma/profiling/schemas'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AMINA_LESSON } from '../../../supabase/seed/fixtures/marked-state'

// P201: the server gives the minus key to the whole and decimal boxes of a learner of Grade 7 to 12, from the grade of the session's child, whatever the answer is.
// The database, the learner and the agent are stand-ins.

const state = vi.hoisted(() => ({
  lesson: null as unknown,
  children: undefined as unknown,
  inserted: [] as Record<string, unknown>[],
}))

vi.mock('@/lib/agent', () => ({ sendEvent: vi.fn(async () => 'event') }))
vi.mock('@/lib/topics', () => ({ loadShortLabels: async () => (name: string) => name }))
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'learner-1' } } }) },
    from: (table: string) => {
      const row =
        table === 'sessions'
          ? {
              id: 's1',
              child_id: 'c1',
              status: 'in_progress',
              lesson_id: 'l1',
              warmup: [],
              topic_id: null,
              topic_name: 'Number patterns',
              question_count: 5,
              right: null,
              minutes: null,
              finished_at: null,
              ...(state.children === undefined ? {} : { children: state.children }),
            }
          : { id: 'l1', topic_id: null, topic_name: 'Number patterns', content: state.lesson, audio_path: null }
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row, error: null }) }
      return chain
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'session_items') {
        return {
          select: () => ({ eq: async () => ({ data: [], error: null }) }),
          insert: async (row: Record<string, unknown>) => (state.inserted.push(row), { error: null }),
        }
      }
      // `events` (the paper photo) is read inside a try: a stand-in that throws is "no photo".
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import { answer, beginSession } from '../app/k/session/[sessionId]/actions'

const PATTERN: Partial<Question> = { prompt: 'Calculate: cos(240\u00b0)', answer: '-0,5', answerKind: 'decimal' }

/** The lesson of the seed with every try question replaced by `q` (the paper sheet needs five of them) and no warm-up. */
function lessonOf(q: Partial<Question>) {
  // Each question has its own prompt: the server never asks the same prompt twice in a run.
  const questions = AMINA_LESSON.questions.map((x, i) => ({ ...x, render: 'text' as const, terms: undefined, ...q, prompt: `${q.prompt} (${i + 1})` }))
  return { ...AMINA_LESSON, format: 'reading' as const, cards: [{ heading: 'h', body: 'b' }], diagram: undefined, audio: undefined, warmup: [], questions }
}

beforeEach(() => {
  state.inserted = []
  state.lesson = lessonOf(PATTERN)
  state.children = undefined
})

describe('the minus key follows the grade of the child', () => {
  it.each([7, 9, 11, 12])('a child of Grade %i: the next question and the first one have the key', async (grade) => {
    state.children = { grade }
    const { next } = await answer('s1', 1, '-0,5', 4)
    expect(next?.signed).toBe(true)
    const { lesson } = await beginSession('s1')
    expect(lesson.first?.signed).toBe(true)
    for (const q of lesson.paper ?? []) expect(q.signed).toBe(true)
  })

  it.each([1, 4, 6])('a child of Grade %i: no key', async (grade) => {
    state.children = { grade }
    const { next } = await answer('s1', 1, '-0,5', 4)
    expect(next).not.toBeNull()
    expect(next).not.toHaveProperty('signed')
  })

  it('a grade that cannot be read: no key, as before', async () => {
    for (const children of [undefined, null, {}, { grade: null }, { grade: 'eleven' }]) {
      state.children = children
      const { next } = await answer('s1', 1, '-0,5', 4)
      expect(next, JSON.stringify(children)).not.toHaveProperty('signed')
    }
  })

  it('a negative and a positive key send the same to the browser, and never the key', async () => {
    state.children = { grade: 11 }
    state.lesson = lessonOf({ ...PATTERN, answer: '0,5' })
    const positive = await beginSession('s1')
    state.lesson = lessonOf(PATTERN)
    const negative = await beginSession('s1')
    expect(JSON.stringify(negative.lesson)).toEqual(JSON.stringify(positive.lesson))
    expect(JSON.stringify(negative.lesson)).not.toContain('0,5')
  })

  it('the answer is marked as typed, with its minus', async () => {
    state.children = { grade: 11 }
    await answer('s1', 1, '-0,5', 4)
    expect(state.inserted[0]).toMatchObject({ answer: '-0,5', correct: true })
  })
})
