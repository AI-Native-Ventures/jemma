import { fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { finishAnswer } from '@jemma/profiling/logic'
import type { Question } from '@jemma/profiling/schemas'
import { FractionBar } from '../components/diagrams'
import { Sidebar } from '../components/blocks/Sidebar'
import { SpaceHeader } from '../components/blocks/SpaceHeader'
import { QuestionScreen } from '../app/k/session/_parts/QuestionScreen'
import { isSeniorGrade, stripQuestion, type QuestionForChild } from '../app/k/session/[sessionId]/logic'
import { questionFor } from '../app/k/level/question'

vi.mock('mathlive', async () => (await import('./fake-mathlive')).fakeMathlive())
vi.mock('next/navigation', () => ({ usePathname: () => '/k' }))

// P201: three fixes found on the live app on 28 Nov 2026. react-dom only: no server, no browser, no database.

const base = { prompt: 'Calculate: cos(240°)', render: 'text' as const, difficulty: 1 as const, why: 'w', rightWay: 'r' }
const at = { position: 1, phase: 'try' as const, index: 1, of: 5 }
const DECIMAL: Question = { ...base, answer: '-0,5', answerKind: 'decimal' }
const WHOLE: Question = { ...base, prompt: 'What is 3 - 8?', answer: '-5', answerKind: 'whole' }

const src = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8')

describe('P201 fix 1: the minus key follows the grade of the lesson, never the answer', () => {
  it('Grades 7 to 12 are senior, nothing else is', () => {
    for (const g of [7, 8, 9, 10, 11, 12]) expect(isSeniorGrade(g), String(g)).toBe(true)
    for (const g of [1, 6, 0, 13, 6.5, null, undefined, 'eleven']) expect(isSeniorGrade(g), String(g)).toBe(false)
  })

  it('a short whole or decimal question of a senior grade gets the minus key (the live cos(240) question has no steps, form or picture)', () => {
    expect(stripQuestion(DECIMAL, { ...at, senior: true }).signed).toBe(true)
    expect(stripQuestion(WHOLE, { ...at, senior: true }).signed).toBe(true)
  })

  it('without the grade flag the question is as it was: no key', () => {
    expect(stripQuestion(DECIMAL, at)).not.toHaveProperty('signed')
    expect(stripQuestion(WHOLE, at)).not.toHaveProperty('signed')
  })

  it('the sign of the answer decides nothing: a positive and a negative key send the same shape', () => {
    const negative = stripQuestion({ ...DECIMAL, answer: '-0,5' }, { ...at, senior: true })
    const positive = stripQuestion({ ...DECIMAL, answer: '0,5' }, { ...at, senior: true })
    expect(positive).toEqual(negative)
    expect(JSON.stringify(negative)).not.toContain('0,5')
  })

  it('a young learner never gets the key, whatever else is said', () => {
    expect(stripQuestion(DECIMAL, { ...at, young: true, senior: true })).not.toHaveProperty('signed')
  })

  it('only a whole or a decimal gets it from the grade: a money, a fraction and a time do not', () => {
    for (const answerKind of ['money', 'fraction', 'time'] as const) {
      expect(stripQuestion({ ...base, answer: '5', answerKind }, { ...at, senior: true }), answerKind).not.toHaveProperty('signed')
    }
  })

  it('a level check takes the grade of the check', () => {
    const item = (grade: number) => questionFor({ grade, questions: [{ question: DECIMAL }] } as never, 1)
    expect(item(11)?.signed).toBe(true)
    expect(item(4)).not.toHaveProperty('signed')
  })

  it('the learner of a senior grade sees the minus key and the typed -0,5 reaches the answer with its minus', () => {
    const q: QuestionForChild = stripQuestion(DECIMAL, { ...at, senior: true })
    const onAnswer = vi.fn()
    render(<QuestionScreen q={q} busy={false} onAnswer={onAnswer} />)
    expect(screen.getByRole('button', { name: 'Minus sign' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '-0,5' } })
    expect((screen.getByLabelText('Your answer') as HTMLInputElement).value).toBe('-0,5')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onAnswer).toHaveBeenCalledWith('-0,5', expect.any(Number))
  })

  it('a minus typed on a laptop or the real minus sign U+2212 survives in a whole box and a decimal box', () => {
    for (const answerKind of ['whole', 'decimal'] as const) {
      const q = stripQuestion({ ...base, answer: '-5', answerKind }, { ...at, senior: true })
      const { unmount } = render(<QuestionScreen q={q} busy={false} onAnswer={vi.fn()} />)
      fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '−7' } })
      expect((screen.getByLabelText('Your answer') as HTMLInputElement).value, answerKind).toBe('-7')
      unmount()
    }
  })

  it('a primary screen has no minus key', () => {
    const q = stripQuestion(DECIMAL, { ...at, young: true })
    expect(renderToStaticMarkup(<QuestionScreen q={q} busy={false} onAnswer={() => {}} />)).not.toContain('Minus sign')
  })

  it('the server reads the grade of the child and hands it to the screen', () => {
    const actions = src('app/k/session/[sessionId]/actions.ts')
    expect(actions).toContain('isSeniorGrade(grade)')
    expect(actions).toContain('senior: true')
  })
})

