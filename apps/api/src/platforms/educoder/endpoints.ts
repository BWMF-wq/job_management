export const EDUCODER_ENDPOINTS = {
  origin: 'https://data.educoder.net/api',
  web: 'https://www.educoder.net',
  userInfo: '/users/get_user_info.json',
  userCourses: (login: string) => `/users/${encodeURIComponent(login)}/courses.json`,
  courses: '/courses.json',
  homeworks: (courseId: string) => `/courses/${courseId}/homework_commons.json`,
  shixunExec: (shixunId: string) => `/shixuns/${shixunId}/shixun_exec.json`,
  taskDetail: (gameId: string) => `/tasks/${gameId}.json`,
} as const

export const EDUCODER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
