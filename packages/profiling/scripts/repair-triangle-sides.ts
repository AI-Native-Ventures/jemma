// P204: repair the side labels of the triangles in stored lessons, WITHOUT touching a database.
//
// Reads an export file (tab separated: id, grade, topic name, lesson content as JSON, one lesson a line), applies `repairTrianglesIn` to the content of
// each lesson, and writes two files: a report (what changed, what was left alone and why) and a file of SQL, one UPDATE for each changed lesson,
// inside begin; ... commit;. This script never runs the SQL and never connects to anything: someone reads the report, then applies the SQL by hand.
//
// Run (from packages/profiling): node --import tsx scripts/repair-triangle-sides.ts <export.tsv> <report.txt> <repair.sql>
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { repairTrianglesIn, type RepairVerdict, type TriangleChange } from '../src/logic/triangle-sides'

type Row = { id: string; grade: string; topic: string; content: unknown }

/** One lesson a line: id, grade, topic and the content JSON, split at the first three tabs (the JSON holds no raw tab). */
export function parseExport(text: string): Row[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const parts = line.split('\t')
      if (parts.length < 4) throw new Error(`a line of the export has ${parts.length} columns, wanted 4: ${line.slice(0, 60)}`)
      const [id, grade, topic, ...rest] = parts
      return { id: id!, grade: grade!, topic: topic!, content: JSON.parse(rest.join('\t')) as unknown }
    })
}

const sql = (text: string) => `'${text.replace(/'/g, "''")}'`
const list = (labels: string[]) => `[${labels.map((l) => JSON.stringify(l)).join(', ')}]`

const WHY: Record<RepairVerdict, string> = {
  fixed: 'FIXED',
  fine: 'fine',
  unsure: 'UNSURE (nothing to check: a label is x, ? or a word that is not the hypotenuse)',
  stuck: 'STILL WRONG (wrong, but the opposite-corner order does not explain it, or the moved labels would still fail)',
  none: 'none',
}

const isFree = (c: TriangleChange) => c.rightAngleAt === undefined && !c.angles

const line = (c: TriangleChange) =>
  `  ${c.path}: ${WHY[c.verdict]}\n    corners ${list(c.vertices)}${c.rightAngleAt !== undefined ? `, right angle at ${c.rightAngleAt}` : ''}${c.angles ? `, angles ${JSON.stringify(c.angles)}` : ''}\n    before ${list(c.before)}${c.verdict === 'fixed' ? `\n    after  ${list(c.after)}` : ''}`

export function repairExport(rows: Row[]): { report: string; sqlFile: string; totals: Record<RepairVerdict | 'lessons' | 'lessonsChanged', number> } {
  const totals = { lessons: rows.length, lessonsChanged: 0, fixed: 0, fine: 0, unsure: 0, stuck: 0, none: 0, free: 0 }
  const sections: string[] = []
  const updates: string[] = []
  for (const row of rows) {
    const result = repairTrianglesIn(row.content)
    if (!result.changes.length) continue
    // With no right angle and no angles there is no side order to get wrong: those are counted apart and not listed.
    for (const c of result.changes) totals[c.verdict === 'unsure' && isFree(c) ? 'free' : c.verdict] += 1
    const listed = result.changes.filter((c) => c.verdict !== 'fine' && !(c.verdict === 'unsure' && isFree(c)))
    const touched = listed.length > 0
    if (result.changed) {
      totals.lessonsChanged += 1
      updates.push(`-- grade ${row.grade}, ${row.topic}\nupdate topic_lessons set content = ${sql(JSON.stringify(result.content))}::jsonb where id = ${sql(row.id)};`)
    }
    if (touched) sections.push(`lesson ${row.id}  grade ${row.grade}  ${row.topic}${result.changed ? '  (UPDATE written)' : '  (no update)'}\n${listed.map(line).join('\n')}`)
  }
  const report = [
    'P204 triangle side labels: repair report (nothing here was run against a database)',
    '',
    `lessons read: ${totals.lessons}`,
    `lessons changed (one UPDATE each): ${totals.lessonsChanged}`,
    `triangles with side labels: ${totals.fixed + totals.fine + totals.unsure + totals.stuck + totals.free}`,
    `  fixed: ${totals.fixed}`,
    `  already fine (something was checked and is right): ${totals.fine}`,
    `  left unsure (a right angle or angles, but nothing to check): ${totals.unsure}`,
    `  left still wrong (not explained by the opposite-corner order): ${totals.stuck}`,
    `  no right angle and no angles (no side order to get wrong, not listed): ${totals.free}`,
    '',
    'The ones that were already fine, and the ones with no right angle and no angles, are not listed below.',
    '',
    sections.join('\n\n'),
    '',
  ].join('\n')
  const sqlFile = [
    '-- P204: move the side labels of triangles from the opposite-corner order to the order the picture draws.',
    '-- NOT RUN. Read P204-repair-report.txt first. Every UPDATE changes only the `sides` list of a triangle inside one lesson.',
    `-- ${totals.lessonsChanged} lessons, ${totals.fixed} triangles.`,
    'begin;',
    'set local standard_conforming_strings = on;',
    ...updates,
    'commit;',
    '',
  ].join('\n')
  return { report, sqlFile, totals }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, reportPath, sqlPath] = process.argv.slice(2)
  if (!input || !reportPath || !sqlPath) throw new Error('usage: repair-triangle-sides.ts <export.tsv> <report.txt> <repair.sql>')
  const { report, sqlFile, totals } = repairExport(parseExport(readFileSync(input, 'utf8')))
  writeFileSync(reportPath, report)
  writeFileSync(sqlPath, sqlFile)
  console.log(JSON.stringify(totals))
}
