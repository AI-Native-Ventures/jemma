'use server'

import { resolveChoice, type PracticeChoice } from '@jemma/profiling/logic'
import { loadChoiceRules } from '@jemma/profiling/orchestrator'
import { revalidatePath } from 'next/cache'
import { retryEvent, sendEvent } from '@/lib/agent'
import { lessonHasQuestions, loadLearnerSessions, myChild, newestPracticeEvent, tonightFrom } from '@/lib/data/p27'
import { allowanceFor } from '@/lib/allowance'
import { payfastEnv } from '@/lib/payfast'
import { createSupabaseAdmin } from '@/lib/supabase/admin'

export type ActionResult = { ok: true } | { ok: false; message: string }

const UNREACHED = 'Jemma could not be reached. Try again in a minute.'
const NOT_YOURS = 'Jemma cannot practise that. Pick one from your list.'
const fail = (message: string): ActionResult => ({ ok: false, message })
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * "Practise" on the learner's home and on "My maths": asks Jemma to plan and write a short practice for today. With a `choice` the learner
 * chose what to practise; it is checked here by the planner's own rule (`resolveChoice`: a topic of their map, one of their gaps or a strand of
 * their subject) before an event is sent, and the event carries the words the rule found, not the words that came in. A refused choice answers a
 * plain message and sends nothing. The learner is found the way the learner's screens find them (their own session, or a parent's device after
 * hand-over). Does nothing while a practice is being written (one event queued or running), so a second tap makes no second event: that one is kept
 * because the screens follow only the newest event and the plan takes the latest session, so two practices written at once would be told and picked
 * wrongly. Tonight's lesson is never a gate (P155): a learner who chose what to practise gets a new session for it next to tonight's lesson, which is
 * not touched (the plan and the planner make it a session of its own). Only a practice asked for with no choice still counts a lesson that is due
 * tonight as the practice, as it always did. P207: a chosen topic that already has a practice planned for today, not started, whose lesson is written,
 * sends no event: that practice is the one (the home shows it), so one topic is never written twice in a day. Never throws to the screen.
 */
export async function startPractice(choice?: PracticeChoice): Promise<ActionResult> {
  try {
    const { supabase, child } = await myChild()
    const newest = await newestPracticeEvent(child.id)
    if (await inTheWay(supabase, child.id, newest, choice !== undefined)) return done()
    if (!choice) {
      const spent = await allowanceSpent(child.id)
      if (spent) return fail(spent)
      return await ask(child.id, {})
    }
    const chosen = resolveChoice(choice, await loadChoiceRules(createSupabaseAdmin(), child.id))
    if (!chosen) return fail(NOT_YOURS)
    if (await hasUnstartedPractice(child.id, chosen)) return done()
    const spent = await allowanceSpent(child.id)
    if (spent) return fail(spent)
    return await ask(child.id, { topicName: chosen.topicName, ...(chosen.topicId ? { topicId: chosen.topicId } : {}) })
  } catch (e) {
    console.error(`practice not started: ${reasonOf(e)}`)
    return fail('Something went wrong. Try again.')
  }
}

/**
 * "Try again" on the card that says the practice could not be written: puts the newest practice back when it failed (it keeps the choice it
 * was asked with). With none to put back (the newest is over, or there is none) it starts a new one. Does nothing while a session is due or a
 * practice is being written. Never throws to the screen.
 */
export async function retryPractice(): Promise<ActionResult> {
  try {
    const { supabase, child } = await myChild()
    const newest = await newestPracticeEvent(child.id)
    if (await inTheWay(supabase, child.id, newest, false)) return done()
    if (newest?.status !== 'failed') {
      const spent = await allowanceSpent(child.id)
      if (spent) return fail(spent)
      return await ask(child.id, {})
    }
    try {
      await retryEvent(newest.id)
    } catch (e) {
      console.error(`practice ${newest.id} not delivered: ${reasonOf(e)}`)
      // The event is back to queued but the agent was not told, so nobody will pick it up: close it, and the home offers the retry again.
      await createSupabaseAdmin().from('events').update({ status: 'failed', error: reasonOf(e), finished_at: new Date().toISOString() }).eq('id', newest.id).eq('status', 'queued')
      return fail(UNREACHED)
    }
    return done()
  } catch (e) {
    console.error(`practice not retried: ${reasonOf(e)}`)
    return fail('Something went wrong. Try again.')
  }
}

