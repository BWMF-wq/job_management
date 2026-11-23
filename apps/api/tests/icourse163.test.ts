import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Icourse163Adapter, type IcourseHttp } from '../src/platforms/icourse163/icourse163.adapter'
import {
  decodeIcourseKey,
  parseIcourseCredential,
  parseLearnedCourses,
  parseTermWork,
  toDate,
} from '../src/platforms/icourse163/parsers'
import { registerBuiltInPlatforms } from '../src/platforms/platforms.bootstrap'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'

// Synthetic fixtures shaped like real icourse163 responses (no real user data).
const NOW = new Date('2026-11-23T12:00:00Z')
const ms = (iso: string) => new Date(iso).getTime()
const COOKIE = 'NTESSTUDYSI=csrf-abc; STUDY_SESS=sess-xyz'
const LOGIN_HTML = '<html><head><title>登录</title></head><body>请先登录</body></html>'

const coursePage = (items: unknown[], totlePageCount = 1) =>
  JSON.stringify({ code: 0, result: { result: items, pagination: { pageIndex: 1, totlePageCount } } })
const COURSE_A = {
  id: 1001,
  name: '数据结构',
  schoolPanel: { name: '示例大学', shortName: 'DEMO' },
  termPanel: { id: 2001, endTime: ms('2027-01-10T00:00:00Z') },
}
const COURSE_ENDED = { id: 1002, name: '已结课', schoolPanel: { shortName: 'DEMO' }, termPanel: { id: 2002, endTime: ms('2026-06-30T00:00:00Z') } }
const COURSE_NO_TERM = { id: 1003, name: '没有学期' }
const COURSE_B = { id: 1004, name: '操作系统', termPanel: { id: 2004 } }

const TERM = JSON.stringify({
  code: 0,
  result: {
    mocTermDto: {
      chapters: [
        {
          name: '第一周',
          homeworks: [
            { contentId: 3001, name: '第一周作业', test: { deadline: ms('2026-11-30T15:59:00Z'), releaseTime: ms('2026-11-20T00:00:00Z'), usedTryCount: 0 } },
          ],
          quizs: [
            { contentId: 3002, name: '第一周测验', test: { deadline: ms('2026-11-22T15:59:00Z'), usedTryCount: 1, userScore: 8, totalScore: 10 } },
          ],
        },
        {
          name: '第二周',
          homeworks: null,
          quizs: [
            { contentId: 3003, name: '第二周测验', test: { submitEndTime: Math.floor(ms('2026-12-07T15:59:00Z') / 1000), usedTryCount: 2 } },
            { contentId: 3003, name: '重复条目', test: { usedTryCount: 0 } },
          ],
        },
        'junk',
      ],
      exams: [{ id: 3004, name: '期末考试', objectTestVo: { deadline: ms('2027-01-05T15:59:00Z') } }],
    },
  },
})

function fakeHttp(respond: (url: string, form: Record<string, string>) => string) {
  const calls: { url: string; form: Record<string, string> }[] = []
  const cookies: string[] = []
  const http: IcourseHttp = {
    async postForm(url, form) {
      calls.push({ url, form })
      return { status: 200, data: respond(url, form) }
    },
    async setCookieHeader(cookie) {
      cookies.push(cookie)
    },
  }
  return { http, calls, cookies }
}

const context = (credential?: string) => ({ userId: 'u1', connectionId: 'c1', platform: 'icourse163' as const, credential })

const courseRoute = (url: string, form: Record<string, string>) => {
  if (url.includes('getMyLearnedCoursePanelList')) {
    return form.p === '2' ? coursePage([COURSE_B], 2) : coursePage([COURSE_A, COURSE_ENDED, COURSE_NO_TERM], 2)
  }
  if (url.includes('getLastLearnedMocTermDto')) return TERM
  return LOGIN_HTML
}

