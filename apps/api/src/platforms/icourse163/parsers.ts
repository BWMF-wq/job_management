import type { HomeworkStatus } from '@deadline/contracts'
import type { CourseRef } from '../../common/homework.model'
import { ICOURSE_CSRF_COOKIE, ICOURSE_DEADLINE_FIELDS, ICOURSE_ENDPOINTS } from './endpoints'

type Json = Record<string, unknown>

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const toNumber = (value: unknown): number | null => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** Epoch milliseconds, epoch seconds or an ISO string; zero, negative or garbage values are null. */
export function toDate(value: unknown): Date | null {
  if (typeof value === 'string' && value.trim() !== '' && Number.isNaN(Number(value))) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const n = toNumber(value)
  if (n === null || n <= 0) return null
  return new Date(n < 1e11 ? n * 1000 : n)
}

export interface IcourseCredential {
  cookie: string
  csrfKey: string
}

/** Accepts a browser cookie string or JSON {"cookie": "..."}; the CSRF cookie is required. */
export function parseIcourseCredential(input: string | null | undefined): IcourseCredential | null {
  const text = input?.trim()
  if (!text) return null
  let cookie = text
  if (text.startsWith('{')) {
    const json = safeJson(text)
    if (!isRecord(json) || typeof json.cookie !== 'string') return null
    cookie = json.cookie
  }
  const pairs = cookie.split(';').map(part => part.trim()).filter(part => part.indexOf('=') > 0)
  let csrfKey = ''
  for (const pair of pairs) {
    const at = pair.indexOf('=')
    if (pair.slice(0, at).trim() === ICOURSE_CSRF_COOKIE) csrfKey = pair.slice(at + 1).trim()
  }
  return csrfKey ? { cookie: pairs.join('; '), csrfKey } : null
}

export interface IcourseCoursePage {
  courses: CourseRef[]
  totalPages: number
}

/** One page of the learner course panel; closed terms are skipped. Null when the call did not succeed. */
export function parseLearnedCourses(text: string, now: Date): IcourseCoursePage | null {
  const json = safeJson(text)
  if (!isRecord(json) || json.code !== 0) return null
  const result = json.result
  if (!isRecord(result)) return null

  const courses: CourseRef[] = []
  for (const item of asArray(result.result)) {
    if (!isRecord(item)) continue
    const term = item.termPanel
    if (!isRecord(term)) continue
    const courseId = toNumber(item.id)
    const termId = toNumber(term.id)
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (courseId === null || termId === null || !name) continue
    const end = toDate(term.endTime)
    if (end && end.getTime() < now.getTime()) continue
    const school = isRecord(item.schoolPanel) ? item.schoolPanel.shortName : undefined
    courses.push({
      externalId: `${courseId}_${termId}`,
      name,
      ...(typeof school === 'string' && school
        ? { sourceUrl: `${ICOURSE_ENDPOINTS.origin}${ICOURSE_ENDPOINTS.learnPage}${school}-${courseId}?tid=${termId}` }
        : {}),
    })
  }
  const pagination = isRecord(result.pagination) ? result.pagination : {}
  const totalPages = Math.max(1, toNumber(pagination.totlePageCount ?? pagination.totalPageCount) ?? 1)
  return { courses, totalPages }
}

export function decodeIcourseKey(externalId: string): { courseId: string; termId: string } | null {
  const match = /^(\d+)_(\d+)$/.exec(externalId)
  return match ? { courseId: match[1], termId: match[2] } : null
}

export type IcourseWorkKind = 'homework' | 'quiz' | 'exam'

export interface IcourseWorkItem {
  kind: IcourseWorkKind
  id: string
  title: string
  deadline: Date | null
  release: Date | null
  status: HomeworkStatus
  score?: string
}

const TEST_HOLDERS = ['test', 'objectTestVo', 'subjectiveTestVo'] as const
const RELEASE_FIELDS = ['releaseTime', 'publishTime', 'startTime'] as const

function firstDate(sources: Json[], fields: readonly string[]): Date | null {
  for (const source of sources) {
    for (const field of fields) {
      const date = toDate(source[field])
      if (date) return date
    }
  }
  return null
}

function firstNumber(sources: Json[], field: string): number | null {
  for (const source of sources) {
    const n = toNumber(source[field])
    if (n !== null) return n
  }
  return null
}

function readWorkItem(kind: IcourseWorkKind, item: unknown): IcourseWorkItem | null {
  if (!isRecord(item)) return null
  const holders = TEST_HOLDERS.map(key => item[key]).filter(isRecord)
  const sources = [...holders, item]
  const id = toNumber(item.contentId ?? item.id ?? holders[0]?.id)
  const name = [item.name, ...holders.map(holder => holder.name)]
    .find((value): value is string => typeof value === 'string' && value.trim() !== '')
  if (id === null || !name) return null

  const userScore = firstNumber(sources, 'userScore')
  const totalScore = firstNumber(sources, 'totalScore')
  const tries = firstNumber(sources, 'usedTryCount')
  const status: HomeworkStatus =
    userScore !== null ? 'graded' : tries === null ? 'unknown' : tries > 0 ? 'submitted' : 'pending'
  return {
    kind,
    id: String(id),
    title: name.trim(),
    deadline: firstDate(sources, ICOURSE_DEADLINE_FIELDS),
    release: firstDate(sources, RELEASE_FIELDS),
    status,
    ...(userScore !== null
      ? { score: totalScore !== null ? `${userScore} / ${totalScore}` : String(userScore) }
      : {}),
  }
}

/** Homework, quizzes and exams from a term structure; null when the call did not succeed. */
export function parseTermWork(text: string): IcourseWorkItem[] | null {
  const json = safeJson(text)
  if (!isRecord(json) || json.code !== 0) return null
  const result = json.result
  const term = isRecord(result) ? result.mocTermDto : null
  if (!isRecord(term)) return null

  const items: IcourseWorkItem[] = []
  const seen = new Set<string>()
  const push = (kind: IcourseWorkKind, raw: unknown) => {
    const item = readWorkItem(kind, raw)
    if (!item || seen.has(`${kind}_${item.id}`)) return
    seen.add(`${kind}_${item.id}`)
    items.push(item)
  }
  for (const chapter of asArray(term.chapters)) {
    if (!isRecord(chapter)) continue
    for (const raw of asArray(chapter.homeworks)) push('homework', raw)
    for (const raw of asArray(chapter.quizs)) push('quiz', raw)
  }
  for (const raw of asArray(term.exams)) push('exam', raw)
  return items
}
