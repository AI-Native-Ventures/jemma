import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// P202: the end of the level check names the first topic to learn and has the Practise button for it, so the learner can start at once. The router and
// the action are doubles: no server, no browser.

const refresh = vi.fn()
const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push }) }))
vi.mock('../app/k/actions', () => ({
  startPractice: vi.fn(async () => ({ ok: true })),
  retryPractice: vi.fn(async () => ({ ok: true })),
}))

import { startPractice } from '../app/k/actions'
import { LevelDone } from '../app/k/level/_parts/LevelScreens'

beforeEach(() => {
  refresh.mockClear()
  push.mockClear()
  vi.mocked(startPractice).mockClear()
})

describe('the done screen of the level check', () => {
  it('has a Practise button for the first topic, and still a way back to My maths and to pick another topic', () => {
    render(<LevelDone firstName="Amina" first="Adding past 10" firstId="t-add" />)
    expect(screen.getByText('Your first lesson')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Practise Adding past 10' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Go to my maths' }).getAttribute('href')).toBe('/k')
    expect(screen.getByRole('link', { name: 'Pick a topic myself' }).getAttribute('href')).toBe('/k/maths')
  })

  it('a tap asks for a practice on that topic by its id and name, then sends the learner to My maths, where the card says Jemma is writing', async () => {
    render(<LevelDone firstName="Amina" first="Adding past 10" firstId="t-add" />)
    fireEvent.click(screen.getByRole('button', { name: 'Practise Adding past 10' }))
    expect(startPractice).toHaveBeenCalledWith({ topicId: 't-add', topicName: 'Adding past 10' })
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/k'))
  })

  it('a topic with no id is still asked for by its name', () => {
    render(<LevelDone firstName="Amina" first="Adding past 10" />)
    fireEvent.click(screen.getByRole('button', { name: 'Practise Adding past 10' }))
    expect(startPractice).toHaveBeenCalledWith({ topicId: undefined, topicName: 'Adding past 10' })
  })

  it('an answer that is not ok is said in plain words and the learner stays', async () => {
    vi.mocked(startPractice).mockResolvedValueOnce({ ok: false, message: 'Something went wrong. Try again.' } as never)
    render(<LevelDone firstName="Amina" first="Adding past 10" firstId="t-add" />)
    fireEvent.click(screen.getByRole('button', { name: 'Practise Adding past 10' }))
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
  })

  it('with every topic right there is no Practise button: My maths is the way on', () => {
    render(<LevelDone firstName="Amina" first={null} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Pick something new to learn in My maths.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to my maths' }).getAttribute('href')).toBe('/k')
  })

  it('has no dash, no score and no word gap', () => {
    render(<LevelDone firstName="Amina" first="Adding past 10" firstId="t-add" />)
    const words = document.body.textContent ?? ''
    expect(words).not.toContain(String.fromCharCode(0x2014))
    expect(words).not.toMatch(/\bgaps?\b|score|%/i)
  })
})
