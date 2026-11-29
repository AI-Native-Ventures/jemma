import { describe, expect, test } from 'vitest'
import { retryFeedback } from '../src/jobs/cloud/write-lesson'
import type { Lesson, Question } from '../src/schemas/lesson'

// P206: a lesson whose teaching-step picture is wrong is sent back to the model with the reason, inside the same regeneration the bad answers use. No database, no model.

const question = (over: Partial<Question> = {}): Question => ({
  prompt: 'Find the side marked a.',
  render: 'text',
  answer: '55',
  answerKind: 'number',
  steps: ['Use the sine rule.', 'a = 55'],
  difficulty: 2,
  why: 'The sine rule links each side to the angle opposite it.',
  rightWay: 'a = 55',
  ...over,
})
const lesson = (over: Record<string, unknown> = {}): Lesson => ({ warmup: [], questions: [question(), question()], ...over }) as unknown as Lesson

const triangle = (sides: string[]) => ({ kind: 'triangle', vertices: ['A', 'B', 'C'], sides })
const step = (diagram: unknown) => ({ caption: 'c', diagram })
const chord = { kind: 'shape_2d', shape: 'circle', labels: ['Chord AB'] }

describe('retryFeedback: what the model is told when its lesson must be written again', () => {
  test('a clean lesson needs no retry', () => {
    expect(retryFeedback(lesson())).toBeNull()
    expect(retryFeedback(lesson({ diagram: { steps: [step(triangle(['c', 'a', 'b']))] } }))).toBeNull()
  })

  test('a step with a, b, c on the wrong sides names the rule and the right place', () => {
    const text = retryFeedback(lesson({ diagram: { steps: [step(triangle(['a', 'b', 'c']))] } }))!
    expect(text).toContain('A picture of the lesson must make sense: diagram step 1: side a is opposite corner A, so it goes in sides[1] (from B to C)')
    expect(text).toContain('Write the whole lesson again')
    expect(text.endsWith('corner 0.')).toBe(true)
  })

  test('only a bad step: it does not say answers cannot be marked', () => {
    const text = retryFeedback(lesson({ diagram: { steps: [step(triangle(['a', 'b', 'c']))] } }))!
    expect(text).not.toContain('cannot be marked')
    expect(text).not.toContain('markable')
  })

  test('a plain shape_2d circle labelled Chord AB gives the circle message, and the step number', () => {
    const text = retryFeedback(lesson({ diagram: { steps: [step(triangle(['c', 'a', 'b'])), step(chord)] } }))!
    expect(text).toContain('diagram step 2: a shape_2d circle draws only a circle')
    expect(text).toContain('use circle_figure')
  })

  test('a bad contrast picture is named too', () => {
    const text = retryFeedback(lesson({ diagram: { steps: [step(triangle(['c', 'a', 'b']))], contrast: { diagram: triangle(['a', 'b', 'c']) } } }))!
    expect(text).toContain('diagram contrast: side a is opposite corner A')
  })

  test('bad answers only: the feedback is the one the job always gave', () => {
    const text = retryFeedback(lesson({ questions: [question(), question({ answerKind: 'whole', answer: 'not a number' })] }))!
    expect(text).toBe('\n\nYour last answer had answers that cannot be marked: question 2. Write the whole lesson again with a single markable answer for each.')
  })

  test('bad answers and a bad step: both are given', () => {
    const text = retryFeedback(lesson({ questions: [question({ answerKind: 'whole', answer: 'not a number' })], diagram: { steps: [step(triangle(['a', 'b', 'c']))] } }))!
    expect(text).toContain('answers that cannot be marked: question 1')
    expect(text).toContain('A picture of the lesson must make sense: diagram step 1: side a is opposite corner A')
  })

  test('a Grade 1 to 6 lesson (no senior question) is never sent back for a step picture', () => {
    const primary = question({ steps: undefined, answerKind: 'whole', answer: '5' })
    expect(retryFeedback(lesson({ questions: [primary], diagram: { steps: [step(triangle(['a', 'b', 'c']))] } }))).toBeNull()
  })
})
