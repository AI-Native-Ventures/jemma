import type { JemmaDb } from '@jemma/profiling/db'
import { levelResults, type LevelTopic, type LevelTopicResult } from '@jemma/profiling/logic'
import { LevelAnswersSchema, LevelQuestionsSchema, LevelTopicsSchema, type LevelAnswerRecord, type Question } from '@jemma/profiling/schemas'

// P163: how a level check is read, on the server with the service role (its questions hold their answers, so no learner and no parent reads the table).
// This file holds only the readers, so the learner's data (`p27`) can use them without a loop: `level.ts` re-exports all of it.

export type LevelStatus = 'writing' | 'ready' | 'done' | 'failed'
export type LevelCheck = {
  id: string
  childId: string
  classId: string | null
  grade: number | null
  status: LevelStatus
  topics: LevelTopic[]
  questions: { topicId: string | null; topicName: string; question: Question }[]
  answers: LevelAnswerRecord[]
  eventId: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

const COLUMNS = 'id, child_id, class_id, grade, status, topics, questions, answers, event_id, created_at, started_at, finished_at'

type Row = {
  id: string
  child_id: string
  class_id: string | null
  grade: number | null
  status: string
  topics: unknown
  questions: unknown
  answers: unknown
  event_id: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

const STATUSES: LevelStatus[] = ['writing', 'ready', 'done', 'failed']

/** A row as the screens use it. A part that does not parse is empty, so a broken row reads as a check that has to be written again. */
export function levelCheckOf(row: Row): LevelCheck {
  const topics = LevelTopicsSchema.safeParse(row.topics)
  const questions = LevelQuestionsSchema.safeParse(row.questions)
  const answers = LevelAnswersSchema.safeParse(row.answers)
  return {
    id: row.id,
    childId: row.child_id,
    classId: row.class_id,
    grade: row.grade,
    status: STATUSES.includes(row.status as LevelStatus) ? (row.status as LevelStatus) : 'failed',
    topics: topics.success ? topics.data : [],
    questions: questions.success ? questions.data : [],
    answers: answers.success ? answers.data : [],
    eventId: row.event_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  }
}

/** The newest level check of a child, or null. */
export async function latestLevelCheck(admin: JemmaDb, childId: string): Promise<LevelCheck | null> {
  const { data, error } = await admin.from('level_checks').select(COLUMNS).eq('child_id', childId).order('created_at', { ascending: false }).limit(1)
  if (error) throw new Error(error.message)
  const row = data?.[0] as Row | undefined
  return row ? levelCheckOf(row) : null
}

/** The newest finished level check of a child, or null. */
export async function latestDoneLevelCheck(admin: JemmaDb, childId: string): Promise<LevelCheck | null> {
  const { data, error } = await admin.from('level_checks').select(COLUMNS).eq('child_id', childId).eq('status', 'done').order('finished_at', { ascending: false }).limit(1)
  if (error) throw new Error(error.message)
  const row = data?.[0] as Row | undefined
  return row ? levelCheckOf(row) : null
}

/** What a check found, from its answers: the result of each topic, in the order the topics were asked. */
export function resultsOf(check: LevelCheck): LevelTopicResult[] {
  return levelResults(
    check.answers.flatMap((a) => {
      const q = check.questions[a.n - 1]
      return q ? [{ topicId: q.topicId, topicName: q.topicName, correct: a.correct, skipped: a.skipped }] : []
    }),
  )
}
