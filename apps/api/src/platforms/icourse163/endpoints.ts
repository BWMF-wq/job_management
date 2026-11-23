export const ICOURSE_ENDPOINTS = {
  origin: 'https://www.icourse163.org',
  termDto: '/web/j/courseBean.getLastLearnedMocTermDto.rpc',
  learnedCourses: '/open/account/learned',
  termStructure: '/mm-open-api/open/term/structure',
  authorizedCourses: '/mm-open-api/open/courses/permission',
  evaluateStatus: '/dwr/call/plaincall/MocEvaluateBean.getEvaluateStatus.dwr',
  cookieRefresh: '/passport/logingate/changeCookie.htm',
  spocCourse: '/spoc/course/',
  learnedCoursePanel: '/web/j/learnerCourseRpcBean.getMyLearnedCoursePanelList.rpc',
  learnPage: '/learn/',
} as const

export const ICOURSE_DEADLINE_FIELDS = [
  'deadline',
  'endTime',
  'submitEndTime',
  'examEndTime',
  'closeTime',
] as const

/** Cookie holding the CSRF key that every web rpc call must echo back as ?csrfKey=. */
export const ICOURSE_CSRF_COOKIE = 'NTESSTUDYSI'

export const ICOURSE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
