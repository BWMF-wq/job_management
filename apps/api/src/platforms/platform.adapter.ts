import type { PlatformCode, SessionState } from '@deadline/contracts'
import type { CourseRef, RawHomework } from '../common/homework.model'

export interface PlatformConnectionContext {
  userId: string
  connectionId: string
  platform: PlatformCode
  /** Decrypted platform credential; present only when a run must talk to the platform. Never log it. */
  credential?: string
}

// Factories must create fresh clients; session state belongs to that connection only.
export type PlatformAdapterFactory = (context: PlatformConnectionContext) => PlatformAdapter

export interface PlatformAdapter {
  readonly code: PlatformCode

  checkSession(): Promise<SessionState>
  fetchCourses(): Promise<CourseRef[]>
  fetchHomeworks(course: CourseRef): Promise<RawHomework[]>
}
