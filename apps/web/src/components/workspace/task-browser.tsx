import { CalendarDays, List, Search, SlidersHorizontal, X } from 'lucide-react'
import type { HomeworkStatus, PlatformCode } from '@deadline/contracts'
import { filterHomeworks, platformMeta, statusLabels, type Homework, type HomeworkFilters } from '../../features/homework/model'
import { useI18n } from '../../i18n/locale'
import type { MessageKey } from '../../i18n/messages'
import { HomeworkList } from './homework-list'
import { EmptyState } from './primitives'
import { WeekView } from './week-view'

interface Props {
  items: Homework[]; now: number; filters: HomeworkFilters; onFilters: (filters: HomeworkFilters) => void
  view: 'list' | 'week'; onView: (view: 'list' | 'week') => void
  onSelect: (item: Homework) => void; onToggle: (id: string) => void; onConnect: () => void
  overview?: boolean
}
const bucketLabels = {
  all: '全部作业', active: '待处理作业', today: '今天截止', urgent: '24 小时内', overdue: '已截止', unknown: '信息待确认', completed: '已处理 / 已交',
} as const
const bucketKeys = ['all', 'active', 'today', 'urgent', 'overdue', 'unknown', 'completed'] as const
const statusKeys = ['pending', 'submitted', 'graded', 'unknown'] as const
const platformTabs: { value: 'all' | PlatformCode; label: MessageKey }[] = [
  { value: 'all', label: '全部' },
  { value: 'chaoxing', label: platformMeta.chaoxing.label },
  { value: 'icourse163', label: platformMeta.icourse163.label },
  { value: 'educoder', label: platformMeta.educoder.label },
]

export function TaskBrowser({ items, now, filters, onFilters, view, onView, onSelect, onToggle, onConnect, overview }: Props) {
  const { t } = useI18n()
  const filtered = filterHomeworks(items, filters, now)
  const hasFilters = Boolean(filters.query || (filters.platform && filters.platform !== 'all') || (filters.status && filters.status !== 'all') || (filters.bucket && filters.bucket !== 'all') || filters.course || filters.day)
  const update = (next: HomeworkFilters) => onFilters({ ...filters, ...next })
  return <section className="task-browser panel">
    <div className="task-browser-heading"><h2>{t(overview ? '作业时间线' : '全部作业')}<span>{filtered.length}</span></h2><div className="view-switch" aria-label={t('作业视图')}><button className={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} onClick={() => onView('list')}><List size={15} /><span>{t('列表')}</span></button><button className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => onView('week')}><CalendarDays size={15} /><span>{t('周视图')}</span></button></div></div>
    <div className="task-toolbar"><div className="platform-tabs" role="group" aria-label={t('筛选平台')}>{platformTabs.map(tab => <button key={tab.value} aria-pressed={(filters.platform ?? 'all') === tab.value} className={(filters.platform ?? 'all') === tab.value ? 'active' : ''} onClick={() => update({ platform: tab.value })}>{t(tab.label)}</button>)}</div><div className="search-field"><Search size={14} /><input type="search" aria-label={t('搜索作业或课程')} placeholder={t('搜索作业或课程…')} value={filters.query ?? ''} onChange={event => update({ query: event.target.value })} /></div></div>
    <div className="filter-line"><SlidersHorizontal size={13} /><select aria-label={t('筛选提交状态')} value={filters.status ?? 'all'} onChange={event => update({ status: event.target.value as HomeworkStatus | 'all' })}><option value="all">{t('全部提交状态')}</option>{statusKeys.map(status => <option key={status} value={status}>{t(statusLabels[status])}</option>)}</select><select aria-label={t('筛选截止范围')} value={filters.bucket ?? 'all'} onChange={event => update({ bucket: event.target.value as HomeworkFilters['bucket'] })}>{bucketKeys.map(value => <option key={value} value={value}>{t(bucketLabels[value])}</option>)}</select>{filters.course && <span className="filter-chip">{filters.course}</span>}{filters.day && <span className="filter-chip">{filters.day}</span>}{hasFilters && <button className="clear-filters" onClick={() => onFilters({})}><X size={12} />{t('清除筛选')}</button>}<span className="filter-count">{t('{count} 项记录', { count: filtered.length })}</span></div>
    {filtered.length === 0 ? <EmptyState filtered={hasFilters} onClear={() => onFilters({})} onConnect={onConnect} /> : view === 'week' ? <WeekView items={filtered} now={now} onSelect={onSelect} /> : <HomeworkList items={filtered} now={now} onSelect={onSelect} onToggle={onToggle} />}
  </section>
}
