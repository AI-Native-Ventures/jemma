import { describe, expect, test } from 'vitest'
import { finishAnswer, markQuestion } from '../src/logic'

// P206: when a question rounds, an answer one either way in the last place is right too. No database, no network, no model.

type Q = { prompt?: string; answer: string; answerKind: string; unit?: string; round?: number }
const marks = (question: Q, typed: string) => markQuestion({ prompt: 'Work it out', ...question }, typed).correct

describe('one either way in the last place, only when the question sets round', () => {
  const k = { answer: '46,9', answerKind: 'number', round: 1 }

  test.each(['46,9', '47,0', '47', '46,8', '46,96', '46.9', '47.0'])('key 46,9, round 1: %j is right', (typed) => expect(marks(k, typed), typed).toBe(true))
  test.each(['47,1', '46,7', '48', '46', '4,69', '47,2'])('key 46,9, round 1: %j is wrong', (typed) => expect(marks(k, typed), typed).toBe(false))

  test('the same key without round is exact', () => {
    const plain = { answer: '46,9', answerKind: 'number' }
    expect(marks(plain, '46,9')).toBe(true)
    for (const typed of ['47,0', '47', '46,8']) expect(marks(plain, typed), typed).toBe(false)
  })

  test('a decimal question takes the rule too, and a whole one', () => {
    expect(marks({ answer: '46,9', answerKind: 'decimal', round: 1 }, '47,0')).toBe(true)
    expect(marks({ answer: '46,9', answerKind: 'decimal', round: 1 }, '47,1')).toBe(false)
    expect(marks({ answer: '12', answerKind: 'whole', round: 0 }, '13')).toBe(true)
    expect(marks({ answer: '12', answerKind: 'whole', round: 0 }, '14')).toBe(false)
  })

  test('two places: one hundredth either way, no more', () => {
    const pi = { answer: '3,14', answerKind: 'number', round: 2 }
    for (const typed of ['3,13', '3,15', '3,14159']) expect(marks(pi, typed), typed).toBe(true)
    for (const typed of ['3,12', '3,16', '3,1', '3,2']) expect(marks(pi, typed), typed).toBe(false)
  })

  test('money is still compared at the cent', () => {
    const money = { answer: 'R 15 386,42', answerKind: 'money', round: 2 }
    expect(marks(money, 'R 15 386,42')).toBe(true)
    expect(marks(money, 'R 15 386,43')).toBe(false)
    expect(marks({ answer: 'R15386,42', answerKind: 'number', unit: 'R' }, 'R 15 386,43')).toBe(false)
  })

  test('through finishAnswer with the real question: 47,0 for a key of 46,9 is right', () => {
    const real = { prompt: 'In △ABC, a = 7 cm, b = 9 cm and B = 70°. Find A correct to 1 decimal place.', answer: '46,9', answerKind: 'decimal', round: 1, unit: '°' }
    expect(finishAnswer(real, '47,0').correct).toBe(true)
    expect(finishAnswer(real, '47,0°').correct).toBe(true)
    expect(finishAnswer(real, '46,9').correct).toBe(true)
    expect(finishAnswer(real, '47,2').correct).toBe(false)
    expect(finishAnswer(real, '46,7').correct).toBe(false)
  })
})
