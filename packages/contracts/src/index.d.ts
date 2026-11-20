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
