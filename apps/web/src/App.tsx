import { useRef, useState } from 'react'
import { ArrowUpRight, CheckCircle2, CircleDashed, Info, RefreshCw, X } from 'lucide-react'
import { WorkspaceLayout, type Page } from './components/workspace/layout'
import { FocusCard, Metrics, WeekRhythm, PlatformPanel, ReminderPanel, DisplaySettings } from './components/workspace/dashboard-panels'
import { TaskBrowser } from './components/workspace/task-browser'
import { CourseCards } from './components/workspace/homework-list'
import { AddHomeworkDialog, HomeworkDetails } from './components/workspace/homework-dialogs'
import { EmptyState } from './components/workspace/primitives'
import { formatDate, getSummary, type Homework, type HomeworkFilters } from './features/homework/model'
import { useNow, useWorkspace } from './features/homework/use-workspace'

const pageCopy = {
  overview: { title: '学习有序，从容有余。', subtitle: '把散落的作业放在一起，把时间留给真正的学习。' },
  homeworks: { title: '作业清单', subtitle: '每一项任务，都有它的位置。按你的节奏，一件件完成。' },
  courses: { title: '我的课程', subtitle: '从课程出发，让任务与进度一目了然。' },
  logs: { title: '同步与连接', subtitle: '看清数据从哪里来，也知道哪些连接还在等待。' },
  settings: { title: '工作台设置', subtitle: '调整你的学习节奏，让工具更贴合自己的习惯。' },
}
export default function App() {
  const { state, error, addHomework, toggleHandled, setReminder, setShowDemo } = useWorkspace()
  const now = useNow()
  const [page, setPage] = useState<Page>('overview')
  const [filters, setFilters] = useState<HomeworkFilters>({})
  const [view, setView] = useState<'list' | 'week'>('list')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [notice, setNotice] = useState('')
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
  function sync() { setPage('logs'); setNotice('尚未绑定平台，本次没有发起同步请求。') }
  const browser = <TaskBrowser items={items} now={now} filters={filters} onFilters={setFilters} view={view} onView={setView} onSelect={openDetails} onToggle={handleToggle} onAdd={openAdd} overview={page === 'overview'} />

  return <WorkspaceLayout page={page} onNavigate={setPage} remaining={stats.remaining} onAdd={openAdd} onSync={sync}>
    <div className="page-intro"><div><h1 ref={mainHeading} tabIndex={-1}>{pageCopy[page].title}</h1><p>{pageCopy[page].subtitle}</p></div><div className="date-stamp"><strong>{formatDate(now)}</strong><span>{new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'long' }).format(now)}<i />北京时间</span></div></div>
    <div className={`data-notice ${demoCount ? '' : 'local-only'}`}><Info size={14} /><span>{demoCount ? `包含 ${demoCount} 条演示记录，平台尚未接入；本地添加的作业会单独标识。` : '当前仅显示本地记录，尚未接入教育平台。'}</span><button onClick={() => setPage('settings')}>显示设置<ArrowUpRight size={13} /></button></div>
    {error && <div className="storage-error" role="alert">{error}</div>}
    {notice && <div className="workspace-toast" role="status"><CheckCircle2 size={17} /><span>{notice}</span><button aria-label="关闭提示" onClick={() => setNotice('')}><X size={14} /></button></div>}
    <div className="page-body" key={page}>
      {page === 'overview' && <div className="dashboard-grid"><div className="dashboard-primary"><FocusCard items={items} now={now} onSelect={openDetails} onView={() => openTasks({})} /><Metrics items={items} now={now} onFilter={bucket => openTasks({ bucket })} />{browser}</div><aside className="dashboard-secondary"><WeekRhythm items={items} now={now} onDay={day => openTasks({ day, bucket: 'active' })} /><PlatformPanel onLogs={() => setPage('logs')} /><ReminderPanel preferences={state.reminders} onChange={setReminder} /></aside></div>}
      {page === 'homeworks' && <><Metrics items={items} now={now} onFilter={bucket => setFilters({ bucket })} />{browser}</>}
      {page === 'courses' && (items.length ? <CourseCards items={items} onCourse={(course, platform) => openTasks({ course, platform })} /> : <section className="panel"><EmptyState onAdd={openAdd} /></section>)}
      {page === 'logs' && <div className="settings-grid"><section className="panel sync-panel"><div className="panel-heading"><h2>同步日志</h2><span className="soft-tag">0 次平台同步</span></div><div className="sync-empty"><span className="empty-icon"><RefreshCw size={28} strokeWidth={1.3} /></span><h3>真实连接，从这里开始。</h3><p>当前尚未绑定平台，没有真实同步记录。<br />演示作业和本地记录不会伪装成平台同步结果。</p></div><div className="sync-steps"><div><span>01</span><strong>平台适配</strong><p>接口与连接隔离骨架已准备</p></div><div><span>02</span><strong>账号绑定</strong><p>尚未实现，不接收凭据</p></div><div><span>03</span><strong>课程与作业同步</strong><p>待真实适配器接入后启用</p></div></div><div className="sync-status"><CircleDashed size={15} />当前未发起任何平台网络请求</div></section><PlatformPanel onLogs={() => setNotice('学习通、MOOC 和头歌的真实平台连接均尚未接入。')} /></div>}
      {page === 'settings' && <div className="settings-grid"><DisplaySettings showDemo={state.showDemo} onChange={setShowDemo} /><ReminderPanel preferences={state.reminders} onChange={setReminder} full /></div>}
    </div>
    <AddHomeworkDialog open={addOpen} onOpenChange={setAddOpen} onSave={save} onCloseAutoFocus={event => restoreFocus(event, addOpener.current)} />
    <HomeworkDetails item={selected} now={now} onClose={() => setSelectedId(null)} onToggle={handleToggle} onCloseAutoFocus={event => restoreFocus(event, detailsOpener.current)} />
  </WorkspaceLayout>
}
