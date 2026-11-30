// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

// P209: one render of the learner's home asked Supabase Auth for the user three times (the layout, `requireRole`, `findLearner`) and read the profile
// twice. `currentUser` and `currentProfile` are wrapped in React's `cache`, which Next keeps for one request. Outside Next `cache` remembers nothing, so
// it is a stand-in here that remembers by its arguments until a new request begins. The client counts every trip. No database, no browser.

type Memo = { forget: () => void }
const state = vi.hoisted(() => ({
  trips: [] as string[],
  memos: [] as { forget: () => void }[],
  user: { id: 'login-1' } as { id: string } | null,
  profile: { user_id: 'login-1', role: 'learner', display_name: 'Naledi Dlamini' } as { user_id: string; role: string; display_name: string } | null,
  pathname: '/k',
}))

vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R): ((...args: A) => R) => {
    const seen = new Map<string, R>()
    const memo: Memo = { forget: () => seen.clear() }
    state.memos.push(memo)
    return (...args: A) => {
      const key = JSON.stringify(args)
      if (!seen.has(key)) seen.set(key, fn(...args))
      return seen.get(key) as R
    }
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (n: string) => (n === 'x-pathname' ? state.pathname : null) }),
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdmin: () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServer: async () => ({
    auth: { getUser: async () => (state.trips.push('auth.getUser'), { data: { user: state.user } }) },
    from: (table: string) => {
      state.trips.push(`from ${table}`)
      const chain: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'is']) chain[method] = () => chain
      chain.maybeSingle = async () => ({
        data:
          table === 'profiles'
            ? state.profile
            : { id: 'child-1', school_id: 'school-1', first_name: 'Naledi', grade: 5, private_of: null, schools: { name: 'Hillview Primary', kind: 'school' } },
        error: null,
      })
      return chain
    },
  }),
}))
vi.mock('@/lib/class-join', () => ({ joinCardFor: async () => ({ kind: 'hidden' }) }))
vi.mock('@/lib/us-words-on', () => ({ usForLearner: async () => false, usForParent: async () => false }))
vi.mock('@/components/blocks', () => ({ Sidebar: () => null, TabBar: () => null }))

import { HOMES } from '../components/blocks/nav'
import { JoinClassCardContent } from '../app/k/join/JoinClassCard'
import LearnerLayout from '../app/k/layout'
import { requireRole } from '../lib/auth'
import { myChild } from '../lib/data/p27'
import { getScreenShape } from '../lib/data/own-screens'

/** A new request begins: whatever `cache` remembered is forgotten. */
const newRequest = () => state.memos.forEach((m) => m.forget())
const count = (trip: string) => state.trips.filter((t) => t === trip).length

beforeEach(() => {
  state.trips = []
  state.user = { id: 'login-1' }
  state.profile = { user_id: 'login-1', role: 'learner', display_name: 'Naledi Dlamini' }
  state.pathname = '/k'
  newRequest()
})

describe('one render of the learner home', () => {
  it('asks Supabase Auth for the user once and reads the profile once, across the layout, requireRole, findLearner and the loaders', async () => {
    await LearnerLayout({ children: null })
    await requireRole('learner')
    await myChild()
    await getScreenShape({})
    await JoinClassCardContent({ where: 'home' })
    expect(count('auth.getUser')).toBe(1)
    expect(count('from profiles')).toBe(1)
    // The child is still found, once, for the layout, the page and the loaders together.
    expect(count('from children')).toBe(1)
  })

  it('asks again in the next request: nothing is kept from one request to the next', async () => {
    await LearnerLayout({ children: null })
    const once = state.trips.length
    newRequest()
    await LearnerLayout({ children: null })
    expect(state.trips).toHaveLength(once * 2)
  })
})

describe('requireRole keeps every redirect', () => {
  it('sends a signed-out visitor to /sign-in, and reads no profile', async () => {
    state.user = null
    await expect(requireRole('learner')).rejects.toThrow('REDIRECT /sign-in')
    expect(count('from profiles')).toBe(0)
  })

  it('sends a user with no profile to /role', async () => {
    state.profile = null
    await expect(requireRole('learner')).rejects.toThrow('REDIRECT /role')
  })

  it('sends a user of another role to their own home', async () => {
    state.profile = { user_id: 'login-1', role: 'teacher', display_name: 'Mr Dlamini' }
    await expect(requireRole('learner')).rejects.toThrow(`REDIRECT ${HOMES.teacher}`)
  })

  it('answers the user id and the profile for the right role', async () => {
    const got = await requireRole('learner')
    expect(got.userId).toBe('login-1')
    expect(got.profile.display_name).toBe('Naledi Dlamini')
  })
})

describe('the learner layout, signed out and as a parent', () => {
  it('draws a public path for a signed-out child, and redirects any other to /sign-in', async () => {
    state.user = null
    state.pathname = '/k/sign-in'
    await expect(LearnerLayout({ children: null })).resolves.toBeTruthy()
    state.pathname = '/k'
    newRequest()
    await expect(LearnerLayout({ children: null })).rejects.toThrow('REDIRECT /sign-in')
  })

  it('sends a parent with no hand-over to /p, and never asks for the child before the role is known', async () => {
    state.profile = { user_id: 'login-1', role: 'parent', display_name: 'Zanele M' }
    await expect(LearnerLayout({ children: null })).rejects.toThrow('REDIRECT /p')
    expect(count('from children')).toBe(0)
    expect(count('auth.getUser')).toBe(1)
    expect(count('from profiles')).toBe(1)
  })

  it('asks for the child only after the profile, for a learner', async () => {
    await LearnerLayout({ children: null })
    expect(state.trips.indexOf('from children')).toBeGreaterThan(state.trips.indexOf('from profiles'))
  })
})
