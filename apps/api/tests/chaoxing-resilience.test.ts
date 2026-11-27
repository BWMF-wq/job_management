import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { looksLikeLoginPage, parseWorkEnc } from '../src/platforms/chaoxing/parsers'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'

// Synthetic fixture shaped like the newer mooc2 course page; no real values.
const NEW_LAYOUT = `<!DOCTYPE html><html lang="en"><head><title>课程主页</title>
<link rel="stylesheet" href="/assets/css/common.css"></head><body>
<a href="https://passport2.chaoxing.com/login?refer=fixture">切换账号</a>
<script>var workEnc = "fixtureEnc01";</script></body></html>`

test('looksLikeLoginPage ignores a plain passport link on a course page', () => {
  assert.equal(looksLikeLoginPage(NEW_LAYOUT), false)
  assert.equal(looksLikeLoginPage('<html><body>no homework module</body></html>'), false)
})

test('looksLikeLoginPage still detects login titles, forms and redirects', () => {
  assert.equal(looksLikeLoginPage('<html><head><title>用户登录</title></head></html>'), true)
  assert.equal(looksLikeLoginPage('<form action="https://passport2.chaoxing.com/fanyalogin" method="post"></form>'), true)
  assert.equal(looksLikeLoginPage("<script>window.location.href='https://passport2.chaoxing.com/login?refer=x'</script>"), true)
})

test('parseWorkEnc reads the enc from new-layout scripts and work-list links', () => {
  assert.equal(parseWorkEnc(NEW_LAYOUT), 'fixtureEnc01')
  assert.equal(parseWorkEnc('<a href="/mooc2/work/list?courseId=1&amp;enc=fixtureEnc02">作业</a>'), 'fixtureEnc02')
  assert.equal(parseWorkEnc('<html><body>no homework module</body></html>'), null)
})

function registryWith(fetchHomeworks: (course: { externalId: string }) => Promise<unknown[]>) {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', (context) => ({
    code: context.platform,
    checkSession: async () => 'valid' as const,
    fetchCourses: async () => [
      { externalId: 'course-a', name: '课程A' },
      { externalId: 'course-b', name: '课程B' },
    ] as never,
    fetchHomeworks: fetchHomeworks as never,
  }))
  return registry
}

const CONTEXT = {
  userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing' as const, credential: 'secret',
}

test('fetchConnection skips a failing course and keeps the others', async () => {
  const sync = new SyncService(registryWith(async (course) => {
    if (course.externalId === 'course-a') throw new Error('页面结构变化')
    return [{ externalId: 'hw-1', title: '作业1' }]
  }))
  const result = await sync.fetchConnection(CONTEXT)
  assert.equal(result.status, 'completed')
  assert.equal(result.homeworks.length, 1)
  assert.equal(result.homeworks[0]?.courseKey, 'course-b')
})

test('fetchConnection fails when every course fails', async () => {
  const sync = new SyncService(registryWith(async () => {
    throw new Error('学习通登录已失效')
  }))
  const result = await sync.fetchConnection(CONTEXT)
  assert.equal(result.status, 'failed')
  assert.match(result.error ?? '', /登录已失效/)
})