test('parseIcourseCredential needs the CSRF cookie, from a raw cookie or JSON', () => {
  assert.deepEqual(parseIcourseCredential(` ${COOKIE}; `), { cookie: COOKIE, csrfKey: 'csrf-abc' })
  assert.deepEqual(parseIcourseCredential(JSON.stringify({ cookie: COOKIE })), { cookie: COOKIE, csrfKey: 'csrf-abc' })
  assert.equal(parseIcourseCredential('STUDY_SESS=only'), null)
  assert.equal(parseIcourseCredential('account:phrase'), null)
  assert.equal(parseIcourseCredential(JSON.stringify({ token: 1 })), null)
  assert.equal(parseIcourseCredential(''), null)
  assert.equal(parseIcourseCredential(undefined), null)
})

test('toDate reads epoch milliseconds, epoch seconds and ISO strings', () => {
  const expected = new Date('2026-12-01T00:00:00Z')
  assert.deepEqual(toDate(expected.getTime()), expected)
  assert.deepEqual(toDate(expected.getTime() / 1000), expected)
  assert.deepEqual(toDate(String(expected.getTime())), expected)
  assert.deepEqual(toDate('2026-12-01T08:00:00+08:00'), expected)
  assert.equal(toDate(0), null)
  assert.equal(toDate(-1), null)
  assert.equal(toDate(null), null)
  assert.equal(toDate('soon'), null)
})

test('parseLearnedCourses keeps open terms and rejects non-success payloads', () => {
  assert.deepEqual(parseLearnedCourses(coursePage([COURSE_A, COURSE_ENDED, COURSE_NO_TERM, COURSE_B], 3), NOW), {
    totalPages: 3,
    courses: [
      { externalId: '1001_2001', name: '数据结构', sourceUrl: 'https://www.icourse163.org/learn/DEMO-1001?tid=2001' },
      { externalId: '1004_2004', name: '操作系统' },
    ],
  })
  assert.deepEqual(decodeIcourseKey('1001_2001'), { courseId: '1001', termId: '2001' })
  assert.equal(decodeIcourseKey('bad'), null)
  assert.equal(parseLearnedCourses(LOGIN_HTML, NOW), null)
  assert.equal(parseLearnedCourses(JSON.stringify({ code: -1, message: 'not login' }), NOW), null)
})

test('parseTermWork reads homework, quizzes and exams with deadlines, status and score', () => {
  assert.deepEqual(parseTermWork(TERM), [
    { kind: 'homework', id: '3001', title: '第一周作业', deadline: new Date('2026-11-30T15:59:00Z'), release: new Date('2026-11-20T00:00:00Z'), status: 'pending' },
    { kind: 'quiz', id: '3002', title: '第一周测验', deadline: new Date('2026-11-22T15:59:00Z'), release: null, status: 'graded', score: '8 / 10' },
    { kind: 'quiz', id: '3003', title: '第二周测验', deadline: new Date('2026-12-07T15:59:00Z'), release: null, status: 'submitted' },
    { kind: 'exam', id: '3004', title: '期末考试', deadline: new Date('2027-01-05T15:59:00Z'), release: null, status: 'unknown' },
  ])
  assert.equal(parseTermWork(LOGIN_HTML), null)
  assert.equal(parseTermWork(JSON.stringify({ code: 0, result: {} })), null)
})

