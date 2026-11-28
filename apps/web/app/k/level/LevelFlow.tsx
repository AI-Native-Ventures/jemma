'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { useRefreshPoll } from '@/lib/use-refresh-poll'
import type { QuestionForChild } from '../session/[sessionId]/logic'
import { QuestionScreen } from '../session/_parts/QuestionScreen'
import { LevelDone, LevelFailed, LevelStart, LevelWriting } from './_parts/LevelScreens'
import { answerLevel, retryLevelCheck, startLevelCheck } from './actions'

// P163: the level check on the learner's screen. The server says where the check is (`state`); from the first question on, this screen asks the server
// for each next question and never learns an answer.

export type LevelFlowProps =
  | { state: 'start' | 'writing' | 'failed'; firstName: string; grade: number }
  | { state: 'ready'; firstName: string; grade: number; checkId: string; question: QuestionForChild }
  | { state: 'done'; firstName: string; grade: number; first: string | null; firstId?: string | null }

/** How often the page looks again while Jemma writes the questions. */
const LOOK_AGAIN_MS = 3000

export function LevelFlow(props: LevelFlowProps) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // What the learner did on this screen since the server last spoke: the next question, or the end. Before that, the screen shows what the server said
  // (P203: it used to keep what the server said on the first render, so a check that went from writing to ready showed nothing).
  const [next, setNext] = useState<QuestionForChild | null>(null)
  const [finished, setFinished] = useState<{ first: string | null; firstId?: string | null } | null>(null)
  const question = next ?? (props.state === 'ready' ? props.question : null)
  const done = finished ?? (props.state === 'done' ? { first: props.first, firstId: props.firstId ?? null } : null)

  // While Jemma writes: look again every few seconds, one look at a time. A look that fails keeps the screen and the looking going (P152, P203).
  useRefreshPoll(LOOK_AGAIN_MS, props.state === 'writing')

  const run = (act: () => Promise<{ ok: true } | { ok: false; message: string }>) =>
    start(async () => {
      try {
        const res = await act()
        if (res.ok) {
          setError(null)
          router.refresh()
        } else setError(res.message)
      } catch {
        setError('Something went wrong. Try again.')
      }
    })

  const answer = (checkId: string, q: QuestionForChild, value: string | null, seconds: number) =>
    start(async () => {
      try {
        const step = await answerLevel(checkId, q.position, value, seconds)
        setError(null)
        if (step.done) setFinished(step.done)
        else if (step.next) setNext(step.next)
      } catch {
        setError('Your answer was not saved. Try again.')
      }
    })

  if (done) return <LevelDone firstName={props.firstName} first={done.first} firstId={done.firstId ?? null} />
  if (props.state === 'start')
    return (
      <>
        <LevelStart firstName={props.firstName} grade={props.grade} pending={pending} onStart={() => run(startLevelCheck)} />
        {error ? <p role="alert" className="m-0 px-5 pb-6 text-center text-[15px] text-red-text">{error}</p> : null}
      </>
    )
  if (props.state === 'writing') return <LevelWriting />
  if (props.state === 'failed') return <LevelFailed pending={pending} onRetry={() => run(retryLevelCheck)} error={error} />
  if (props.state === 'ready' && question)
    return (
      <>
        <QuestionScreen
          key={question.position}
          q={question}
          busy={pending}
          onAnswer={(value, seconds) => answer(props.checkId, question, value, seconds)}
          note="No marks. Just do your best."
          skip={{ label: "I don't know yet", onSkip: (seconds) => answer(props.checkId, question, null, seconds) }}
        />
        {error ? <p role="alert" className="m-0 px-5 pb-6 text-center text-[15px] text-red-text">{error}</p> : null}
      </>
    )
  return null
}
