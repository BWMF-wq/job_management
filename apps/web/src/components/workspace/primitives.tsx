import { ArrowUpRight, Inbox } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { platformMeta, statusLabels, type Homework } from '../../features/homework/model'

export function PlatformMark({ platform, small = false }: { platform: PlatformCode; small?: boolean }) {
  const meta = platformMeta[platform]
  return <span className={`platform-mark ${meta.className} ${small ? 'small' : ''}`} aria-label={meta.label}>{meta.short}</span>
}
export function StatusPill({ item }: { item: Homework }) {
  return <span className={`status-pill status-${item.locallyCompleted ? 'local' : item.status}`}>
    <span />{item.locallyCompleted ? '本地已处理' : statusLabels[item.status]}
  </span>
}
export function EmptyState({ filtered, onClear, onAdd }: { filtered?: boolean; onClear?: () => void; onAdd?: () => void }) {
  return <div className="empty-state">
    <span className="empty-icon"><Inbox size={27} strokeWidth={1.3} /></span>
    <h3>{filtered ? '没有找到匹配的作业' : '还没有作业记录'}</h3>
    <p>{filtered ? '试试其他关键词，或清除筛选条件。' : '添加一项本地作业，开始安排你的学习。'}</p>
    <button className="text-button" onClick={filtered ? onClear : onAdd}>{filtered ? '清除筛选' : '添加第一项作业'}<ArrowUpRight size={15} /></button>
  </div>
}
