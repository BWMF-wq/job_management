import { describe, expect, it } from 'vitest'
import { filterHomeworks, getSummary, getDeadlineState, isHandled, shanghaiDay, weekDays, parseDeadlineInput, type Homework } from '../src/features/homework/model'

const now = Date.parse('2026-11-20T10:00:00Z')
const item: Homework = {
  id: 'a', title: '递归练习', course: '数据结构', platform: 'icourse163',
  deadlineUtc: '2026-11-20T11:00:00Z', status: 'pending', syncedAt: null,
  source: 'local', locallyCompleted: false, notes: '',
}

describe('截止与提交状态', () => {
  it('24小时统计包含2小时内的任务，不重复遗漏', () => {
    const result = getSummary([item, { ...item, id: 'b', deadlineUtc: '2026-11-21T09:00:00Z' }], now)
    expect(result.urgent).toBe(2)
    expect(result.critical).toBe(1)
  })
  it('未知截止保留为空，不计入即将截止', () => {
    const unknown = { ...item, deadlineUtc: null }
    expect(getDeadlineState(unknown, now)).toBe('unknown')
    expect(getSummary([unknown], now).urgent).toBe(0)
    expect(getSummary([unknown], now).unknown).toBe(1)
  })
  it('截止瞬间已过期；已提交和本地处理不再计入待处理', () => {
    expect(getDeadlineState({ ...item, deadlineUtc: new Date(now).toISOString() }, now)).toBe('overdue')
    const submitted = { ...item, status: 'submitted' as const }
    const localDone = { ...item, locallyCompleted: true }
    expect(getSummary([submitted, localDone], now).remaining).toBe(0)
    expect(localDone.status).toBe('pending')
    expect(isHandled({ ...item, status: 'unknown' })).toBe(false)
  })
  it('北京时间跨日的统计与宿主时区无关', () => {
    expect(shanghaiDay('2026-11-20T16:01:00Z')).toBe('2026-11-21')
    expect(getSummary([{ ...item, deadlineUtc: '2026-11-20T16:01:00Z' }], now).today).toBe(0)
  })
  it('已交作业的时间状态仍然独立保留', () => {
    expect(getDeadlineState({ ...item, status: 'submitted', deadlineUtc: '2026-11-19T10:00:00Z' }, now)).toBe('overdue')
  })
})

describe('筛选与周视图', () => {
  it('组合搜索/平台/状态筛选，并将未知日期放末尾', () => {
    const data = [item, { ...item, id: 'unknown', deadlineUtc: null }, { ...item, id: 'other', platform: 'chaoxing' as const }]
    expect(filterHomeworks(data, { query: ' 数据 ', platform: 'icourse163', status: 'pending' }, now).map(x => x.id)).toEqual(['a', 'unknown'])
    expect(filterHomeworks(data, { query: '不存在' }, now)).toEqual([])
  })
  it('课程和日期筛选不会匹配其他课程或跨日作业', () => {
    expect(filterHomeworks([item], { course: '计算机网络' }, now)).toEqual([])
    expect(filterHomeworks([item], { day: '2026-11-21' }, now)).toEqual([])
    expect(filterHomeworks([item], { bucket: 'urgent' }, now)).toHaveLength(1)
  })
  it('周视图周一开始，上一周/下一周正确', () => {
    expect(weekDays(now, 0).map(d => d.key)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'])
    expect(weekDays(now, 1)[0].key).toBe('2026-11-23')
  })
  it('用户输入明确按北京时间解析；非法日期被拒绝', () => {
    expect(parseDeadlineInput('2026-11-21T09:30')).toBe('2026-11-21T01:30:00.000Z')
    expect(parseDeadlineInput('')).toBeNull()
    expect(() => parseDeadlineInput('2026-02-30T10:00')).toThrow()
  })
})
