import { useMemo, useRef, useState } from 'react'
import { CheckCircle2, RefreshCw, X } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { WorkspaceLayout, type Page } from './components/workspace/layout'
import { FocusCard, Metrics, WeekRhythm, PlatformPanel, ReminderPanel, DisplaySettings, TodayBrief } from './components/workspace/dashboard-panels'
import { TaskBrowser } from './components/workspace/task-browser'
import { CourseCards } from './components/workspace/homework-list'
import { HomeworkDetails } from './components/workspace/homework-dialogs'
import { EmptyState } from './components/workspace/primitives'
import { fromPlatform, getSummary, platformMeta, type Homework, type HomeworkFilters } from './features/homework/model'
import { useNow, useWorkspace } from './features/homework/use-workspace'
import { AuthProvider } from './features/api/auth-context'
import { useWorkspaceApi, WorkspaceApiProvider } from './features/api/use-workspace-api'
import { LocaleProvider, useI18n } from './i18n/locale'
import type { MessageKey } from './i18n/messages'
import type { SyncJobDto } from './features/api/client'
import { latestJobPerPlatform } from './features/api/sync-summary'

const syncStatusText: Record<string, MessageKey> = {
  completed: '同步成功',
  failed: '同步失败',
  skipped: '已跳过',
  running: '同步中',
}

/** Summarise a sync run honestly: only call it done when every connection actually synced. */
function syncNotice(jobs: SyncJobDto[]): MessageKey {
  if (jobs.length === 0) return '没有可同步的平台连接，请先添加连接。'
  const completed = jobs.filter(job => job.status === 'completed').length
  if (completed === jobs.length) return '同步任务已完成。'
  return completed > 0 ? '部分平台未同步成功，详情见同步日志。' : '本次同步没有拉取到平台数据，详情见同步日志。'
}

const pageTitles: Record<Page, MessageKey> = {
  overview: '学习总览',
  homeworks: '作业清单',
  courses: '我的课程',
  logs: '同步与连接',
  settings: '工作台设置',
}

export default function App() {
  return <LocaleProvider><AuthProvider><WorkspaceApiProvider><WorkspaceApp /></WorkspaceApiProvider></AuthProvider></LocaleProvider>
}

