import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EducoderAdapter, type EducoderHttp } from '../src/platforms/educoder/educoder.adapter'
import {
  mapEducoderStatus,
  parseBeijingTime,
  parseCourses,
  parseEducoderCredential,
  parseHomeworks,
  parseUserLogin,
} from '../src/platforms/educoder/parsers'
import { registerBuiltInPlatforms } from '../src/platforms/platforms.bootstrap'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'

// Synthetic fixtures shaped like educoder responses (no real user data).
const COOKIE = '_educoder_session=sess-xyz; autologin_trustie=al-1'
const USER = JSON.stringify({ user_id: 7, login: 'demo_user', name: '示例' })
const GUEST = JSON.stringify({ user_id: 2, login: '', name: '游客' })
const COURSES = JSON.stringify({
  count: 2,
  courses: [
    { id: 4001, name: '数据库原理' },
    { id: 'bad', name: '无效编号' },
    { id: 4002, name: '' },
    { id: 4003, name: 'Python 程序设计' },
  ],
})
const HOMEWORKS = JSON.stringify({
  all_count: 3,
  homeworks: [
    { homework_id: 501, name: '实训一', end_time: '2026-11-30 23:59', publish_time: '2026-11-20 08:00', commit_status: '未提交' },
    { homework_id: 502, name: '实训二', end_time: '2026-11-25 12:00', commit_status: '已提交' },
    { homework_id: 503, name: '实训三', end_time: null, work_score: '95.0', commit_status: '已提交' },
    { name: '缺编号' },
  ],
})

function fakeHttp(respond: (url: string, params?: Record<string, string | number>) => { status?: number; data: string }) {
  const calls: { url: string; params?: Record<string, string | number> }[] = []
  const cookies: string[] = []
  const http: EducoderHttp = {
    async get(url, params) {
      calls.push({ url, params })
      const result = respond(url, params)
      return { status: result.status ?? 200, data: result.data }
    },
    async setCookieHeader(cookie) {
      cookies.push(cookie)
    },
  }
  return { http, calls, cookies }
}

const context = (credential?: string) => ({ userId: 'u1', connectionId: 'c1', platform: 'educoder' as const, credential })
const route = (url: string) => {
  if (url.endsWith('/users/get_user_info.json')) return { data: USER }
  if (url.endsWith('/users/demo_user/courses.json')) return { data: COURSES }
  if (url.includes('/homework_commons.json')) return { data: HOMEWORKS }
  return { status: 404, data: '<html>404</html>' }
}

test('parseEducoderCredential accepts cookies or JSON and rejects account:phrase', () => {
  assert.deepEqual(parseEducoderCredential(` ${COOKIE}; `), { cookie: COOKIE })
  assert.deepEqual(parseEducoderCredential(JSON.stringify({ cookie: COOKIE })), { cookie: COOKIE })
  assert.equal(parseEducoderCredential('account:phrase'), null)
  assert.equal(parseEducoderCredential('plain text'), null)
  assert.equal(parseEducoderCredential(JSON.stringify({ token: 1 })), null)
  assert.equal(parseEducoderCredential(''), null)
  assert.equal(parseEducoderCredential(undefined), null)
})

test('user, course and homework parsers read the payloads and reject the rest', () => {
  assert.equal(parseUserLogin(USER), 'demo_user')
  assert.equal(parseUserLogin(JSON.stringify({ user: { login: 'nested' } })), 'nested')
  assert.equal(parseUserLogin(GUEST), null)
  assert.equal(parseUserLogin('<html>'), null)

  assert.deepEqual(parseCourses(COURSES), {
    total: 2,
    courses: [
      { externalId: '4001', name: '数据库原理', sourceUrl: 'https://www.educoder.net/classrooms/4001' },
      { externalId: '4003', name: 'Python 程序设计', sourceUrl: 'https://www.educoder.net/classrooms/4003' },
    ],
  })
  assert.equal(parseCourses(JSON.stringify({ status: -1 })), null)

  const parsed = parseHomeworks(HOMEWORKS)
  assert.equal(parsed?.total, 3)
  assert.deepEqual(parsed?.items.map(item => [item.id, item.status, item.deadline?.toISOString() ?? null, item.score ?? null]), [
    ['501', 'pending', '2026-11-30T15:59:00.000Z', null],
    ['502', 'submitted', '2026-11-25T04:00:00.000Z', null],
    ['503', 'graded', null, '95.0'],
  ])
  assert.equal(parseHomeworks('<html>'), null)
})