describe('P201 fix 1: a negative answer is marked right as typed', () => {
  it.each(['-0,5', '-0.5', '−0,5', '−0.5', ' -0,5 '])('typed %j against -0.5', (typed) => {
    expect(finishAnswer({ prompt: 'Calculate: cos(240°)', answer: '-0,5', answerKind: 'decimal' }, typed).correct).toBe(true)
    expect(finishAnswer({ prompt: 'Calculate: cos(240°)', answer: '-0.5', answerKind: 'decimal' }, typed).correct).toBe(true)
  })

  it('0,5 without its minus is wrong', () => {
    expect(finishAnswer({ prompt: 'Calculate: cos(240°)', answer: '-0,5', answerKind: 'decimal' }, '0,5').correct).toBe(false)
  })

  it('a whole -5', () => {
    expect(finishAnswer({ prompt: 'What is 3 - 8?', answer: '-5', answerKind: 'whole' }, '-5').correct).toBe(true)
    expect(finishAnswer({ prompt: 'What is 3 - 8?', answer: '-5', answerKind: 'whole' }, '5').correct).toBe(false)
  })
})

describe('P201 fix 2: no bell to a page that does not exist', () => {
  const header = (extra: object = {}) => renderToStaticMarkup(<SpaceHeader name="Amina" subtitle="Grade 11" switchHref="/k" settingsHref="/k/me" {...extra} />)
  const side = (extra: object = {}) =>
    renderToStaticMarkup(<Sidebar role="learner" active="maths" label="Amina" name="Amina" subtitle="Grade 11" switchHref="/k" user={{ name: 'A', initials: 'A' }} settingsHref="/k/me" {...extra} />)

  it('with no address given, neither the header nor the sidebar draws a bell', () => {
    expect(header()).not.toContain('Notifications')
    expect(side()).not.toContain('Notifications')
    expect(header()).not.toContain('/notifications')
    expect(side()).not.toContain('/notifications')
  })

  it('a screen that gives its own address keeps its bell and its dot', () => {
    expect(header({ notificationsHref: '/p/x/notifications', unread: 2 })).toContain('href="/p/x/notifications"')
    expect(header({ notificationsHref: '/p/x/notifications', unread: 2 })).toContain('Notifications, 2 new')
    expect(side({ notificationsHref: '/t/y/notifications' })).toContain('href="/t/y/notifications"')
  })

  it('every screen that has a notifications page passes its own address, to the header and to the sidebar', () => {
    const teacher = src('app/t/[classId]/layout.tsx')
    expect(teacher.match(/notificationsHref=\{`\$\{base\}\/notifications`\}/g)).toHaveLength(2)
    const parent = src('app/p/[childId]/layout.tsx')
    expect(parent.match(/notificationsHref=\{alone \? null : `\$\{base\}\/notifications`\}/g)).toHaveLength(2)
    // The learner has no notifications page: its layout passes none, so the default (no bell) holds.
    expect(src('app/k/layout.tsx')).not.toContain('notificationsHref')
  })

  it('no default address points at a page that does not exist', () => {
    expect(src('components/blocks/SpaceHeader.tsx')).not.toContain("'/notifications'")
    expect(src('components/blocks/Sidebar.tsx')).not.toContain("'/notifications'")
  })
})

describe('P201 fix 3: the results card hugs the bars', () => {
  const viewBoxHeight = (container: HTMLElement) => Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[3])

  it('the card picture of a fraction bar is as tall as its bars need, not a fixed 190', () => {
    const one = render(<FractionBar kind="fraction_bar" variant="card" rows={[{ parts: 8, shaded: 6, label: '6/8' }]} />)
    expect(viewBoxHeight(one.container)).toBeLessThan(100)
    one.unmount()
    const two = render(<FractionBar kind="fraction_bar" variant="card" rows={[{ parts: 4, shaded: 2, label: 'A' }, { parts: 6, shaded: 3, label: 'B' }]} />)
    expect(viewBoxHeight(two.container)).toBeLessThan(140)
  })

  it('the question screen picture is the same height as before', () => {
    const q = render(<FractionBar kind="fraction_bar" variant="question" rows={[{ parts: 4, shaded: 2 }, { parts: 6, shaded: 3 }]} />)
    expect(viewBoxHeight(q.container)).toBe(130)
  })
})
