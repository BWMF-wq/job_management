import type { ReactNode } from 'react'
import { ArrowUpRight, Bell, BookOpen, Check, ChevronRight, CircleHelp, LayoutDashboard, ListTodo, Plus, RefreshCw, ScrollText, Settings2, Sprout } from 'lucide-react'

export type Page = 'overview' | 'homeworks' | 'courses' | 'logs' | 'settings'
const navigation = [
  { id: 'overview' as const, label: '总览', icon: LayoutDashboard },
  { id: 'homeworks' as const, label: '作业', icon: ListTodo },
  { id: 'courses' as const, label: '课程', icon: BookOpen },
  { id: 'logs' as const, label: '同步日志', icon: ScrollText },
  { id: 'settings' as const, label: '设置', icon: Settings2 },
]
interface Props {
  page: Page
  onNavigate: (page: Page) => void
  remaining: number
  onAdd: () => void
  onSync: () => void
  children: ReactNode
}
export function WorkspaceLayout({ page, onNavigate, remaining, onAdd, onSync, children }: Props) {
  return <div className="workspace-shell">
    <a className="skip-link" href="#main-content">跳到主要内容</a>
    <aside className="workspace-sidebar">
      <button className="brand" onClick={() => onNavigate('overview')} aria-label="课序工作台首页">
        <span className="brand-symbol"><BookOpen size={22} strokeWidth={1.7} /><span /></span>
        <span><strong>课序<span className="brand-dot">.</span></strong><small>COURSE DESK</small></span>
      </button>
      <p className="nav-caption">我的工作空间</p>
      <nav aria-label="主导航">
        {navigation.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => onNavigate(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.7} /><span>{label}</span>{id === 'homeworks' && <span className="nav-count" aria-hidden="true">{remaining}</span>}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-note"><Sprout size={28} strokeWidth={1.1} /><p>每一次完成，<br />都是一点点成长。</p><span>ONE TASK AT A TIME.</span></div>
        <button className="sidebar-help" onClick={() => onNavigate('settings')}><CircleHelp size={16} />关于本地工作台<ArrowUpRight size={14} /></button>
        <div className="local-profile"><span className="avatar">我</span><div><strong>我的学习空间</strong><span><i />本地工作台</span></div><Check size={15} /></div>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="workspace-topbar">
        <div className="breadcrumb"><span>我的工作台</span><ChevronRight size={13} /><strong>{navigation.find(item => item.id === page)?.label}</strong></div>
        <div className="topbar-actions"><span className="local-badge"><i /> LOCAL FIRST</span><button className="icon-button" aria-label="提醒设置" onClick={() => onNavigate('settings')}><Bell size={18} /></button><span className="topbar-divider" /><span className="avatar mini" aria-label="本地用户">我</span></div>
      </header>
      <main id="main-content" className="workspace-content">
        <div className="page-tools"><span className="eyebrow">A LITTLE CLARITY, EVERY DAY</span><div><button className="button button-quiet" onClick={onSync}><RefreshCw size={15} />检查同步</button><button className="button button-primary" onClick={onAdd}><Plus size={16} />添加作业</button></div></div>
        {children}
      </main>
      <footer className="workspace-footer"><span>课序 / 把学习安排得刚刚好。</span><span>北京时间 · 本地记录仅保存在当前浏览器</span></footer>
    </div>
  </div>
}
