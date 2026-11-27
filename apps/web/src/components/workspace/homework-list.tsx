import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Clock3 } from 'lucide-react'
import { getDeadlineState, groupHomeworks, isHandled, platformMeta, type Homework, sourceLabel } from '../../features/homework/model'
import { useI18n } from '../../i18n/locale'
import { PlatformMark, StatusPill } from './primitives'

interface Props { items: Homework[]; now: number; onSelect: (item: Homework) => void; onToggle: (id: string) => void }
export function HomeworkList({ items, now, onSelect, onToggle }: Props) {
  const { t, formatDate, formatTime, relativeDeadline } = useI18n()
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  function toggleGroup(label: string) {
    setCollapsedGroups(current => ({ ...current, [label]: !current[label] }))
  }
  return <div className="homework-list">
    {groupHomeworks(items, now).map(([label, entries], index) => {
      const collapsed = Boolean(collapsedGroups[label])
      const contentId = `task-group-${index}`
      return <section key={label} className={`task-group ${collapsed ? 'is-collapsed' : ''}`} aria-label={label}>
        <div className="task-group-heading">
          <h3><button type="button" className="task-group-toggle" aria-expanded={!collapsed} aria-controls={contentId} onClick={() => toggleGroup(label)}><ChevronDown size={14} aria-hidden="true" />{t(label)}</button></h3>
          <span>{entries.length}</span><i />
        </div>
        <div className="task-group-tasks" id={contentId} hidden={collapsed}>
          {entries.map(item => <article key={item.id} className={`task-row ${isHandled(item) ? 'is-handled' : ''}`} data-deadline={isHandled(item) ? 'handled' : getDeadlineState(item, now)}>
            <button className={`task-check ${isHandled(item) ? 'checked' : ''}`} disabled={item.status === 'submitted' || item.status === 'graded'} onClick={() => onToggle(item.id)} aria-label={t(item.locallyCompleted ? '取消本地处理：{title}' : '标记本地处理：{title}', { title: item.title })} aria-pressed={isHandled(item)}>{isHandled(item) && <Check size={12} strokeWidth={2.5} />}</button>
            <div className="task-main"><button className="task-title" onClick={() => onSelect(item)} aria-label={t('查看作业：{title}', { title: item.title })}>{item.title}<ArrowUpRight size={14} /></button>
              <div className="task-meta"><PlatformMark platform={item.platform} small /><span>{item.course}</span><span className="meta-dot">·</span><span className="source-label">{t(sourceLabel(item.source, 'short'))}</span></div>
            </div>
            <div className="task-deadline"><span>{item.deadlineUtc ? `${formatDate(item.deadlineUtc)} · ${formatTime(item.deadlineUtc)}` : t('日期未确认')}</span><small className={!isHandled(item) ? `deadline-${getDeadlineState(item, now)}` : ''}><Clock3 size={11} />{relativeDeadline(item.deadlineUtc, now)}</small></div>
            <StatusPill item={item} />
          </article>)}
        </div>
      </section>
    })}
  </div>
}

export function CourseCards({ items, now, onCourse }: { items: Homework[]; now: number; onCourse: (course: string, platform: Homework['platform']) => void }) {
  const { t, formatDate, formatTime } = useI18n()
  const courses = new Map<string, Homework[]>()
  for (const item of items) {
    const key = `${item.platform}:${item.course}`
    courses.set(key, [...(courses.get(key) ?? []), item])
  }
  // Courses with the nearest upcoming deadline come first; finished courses sink to the end.
  const cards = [...courses.entries()].map(([key, tasks]) => {
    const active = tasks.filter(task => !isHandled(task))
    const next = active.filter(task => task.deadlineUtc && Date.parse(task.deadlineUtc) > now).sort((a, b) => Date.parse(a.deadlineUtc!) - Date.parse(b.deadlineUtc!))[0]
    const overdue = active.filter(task => getDeadlineState(task, now) === 'overdue').length
    return { key, tasks, handled: tasks.length - active.length, next, overdue }
  })
  const order = (card: typeof cards[number]) => card.overdue ? -1 : card.next ? Date.parse(card.next.deadlineUtc!) : Number.MAX_SAFE_INTEGER
  cards.sort((a, b) => order(a) - order(b))
  return <div className="course-grid">{cards.map(({ key, tasks, handled, next, overdue }) => {
    const first = tasks[0]
    return <article className="course-card" key={key} data-platform={first.platform}>
      <div className="course-card-top"><PlatformMark platform={first.platform} /><p className="course-platform">{t(platformMeta[first.platform].label)}</p></div>
      <h2>{first.course}</h2>
      {overdue
        ? <p className="course-next" data-tone="danger"><Clock3 size={13} aria-hidden="true" />{t('{count} 项已过截止', { count: overdue })}</p>
        : <p className="course-next"><Clock3 size={13} aria-hidden="true" />{next ? t('下次截止 {date}', { date: `${formatDate(next.deadlineUtc!)} ${formatTime(next.deadlineUtc!)}` }) : t('暂无待截止作业')}</p>}
      <div className="course-progress"><span>{t('{count} 项待处理', { count: tasks.length - handled })}</span><span>{handled} / {tasks.length}</span></div><div className="thin-track"><i style={{ width: `${handled / tasks.length * 100}%` }} /></div>
      <button className="text-button" aria-label={t('查看课程作业：{course}', { course: first.course })} onClick={() => onCourse(first.course, first.platform)}>{t('查看课程作业')}<ArrowUpRight size={16} /></button>
    </article>
  })}</div>
}
