import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Clock3 } from 'lucide-react'
import { getDeadlineState, groupHomeworks, isHandled, platformMeta, type Homework } from '../../features/homework/model'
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
          {entries.map(item => <article key={item.id} className={`task-row ${isHandled(item) ? 'is-handled' : ''}`}>
            <button className={`task-check ${isHandled(item) ? 'checked' : ''}`} disabled={item.status === 'submitted' || item.status === 'graded'} onClick={() => onToggle(item.id)} aria-label={t(item.locallyCompleted ? '取消本地处理：{title}' : '标记本地处理：{title}', { title: item.title })} aria-pressed={isHandled(item)}>{isHandled(item) && <Check size={12} strokeWidth={2.5} />}</button>
            <div className="task-main"><button className="task-title" onClick={() => onSelect(item)} aria-label={t('查看作业：{title}', { title: item.title })}>{item.title}<ArrowUpRight size={14} /></button>
              <div className="task-meta"><PlatformMark platform={item.platform} small /><span>{item.course}</span><span className="meta-dot">·</span><span className="source-label">{t(item.source === 'demo' ? '演示' : '本地添加')}</span></div>
            </div>
            <div className="task-deadline"><span>{item.deadlineUtc ? `${formatDate(item.deadlineUtc)} · ${formatTime(item.deadlineUtc)}` : t('日期未确认')}</span><small className={!isHandled(item) ? `deadline-${getDeadlineState(item, now)}` : ''}><Clock3 size={11} />{relativeDeadline(item.deadlineUtc, now)}</small></div>
            <StatusPill item={item} />
          </article>)}
        </div>
      </section>
    })}
  </div>
}

export function CourseCards({ items, onCourse }: { items: Homework[]; onCourse: (course: string, platform: Homework['platform']) => void }) {
  const { t } = useI18n()
  const courses = new Map<string, Homework[]>()
  for (const item of items) {
    const key = `${item.platform}:${item.course}`
    courses.set(key, [...(courses.get(key) ?? []), item])
  }
  return <div className="course-grid">{[...courses.entries()].map(([key, tasks]) => {
    const first = tasks[0]
    const handled = tasks.filter(isHandled).length
    return <article className="course-card" key={key}>
      <div className="course-card-top"><PlatformMark platform={first.platform} /><p className="course-platform">{t(platformMeta[first.platform].label)}</p></div>
      <h2>{first.course}</h2>
      <div className="course-progress"><span>{t('{count} 项待处理', { count: tasks.length - handled })}</span><span>{handled} / {tasks.length}</span></div><div className="thin-track"><i style={{ width: `${handled / tasks.length * 100}%` }} /></div>
      <button className="text-button" aria-label={t('查看课程作业：{course}', { course: first.course })} onClick={() => onCourse(first.course, first.platform)}>{t('查看课程作业')}<ArrowUpRight size={16} /></button>
    </article>
  })}</div>
}
