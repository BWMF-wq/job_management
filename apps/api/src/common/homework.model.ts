import type { HomeworkStatus, PlatformCode } from '@deadline/contracts'

export interface CourseRef {
  externalId: string
  name: string
  sourceUrl?: string
}

export interface RawHomework {
  externalId: string
  title: string
  courseKey?: string
  deadlineUtc?: Date | null
  status?: HomeworkStatus
  score?: string
  sourceUrl?: string
  raw?: unknown
}

export interface NormalizedHomework extends RawHomework {
  platform: PlatformCode
  syncedAt: Date
  version: number
}
