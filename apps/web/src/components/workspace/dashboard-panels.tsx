import { ArrowRight, ArrowUpRight, BellRing, CalendarDays, Check, CircleHelp, Clock3, Link2, Mail, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { Switch } from '../ui/switch'
import { formatDate, formatTime, getSummary, isHandled, platformMeta, relativeDeadline, shanghaiDay, weekDays, type Bucket, type Homework, type ReminderPreferences } from '../../features/homework/model'
import { PlatformMark } from './primitives'

export function FocusCard({ items, now, onSelect, onView }: { items: Homework[]; now: number; onSelect: (item: Homework) => void; onView: () => void }) {
  const next = items.filter(item => !isHandled(item) && item.deadlineUtc && Date.parse(item.deadlineUtc) > now).sort((a, b) => Date.parse(a.deadlineUtc!) - Date.parse(b.deadlineUtc!))[0]
  return <section className="focus-card">
    <div className="focus-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" /><span className="orbit-center"><Check size={31} strokeWidth={1.2} /></span><i className="orbit-dot dot-one" /><i className="orbit-dot dot-two" /></div>
    <div className="focus-eyebrow"><span className="live-dot" />{next ? '下一个截止 · NEXT UP' : '为下一步，留一点空间'}</div>
    <h2>{next ? next.title : '眼前的节奏，刚刚好。'}</h2><p>{next ? `${next.course} · ${next.source === 'demo' ? '演示记录' : '本地记录'}` : '没有即将截止的作业。你可以查看全部记录，或安排新的任务。'}</p>
    <div className="focus-bottom"><div>{next ? <><span className="focus-time">{formatTime(next.deadlineUtc!)}</span><small>{formatDate(next.deadlineUtc!)} · {relativeDeadline(next.deadlineUtc, now)}</small></> : <span className="focus-clear">MAKE ROOM FOR WHAT MATTERS.</span>}</div><button onClick={() => next ? onSelect(next) : onView()}>{next ? '查看作业' : '查看全部'}<ArrowUpRight size={17} /></button></div>
  </section>
}
export function Metrics({ items, now, onFilter }: { items: Homework[]; now: number; onFilter: (bucket: Bucket) => void }) {
  const stats = getSummary(items, now)
  const metrics = [
    { label: '待处理作业', value: stats.remaining, note: `${stats.today} 项今天截止`, bucket: 'active' as const, icon: CalendarDays, className: '' },
    { label: '24 小时内', value: stats.urgent, note: `${stats.critical} 项不足 2 小时`, bucket: 'urgent' as const, icon: Clock3, className: 'metric-urgent' },
    { label: '信息待确认', value: stats.unknown, note: '截止或提交状态未知', bucket: 'unknown' as const, icon: CircleHelp, className: '' },
    { label: '已处理 / 已交', value: stats.completed, note: '每一步都算数', bucket: 'completed' as const, icon: Check, className: '' },
  ]
  return <section className="metrics" aria-label="作业统计">{metrics.map(metric => <button key={metric.label} className={`metric ${metric.className}`} onClick={() => onFilter(metric.bucket)} aria-label={`筛选${metric.label}`}><span className="metric-label">{metric.label}<metric.icon size={15} /></span><strong>{String(metric.value).padStart(2, '0')}<ArrowUpRight size={17} /></strong><small>{metric.note}</small></button>)}</section>
}
export function WeekRhythm({ items, now, onDay }: { items: Homework[]; now: number; onDay: (day: string) => void }) {
  const days = weekDays(now, 0)
  const counts = days.map(day => items.filter(item => !isHandled(item) && item.deadlineUtc && shanghaiDay(item.deadlineUtc) === day.key).length)
  const max = Math.max(3, ...counts)
  const summary = getSummary(items, now)
  return <section className="panel rhythm-panel"><div className="panel-heading"><h2>本周节奏</h2><span className="eyebrow">THIS WEEK</span></div><div className="rhythm-caption"><strong>{counts.reduce((a, b) => a + b, 0)}</strong><span>项待处理作业<br /><small>分散安排，不必赶在最后</small></span></div><div className="rhythm-chart">{days.map((day, index) => <button key={day.key} className={day.key === shanghaiDay(now) ? 'today' : ''} onClick={() => onDay(day.key)} aria-label={`查看${day.key}的作业，${counts[index]}项待处理`}><span className="bar-space"><i style={{ height: `${Math.max(6, counts[index] / max * 100)}%` }} /></span><small>{day.label}</small></button>)}</div><div className="rhythm-footer"><span><i />待处理任务分布</span><span>{summary.completed}/{summary.total} 已处理或已交</span></div></section>
}
export function PlatformPanel({ onLogs }: { onLogs: () => void }) {
  return <section className="panel platform-panel"><div className="panel-heading"><h2>平台连接</h2><Link2 size={16} /></div><p className="panel-subtitle">统一入口，连接仍待接入。</p><div className="platform-list">{Object.entries(platformMeta).map(([key, meta]) => <div className="platform-row" key={key}><PlatformMark platform={key as Homework['platform']} /><div><strong>{meta.label}</strong><small>尚未绑定平台账号</small></div><span className="connection-state">未接入</span></div>)}</div><button className="panel-link" onClick={onLogs}>查看接入与同步状态<ArrowRight size={14} /></button></section>
}
export function ReminderPanel({ preferences, onChange, full = false }: { preferences: ReminderPreferences; onChange: (key: keyof ReminderPreferences, value: boolean) => void; full?: boolean }) {
  return <section className={`panel reminder-panel ${full ? 'full-panel' : ''}`}><div className="panel-heading"><h2><BellRing size={16} />提醒偏好</h2><span className="soft-tag">本地保存</span></div><p className="panel-subtitle">给重要的截止日期，留出一点余量。</p><div className="reminder-options">{[{ key: 'h24' as const, label: '提前 24 小时', detail: '提前安排' }, { key: 'h3' as const, label: '提前 3 小时', detail: '留好余量' }, { key: 'h1' as const, label: '提前 1 小时', detail: '最后检查' }].map(option => <div className="reminder-option" key={option.key}><label htmlFor={`reminder-${option.key}`}>{option.label}{full && <small>{option.detail}</small>}</label><Switch id={`reminder-${option.key}`} aria-label={option.label} checked={preferences[option.key]} onCheckedChange={value => onChange(option.key, value)} /></div>)}</div><div className="mail-state"><Mail size={15} /><span>邮件投递尚未接通</span><span className="connection-state">未启用</span></div><p className="panel-footnote">当前仅保存偏好，不会发送提醒邮件。</p></section>
}
export function DisplaySettings({ showDemo, onChange }: { showDemo: boolean; onChange: (value: boolean) => void }) {
  return <section className="panel full-panel"><div className="panel-heading"><h2><SlidersHorizontal size={17} />工作台显示</h2></div><div className="display-option"><div><label htmlFor="show-demo">显示演示数据</label><p>用于体验页面与交互。关闭后只显示你的本地记录，不会删除任何内容。</p></div><Switch id="show-demo" aria-label="显示演示数据" checked={showDemo} onCheckedChange={onChange} /></div><div className="privacy-note"><ShieldCheck size={22} /><div><strong>数据与设备边界</strong><p>本地记录与偏好保存在当前浏览器中，清理浏览器数据会一并移除。当前未接收或保存任何平台密码、Cookie，也尚未实现邮箱验证。</p></div></div></section>
}
