import { useRef, useState } from 'react'
import { ArrowUpRight, CheckCircle2, Info, Plus, RefreshCw, X } from 'lucide-react'
import { WorkspaceLayout, type Page } from './components/workspace/layout'
import { FocusCard, Metrics, WeekRhythm, PlatformPanel, ReminderPanel, DisplaySettings, TodayBrief } from './components/workspace/dashboard-panels'
import { TaskBrowser } from './components/workspace/task-browser'
import { CourseCards } from './components/workspace/homework-list'
import { AddHomeworkDialog, HomeworkDetails } from './components/workspace/homework-dialogs'
import { EmptyState } from './components/workspace/primitives'
import { getSummary, type Homework, type HomeworkFilters } from './features/homework/model'
import { useNow, useWorkspace } from './features/homework/use-workspace'
import { AuthProvider, useAuth } from './features/api/auth-context'
import { useWorkspaceApi, WorkspaceApiProvider } from './features/api/use-workspace-api'
import { LocaleProvider, useI18n } from './i18n/locale'
import type { MessageKey } from './i18n/messages'
import type { SyncJobDto } from './features/api/client'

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
  const { t, tt, formatDate, formatWeekday } = useI18n()
  const { user, signOut } = useAuth()
  const { state, error, addHomework, toggleHandled, setReminder, setShowDemo } = useWorkspace()
  const api = useWorkspaceApi()
  const now = useNow()
  const [page, setPage] = useState<Page>('overview')
  const [filters, setFilters] = useState<HomeworkFilters>({})
  const [view, setView] = useState<'list' | 'week'>('list')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [notice, setNotice] = useState<MessageKey | ''>('')
  const addOpener = useRef<HTMLElement | null>(null)
  const detailsOpener = useRef<HTMLElement | null>(null)
  const mainHeading = useRef<HTMLHeadingElement | null>(null)

  function openAdd() {
    addOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAddOpen(true)
  }
  function openDetails(item: Homework) {
    detailsOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSelectedId(item.id)
  }
  function restoreFocus(event: Event, opener: HTMLElement | null) {
    event.preventDefault()
    if (opener?.isConnected && opener !== document.body) opener.focus()
    else mainHeading.current?.focus()
  }

  const items = state.homeworks.filter(item => state.showDemo || item.source !== 'demo')
  const selected = state.homeworks.find(item => item.id === selectedId) ?? null
  const stats = getSummary(items, now)
  const demoCount = items.filter(item => item.source === 'demo').length
  const connectedCount = api.connections.length
  const connectionSummary = !api.enabled
    ? t('未连接同步服务')
    : connectedCount ? t('已连接 {count} 个平台', { count: connectedCount }) : t('尚未添加平台连接')

  function openTasks(next: HomeworkFilters) { setPage('homeworks'); setFilters(next); setView('list') }
  async function save(item: Homework) {
    setNotice('')
    if (!await addHomework(item)) return false
    setNotice('作业已保存在当前浏览器。')
    openTasks({})
    return true
  }
  async function handleToggle(id: string) {
    setNotice('')
    if (await toggleHandled(id)) setNotice('本地处理标记已保存，提交状态记录未改变。')
  }
  async function sync() {
    setPage('logs')
    if (api.enabled) {
      const jobs = await api.sync()
      setNotice(jobs ? syncNotice(jobs) : '')
      return
    }
    setNotice('尚未绑定平台，本次没有发起同步请求。')
  }

  const browser = <TaskBrowser items={items} now={now} filters={filters} onFilters={setFilters} view={view} onView={setView} onSelect={openDetails} onToggle={handleToggle} onAdd={openAdd} overview={page === 'overview'} />

  const sidebarStatus = <><i className="sync-dot" data-live={api.enabled && connectedCount > 0 ? 'true' : undefined} aria-hidden="true" /><span>{connectionSummary}</span></>

  return <WorkspaceLayout page={page} onNavigate={setPage} remaining={stats.remaining} status={sidebarStatus}>
    <div className="page-intro">
      <h1 ref={mainHeading} tabIndex={-1}>{t(pageTitles[page])}</h1>
      <div className="page-tools">
        <div className="date-stamp"><strong>{formatDate(now)}</strong><span>{formatWeekday(now, 'long')} · {t('北京时间')}</span></div>
        <button className="button button-quiet" onClick={sync}><RefreshCw size={16} />{t('检查同步')}</button>
        <button className="button button-primary" onClick={openAdd}><Plus size={16} />{t('添加作业')}</button>
      </div>
    </div>
    {api.enabled && user && <div className="data-notice account-notice">
      <Info size={16} /><span>{t('已登录：{email}', { email: user.email })}</span>
      <button onClick={signOut}>{t('退出登录')}</button>
    </div>}
    <div className="data-notice">
      <Info size={16} /><span>{demoCount ? t('{count} 条演示记录', { count: demoCount }) : t('本地记录')} · {connectionSummary}</span>
      <button onClick={() => setPage('settings')}>{t('显示设置')}<ArrowUpRight size={14} /></button>
    </div>
    {error && <div className="storage-error" role="alert">{tt(error)}</div>}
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
      {page === 'courses' && (items.length ? <CourseCards items={items} now={now} onCourse={(course, platform) => openTasks({ course, platform })} /> : <section className="panel"><EmptyState onAdd={openAdd} /></section>)}
      {page === 'logs' && <div className="settings-grid">
        <section className="panel sync-panel">
          <div className="panel-heading"><h2>{t('同步日志')}</h2><span className="soft-tag">{t('{count} 次平台同步', { count: api.jobs.length })}</span>
            {api.enabled && <button className="button button-quiet compact" disabled={api.busy} onClick={sync}><RefreshCw size={14} />{t('发起同步')}</button>}
          </div>
          {api.enabled && api.jobs.length > 0
            ? <ul className="sync-list">{api.jobs.map(job => <li key={job.id}>
                <span className="sync-status" data-status={job.status}>{tt(syncStatusText[job.status] ?? job.status)}</span>
                <span className="sync-platform">{job.platform}</span>
                <time>{formatDate(job.startedAt)} {formatWeekday(job.startedAt, 'short')}</time>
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
      {page === 'settings' && <div className="settings-grid"><DisplaySettings showDemo={state.showDemo} onChange={setShowDemo} /><ReminderPanel preferences={state.reminders} onChange={setReminder} full /></div>}
    </div>
    <AddHomeworkDialog open={addOpen} onOpenChange={setAddOpen} onSave={save} onCloseAutoFocus={event => restoreFocus(event, addOpener.current)} />
    <HomeworkDetails item={selected} now={now} onClose={() => setSelectedId(null)} onToggle={handleToggle} onCloseAutoFocus={event => restoreFocus(event, detailsOpener.current)} />
  </WorkspaceLayout>
}
