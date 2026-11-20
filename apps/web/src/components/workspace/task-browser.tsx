import { CalendarDays, List, Search, SlidersHorizontal, X } from 'lucide-react'
import type { HomeworkStatus, PlatformCode } from '@deadline/contracts'
import { filterHomeworks, type Homework, type HomeworkFilters } from '../../features/homework/model'
import { HomeworkList } from './homework-list'
import { EmptyState } from './primitives'
import { WeekView } from './week-view'

interface Props {
  items: Homework[]; now: number; filters: HomeworkFilters; onFilters: (filters: HomeworkFilters) => void
  view: 'list' | 'week'; onView: (view: 'list' | 'week') => void
  onSelect: (item: Homework) => void; onToggle: (id: string) => void; onAdd: () => void
  overview?: boolean
}
const bucketLabels = { all: '全部作业', active: '待处理作业', today: '今天截止', urgent: '24 小时内', overdue: '已截止', unknown: '信息待确认', completed: '已处理 / 已交' }
export function TaskBrowser({ items, now, filters, onFilters, view, onView, onSelect, onToggle, onAdd, overview }: Props) {
  const filtered = filterHomeworks(items, filters, now)
  const hasFilters = Boolean(filters.query || (filters.platform && filters.platform !== 'all') || (filters.status && filters.status !== 'all') || (filters.bucket && filters.bucket !== 'all') || filters.course || filters.day)
  const update = (next: HomeworkFilters) => onFilters({ ...filters, ...next })
  return <section className="task-browser panel">
    <div className="task-browser-heading"><div><span className="eyebrow">YOUR ASSIGNMENTS</span><h2>{overview ? '作业时间线' : '全部作业'}<span>{filtered.length}</span></h2></div><div className="view-switch" aria-label="作业视图"><button className={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} onClick={() => onView('list')}><List size={15} /><span>列表</span></button><button className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => onView('week')}><CalendarDays size={15} /><span>周视图</span></button></div></div>
    <div className="task-toolbar"><div className="platform-tabs" role="group" aria-label="筛选平台">{[{ value: 'all', label: '全部' }, { value: 'chaoxing', label: '学习通' }, { value: 'icourse163', label: 'MOOC' }, { value: 'educoder', label: '头歌' }].map(tab => <button key={tab.value} aria-pressed={(filters.platform ?? 'all') === tab.value} className={(filters.platform ?? 'all') === tab.value ? 'active' : ''} onClick={() => update({ platform: tab.value as PlatformCode | 'all' })}>{tab.label}</button>)}</div><div className="search-field"><Search size={14} /><input type="search" aria-label="搜索作业或课程" placeholder="搜索作业或课程…" value={filters.query ?? ''} onChange={event => update({ query: event.target.value })} /></div></div>
    <div className="filter-line"><SlidersHorizontal size={13} /><select aria-label="筛选提交状态" value={filters.status ?? 'all'} onChange={event => update({ status: event.target.value as HomeworkStatus | 'all' })}><option value="all">全部提交状态</option><option value="pending">待提交</option><option value="submitted">已提交</option><option value="graded">已批阅</option><option value="unknown">状态待确认</option></select><select aria-label="筛选截止范围" value={filters.bucket ?? 'all'} onChange={event => update({ bucket: event.target.value as HomeworkFilters['bucket'] })}>{Object.entries(bucketLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{filters.course && <span className="filter-chip">{filters.course}</span>}{filters.day && <span className="filter-chip">{filters.day}</span>}{hasFilters && <button className="clear-filters" onClick={() => onFilters({})}><X size={12} />清除筛选</button>}<span className="filter-count">{filtered.length} 项记录</span></div>
    {filtered.length === 0 ? <EmptyState filtered={hasFilters} onClear={() => onFilters({})} onAdd={onAdd} /> : view === 'week' ? <WeekView items={filtered} now={now} onSelect={onSelect} /> : <HomeworkList items={filtered} now={now} onSelect={onSelect} onToggle={onToggle} />}
  </section>
}