/**
 * A practice is being written: then a new practice is not asked for. A session that is due tonight (the home's own rule) is in the way of a practice
 * asked for with no choice (`chosen` false: it is that practice), and never in the way of one the learner chose (P155).
 */
async function inTheWay(supabase: Awaited<ReturnType<typeof myChild>>['supabase'], childId: string, newest: { status: string } | null, chosen: boolean): Promise<boolean> {
  if (newest?.status === 'queued' || newest?.status === 'running') return true
  if (chosen) return false
  const sessions = await loadLearnerSessions(supabase, childId)
  return (await tonightFrom(supabase, sessions, newest, new Date().toISOString().slice(0, 10))) !== null
}

/**
 * P207: true when this learner already has a practice of the chosen topic that is planned for today (the day the home uses), not started, and
 * whose lesson already has questions. A lesson with no questions (being written, or the write failed) does not count, nor does a session that is
 * in progress or done. A read that fails counts as no: the practice is asked for as before.
 */
async function hasUnstartedPractice(childId: string, chosen: { topicName: string; topicId?: string | null }): Promise<boolean> {
  try {
    const admin = createSupabaseAdmin()
    const base = admin
      .from('sessions')
      .select('lesson_id')
      .eq('child_id', childId)
      .eq('status', 'planned')
      .eq('planned_for', new Date().toISOString().slice(0, 10))
      .not('lesson_id', 'is', null)
    const { data: sessions } = await (chosen.topicId ? base.eq('topic_id', chosen.topicId) : base.eq('topic_name', chosen.topicName))
    const ids = (sessions ?? []).map((s) => s.lesson_id).filter((id): id is string => !!id)
    if (ids.length === 0) return false
    const { data: lessons } = await admin.from('lessons').select('content').in('id', ids)
    return (lessons ?? []).some((l) => lessonHasQuestions(l.content))
  } catch (e) {
    console.error(`unstarted practice not read for ${childId}: ${reasonOf(e)}`)
    return false
  }
}

/**
 * P161: the sentence that refuses a practice when the learner has none left (2 a day without a plan, the family's pool of the month with one), or
 * null. Only while plans are open (the owner set PayFast's settings): before that, practice has no limit, as the landing page says. A count that
 * cannot be read lets the practice through: a learner is never held back by a fault of Jemma's.
 */
async function allowanceSpent(childId: string): Promise<string | null> {
  if (!payfastEnv()) return null
  try {
    const a = await allowanceFor(createSupabaseAdmin(), childId)
    if (a.left > 0) return null
    return a.kind === 'free' ? "That's your 2 practices for today. Come back tomorrow." : `Your family's ${a.limit} practices for this month are used.`
  } catch (e) {
    console.error(`allowance not read for ${childId}: ${reasonOf(e)}`)
    return null
  }
}

function done(): ActionResult {
  revalidatePath('/k')
  revalidatePath('/k/maths')
  return { ok: true }
}

/** A new `practice.requested` event for this learner. An event the agent was not told about is closed as failed at once, so the home shows the retry. */
async function ask(childId: string, choice: { topicId?: string; topicName?: string }): Promise<ActionResult> {
  const asked = new Date().toISOString()
  try {
    await sendEvent('practice.requested', { childId, ...choice })
  } catch (e) {
    console.error(`practice.requested for ${childId} not delivered: ${reasonOf(e)}`)
    await createSupabaseAdmin()
      .from('events')
      .update({ status: 'failed', error: reasonOf(e), finished_at: new Date().toISOString() })
      .eq('type', 'practice.requested')
      .eq('status', 'queued')
      .eq('payload->>childId', childId)
      .gte('created_at', asked)
    return fail(UNREACHED)
  }
  return done()
}
