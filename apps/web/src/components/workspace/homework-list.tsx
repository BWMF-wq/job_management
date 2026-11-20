import { ArrowUpRight, Check, Clock3 } from 'lucide-react'
import { formatDate, formatTime, getDeadlineState, groupHomeworks, isHandled, platformMeta, relativeDeadline, type Homework } from '../../features/homework/model'
import { PlatformMark, StatusPill } from './primitives'

interface Props { items: Homework[]; now: number; onSelect: (item: Homework) => void; onToggle: (id: string) => void }
export function HomeworkList({ items, now, onSelect, onToggle }: Props) {
  return <div className="homework-list">
    {groupHomeworks(items, now).map(([label, entries]) => <section key={label} className="task-group" aria-label={label}>
      <div className="task-group-heading"><h3>{label}</h3><span>{entries.length.toString().padStart(2, '0')}</span><i /></div>
      {entries.map(item => <article key={item.id} className={`task-row ${isHandled(item) ? 'is-handled' : ''}`}>
        <button className={`task-check ${isHandled(item) ? 'checked' : ''}`} disabled={item.status === 'submitted' || item.status === 'graded'} onClick={() => onToggle(item.id)} aria-label={`${item.locallyCompleted ? '取消本地处理' : '标记本地处理'}：${item.title}`} aria-pressed={isHandled(item)}>{isHandled(item) && <Check size={12} strokeWidth={2.5} />}</button>
        <div className="task-main"><button className="task-title" onClick={() => onSelect(item)} aria-label={`查看作业：${item.title}`}>{item.title}<ArrowUpRight size={14} /></button>
          <div className="task-meta"><PlatformMark platform={item.platform} small /><span>{item.course}</span><span className="meta-dot">·</span><span className="source-label">{item.source === 'demo' ? '演示' : '本地添加'}</span></div>
        </div>
        <div className="task-deadline"><span>{item.deadlineUtc ? `${formatDate(item.deadlineUtc)} · ${formatTime(item.deadlineUtc)}` : '日期未确认'}</span><small className={!isHandled(item) ? `deadline-${getDeadlineState(item, now)}` : ''}><Clock3 size={11} />{relativeDeadline(item.deadlineUtc, now)}</small></div>
        <StatusPill item={item} />
      </article>)}
    </section>)}
  </div>
}

export function CourseCards({ items, onCourse }: { items: Homework[]; onCourse: (course: string, platform: Homework['platform']) => void }) {
  const courses = new Map<string, Homework[]>()
  for (const item of items) {
    const key = `${item.platform}:${item.course}`
    courses.set(key, [...(courses.get(key) ?? []), item])
  }
  return <div className="course-grid">{[...courses.entries()].map(([key, tasks], index) => {
    const first = tasks[0]
    const handled = tasks.filter(isHandled).length
    return <article className="course-card" key={key}>
      <div className="course-card-top"><PlatformMark platform={first.platform} /><span className="course-number">{String(index + 1).padStart(2, '0')}</span></div>
      <p className="eyebrow">{platformMeta[first.platform].label}</p><h2>{first.course}</h2>
      <div className="course-progress"><span>{tasks.length - handled} 项待处理</span><span>{handled} / {tasks.length}</span></div><div className="thin-track"><i style={{ width: `${handled / tasks.length * 100}%` }} /></div>
      <button className="text-button" aria-label={`查看课程作业：${first.course}`} onClick={() => onCourse(first.course, first.platform)}>查看课程作业<ArrowUpRight size={16} /></button>
    </article>
  })}</div>
}
