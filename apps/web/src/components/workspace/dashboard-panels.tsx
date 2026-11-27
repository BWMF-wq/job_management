import { useState, type CSSProperties, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, BellRing, CalendarDays, Check, CircleHelp, Clock3, KeyRound, Link2, Mail, Plus, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Switch } from '../ui/switch'
import type { PlatformCode, SessionState } from '@deadline/contracts'
import { getDeadlineState, getSummary, isHandled, platformMeta, shanghaiDay, weekDays, type Bucket, type Homework, type ReminderPreferences } from '../../features/homework/model'
import { apiEnabled, type ConnectionDto } from '../../features/api/client'
import { useWorkspaceApi } from '../../features/api/use-workspace-api'
import { useI18n } from '../../i18n/locale'
import type { MessageKey } from '../../i18n/messages'
import { PlatformMark } from './primitives'
import { ChaoxingQrLogin } from './chaoxing-qr'
import { BrowserLogin } from './browser-login'

const SHANGHAI_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' })

function greetingFor(now: number): MessageKey {
  const hour = Number(SHANGHAI_HOUR.format(now))
  if (hour < 5) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

/** One-line briefing that tells the student what to do first, plus overall completion. */
export function TodayBrief({ items, now }: { items: Homework[]; now: number }) {
  const { t } = useI18n()
  const stats = getSummary(items, now)
  const percent = stats.total ? Math.round(stats.completed / stats.total * 100) : 0
  const line = stats.remaining === 0 ? t('所有作业都已处理，可以安心休息。')
    : stats.overdue ? t('有 {count} 项已过截止时间，建议先回看。', { count: stats.overdue })
    : stats.today ? t('今天有 {count} 项截止，先从最近的一项开始。', { count: stats.today })
    : stats.urgent ? t('24 小时内有 {count} 项截止。', { count: stats.urgent })
    : t('近期没有紧急截止，按节奏推进即可。')
  return <section className="today-brief" aria-label={t('今日概况')}>
    <div className="brief-text">
      <span className="brief-greeting">{t(greetingFor(now))}</span>
      <p>{line}</p>
      <div className="brief-chips">
        <span data-tone={stats.today ? 'warn' : undefined}>{t('今天截止 {count}', { count: stats.today })}</span>
        <span data-tone={stats.overdue ? 'danger' : undefined}>{t('已过截止 {count}', { count: stats.overdue })}</span>
        <span>{t('待确认 {count}', { count: stats.unknown })}</span>
      </div>
    </div>
    <div className="brief-ring" role="img" aria-label={t('完成度 {percent}%', { percent })} style={{ '--progress': `${percent * 3.6}deg` } as CSSProperties}>
      <strong>{percent}<small>%</small></strong><span>{t('完成度')}</span>
    </div>
  </section>
}

/** Remaining-time window the focus meter is measured against. */
const FOCUS_WINDOW_MS = 7 * 86_400_000

export function FocusCard({ items, now, onSelect, onView }: { items: Homework[]; now: number; onSelect: (item: Homework) => void; onView: () => void }) {
  const { t, formatDate, formatTime, relativeDeadline } = useI18n()
  const [next, ...rest] = items.filter(item => !isHandled(item) && item.deadlineUtc && Date.parse(item.deadlineUtc) > now).sort((a, b) => Date.parse(a.deadlineUtc!) - Date.parse(b.deadlineUtc!))
  const left = next ? Math.min(1, (Date.parse(next.deadlineUtc!) - now) / FOCUS_WINDOW_MS) : 0
  return <section className="focus-card" data-urgency={next ? getDeadlineState(next, now) : undefined}>
    <div className="focus-content">
      <span className="focus-label"><CalendarDays size={16} aria-hidden="true" />{t('近期截止')}</span>
      <h2>{next ? next.title : t('暂无即将截止的作业')}</h2>
      {next && <p>{next.course} · {t(next.source === 'demo' ? '演示记录' : '本地记录')}</p>}
      {next && <div className="focus-meter" role="meter" aria-label={t('距截止剩余时间')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(left * 100)}><i style={{ width: `${Math.max(3, left * 100)}%` }} /></div>}
    </div>
    {next && <div className="focus-deadline"><strong>{formatDate(next.deadlineUtc!)} · {formatTime(next.deadlineUtc!)}</strong><span>{relativeDeadline(next.deadlineUtc, now)}</span></div>}
    <button className="button button-quiet" onClick={() => next ? onSelect(next) : onView()}>{t(next ? '查看作业' : '查看全部')}<ArrowUpRight size={16} aria-hidden="true" /></button>
    {rest.length > 0 && <div className="focus-queue">
      <span>{t('随后')}</span>
      {rest.slice(0, 2).map(item => <button key={item.id} aria-label={t('下一项：{title}', { title: item.title })} onClick={() => onSelect(item)}><strong>{item.title}</strong><small>{relativeDeadline(item.deadlineUtc, now)}</small></button>)}
    </div>}
  </section>
}

export function Metrics({ items, now, onFilter }: { items: Homework[]; now: number; onFilter: (bucket: Bucket) => void }) {
  const { t } = useI18n()
  const stats = getSummary(items, now)
  const metrics = [
    { label: '待处理作业' as const, value: stats.remaining, bucket: 'active' as const, icon: CalendarDays, className: '', hint: t('{count} 项今天截止', { count: stats.today }), alert: false },
    { label: '24 小时内' as const, value: stats.urgent, bucket: 'urgent' as const, icon: Clock3, className: 'metric-urgent', hint: stats.critical ? t('{count} 项不足 2 小时', { count: stats.critical }) : t('暂无更紧急的'), alert: stats.critical > 0 },
    { label: '信息待确认' as const, value: stats.unknown, bucket: 'unknown' as const, icon: CircleHelp, className: '', hint: t('缺少截止时间或状态'), alert: false },
    { label: '已处理 / 已交' as const, value: stats.completed, bucket: 'completed' as const, icon: Check, className: '', hint: t('共 {count} 项', { count: stats.total }), alert: false },
  ]
  return <section className="metrics" aria-label={t('作业统计')}>{metrics.map(metric => <button key={metric.label} className={`metric ${metric.className}`} onClick={() => onFilter(metric.bucket)} aria-label={t('筛选{label}', { label: t(metric.label) })}><span className="metric-label">{t(metric.label)}<metric.icon size={18} aria-hidden="true" /></span><strong>{metric.value}</strong><small className="metric-hint" data-alert={metric.alert || undefined}>{metric.hint}</small></button>)}</section>
}

export function WeekRhythm({ items, now, onDay }: { items: Homework[]; now: number; onDay: (day: string) => void }) {
  const { t, formatWeekday } = useI18n()
  const days = weekDays(now, 0)
  const counts = days.map(day => items.filter(item => !isHandled(item) && item.deadlineUtc && shanghaiDay(item.deadlineUtc) === day.key).length)
  const max = Math.max(3, ...counts)
  const summary = getSummary(items, now)
  return <section className="panel rhythm-panel">
    <div className="panel-heading"><h2>{t('本周节奏')}</h2></div>
    <div className="rhythm-caption"><strong>{counts.reduce((a, b) => a + b, 0)}</strong><span>{t('项待处理作业')}</span></div>
    <div className="rhythm-chart">{days.map((day, index) => <button key={day.key} className={day.key === shanghaiDay(now) ? 'today' : ''} onClick={() => onDay(day.key)} aria-label={t('查看{day}的作业，{count}项待处理', { day: day.key, count: counts[index] })}><span className="bar-space"><i style={{ height: `${Math.max(6, counts[index] / max * 100)}%` }} /></span><span>{formatWeekday(day.key, 'short')}</span></button>)}</div>
    <div className="rhythm-footer"><span><i aria-hidden="true" />{t('待处理任务分布')}</span><span>{t('{completed}/{total} 已处理或已交', { completed: summary.completed, total: summary.total })}</span></div>
  </section>
}

const STATUS_LABEL: Record<SessionState, MessageKey> = {
  valid: '连接有效',
  expired: '登录已过期',
  captcha: '需要验证码',
  unknown: '待检查',
}

const STATUS_HINT: Partial<Record<SessionState, MessageKey>> = {
  expired: '登录已过期，请更新凭证后重新检查。',
  captcha: '平台要求验证码，请在浏览器登录后改用 Cookie 凭证。',
}

const CREDENTIAL_HINT: Record<PlatformCode, MessageKey> = {
  chaoxing: '手机号:密码，或浏览器 Cookie',
  icourse163: '浏览器 Cookie（需包含 NTESSTUDYSI）',
  educoder: '浏览器 Cookie',
}

/** Cookie names a pasted credential must contain before it is worth sending to the server. */
const REQUIRED_COOKIES: Partial<Record<PlatformCode, { names: string[]; message: MessageKey }>> = {
  icourse163: { names: ['STUDY_SESS', 'NTESSTUDYSI'], message: 'Cookie 缺少 STUDY_SESS 或 NTESSTUDYSI，请复制完整的 Cookie。' },
  educoder: { names: ['_educoder_session'], message: 'Cookie 缺少 _educoder_session，请复制完整的 Cookie。' },
}

export function credentialProblem(platform: PlatformCode, credential: string): MessageKey | null {
  const rule = REQUIRED_COOKIES[platform]
  if (!rule) return null
  const names = new Set(credential.split(';').map(part => part.split('=')[0].trim()).filter(Boolean))
  return rule.names.every(name => names.has(name)) ? null : rule.message
}

interface CredentialTarget {
  platform: PlatformCode
  /** Set when replacing the credential of an existing connection. */
  connectionId?: string
}

export function PlatformPanel({ onLogs, connections = [], enabled = false }: { onLogs?: () => void; connections?: ConnectionDto[]; enabled?: boolean }) {
  const { t } = useI18n()
  const api = useWorkspaceApi()
  const [target, setTarget] = useState<CredentialTarget | null>(null)
  const [credential, setCredential] = useState('')
  const [formError, setFormError] = useState('')
  const live = enabled && apiEnabled()

  function open(next: CredentialTarget) {
    setTarget(next)
    setCredential('')
    setFormError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!target) return
    setFormError('')
    const problem = credentialProblem(target.platform, credential.replace(/^cookie:\s*/i, ''))
    if (problem) { setFormError(t(problem)); return }
    const ok = target.connectionId
      ? await api.reauth(target.connectionId, credential)
      : await api.connect(target.platform, credential)
    if (ok) { setTarget(null); setCredential('') }
    else setFormError(api.error || t('连接失败，请稍后重试。'))
  }

  return <section className="panel platform-panel">
    <div className="panel-heading"><h2>{t('平台连接')}</h2><Link2 size={18} aria-hidden="true" /></div>
    <div className="platform-list">{Object.entries(platformMeta).map(([key, meta]) => {
      const platform = key as PlatformCode
      const connection = live ? connections.find(item => item.platform === platform) : undefined
      const hint = connection ? STATUS_HINT[connection.sessionStatus] : undefined
      return <div key={key}>
        <div className="platform-row">
          <PlatformMark platform={key as Homework['platform']} /><strong>{t(meta.label)}</strong>
          <span className="connection-state" data-status={connection?.sessionStatus}>
            {t(connection ? STATUS_LABEL[connection.sessionStatus] : '未接入')}
          </span>
          {live && (connection
            ? <span className="platform-actions">
                <button aria-label={t('检查连接')} title={t('检查连接')} disabled={api.busy} onClick={() => void api.check(connection.id)}><Check size={15} /></button>
                <button aria-label={t('更新凭证')} title={t('更新凭证')} disabled={api.busy} onClick={() => open({ platform, connectionId: connection.id })}><KeyRound size={15} /></button>
                <button aria-label={t('删除连接')} title={t('删除连接')} disabled={api.busy} onClick={() => void api.disconnect(connection.id)}><Trash2 size={15} /></button>
              </span>
            : <button className="platform-add" aria-label={t('添加连接')} title={t('添加连接')} onClick={() => open({ platform })}><Plus size={15} /></button>)}
        </div>
        {hint && <p className="connection-hint" role="status">{t(hint)}</p>}
      </div>
    })}</div>
    {live && target && <form className="connection-form" onSubmit={submit}>
      {target.platform === 'chaoxing' && <>
        <ChaoxingQrLogin onConfirmed={async () => { await api.refresh(); setTarget(null) }} />
        <p className="connection-divider">{t('或使用凭证')}</p>
      </>}
      {(target.platform === 'icourse163' || target.platform === 'educoder') && <>
        <BrowserLogin platform={target.platform} onConfirmed={async () => { await api.refresh(); setTarget(null) }} />
        <p className="connection-divider">{t('或粘贴 Cookie')}</p>
      </>}
      <label htmlFor="connection-credential">{t('平台凭证')}</label>
      <input id="connection-credential" type="password" autoComplete="off" value={credential} onChange={event => setCredential(event.target.value)} placeholder={t(CREDENTIAL_HINT[target.platform])} aria-describedby="connection-credential-hint" required autoFocus />
      <p id="connection-credential-hint" className="form-hint">{t(CREDENTIAL_HINT[target.platform])} · {t('凭证加密保存在服务器，不会显示或回传。')}</p>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <div className="connection-form-actions"><button type="button" className="button button-quiet compact" onClick={() => setTarget(null)}>{t('取消')}</button><button type="submit" className="button button-primary compact" disabled={api.busy}>{t('保存连接')}</button></div>
    </form>}
    {api.error && live && <p className="form-error" role="alert">{api.error}</p>}
    {onLogs && <button className="panel-link" onClick={onLogs}>{t('查看接入与同步状态')}<ArrowRight size={16} aria-hidden="true" /></button>}
  </section>
}

