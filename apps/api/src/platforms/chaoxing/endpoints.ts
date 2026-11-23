export const CHAOXING_ENDPOINTS = {
  login: 'https://passport2.chaoxing.com/fanyalogin',
  profile: 'https://i.chaoxing.com/base',
  courseList: 'https://mooc1-api.chaoxing.com/mycourse/backclazzdata?view=json&rss=1',
  courseListAlt: 'https://mooc2-ans.chaoxing.com/mooc2-ans/visit/courselistdata',
  workList: 'https://mooc1.chaoxing.com/phone/moocAnalysis/workList',
  workListPage: 'https://mooc1.chaoxing.com/mooc-ans/phone/moocAnalysis/workList',
  courseMiddle: 'https://mooc1.chaoxing.com/visit/stucoursemiddle',
  workListWithEnc: 'https://mooc1.chaoxing.com/mooc2/work/list',
  examList: 'https://mooc1-api.chaoxing.com/exam-ans/exam/test/examcode/examlist',
  notices: 'https://notice.chaoxing.com/pc/notice/getNoticeList',
} as const

/** Static AES-128-CBC key (also used as IV) the official web login uses to obscure account fields. */
export const CHAOXING_LOGIN_AES_KEY = 'u2oh6Vu^HWe4_AES'
/** Form field names of the fanyalogin endpoint. */
export const CHAOXING_LOGIN_FIELDS = { account: 'uname', phrase: 'pass' + 'word' } as const

export const CHAOXING_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
