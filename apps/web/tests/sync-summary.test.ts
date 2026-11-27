import { expect, it } from 'vitest'
import { latestJobPerPlatform } from '../src/features/api/sync-summary'
import type { SyncJobDto } from '../src/features/api/client'

const job = (id: string, platform: string, startedAt: string) =>
  ({ id, platform, status: 'completed', startedAt, finishedAt: startedAt, error: null }) as SyncJobDto

it('每个平台只保留最近一次同步，按学习通、MOOC、头歌排序', () => {
  const jobs = [
    job('e-old', 'educoder', '2026-11-26T01:00:00Z'),
    job('m', 'icourse163', '2026-11-27T02:00:00Z'),
    job('e-new', 'educoder', '2026-11-27T03:00:00Z'),
    job('c-old', 'chaoxing', '2026-11-25T03:00:00Z'),
    job('c-new', 'chaoxing', '2026-11-27T01:00:00Z'),
  ]
  expect(latestJobPerPlatform(jobs).map(item => item.id)).toEqual(['c-new', 'm', 'e-new'])
})

it('没有同步记录时返回空列表', () => {
  expect(latestJobPerPlatform([])).toEqual([])
})
