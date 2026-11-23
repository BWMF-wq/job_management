import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { isHandled, shanghaiDay, weekDays, type Homework } from '../../features/homework/model'
import { useI18n } from '../../i18n/locale'
import { PlatformMark } from './primitives'

interface Props { items: Homework[]; now: number; onSelect: (item: Homework) => void }
export function WeekView({ items, now, onSelect }: Props) {
  const { t, formatTime, formatWeekday } = useI18n()
  const [offset, setOffset] = useState(0)
  const days = weekDays(now, offset)
  const unknown = items.filter(item => !item.deadlineUtc)
  return <section className="week-view" aria-label={t('作业周视图')}>
    <div className="week-controls"><p>{days[0].key.replaceAll('-', '.')} <span>—</span> {days[6].key.slice(5).replace('-', '.')}</p><div><button className="icon-button" aria-label={t('上一周')} onClick={() => setOffset(value => value - 1)}><ChevronLeft size={16} /></button><button className="button button-quiet compact" onClick={() => setOffset(0)}>{t('本周')}</button><button className="icon-button" aria-label={t('下一周')} onClick={() => setOffset(value => value + 1)}><ChevronRight size={16} /></button></div></div>
    <div className="week-scroll"><div className="week-grid">{days.map(day => {
      const tasks = items.filter(item => item.deadlineUtc && shanghaiDay(item.deadlineUtc) === day.key)
      return <div className={`week-column ${day.key === shanghaiDay(now) ? 'is-today' : ''}`} key={day.key}><header><span>{formatWeekday(day.key, 'short')}</span><strong>{day.date}</strong>{day.key === shanghaiDay(now) && <i />}</header><div className="week-tasks">{tasks.length ? tasks.map(item => <button key={item.id} className={`week-task ${isHandled(item) ? 'is-handled' : ''}`} onClick={() => onSelect(item)}><span><PlatformMark platform={item.platform} small />{formatTime(item.deadlineUtc!)}</span><strong>{item.title}</strong><small>{t(item.source === 'demo' ? '演示记录' : '本地记录')}</small></button>) : <span className="week-free">{t('无作业')}</span>}</div></div>
    })}</div></div>
    {unknown.length > 0 && <div className="week-unknown"><span>{t('截止待确认 · 不计入日历')}</span>{unknown.map(item => <button key={item.id} onClick={() => onSelect(item)}>{item.title}</button>)}</div>}
  </section>
}
