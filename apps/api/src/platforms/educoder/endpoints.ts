export const EDUCODER_ENDPOINTS = {
  origin: 'https://data.educoder.net/api',
  courses: '/courses.json',
  homeworks: (courseId: string) => `/courses/${courseId}/homework_commons.json`,
  shixunExec: (shixunId: string) => `/shixuns/${shixunId}/shixun_exec.json`,
  taskDetail: (gameId: string) => `/tasks/${gameId}.json`,
} as const
