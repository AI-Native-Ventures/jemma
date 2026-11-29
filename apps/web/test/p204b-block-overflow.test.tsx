import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BlockForChild } from '../lib/teaching'

// P204b: a long formula in a "Not this way / This way" card made the lesson 507 px wide on a 390 px phone, because a grid item will not shrink below its
// content. Both cards must be allowed to shrink (min-w-0) and each formula sits in a box that scrolls sideways (max-w-full overflow-x-auto), so the page
// never does. jsdom has no layout, so this pins the classes that do it. No database, no browser, no server.

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('../app/k/learn/actions', () => ({ answerLessonQuestion: vi.fn(), startTopicLesson: vi.fn(async () => undefined), finishTopicLesson: vi.fn(async () => undefined) }))

import { LessonBlock } from '../app/k/learn/_parts/Block'

afterEach(cleanup)

const LONG = 'cos(A - B) = cos A cos B + sin A sin B = cos(A + B) + 2 sin A sin B'
const voice = { ok: false, playing: false, onToggle: () => {} }
const show = (block: BlockForChild) =>
  render(<LessonBlock index={0} block={block} delivery="read" typeset="all" voice={voice} topicLessonId="l1" topic="Trigonometry" activeTry={null} onOpenTry={() => {}} />)

const scrollBoxes = (el: Element) => Array.from(el.querySelectorAll('div')).filter((d) => d.className.includes('overflow-x-auto'))

describe('a long formula in a mistake block scrolls inside its card', () => {
  const mistake: BlockForChild = { kind: 'mistake', wrong: LONG, right: LONG.replace('-', '+'), why: 'The sign flips.', speech: 'The sign flips.' } as BlockForChild

  it('both cards can shrink, and each formula has a box that scrolls sideways', () => {
    const { container } = show(mistake)
    const cards = Array.from(container.querySelectorAll('div.grid > div'))
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(card.className).toContain('min-w-0')
      const boxes = scrollBoxes(card)
      expect(boxes).toHaveLength(1)
      expect(boxes[0]!.className).toContain('max-w-full')
      expect(boxes[0]!.textContent).toContain('cos')
    }
  })

  it('the label of each card stays outside the scroll box', () => {
    const { container } = show(mistake)
    const cards = Array.from(container.querySelectorAll('div.grid > div'))
    expect(cards[0]!.querySelector('p')!.textContent).toBe('Not this way')
    expect(scrollBoxes(cards[0]!)[0]!.contains(cards[0]!.querySelector('p'))).toBe(false)
    expect(cards[1]!.querySelector('p')!.textContent).toBe('This way')
  })
})

describe('the worked example has the same guard on its steps and answer', () => {
  const worked: BlockForChild = {
    kind: 'worked',
    problem: 'Expand cos(A - B)',
    steps: [{ line: LONG, reason: 'Use the identity.' }],
    answer: LONG,
    answerKind: 'equation',
    speech: 'Done.',
  } as BlockForChild

  it('each step line and the answer can shrink and scroll', () => {
    const { container } = show(worked)
    const step = container.querySelector('ol li')!
    expect(step.className).toContain('min-w-0')
    expect(scrollBoxes(step)).toHaveLength(1)
    const answer = container.querySelector('[data-answer="true"]')!
    expect(answer.className).toContain('min-w-0')
    expect(scrollBoxes(answer)).toHaveLength(1)
  })
})
