import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// P203: the level check screen went blank in the live check. After "Jemma is writing your questions" the server said the first question was ready,
// but the screen had made its question state once, while writing, and kept it empty. The screen now takes the question and the end from what the
// server last said, and looks again with the poll that survives a failed look (P152). The router and the actions are doubles: no server, no browser.

const refresh = vi.fn()
let throwOnRefresh = false
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: () => {
      refresh()
      if (throwOnRefresh) throw new Error('503')
    },
    push: () => {},
  }),
}))
vi.mock('../app/k/level/actions', () => ({
  startLevelCheck: vi.fn(async () => ({ ok: true })),
  retryLevelCheck: vi.fn(async () => ({ ok: true })),
  answerLevel: vi.fn(async () => ({ done: null, next: null })),
}))
vi.mock('../app/k/actions', () => ({ startPractice: async () => ({ ok: true }), retryPractice: async () => ({ ok: true }) }))

import { LevelFlow, type LevelFlowProps } from '../app/k/level/LevelFlow'

const base = { firstName: 'Amina', grade: 10 }
const question = { position: 1, phase: 'try' as const, index: 1, of: 12, prompt: 'Simplify 3x + 5x', render: 'text' as const, answerKind: 'whole' as const }

beforeEach(() => {
  vi.useFakeTimers()
  refresh.mockClear()
  throwOnRefresh = false
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the level check screen follows the server', () => {
  it('shows the first question when the server says it is ready, after it showed the writing screen', () => {
    const { rerender } = render(<LevelFlow {...({ ...base, state: 'writing' } as LevelFlowProps)} />)
    expect(screen.getByText('Jemma is writing your questions.')).toBeTruthy()
    rerender(<LevelFlow {...({ ...base, state: 'ready', checkId: 'c1', question } as LevelFlowProps)} />)
    expect(screen.getByText('Question 1 of 12')).toBeTruthy()
    expect(screen.queryByText('Jemma is writing your questions.')).toBeNull()
  })

  it('shows the end when the server says the check is done, after it showed the writing screen', () => {
    const { rerender } = render(<LevelFlow {...({ ...base, state: 'writing' } as LevelFlowProps)} />)
    rerender(<LevelFlow {...({ ...base, state: 'done', first: 'Trigonometry', firstId: 't-trig' } as LevelFlowProps)} />)
    expect(screen.getByText(/All done, Amina!/)).toBeTruthy()
  })

  it('keeps the writing screen and keeps looking when a look fails', async () => {
    throwOnRefresh = true
    render(<LevelFlow {...({ ...base, state: 'writing' } as LevelFlowProps)} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100)
    })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Jemma is writing your questions.')).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(refresh.mock.calls.length).toBeGreaterThan(1)
    expect(screen.getByText('Jemma is writing your questions.')).toBeTruthy()
  })

  it('does not look at all once the first question is there', async () => {
    render(<LevelFlow {...({ ...base, state: 'ready', checkId: 'c1', question } as LevelFlowProps)} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(refresh).not.toHaveBeenCalled()
  })
})