function WorkspaceApp() {
  const { t, tt, formatDate, formatTime, formatWeekday } = useI18n()
  const { state, error, toggleHandled, togglePlatformHandled, setReminder, setShowDemo } = useWorkspace()
  const api = useWorkspaceApi()
  const now = useNow()
  const [page, setPage] = useState<Page>('overview')
  const [filters, setFilters] = useState<HomeworkFilters>({})
  const [view, setView] = useState<'list' | 'week'>('list')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<MessageKey | ''>('')
  const detailsOpener = useRef<HTMLElement | null>(null)
  const mainHeading = useRef<HTMLHeadingElement | null>(null)

  function openDetails(item: Homework) {
    detailsOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSelectedId(item.id)
  }
  function restoreFocus(event: Event, opener: HTMLElement | null) {
    event.preventDefault()
    if (opener?.isConnected && opener !== document.body) opener.focus()
    else mainHeading.current?.focus()
  }

  // Signed in to the sync service: show what the platforms reported, never demo or local records.
  const { platformHandled, homeworks: localHomeworks, showDemo } = state
  const items = useMemo(() => {
    if (api.enabled) {
      const handled = new Set(platformHandled ?? [])
      return api.homeworks.map(dto => fromPlatform(dto, handled))
    }
    return localHomeworks.filter(item => showDemo || item.source !== 'demo')
  }, [api.enabled, api.homeworks, platformHandled, localHomeworks, showDemo])
  const selected = items.find(item => item.id === selectedId) ?? null
  const stats = getSummary(items, now)
  const connectedCount = api.connections.length
  const connectionSummary = !api.enabled
    ? t('未连接同步服务')
    : connectedCount ? t('已连接 {count} 个平台', { count: connectedCount }) : t('尚未添加平台连接')

  function openTasks(next: HomeworkFilters) { setPage('homeworks'); setFilters(next); setView('list') }
  async function handleToggle(id: string) {
    setNotice('')
    const fromSync = items.find(item => item.id === id)?.source === 'platform'
    const saved = fromSync ? await togglePlatformHandled(id) : await toggleHandled(id)
    if (saved) setNotice('本地处理标记已保存，提交状态记录未改变。')
  }
  async function sync() {
    if (api.enabled) {
      const jobs = await api.sync()
      setNotice(jobs ? syncNotice(jobs) : '')
      return
    }
    setPage('logs')
    setNotice('尚未绑定平台，本次没有发起同步请求。')
  }
  const openConnections = () => setPage('logs')
  const platformName = (platform: string) => {
    const meta = platformMeta[platform as PlatformCode]
    return meta ? t(meta.label) : platform
  }
  const latestJobs = latestJobPerPlatform(api.jobs)

  const browser = <TaskBrowser items={items} now={now} filters={filters} onFilters={setFilters} view={view} onView={setView} onSelect={openDetails} onToggle={handleToggle} onConnect={openConnections} overview={page === 'overview'} />

  const sidebarStatus = <><i className="sync-dot" data-live={api.enabled && connectedCount > 0 ? 'true' : undefined} aria-hidden="true" /><span>{connectionSummary}</span></>

  return <WorkspaceLayout page={page} onNavigate={setPage} remaining={stats.remaining} status={sidebarStatus}>
    <div className="page-intro">
      <h1 ref={mainHeading} tabIndex={-1}>{t(pageTitles[page])}</h1>
      <div className="page-tools">
        <div className="date-stamp"><strong>{formatDate(now)}</strong><span>{formatWeekday(now, 'long')} · {t('北京时间')}</span></div>
        <button className="button button-primary" disabled={api.busy} onClick={sync}><RefreshCw size={16} />{t(api.busy ? '同步中' : '立即同步')}</button>
      </div>
    </div>
    {error && <div className="storage-error" role="alert">{tt(error)}</div>}
    {api.enabled && api.homeworkError && <div className="storage-error" role="alert">{tt(api.homeworkError)}</div>}
    {notice && <div className="workspace-toast" role="status"><CheckCircle2 size={17} /><span>{t(notice)}</span><button aria-label={t('关闭提示')} onClick={() => setNotice('')}><X size={16} /></button></div>}
    <div className="page-body" key={page}>
      {page === 'overview' && <div className="dashboard-grid">
        <TodayBrief items={items} now={now} />
        <Metrics items={items} now={now} onFilter={bucket => openTasks({ bucket })} />
        <FocusCard items={items} now={now} onSelect={openDetails} onView={() => openTasks({})} />
        {browser}
        <aside className="dashboard-secondary">
          <WeekRhythm items={items} now={now} onDay={day => openTasks({ day, bucket: 'active' })} />
          <PlatformPanel onLogs={() => setPage('logs')} connections={api.connections} enabled={api.enabled} />
          <ReminderPanel preferences={state.reminders} onChange={setReminder} />
        </aside>
      </div>}
      {page === 'homeworks' && <><Metrics items={items} now={now} onFilter={bucket => setFilters({ bucket })} />{browser}</>}
      {page === 'courses' && (items.length ? <CourseCards items={items} now={now} onCourse={(course, platform) => openTasks({ course, platform })} /> : <section className="panel"><EmptyState onConnect={openConnections} /></section>)}
      {page === 'logs' && <div className="settings-grid">
        <section className="panel sync-panel">
          <div className="panel-heading"><h2>{t('各平台最近同步')}</h2><span className="soft-tag">{t('{count} 个平台', { count: latestJobs.length })}</span>
            {api.enabled && <button className="button button-quiet compact" disabled={api.busy} onClick={sync}><RefreshCw size={14} />{t('发起同步')}</button>}
          </div>
          {api.enabled && latestJobs.length > 0
            ? <ul className="sync-list">{latestJobs.map(job => <li key={job.id}>
                <span className="sync-status" data-status={job.status}>{tt(syncStatusText[job.status] ?? job.status)}</span>
                <span className="sync-platform">{platformName(job.platform)}</span>
                <time>{formatDate(job.startedAt)} {formatWeekday(job.startedAt, 'short')} {formatTime(job.startedAt)}</time>
                {job.error && <span className="sync-error">{tt(job.error)}</span>}
              </li>)}</ul>
            : <div className="sync-empty">
                <span className="empty-icon"><RefreshCw size={28} strokeWidth={1.5} /></span>
                <h3>{t('暂无同步记录')}</h3>
                <p>{t(api.enabled ? '点击发起同步后，这里会显示平台同步结果。' : '未连接同步服务，演示与本地记录不属于平台同步数据。')}</p>
              </div>}
        </section>
        <PlatformPanel connections={api.connections} enabled={api.enabled} />
      </div>}
      {page === 'settings' && <div className="settings-grid"><DisplaySettings showDemo={state.showDemo} onChange={setShowDemo} hideDemo={api.enabled} /><ReminderPanel preferences={state.reminders} onChange={setReminder} full /></div>}
    </div>
    <HomeworkDetails item={selected} now={now} onClose={() => setSelectedId(null)} onToggle={handleToggle} onCloseAutoFocus={event => restoreFocus(event, detailsOpener.current)} />
  </WorkspaceLayout>
}