export function ReminderPanel({ preferences, onChange, full = false }: { preferences: ReminderPreferences; onChange: (key: keyof ReminderPreferences, value: boolean) => void; full?: boolean }) {
  const { t } = useI18n()
  const options = [
    { key: 'h24' as const, label: '提前 24 小时' as const },
    { key: 'h3' as const, label: '提前 3 小时' as const },
    { key: 'h1' as const, label: '提前 1 小时' as const },
  ]
  return <section className={`panel reminder-panel ${full ? 'full-panel' : ''}`}>
    <div className="panel-heading"><h2><BellRing size={18} aria-hidden="true" />{t('提醒偏好')}</h2></div>
    <div className="reminder-options">{options.map(option => <div className="reminder-option" key={option.key}><label htmlFor={`reminder-${option.key}`}>{t(option.label)}</label><Switch id={`reminder-${option.key}`} aria-label={t(option.label)} checked={preferences[option.key]} onCheckedChange={value => onChange(option.key, value)} /></div>)}</div>
    <div className="mail-state"><Mail size={16} aria-hidden="true" /><span>{t('邮件投递尚未接通')}</span></div>
    <p className="panel-footnote">{t('提醒偏好仅保存在当前浏览器。')}</p>
  </section>
}

export function DisplaySettings({ showDemo, onChange, hideDemo = false }: { showDemo: boolean; onChange: (value: boolean) => void; hideDemo?: boolean }) {
  const { t } = useI18n()
  const privacy: MessageKey = apiEnabled()
    ? '本地记录与偏好保存在当前浏览器中，清理浏览器数据会一并移除。平台凭证加密保存在同步服务器上，不会显示或回传；邮箱验证尚未实现。'
    : '本地记录与偏好保存在当前浏览器中，清理浏览器数据会一并移除。当前未连接同步服务，不会接收或保存平台凭证。'
  return <section className="panel full-panel"><div className="panel-heading"><h2><SlidersHorizontal size={18} />{t('工作台显示')}</h2></div>{!hideDemo && <div className="display-option"><div><label htmlFor="show-demo">{t('显示演示数据')}</label><p>{t('用于体验页面与交互。关闭后只显示你的本地记录，不会删除任何内容。')}</p></div><Switch id="show-demo" aria-label={t('显示演示数据')} checked={showDemo} onCheckedChange={onChange} /></div>}<div className="privacy-note"><span className="privacy-mark"><ShieldCheck size={22} /></span><div><strong>{t('数据与设备边界')}</strong><p>{t(privacy)}</p></div></div></section>
}
