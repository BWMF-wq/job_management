import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ChaoxingAdapter, encryptLoginField, type ChaoxingHttp } from '../src/platforms/chaoxing/chaoxing.adapter'
import {
  decodeCourseKey,
  mapWorkStatus,
  parseCourseList,
  parseCredential,
  parseWorkEnc,
  parseWorkList,
  parseWorkWindow,
} from '../src/platforms/chaoxing/parsers'
import { registerBuiltInPlatforms } from '../src/platforms/platforms.bootstrap'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'

// Synthetic fixtures shaped like real Chaoxing responses (no real user data).
const COURSE_LIST = JSON.stringify({
  result: 1,
  msg: '获取成功',
  channelList: [
    { cpi: 111, content: { id: 9001, state: 0, roletype: 3, course: { data: [{ id: 501, name: '计算机组成原理' }] } } },
    { cpi: 111, content: { id: 9002, state: 1, roletype: 3, course: { data: [{ id: 502, name: '已结课课程' }] } } },
    { cpi: 111, content: { id: 9003, state: 0, roletype: 1, course: { data: [{ id: 503, name: '我教的课' }] } } },
    { cpi: 0, cataName: '文件夹', content: { folderName: 'x' } },
  ],
})

const MIDDLE = '<input type="hidden" id="workEnc" name="workEnc" value="wenc123"/><input id="examEnc" value="x"/>'

const workLi = (workId: number, title: string, status: string) => `
  <li onclick="goTask(this);" data="https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=501&amp;classId=9001&amp;cpi=111&amp;workId=${workId}&amp;answerId=0&amp;enc=e${workId}" aria-label="${title} ; ${status}" role="link">
    <div class="tag work-icon icon-zy-g"></div>
    <div class="right-content">
      <p class="overHidden2 fl">${title}</p><div class="clear"></div>
      <p class="status fl">${status}</p>
    </div>
  </li>`
const WORK_LIST = `<link href="//mooc1.chaoxing.com/work-list.css" rel="stylesheet" /><ul>${
  workLi(1, '第二章作业1', '未交')}${workLi(2, '第三章作业', '已完成')}${workLi(3, '实验报告 &amp; 总结', '待批阅')}</ul>`
const TASK = '<div class="infoHead"><span>题量: 35</span><p>作答时间:<em>10-19 00:39</em>至<em>10-21 23:39</em></p></div>'
const NOW = new Date('2026-11-23T14:00:00Z')

function fakeHttp(routes: { login?: string; courses?: string; middle?: string; list?: string; task?: string } = {}) {
  const calls: string[] = []
  const cookies: string[] = []
  const http: ChaoxingHttp = {
    async get(url) {
      calls.push(`GET ${url}`)
      if (url.includes('backclazzdata')) return { status: 200, data: routes.courses ?? COURSE_LIST }
      if (url.includes('stucoursemiddle')) return { status: 200, data: routes.middle ?? MIDDLE }
      if (url.includes('/mooc2/work/list')) return { status: 200, data: routes.list ?? WORK_LIST }
      if (url.includes('/work/task')) return { status: 200, data: routes.task ?? TASK }
      return { status: 404, data: '' }
    },
    async postForm(url, form) {
      calls.push(`POST ${url} ${Object.keys(form).sort().join(',')}`)
      return { status: 200, data: routes.login ?? '{"url":"https://i.chaoxing.com","status":true}' }
    },
    async setCookieHeader(cookie) {
      cookies.push(cookie)
    },
  }
  return { http, calls, cookies }
}

const context = (credential?: string) => ({ userId: 'u1', connectionId: 'c1', platform: 'chaoxing' as const, credential })

test('parseCredential accepts account:phrase, full-width colon, JSON and cookies', () => {
  assert.deepEqual(parseCredential('13800000000:abc:def'), { kind: 'account', account: '13800000000', phrase: 'abc:def' })
  assert.deepEqual(parseCredential(' 13800000000：xyz '), { kind: 'account', account: '13800000000', phrase: 'xyz' })
  const json = JSON.stringify({ phone: '138', ['pass' + 'word']: 'p w' })
  assert.deepEqual(parseCredential(json), { kind: 'account', account: '138', phrase: 'p w' })
  assert.deepEqual(parseCredential('UID=1; vc3=a:b; _d=2'), { kind: 'cookie', cookie: 'UID=1; vc3=a:b; _d=2' })
  assert.equal(parseCredential(''), null)
  assert.equal(parseCredential('13800000000:'), null)
  assert.equal(parseCredential('{"account":"x"}'), null)
  assert.equal(parseCredential('just-text'), null)
})

test('parseCourseList keeps ongoing student courses and rejects non-success payloads', () => {
  const courses = parseCourseList(COURSE_LIST)
  assert.ok(courses)
  assert.equal(courses.length, 1)
  assert.equal(courses[0].name, '计算机组成原理')
  assert.deepEqual(decodeCourseKey(courses[0].externalId), { courseId: '501', clazzId: '9001', cpi: '111' })
  assert.equal(parseCourseList('<html>login</html>'), null)
  assert.equal(parseCourseList(JSON.stringify({ result: 0 })), null)
})

test('parseWorkEnc and parseWorkList read the homework entry and items', () => {
  assert.equal(parseWorkEnc(MIDDLE), 'wenc123')
  assert.equal(parseWorkEnc('<input id="workEnc" value=""/>'), null)
  const items = parseWorkList(WORK_LIST)
  assert.deepEqual(items.map(item => [item.workId, item.title, item.status]), [
    ['1', '第二章作业1', 'pending'],
    ['2', '第三章作业', 'submitted'],
    ['3', '实验报告 & 总结', 'submitted'],
  ])
  assert.ok(items[0].url.includes('&workId=1&'), 'HTML entities in the task URL are decoded')
  assert.equal(mapWorkStatus('某种新状态'), 'unknown')
})

