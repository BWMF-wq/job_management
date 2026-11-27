import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pageForApi } from '../src/platforms/educoder/browser-http'
import { EDUCODER_ENDPOINTS } from '../src/platforms/educoder/endpoints'
import { mapEducoderStatus } from '../src/platforms/educoder/parsers'

test('pageForApi maps signed list APIs to the pages that load them', () => {
  const courses = pageForApi(`${EDUCODER_ENDPOINTS.origin}${EDUCODER_ENDPOINTS.userCourses('fixture_login')}`)
  assert.equal(courses?.page, `${EDUCODER_ENDPOINTS.web}/users/fixture_login/classrooms`)
  assert.equal(courses?.match.test('/api/users/fixture_login/courses.json'), true)
  assert.equal(courses?.match.test('/api/users/other/courses.json'), false)

  const homeworks = pageForApi(`${EDUCODER_ENDPOINTS.origin}${EDUCODER_ENDPOINTS.homeworks('123')}`)
  assert.equal(homeworks?.page, `${EDUCODER_ENDPOINTS.web}/classrooms/123/shixun_homework`)
  assert.equal(homeworks?.match.test('/api/courses/123/homework_commons.json'), true)
  assert.equal(homeworks?.match.test('/api/courses/1234/homework_commons.json'), false)
})

test('pageForApi leaves unsigned endpoints to plain requests', () => {
  assert.equal(pageForApi(`${EDUCODER_ENDPOINTS.origin}${EDUCODER_ENDPOINTS.userInfo}`), null)
})

test('mapEducoderStatus reads practice progress from the challenge counters', () => {
  // Synthetic items shaped like the shixun homework list; no real values.
  assert.equal(mapEducoderStatus({ challenge_count: 4, finished_challenge_count: 4, student_passed_time: null }), 'submitted')
  assert.equal(mapEducoderStatus({ challenge_count: 4, finished_challenge_count: 1, student_passed_time: null }), 'pending')
  assert.equal(mapEducoderStatus({ challenge_count: 3, finished_challenge_count: 0, student_passed_time: '2026-01-01 10:00:00' }), 'submitted')
  assert.equal(mapEducoderStatus({ name: 'fixture' }), 'unknown')
})
