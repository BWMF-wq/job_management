import axios from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { CookieJar } from 'tough-cookie'
import type { SessionState } from '@deadline/contracts'
import type { CourseRef, RawHomework } from '../../common/homework.model'
import type { PlatformAdapter, PlatformConnectionContext } from '../platform.adapter'
import { ICOURSE_ENDPOINTS, ICOURSE_USER_AGENT } from './endpoints'
import {
  decodeIcourseKey,
  parseIcourseCredential,
  parseLearnedCourses,
  parseTermWork,
  safeJson,
  type IcourseWorkKind,
} from './parsers'

export interface IcourseHttpResponse {
  status: number
  data: string
}

/** Minimal cookie-keeping HTTP surface the adapter needs; one instance per connection. */
export interface IcourseHttp {
  postForm(url: string, form: Record<string, string>): Promise<IcourseHttpResponse>
  setCookieHeader(cookie: string): Promise<void>
}

export function createIcourseHttp(): IcourseHttp {
  const jar = new CookieJar()
  const client = wrapper(axios.create({
    jar,
    withCredentials: true,
    timeout: 20_000,
    maxRedirects: 5,
    responseType: 'text',
    transformResponse: [(data: unknown) => data],
    validateStatus: () => true,
    headers: { 'User-Agent': ICOURSE_USER_AGENT },
  }))
  return {
    async postForm(url, form) {
      const response = await client.post(url, new URLSearchParams(form).toString(), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Origin: ICOURSE_ENDPOINTS.origin,
          Referer: `${ICOURSE_ENDPOINTS.origin}/home.htm`,
        },
      })
      return { status: response.status, data: String(response.data ?? '') }
    },
    async setCookieHeader(cookie) {
      for (const part of cookie.split(';')) {
        const pair = part.trim()
        if (!pair.includes('=')) continue
        await jar.setCookie(`${pair}; Domain=.icourse163.org; Path=/`, `${ICOURSE_ENDPOINTS.origin}/`)
      }
    },
  }
}

export interface Icourse163AdapterOptions {
  http?: IcourseHttp
  now?: () => Date
  /** Pause between requests, to stay polite to the platform. */
  delayMs?: number
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const SESSION_LOST = '中国大学MOOC登录已失效，请更新平台凭证'
const COURSE_PAGE_SIZE = 20
const MAX_COURSE_PAGES = 20
const HASH_ROUTE: Record<IcourseWorkKind, string> = { homework: 'hw', quiz: 'quiz', exam: 'examObject' }

/**
 * icourse163 web login uses RSA plus a slider captcha, so this adapter works from the browser
 * cookie (it must include NTESSTUDYSI, the CSRF key) and never handles an account phrase.
 */
export class Icourse163Adapter implements PlatformAdapter {
  readonly code = 'icourse163' as const
  private readonly http: IcourseHttp
  private readonly now: () => Date
  private readonly delayMs: number
  private session: Promise<SessionState> | null = null
  private courses: CourseRef[] = []
  private csrfKey = ''

  constructor(private readonly context: PlatformConnectionContext, options: Icourse163AdapterOptions = {}) {
    this.http = options.http ?? createIcourseHttp()
    this.now = options.now ?? (() => new Date())
    this.delayMs = options.delayMs ?? 300
  }

  /** Applies the cookie once per adapter and confirms it by loading the learner course list. */
  checkSession(): Promise<SessionState> {
    this.session ??= this.establishSession()
    return this.session
  }

  async fetchCourses(): Promise<CourseRef[]> {
    await this.requireSession()
    return [...this.courses]
  }

  async fetchHomeworks(course: CourseRef): Promise<RawHomework[]> {
    await this.requireSession()
    const key = decodeIcourseKey(course.externalId)
    if (!key) throw new Error(`无法识别的中国大学MOOC课程编号：${course.externalId}`)

    await this.pause()
    const response = await this.http.postForm(this.rpcUrl(ICOURSE_ENDPOINTS.termDto), { termId: key.termId })
    const items = parseTermWork(response.data)
    if (!items) {
      if (safeJson(response.data) === null) throw new Error(SESSION_LOST)
      throw new Error(`中国大学MOOC课程结构读取失败：${course.name}`)
    }
    return items.map(item => ({
      externalId: `${key.termId}_${item.kind}_${item.id}`,
      title: item.title,
      courseKey: course.name,
      deadlineUtc: item.deadline,
      status: item.status,
      ...(item.score ? { score: item.score } : {}),
      ...(course.sourceUrl ? { sourceUrl: `${course.sourceUrl}#/learn/${HASH_ROUTE[item.kind]}?id=${item.id}` } : {}),
      raw: {
        kind: item.kind,
        contentId: item.id,
        courseId: key.courseId,
        termId: key.termId,
        releaseUtc: item.release?.toISOString() ?? null,
      },
    }))
  }

  private rpcUrl(path: string): string {
    return `${ICOURSE_ENDPOINTS.origin}${path}?csrfKey=${encodeURIComponent(this.csrfKey)}`
  }

  private async requireSession(): Promise<void> {
    const state = await this.checkSession()
    if (state !== 'valid') throw new Error(`中国大学MOOC登录状态不可用（${state}）`)
  }

  private async establishSession(): Promise<SessionState> {
    const credential = parseIcourseCredential(this.context.credential)
    if (!credential) return 'unknown'
    this.csrfKey = credential.csrfKey
    await this.http.setCookieHeader(credential.cookie)

    const courses: CourseRef[] = []
    let totalPages = 1
    for (let page = 1; page <= Math.min(totalPages, MAX_COURSE_PAGES); page++) {
      if (page > 1) await this.pause()
      const response = await this.http.postForm(this.rpcUrl(ICOURSE_ENDPOINTS.learnedCoursePanel), {
        type: '30',
        p: String(page),
        psize: String(COURSE_PAGE_SIZE),
        courseType: '1',
      })
      const parsed = parseLearnedCourses(response.data, this.now())
      if (!parsed) return 'expired'
      courses.push(...parsed.courses)
      totalPages = parsed.totalPages
    }
    this.courses = courses
    return 'valid'
  }

  private async pause(): Promise<void> {
    if (this.delayMs > 0) await sleep(this.delayMs)
  }
}
