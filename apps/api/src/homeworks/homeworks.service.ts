import { Injectable } from '@nestjs/common'
import type { HomeworkDto, HomeworkStatus, PlatformCode } from '@deadline/contracts'
import { PrismaService } from '../prisma/prisma.service'

const PLATFORMS: readonly PlatformCode[] = ['chaoxing', 'icourse163', 'educoder']
const STATUSES: readonly HomeworkStatus[] = ['pending', 'submitted', 'graded', 'unknown']
export const UNSORTED_COURSE = '未归类课程'

export interface HomeworkRow {
  id: string
  platform: string
  courseKey: string | null
  title: string
  deadlineUtc: Date | null
  status: string
  score: string | null
  sourceUrl: string | null
  syncedAt: Date | null
}

/** Maps a stored row to the shared DTO; returns null for rows of a platform the web app does not know. */
export function toHomeworkDto(row: HomeworkRow): HomeworkDto | null {
  if (!PLATFORMS.includes(row.platform as PlatformCode)) return null
  const dto: HomeworkDto = {
    id: row.id,
    title: row.title.trim() || '未命名作业',
    course: row.courseKey?.trim() || UNSORTED_COURSE,
    platform: row.platform as PlatformCode,
    deadlineUtc: row.deadlineUtc ? row.deadlineUtc.toISOString() : null,
    status: STATUSES.includes(row.status as HomeworkStatus) ? row.status as HomeworkStatus : 'unknown',
    syncedAt: row.syncedAt ? row.syncedAt.toISOString() : null,
  }
  if (row.score) dto.score = row.score
  if (row.sourceUrl && /^https?:\/\//i.test(row.sourceUrl)) dto.sourceUrl = row.sourceUrl
  return dto
}

function byDeadline(a: HomeworkDto, b: HomeworkDto): number {
  const left = a.deadlineUtc ? Date.parse(a.deadlineUtc) : Infinity
  const right = b.deadlineUtc ? Date.parse(b.deadlineUtc) : Infinity
  return left - right || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
}

@Injectable()
export class HomeworksService {
  constructor(private readonly prisma: PrismaService) {}

  /** Synced homework of one user only, nearest deadline first, undated last. */
  async list(userId: string): Promise<HomeworkDto[]> {
    const rows: HomeworkRow[] = await this.prisma.homework.findMany({
      where: { userId },
      select: {
        id: true, platform: true, courseKey: true, title: true, deadlineUtc: true,
        status: true, score: true, sourceUrl: true, syncedAt: true,
      },
      take: 1000,
    })
    return rows
      .map(toHomeworkDto)
      .filter((item): item is HomeworkDto => item !== null)
      .sort(byDeadline)
  }
}
