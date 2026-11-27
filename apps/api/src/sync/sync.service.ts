import { Injectable, Logger } from '@nestjs/common'
import type { PlatformCode, SessionState } from '@deadline/contracts'
import type { RawHomework } from '../common/homework.model'
import type { PlatformConnectionContext } from '../platforms/platform.adapter'
import { PlatformRegistry } from '../platforms/platform.registry'

export type SyncOutcomeStatus = 'completed' | 'failed' | 'skipped'

/** Result of talking to one platform connection. Never claims success it did not achieve. */
export interface SyncOutcome {
  status: SyncOutcomeStatus
  /** null when no session check happened (e.g. the platform has no adapter). */
  sessionStatus: SessionState | null
  homeworks: RawHomework[]
  error: string | null
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name)

  constructor(private readonly registry: PlatformRegistry) {}

  supports(platform: PlatformCode): boolean {
    return this.registry.supportedPlatforms().includes(platform)
  }

  async checkConnection(context: PlatformConnectionContext): Promise<SessionState> {
    const adapter = this.registry.create(context)
    return adapter ? adapter.checkSession() : 'unknown'
  }

  /** Check the session, then fetch every course's homework for one connection. */
  async fetchConnection(context: PlatformConnectionContext): Promise<SyncOutcome> {
    const adapter = this.registry.create(context)
    if (!adapter) {
      return {
        status: 'skipped',
        sessionStatus: null,
        homeworks: [],
        error: `${context.platform} 平台尚未接入，本次未拉取数据`,
      }
    }

    let sessionStatus: SessionState | null = null
    try {
      sessionStatus = await adapter.checkSession()
      if (sessionStatus !== 'valid') {
        return {
          status: 'failed',
          sessionStatus,
          homeworks: [],
          error: `登录状态不可用（${sessionStatus}），请更新平台凭证`,
        }
      }

      const homeworks: RawHomework[] = []
      const courses = await adapter.fetchCourses()
      const failures: string[] = []
      for (const course of courses) {
        // One broken course page must not abort the whole platform sync.
        try {
          const items = await adapter.fetchHomeworks(course)
          homeworks.push(...items.map(item => ({ ...item, courseKey: item.courseKey ?? course.externalId })))
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause)
          failures.push(message)
          this.logger.warn(`Skipping course ${course.externalId} for connection ${context.connectionId}: ${message}`)
        }
      }
      // If every course failed, the problem is the session or the platform, not a single course.
      if (courses.length > 0 && failures.length === courses.length) throw new Error(failures[0])
      return { status: 'completed', sessionStatus, homeworks, error: null }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      this.logger.warn(`Sync failed for connection ${context.connectionId}: ${message}`)
      return { status: 'failed', sessionStatus, homeworks: [], error: `同步出错：${message}` }
    }
  }
}