test('adapter applies the cookie, pages through courses and maps term work to homework', async () => {
  const { http, calls, cookies } = fakeHttp(courseRoute)
  const adapter = new Icourse163Adapter(context(COOKIE), { http, now: () => NOW, delayMs: 0 })
  assert.equal(await adapter.checkSession(), 'valid')
  assert.equal(await adapter.checkSession(), 'valid')
  assert.deepEqual(cookies, [COOKIE])
  assert.deepEqual(calls.map(call => call.form.p), ['1', '2'])
  assert.ok(calls.every(call => call.url.includes('csrfKey=csrf-abc')))

  const courses = await adapter.fetchCourses()
  assert.deepEqual(courses.map(course => course.externalId), ['1001_2001', '1004_2004'])

  const homeworks = await adapter.fetchHomeworks(courses[0])
  assert.deepEqual(calls[calls.length - 1].form, { termId: '2001' })
  assert.equal(homeworks.length, 4)
  assert.deepEqual(homeworks[0], {
    externalId: '2001_homework_3001',
    title: '第一周作业',
    courseKey: '数据结构',
    deadlineUtc: new Date('2026-11-30T15:59:00Z'),
    status: 'pending',
    sourceUrl: 'https://www.icourse163.org/learn/DEMO-1001?tid=2001#/learn/hw?id=3001',
    raw: { kind: 'homework', contentId: '3001', courseId: '1001', termId: '2001', releaseUtc: '2026-11-20T00:00:00.000Z' },
  })
  assert.equal(homeworks[1].status, 'graded')
  assert.equal(homeworks[1].score, '8 / 10')
  assert.equal(homeworks[1].sourceUrl, 'https://www.icourse163.org/learn/DEMO-1001?tid=2001#/learn/quiz?id=3002')
  assert.equal(homeworks[3].sourceUrl, 'https://www.icourse163.org/learn/DEMO-1001?tid=2001#/learn/examObject?id=3004')

  const plain = await adapter.fetchHomeworks(courses[1])
  assert.equal(plain[0].externalId, '2004_homework_3001')
  assert.equal(plain[0].sourceUrl, undefined)
})

test('missing, incomplete or stale cookies never reach course data', async () => {
  const none = fakeHttp(courseRoute)
  assert.equal(await new Icourse163Adapter(context(), { http: none.http, delayMs: 0 }).checkSession(), 'unknown')
  assert.equal(none.calls.length, 0)

  const noCsrf = fakeHttp(courseRoute)
  assert.equal(await new Icourse163Adapter(context('STUDY_SESS=x'), { http: noCsrf.http, delayMs: 0 }).checkSession(), 'unknown')
  assert.equal(noCsrf.calls.length, 0)

  const stale = fakeHttp(() => LOGIN_HTML)
  const adapter = new Icourse163Adapter(context(COOKIE), { http: stale.http, now: () => NOW, delayMs: 0 })
  assert.equal(await adapter.checkSession(), 'expired')
  await assert.rejects(adapter.fetchCourses(), /expired/)
  await assert.rejects(adapter.fetchHomeworks({ externalId: '1001_2001', name: 'x' }), /expired/)
  assert.equal(stale.calls.length, 1)
})

test('a login page mid-sync is a session error; other rpc failures are reported plainly', async () => {
  let term = LOGIN_HTML
  const { http } = fakeHttp((url, form) => (url.includes('getLastLearnedMocTermDto') ? term : courseRoute(url, form)))
  const adapter = new Icourse163Adapter(context(COOKIE), { http, now: () => NOW, delayMs: 0 })
  const [course] = await adapter.fetchCourses()
  await assert.rejects(adapter.fetchHomeworks(course), /登录已失效/)
  term = JSON.stringify({ code: 500, message: 'busy' })
  await assert.rejects(adapter.fetchHomeworks(course), /课程结构读取失败/)
  await assert.rejects(adapter.fetchHomeworks({ externalId: 'nope', name: 'x' }), /无法识别/)
})

test('built-in registration wires icourse163 into the sync pipeline', () => {
  const registry = new PlatformRegistry()
  registerBuiltInPlatforms(registry)
  assert.deepEqual(registry.supportedPlatforms(), ['chaoxing', 'icourse163'])
  const sync = new SyncService(registry)
  assert.equal(sync.supports('icourse163'), true)
  assert.equal(sync.supports('educoder'), false)
  assert.ok(registry.create(context(COOKIE)) instanceof Icourse163Adapter)
})
