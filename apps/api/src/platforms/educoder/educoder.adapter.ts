import axios from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { CookieJar } from 'tough-cookie'
import type { SessionState } from '@deadline/contracts'
import type { CourseRef, RawHomework } from '../../common/homework.model'
import type { PlatformAdapter, PlatformConnectionContext } from '../platform.adapter'
import { EDUCODER_ENDPOINTS, EDUCODER_USER_AGENT } from './endpoints'
import { parseCourses, parseEducoderCredential, parseHomeworks, parseUserLogin } from './parsers'

export interface EducoderHttpResponse {
  status: number
  data: string
}

/** Minimal cookie-keeping HTTP surface the adapter needs; one instance per connection. */
export interface EducoderHttp {
  get(url: string, params?: Record<string, string | number>): Promise<EducoderHttpResponse>
  setCookieHeader(cookie: string): Promise<void>
}

export function createEducoderHttp(): EducoderHttp {
  const jar = new CookieJar()
  const client = wrapper(axios.create({
    jar,
    withCredentials: true,
    timeout: 20_000,
    maxRedirects: 5,
    responseType: 'text',
    transformResponse: [(data: unknown) => data],
    validateStatus: () => true,
    headers: { 'User-Agent': EDUCODER_USER_AGENT, Referer: `${EDUCODER_ENDPOINTS.web}/`, Origin: EDUCODER_ENDPOINTS.web },
  }))
  return {
    async get(url, params) {
      const response = await client.get(url, { params })
      return { status: response.status, data: String(response.data ?? '') }
    },
    async setCookieHeader(cookie) {
      for (const part of cookie.split(';')) {
        const pair = part.trim()
        if (!pair.includes('=')) continue
        await jar.setCookie(`${pair}; Domain=.educoder.net; Path=/`, `${EDUCODER_ENDPOINTS.web}/`)
      }
    },
  }
}

export interface EducoderAdapterOptions {
  http?: EducoderHttp
  delayMs?: number
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const SESSION_LOST = '头歌登录已失效，请更新平台凭证'
const PAGE_SIZE = 50
const MAX_PAGES = 10
const isAuthStatus = (status: number) => status === 401 || status === 403

/** Educoder (头歌) works from the browser cookie; its login form is signed and captcha-guarded. */
export class EducoderAdapter implements PlatformAdapter {
  readonly code = 'educoder' as const
  private readonly http: EducoderHttp
  private readonly delayMs: number
  private session: Promise<SessionState> | null = null
  private courses: CourseRef[] = []

  constructor(private readonly context: PlatformConnectionContext, options: EducoderAdapterOptions = {}) {
    this.http = options.http ?? createEducoderHttp()
    this.delayMs = options.delayMs ?? 300
  }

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
    if (!/^\d+$/.test(course.externalId)) throw new Error(`无法识别的头歌课程编号：${course.externalId}`)

    const homeworks: RawHomework[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      await this.pause()
      const response = await this.http.get(this.url(EDUCODER_ENDPOINTS.homeworks(course.externalId)), {
        type: 4, page, limit: PAGE_SIZE,
      })
      if (isAuthStatus(response.status)) throw new Error(SESSION_LOST)
      const parsed = parseHomeworks(response.data)
      if (!parsed) throw new Error(`头歌作业列表读取失败：${course.name}`)
      for (const item of parsed.items) {
        homeworks.push({
          externalId: `${course.externalId}_${item.id}`,
          title: item.title,
          courseKey: course.name,
          deadlineUtc: item.deadline,
          status: item.status,
          ...(item.score ? { score: item.score } : {}),
          sourceUrl: `${EDUCODER_ENDPOINTS.web}/classrooms/${course.externalId}/shixun_homework/${item.id}/detail`,
          raw: { homeworkId: item.id, courseId: course.externalId, statusText: item.statusText, startUtc: item.start?.toISOString() ?? null },
        })
      }
      if (parsed.items.length < PAGE_SIZE || page * PAGE_SIZE >= parsed.total) break
    }
    return homeworks
  }

  private url(path: string): string {
    return `${EDUCODER_ENDPOINTS.origin}${path}`
  }

  private async requireSession(): Promise<void> {
    const state = await this.checkSession()
    if (state !== 'valid') throw new Error(`头歌登录状态不可用（${state}）`)
  }

  private async establishSession(): Promise<SessionState> {
    const credential = parseEducoderCredential(this.context.credential)
    if (!credential) return 'unknown'
    await this.http.setCookieHeader(credential.cookie)

    const info = await this.http.get(this.url(EDUCODER_ENDPOINTS.userInfo))
    const login = isAuthStatus(info.status) ? null : parseUserLogin(info.data)
    if (!login) return 'expired'

    const courses: CourseRef[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (page > 1) await this.pause()
      const response = await this.http.get(this.url(EDUCODER_ENDPOINTS.userCourses(login)), {
        category: 'study', status: 'processing', page, per_page: PAGE_SIZE,
      })
      if (isAuthStatus(response.status)) return 'expired'
      const parsed = parseCourses(response.data)
      if (!parsed) return 'expired'
      courses.push(...parsed.courses)
      if (parsed.courses.length < PAGE_SIZE || page * PAGE_SIZE >= parsed.total) break
    }
    this.courses = courses
    return 'valid'
  }

  private async pause(): Promise<void> {
    if (this.delayMs > 0) await sleep(this.delayMs)
  }
}
