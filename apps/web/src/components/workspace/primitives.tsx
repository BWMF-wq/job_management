import { ArrowUpRight, Inbox } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { useI18n } from '../../i18n/locale'
import { platformMeta, statusLabels, type Homework } from '../../features/homework/model'

export function PlatformMark({ platform, small = false }: { platform: PlatformCode; small?: boolean }) {
  const { t } = useI18n()
  const meta = platformMeta[platform]
  return <span className={`platform-mark ${meta.className} ${small ? 'small' : ''}`} aria-label={t(meta.label)}>{t(meta.short)}</span>
}
export function StatusPill({ item }: { item: Homework }) {
  const { t } = useI18n()
  return <span className={`status-pill status-${item.locallyCompleted ? 'local' : item.status}`}>
    <span aria-hidden="true" />{item.locallyCompleted ? t('本地已处理') : t(statusLabels[item.status])}
  </span>
}
export function EmptyState({ filtered, onClear, onConnect }: { filtered?: boolean; onClear?: () => void; onConnect?: () => void }) {
  const { t } = useI18n()
  return <div className="empty-state">
    <span className="empty-icon"><Inbox size={27} strokeWidth={1.3} /></span>
    <h3>{t(filtered ? '没有找到匹配的作业' : '还没有作业记录')}</h3>
    <p>{t(filtered ? '试试其他关键词，或清除筛选条件。' : '连接平台后，作业会自动同步到这里。')}</p>
    <button className="text-button" onClick={filtered ? onClear : onConnect}>{t(filtered ? '清除筛选' : '前往同步与连接')}<ArrowUpRight size={15} /></button>
  </div>
}
