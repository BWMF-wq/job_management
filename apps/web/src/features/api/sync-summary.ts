import type { SyncJobDto } from './client'

const PLATFORM_ORDER = ['chaoxing', 'icourse163', 'educoder']

function startedAt(job: SyncJobDto): number {
  const time = Date.parse(String(job.startedAt))
  return Number.isFinite(time) ? time : 0
}
function rank(platform: string): number {
  const index = PLATFORM_ORDER.indexOf(platform)
  return index === -1 ? PLATFORM_ORDER.length : index
}

/** The sync page shows one row per platform: that platform's most recent run, in a fixed order. */
export function latestJobPerPlatform(jobs: readonly SyncJobDto[]): SyncJobDto[] {
  const latest = new Map<string, SyncJobDto>()
  for (const job of jobs) {
    const seen = latest.get(job.platform)
    if (!seen || startedAt(job) > startedAt(seen)) latest.set(job.platform, job)
  }
  return [...latest.values()].sort((a, b) => rank(a.platform) - rank(b.platform) || a.platform.localeCompare(b.platform))
}
