import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HomeworksService, UNSORTED_COURSE } from '../src/homeworks/homeworks.service'

/* eslint-disable @typescript-eslint/no-explicit-any */
const base = { score: null, sourceUrl: null, syncedAt: new Date('2026-11-27T12:00:00Z') }
const rows = [
  { ...base, id: 'b', userId: 'u1', platform: 'educoder', courseKey: '数据结构', title: '实训 2', deadlineUtc: new Date('2026-11-30T10:00:00Z'), status: 'submitted', score: '100', sourceUrl: 'https://www.educoder.net/x' },
  { ...base, id: 'a', userId: 'u1', platform: 'chaoxing', courseKey: '高数', title: '第 3 章', deadlineUtc: new Date('2026-11-28T10:00:00Z'), status: 'pending' },
  { ...base, id: 'c', userId: 'u1', platform: 'icourse163', courseKey: null, title: '测验', deadlineUtc: null, status: 'weird', sourceUrl: 'javascript:alert(1)' },
  { ...base, id: 'x', userId: 'u2', platform: 'chaoxing', courseKey: '别人', title: '他人作业', deadlineUtc: null, status: 'pending' },
  { ...base, id: 'y', userId: 'u1', platform: 'unknown-platform', courseKey: 'k', title: 't', deadlineUtc: null, status: 'pending' },
]

function service() {
  const prisma = {
    homework: { findMany: async ({ where }: any) => rows.filter(row => row.userId === where.userId) },
  }
  return new HomeworksService(prisma as never)
}

test('lists only the current user homework, nearest deadline first, undated last', async () => {
  const list = await service().list('u1')
  assert.deepEqual(list.map(item => item.id), ['a', 'b', 'c'])
  assert.ok(list.every(item => item.id !== 'x'))
})

test('maps rows to DTOs with safe defaults', async () => {
  const [a, b, c] = await service().list('u1')
  assert.deepEqual(a, {
    id: 'a', title: '第 3 章', course: '高数', platform: 'chaoxing',
    deadlineUtc: '2026-11-28T10:00:00.000Z', status: 'pending', syncedAt: '2026-11-27T12:00:00.000Z',
  })
  assert.equal(b.score, '100')
  assert.equal(b.sourceUrl, 'https://www.educoder.net/x')
  assert.equal(c.course, UNSORTED_COURSE)
  assert.equal(c.status, 'unknown')
  assert.equal(c.sourceUrl, undefined)
})
