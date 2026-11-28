import { cleanup, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// P203: on the parent's page of a child on their own, the level check row led to a page that went straight back to the child's page. The frame of
// a child on their own sends every address under the child back to the page (P99); the level check's page was not in its short list of what stays.
// The page itself shows the check for a child on their own and for a school child (whose check is in the private twin). The sign-in, the database
// and the data are doubles.

const state = vi.hoisted(() => ({
  alone: false,
  pathname: '/p/child-1',
  child: { id: 'child-1', first_name: 'Kagiso', private_of: null as string | null } as { id: string; first_name: string; private_of: string | null } | null,
  own: 'child-1' as string | null,
  check: null as unknown,
  ownLookups: [] as string[],
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  usePathname: () => state.pathname,
}))
vi.mock('next/headers', () => ({ headers: async () => ({ get: (name: string) => (name === 'x-pathname' ? state.pathname : null) }) }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ userId: 'parent-1', profile: { display_name: 'Zanele M' } }) }))
vi.mock('@/lib/space', () => ({ activeTab: async () => 'profile' }))
vi.mock('@/lib/data/own-parent', () => ({ aloneOf: async () => (state.alone ? { id: 'child-1', firstName: 'Kagiso', grade: 8 } : null) }))
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdmin: () => {
    const chain: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gte', 'limit']) chain[m] = () => chain
    chain.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r)
    return { from: () => chain }
  },
}))
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServer: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is']) chain[m] = () => chain
      chain.maybeSingle = async () => ({ data: state.child ?? { first_name: 'Kagiso', grade: 8, schools: { name: 'Hillview Primary', sandbox_id: null } }, error: null })
      chain.then = (r: (v: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(r)
      return chain
    },
  }),
}))
vi.mock('@/lib/data/level', async () => {
  const real = await vi.importActual<typeof import('../lib/data/level-read')>('../lib/data/level-read')
  return {
    resultsOf: real.resultsOf,
    ownSpaceOf: async (_admin: unknown, childId: string) => {
      state.ownLookups.push(childId)
      return state.own
    },
    latestDoneLevelCheck: async (_admin: unknown, childId: string) => (childId === state.own ? state.check : null),
    levelDateText: () => 'Sat 28 Nov',
  }
})

import ParentChildLayout from '../app/p/[childId]/layout'
import LevelResultPage from '../app/p/[childId]/level/page'

const check = {
  id: 'c1',
  status: 'done',
  grade: 10,
  questions: [
    { topicId: 't-alg', topicName: 'Algebraic expressions', question: { prompt: 'Simplify 3x + 5x', answerKind: 'whole' } },
    { topicId: 't-trig', topicName: 'Trigonometry', question: { prompt: 'sin 30', answerKind: 'whole' } },
  ],
  answers: [
    { n: 1, answer: '8x', correct: true, skipped: false },
    { n: 2, answer: '', correct: false, skipped: true },
    { n: 2, answer: '', correct: false, skipped: true },
  ],
  eventId: null,
  createdAt: '2026-11-28T08:00:00Z',
  startedAt: '2026-11-28T08:00:00Z',
  finishedAt: '2026-11-28T08:09:00Z',
}

const frame = async () => render(await ParentChildLayout({ children: <p>the page</p>, params: Promise.resolve({ childId: 'child-1' }) }))
const page = async () => render(await LevelResultPage({ params: Promise.resolve({ childId: 'child-1' }) }))

beforeEach(() => {
  cleanup()
  state.alone = false
  state.pathname = '/p/child-1'
  state.child = { id: 'child-1', first_name: 'Kagiso', private_of: null }
  state.own = 'child-1'
  state.check = check
  state.ownLookups = []
})

describe('the frame of a child on their own', () => {
  beforeEach(() => {
    state.alone = true
  })

  it('lets the level check page stay, with or without a slash at the end', async () => {
    for (const path of ['/p/child-1/level', '/p/child-1/level/']) {
      state.pathname = path
      await frame()
      expect(screen.getByText('the page'), path).toBeTruthy()
      cleanup()
    }
  })

  it('still sends the other school addresses back to the child’s page', async () => {
    for (const path of ['/p/child-1/tests', '/p/child-1/learn', '/p/child-1/levels', '/p/child-1/level/extra', '/p/child-1/beyond']) {
      state.pathname = path
      await expect(frame(), path).rejects.toThrow('REDIRECT /p/child-1')
    }
  })
})

describe('the level check page for a parent', () => {
  it('shows the check of a child on their own (the child is its own record)', async () => {
    state.own = 'child-1'
    await page()
    expect(state.ownLookups).toEqual(['child-1'])
    expect(document.body.textContent).toContain('Level check · Sat 28 Nov')
    expect(document.body.textContent).toContain('Kagiso')
  })

  it('shows the check of a school child, which is in the private twin', async () => {
    state.own = 'twin-1'
    await page()
    expect(state.ownLookups).toEqual(['child-1'])
    expect(document.body.textContent).toContain('Level check · Sat 28 Nov')
  })

  it('is not found for a private workspace as a child, or when there is no finished check', async () => {
    state.child = { id: 'child-1', first_name: 'Kagiso', private_of: 'school-child' }
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND')
    state.child = { id: 'child-1', first_name: 'Kagiso', private_of: null }
    state.check = null
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