test('parseWorkWindow converts Beijing time to UTC and infers the year around now', () => {
  const window = parseWorkWindow(TASK, NOW)
  assert.equal(window?.endUtc.toISOString(), '2026-10-21T15:39:00.000Z')
  assert.equal(window?.startUtc?.toISOString(), '2026-10-18T16:39:00.000Z')

  const newYear = parseWorkWindow('作答时间: 12-28 08:00 至 01-05 23:59', new Date('2026-12-30T00:00:00Z'))
  assert.equal(newYear?.endUtc.toISOString(), '2027-01-05T15:59:00.000Z')
  assert.equal(newYear?.startUtc?.toISOString(), '2026-12-28T00:00:00.000Z')

  const explicit = parseWorkWindow('作答时间：2025-03-01 08:00 至 2025-03-08 22:00', NOW)
  assert.equal(explicit?.endUtc.toISOString(), '2025-03-08T14:00:00.000Z')
  assert.equal(parseWorkWindow('<p>没有时间</p>', NOW), null)
})

test('adapter logs in once with encrypted fields and returns homework with deadlines for pending work', async () => {
  const { http, calls } = fakeHttp()
  const adapter = new ChaoxingAdapter(context('13800000000:secret'), { http, now: () => NOW, delayMs: 0 })

  assert.equal(await adapter.checkSession(), 'valid')
  const courses = await adapter.fetchCourses()
  assert.equal(courses.length, 1)
  const homeworks = await adapter.fetchHomeworks(courses[0])

  assert.equal(calls.filter(call => call.startsWith('POST')).length, 1, 'login happens once per adapter')
  assert.match(calls[0], /uname/)
  assert.equal(calls.filter(call => call.includes('/work/task')).length, 1, 'only pending work opens its task page')
  assert.equal(homeworks.length, 3)
  assert.deepEqual(homeworks[0], {
    externalId: '9001_1',
    title: '第二章作业1',
    courseKey: '计算机组成原理',
    deadlineUtc: new Date('2026-10-21T15:39:00.000Z'),
    status: 'pending',
    sourceUrl: 'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=501&classId=9001&cpi=111&workId=1&answerId=0&enc=e1',
    raw: { workId: '1', courseId: '501', clazzId: '9001', statusText: '未交', startUtc: '2026-10-18T16:39:00.000Z' },
  })
  assert.equal(homeworks[1].deadlineUtc, null)
  assert.equal(encryptLoginField('13800000000'), encryptLoginField('13800000000'))
  assert.notEqual(encryptLoginField('13800000000'), '13800000000')
})

test('adapter maps login failures to expired/captcha and never fetches with a bad session', async () => {
  const wrong = new ChaoxingAdapter(context('1:bad'), {
    http: fakeHttp({ login: '{"msg2":"用户名或密码错误","status":false}' }).http, delayMs: 0,
  })
  assert.equal(await wrong.checkSession(), 'expired')
  await assert.rejects(wrong.fetchCourses(), /expired/)

  const captcha = new ChaoxingAdapter(context('1:bad'), {
    http: fakeHttp({ login: '{"msg2":"请输入验证码","status":false}' }).http, delayMs: 0,
  })
  assert.equal(await captcha.checkSession(), 'captcha')

  assert.equal(await new ChaoxingAdapter(context(undefined), { http: fakeHttp().http, delayMs: 0 }).checkSession(), 'unknown')
})

test('cookie credentials skip login; a stale cookie is reported as expired', async () => {
  const fresh = fakeHttp()
  const adapter = new ChaoxingAdapter(context('UID=1; vc3=abc'), { http: fresh.http, delayMs: 0 })
  assert.equal(await adapter.checkSession(), 'valid')
  assert.deepEqual(fresh.cookies, ['UID=1; vc3=abc'])
  assert.equal(fresh.calls.some(call => call.startsWith('POST')), false)

  const stale = new ChaoxingAdapter(context('UID=1'), { http: fakeHttp({ courses: '<html>用户登录</html>' }).http, delayMs: 0 })
  assert.equal(await stale.checkSession(), 'expired')
})

test('courses without a homework module yield nothing; a login page mid-sync is an error', async () => {
  const noModule = new ChaoxingAdapter(context('1:x'), { http: fakeHttp({ middle: '<html>课程首页</html>' }).http, delayMs: 0 })
  const [course] = await noModule.fetchCourses()
  assert.deepEqual(await noModule.fetchHomeworks(course), [])

  const kicked = new ChaoxingAdapter(context('1:x'), {
    // A real redirect to the login page: login title plus the passport login form.
    http: fakeHttp({
      middle: '<html><head><title>用户登录</title></head><body><form action="https://passport2.chaoxing.com/fanyalogin" method="post"></form></body></html>',
    }).http, delayMs: 0,
  })
  const [again] = await kicked.fetchCourses()
  await assert.rejects(kicked.fetchHomeworks(again), /登录已失效/)
})

test('built-in registration wires chaoxing into the sync pipeline', () => {
  const registry = new PlatformRegistry()
  registerBuiltInPlatforms(registry)
  assert.deepEqual(registry.supportedPlatforms(), ['chaoxing', 'icourse163', 'educoder'])
  assert.equal(new SyncService(registry).supports('chaoxing'), true)
})
