export type PlatformCode = 'chaoxing' | 'icourse163' | 'educoder'
export type HomeworkStatus = 'pending' | 'submitted' | 'graded' | 'unknown'
export type SessionState = 'valid' | 'expired' | 'captcha' | 'unknown'

export interface HomeworkDto {
  id: string
  title: string
  course: string
  platform: PlatformCode
  deadlineUtc: string | null
  status: HomeworkStatus
  score?: string
  sourceUrl?: string
  syncedAt: string | null
}

/** Authenticated user as returned by the API (dates are ISO strings over JSON). */
export interface AuthUserDto {
  id: string
  email: string
  createdAt: string
}

export interface AuthResponseDto {
  token: string
  user: AuthUserDto
}

export interface ConnectionDto {
  id: string
  platform: PlatformCode
  sessionStatus: SessionState
  lastSyncedAt: string | null
  createdAt: string
}

export interface SyncJobDto {
  id: string
  platform: string
  status: string
  startedAt: string
  finishedAt: string | null
  error: string | null
}