test('parseBeijingTime and mapEducoderStatus', () => {
  assert.equal(parseBeijingTime('2026-01-01 00:00')?.toISOString(), '2025-12-31T16:00:00.000Z')
  assert.equal(parseBeijingTime('2026/3/5 9:30:15')?.toISOString(), '2026-03-05T01:30:15.000Z')
  assert.equal(parseBeijingTime('2026-03-05T09:30:00+08:00')?.toISOString(), '2026-03-05T01:30:00.000Z')
  assert.equal(parseBeijingTime(''), null)
  assert.equal(parseBeijingTime('soon'), null)
  assert.equal(mapEducoderStatus({ commit_status: '未提交' }), 'pending')
  assert.equal(mapEducoderStatus({ commit_status: '延时提交' }), 'submitted')
  assert.equal(mapEducoderStatus({ work_score: '--', commit_status: '已提交' }), 'submitted')
  assert.equal(mapEducoderStatus({ work_score: 80 }), 'graded')
  assert.equal(mapEducoderStatus({}), 'unknown')
})

test('adapter applies the cookie, resolves the login and maps homework', async () => {
  const { http, calls, cookies } = fakeHttp(route)
  const adapter = new EducoderAdapter(context(COOKIE), { http, delayMs: 0 })
  assert.equal(await adapter.checkSession(), 'valid')
  assert.equal(await adapter.checkSession(), 'valid')
  assert.deepEqual(cookies, [COOKIE])
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1].params, { category: 'study', status: 'processing', page: 1, per_page: 50 })

  const courses = await adapter.fetchCourses()
  assert.deepEqual(courses.map(course => course.externalId), ['4001', '4003'])
  const homeworks = await adapter.fetchHomeworks(courses[0])
  assert.equal(calls[calls.length - 1].url, 'https://data.educoder.net/api/courses/4001/homework_commons.json')
  assert.equal(homeworks.length, 3)
  assert.deepEqual(homeworks[0], {
    externalId: '4001_501',
    title: '实训一',
    courseKey: '数据库原理',
    deadlineUtc: new Date('2026-11-30T15:59:00Z'),
    status: 'pending',
    sourceUrl: 'https://www.educoder.net/classrooms/4001/shixun_homework/501/detail',
    raw: { homeworkId: '501', courseId: '4001', statusText: '未提交', startUtc: '2026-11-20T00:00:00.000Z' },
  })
  assert.equal(homeworks[2].score, '95.0')
})

test('missing or stale cookies never reach course data; mid-sync 401 is a session error', async () => {
  const none = fakeHttp(route)
  assert.equal(await new EducoderAdapter(context('account:phrase'), { http: none.http, delayMs: 0 }).checkSession(), 'unknown')
  assert.equal(none.calls.length, 0)

  const guest = fakeHttp(url => (url.endsWith('get_user_info.json') ? { data: GUEST } : route(url)))
  const stale = new EducoderAdapter(context(COOKIE), { http: guest.http, delayMs: 0 })
  assert.equal(await stale.checkSession(), 'expired')
  await assert.rejects(stale.fetchCourses(), /expired/)
  assert.equal(guest.calls.length, 1)

  const denied = fakeHttp(url => (url.includes('homework_commons') ? { status: 401, data: '{}' } : route(url)))
  const adapter = new EducoderAdapter(context(COOKIE), { http: denied.http, delayMs: 0 })
  const [course] = await adapter.fetchCourses()
  await assert.rejects(adapter.fetchHomeworks(course), /登录已失效/)
  await assert.rejects(adapter.fetchHomeworks({ externalId: 'x', name: 'x' }), /无法识别/)
})

test('built-in registration wires educoder into the sync pipeline', () => {
  const registry = new PlatformRegistry()
  registerBuiltInPlatforms(registry)
  assert.equal(new SyncService(registry).supports('educoder'), true)
  assert.ok(registry.create(context(COOKIE)) instanceof EducoderAdapter)
})
