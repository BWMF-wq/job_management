import { useRef, useState, type ReactNode } from 'react'
import { Bell, BookOpen, ChevronRight, Languages, LayoutDashboard, ListTodo, ScrollText, Settings2 } from 'lucide-react'
import { useI18n } from '../../i18n/locale'
import { AuthDialog, type AuthMode } from './auth-dialog'
import { useOptionalAuth } from '../../features/api/auth-context'

export type Page = 'overview' | 'homeworks' | 'courses' | 'logs' | 'settings'
const navigation = [
  { id: 'overview' as const, label: '总览', icon: LayoutDashboard },
  { id: 'homeworks' as const, label: '作业', icon: ListTodo },
  { id: 'courses' as const, label: '课程', icon: BookOpen },
  { id: 'logs' as const, label: '同步与连接', icon: ScrollText },
  { id: 'settings' as const, label: '设置', icon: Settings2 },
] as const
interface Props {
  page: Page
  onNavigate: (page: Page) => void
  remaining: number
  /** Short sync/connection summary shown at the foot of the sidebar. */
  status?: ReactNode
  children: ReactNode
}

export function WorkspaceLayout({ page, onNavigate, remaining, status, children }: Props) {
  const { locale, setLocale, t } = useI18n()
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const [authMode, setAuthMode] = useState<AuthMode | null>(null)
  const authOpener = useRef<HTMLElement | null>(null)
  const brand = useRef<HTMLButtonElement | null>(null)

  function openAuth(mode: AuthMode) {
    authOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAuthMode(mode)
  }

  function restoreAuthFocus(event: Event) {
    event.preventDefault()
    if (authOpener.current?.isConnected) authOpener.current.focus()
    else brand.current?.focus()
  }

  return <div className="workspace-shell">
    <a className="skip-link" href="#main-content">{t('跳到主要内容')}</a>
    <aside className="workspace-sidebar">
      <button ref={brand} className="brand" onClick={() => onNavigate('overview')} aria-label={t('课序工作台首页')}>
        <span className="brand-symbol"><BookOpen size={22} /></span><strong>{t('课序')}</strong>
      </button>
      <nav aria-label={t('主导航')}>
        {navigation.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => onNavigate(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.7} /><span>{t(label)}</span>{id === 'homeworks' && <span className="nav-count" aria-hidden="true">{remaining}</span>}
        </button>)}
      </nav>
      <div className="sidebar-bottom">{status ?? t('本地工作台')}</div>
    </aside>
    <div className="workspace-main">
      <header className="workspace-topbar">
        <div className="breadcrumb"><span>{t('工作台')}</span><ChevronRight size={14} /><strong>{t(navigation.find(item => item.id === page)!.label)}</strong></div>
        <div className="topbar-actions">
          <button type="button" className="button button-quiet compact locale-toggle" aria-label={t(locale === 'zh' ? '切换到英文' : '切换到中文')} onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}><Languages size={16} />{locale === 'zh' ? 'EN' : '中文'}</button>
          <button className="icon-button" aria-label={t('提醒设置')} onClick={() => onNavigate('settings')}><Bell size={18} /></button>
          {user
            ? <>
                <span className="topbar-user" title={user.email}>{user.email}</span>
                <button className="button button-quiet" onClick={() => auth?.signOut()}>{t('退出登录')}</button>
              </>
            : <>
                <button className="button button-quiet" onClick={() => openAuth('login')}>{t('登录')}</button>
                <button className="button button-primary" onClick={() => openAuth('register')}>{t('注册')}</button>
              </>}
        </div>
      </header>
      <main id="main-content" className="workspace-content">{children}</main>
    </div>
    <AuthDialog mode={authMode} onModeChange={setAuthMode} onCloseAutoFocus={restoreAuthFocus} />
  </div>
}
