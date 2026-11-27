import type { EducoderHttp, EducoderHttpResponse } from './educoder.adapter'
import { EDUCODER_ENDPOINTS, EDUCODER_USER_AGENT } from './endpoints'

/**
 * The educoder web app signs its data API calls in the page (X-EDU-Signature/X-EDU-Timestamp);
 * plain requests to the course and homework lists are rejected with status -102.
 * Instead of copying that signing, we open the matching page in a headless browser with the
 * user's cookie and read the JSON the page itself receives.
 */
export interface EducoderPagePlan {
  page: string
  match: RegExp
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Maps a data API URL to the web page that loads it; null for endpoints that work without a signature. */
export function pageForApi(url: string): EducoderPagePlan | null {
  const path = url.startsWith(EDUCODER_ENDPOINTS.origin) ? url.slice(EDUCODER_ENDPOINTS.origin.length) : url
  const courses = /^\/users\/([^/?#]+)\/courses\.json$/.exec(path)
  if (courses) {
    return {
      page: `${EDUCODER_ENDPOINTS.web}/users/${courses[1]}/classrooms`,
      match: new RegExp(`/api/users/${escapeRegExp(courses[1])}/courses\\.json$`),
    }
  }
  const homeworks = /^\/courses\/(\d+)\/homework_commons\.json$/.exec(path)
  if (homeworks) {
    return {
      page: `${EDUCODER_ENDPOINTS.web}/classrooms/${homeworks[1]}/shixun_homework`,
      match: new RegExp(`/api/courses/${homeworks[1]}/homework_commons\\.json$`),
    }
  }
  return null
}

export interface EducoderBrowserHttpOptions {
  executablePath: string
  /** Closes the browser after this much idle time. */
  idleMs?: number
  timeoutMs?: number
}

type Browser = import('playwright-core').Browser
type BrowserContext = import('playwright-core').BrowserContext

export function createEducoderBrowserHttp(options: EducoderBrowserHttpOptions): EducoderHttp {
  const idleMs = options.idleMs ?? 15_000
  const timeoutMs = options.timeoutMs ?? 30_000
  let cookie = ''
  let browser: Browser | null = null
  let context: BrowserContext | null = null
  let idle: NodeJS.Timeout | null = null
  let inFlight = 0

  const shutdown = async () => {
    if (inFlight > 0) return
    const current = browser
    browser = null
    context = null
    if (current) await current.close().catch(() => undefined)
  }
  const cancelIdle = () => {
    if (idle) clearTimeout(idle)
    idle = null
  }
  // The idle timer only runs while nothing is in flight, so it never closes a page mid-request.
  const scheduleIdle = () => {
    cancelIdle()
    if (inFlight > 0) return
    idle = setTimeout(() => void shutdown(), idleMs)
    idle.unref?.()
  }
  const ensureContext = async (): Promise<BrowserContext> => {
    if (context) return context
    const { chromium } = await import('playwright-core')
    browser = await chromium.launch({
      executablePath: options.executablePath,
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
    })
    context = await browser.newContext({ locale: 'zh-CN', userAgent: EDUCODER_USER_AGENT })
    const pairs = cookie.split(';').map(part => part.trim()).filter(part => part.includes('='))
    await context.addCookies(pairs.map(pair => {
      const at = pair.indexOf('=')
      return { name: pair.slice(0, at), value: pair.slice(at + 1), domain: '.educoder.net', path: '/' }
    }))
    return context
  }

  const plainGet = async (url: string, params?: Record<string, string | number>): Promise<EducoderHttpResponse> => {
    const target = new URL(url)
    for (const [key, value] of Object.entries(params ?? {})) target.searchParams.set(key, String(value))
    const response = await fetch(target, {
      headers: { Cookie: cookie, 'User-Agent': EDUCODER_USER_AGENT, Referer: `${EDUCODER_ENDPOINTS.web}/`, Origin: EDUCODER_ENDPOINTS.web },
      signal: AbortSignal.timeout(timeoutMs),
    })
    return { status: response.status, data: await response.text() }
  }

  const pageGet = async (plan: EducoderPagePlan): Promise<EducoderHttpResponse> => {
    const page = await (await ensureContext()).newPage()
    try {
      // Attach the handler now: a rejection while goto() is pending must not become unhandled.
      const waiter = page.waitForResponse(response => {
        try { return plan.match.test(new URL(response.url()).pathname) } catch { return false }
      }, { timeout: timeoutMs }).catch(() => null)
      await page.goto(plan.page, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => undefined)
      const response = await waiter
      if (response) {
        const data = await response.text().catch(() => null)
        if (data !== null) return { status: response.status(), data }
      }
      // No data call: the page sent us to login (session gone) or never loaded.
      return { status: /\/login/.test(page.url()) ? 401 : 504, data: '' }
    } finally {
      await page.close().catch(() => undefined)
    }
  }

  return {
    async setCookieHeader(value) {
      cookie = value
      cancelIdle()
      await shutdown()
    },
    async get(url, params) {
      cancelIdle()
      inFlight++
      try {
        const plan = pageForApi(url)
        return plan ? await pageGet(plan) : await plainGet(url, params)
      } finally {
        inFlight--
        scheduleIdle()
      }
    },
  }
}
