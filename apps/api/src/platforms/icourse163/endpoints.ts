export const ICOURSE_ENDPOINTS = {
  origin: 'https://www.icourse163.org',
  termDto: '/web/j/courseBean.getLastLearnedMocTermDto.rpc',
  learnedCourses: '/open/account/learned',
  termStructure: '/mm-open-api/open/term/structure',
  authorizedCourses: '/mm-open-api/open/courses/permission',
  evaluateStatus: '/dwr/call/plaincall/MocEvaluateBean.getEvaluateStatus.dwr',
  cookieRefresh: '/passport/logingate/changeCookie.htm',
  spocCourse: '/spoc/course/',
} as const

export const ICOURSE_DEADLINE_FIELDS = [
  'deadline',
  'endTime',
  'submitEndTime',
  'examEndTime',
  'closeTime',
] as const
