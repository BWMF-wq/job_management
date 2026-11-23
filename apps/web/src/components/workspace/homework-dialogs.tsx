import { useState, type FormEvent } from 'react'
import { ArrowUpRight, CalendarDays, Check, FileText, Info, RotateCcw } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet'
import { parseDeadlineInput, platformMeta, statusLabels, type Homework } from '../../features/homework/model'
import { useI18n } from '../../i18n/locale'
import { PlatformMark, StatusPill } from './primitives'

export function AddHomeworkDialog({ open, onOpenChange, onSave, onCloseAutoFocus }: { open: boolean; onOpenChange: (open: boolean) => void; onSave: (item: Homework) => Promise<boolean>; onCloseAutoFocus: (event: Event) => void }) {
  const { t, tt } = useI18n()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title') ?? '').trim()
    const course = String(data.get('course') ?? '').trim()
    if (!title || !course) { setError(t('请填写作业标题和所属课程，不能只输入空格。')); return }
    try {
      const deadlineUtc = parseDeadlineInput(String(data.get('deadline') ?? ''))
      setPending(true)
      const saved = await onSave({ id: crypto.randomUUID(), title, course,
        platform: data.get('platform') as PlatformCode, deadlineUtc, status: 'pending', syncedAt: null,
        source: 'local', locallyCompleted: false, notes: String(data.get('notes') ?? '').trim(),
      })
      if (saved) { setError(''); onOpenChange(false) }
      else setError(t('作业未保存，请检查页面中的存储提示。'))
    } catch (cause) { setError(cause instanceof Error ? tt(cause.message) : t('请检查输入内容')) }
    finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={value => { if (pending) return; setError(''); onOpenChange(value) }}><DialogContent className="workspace-dialog" onCloseAutoFocus={onCloseAutoFocus}>
    <DialogHeader><DialogTitle>{t('添加一项作业')}</DialogTitle><DialogDescription>{t('记录在当前浏览器中，不会向教育平台提交任何内容。')}</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="homework-form">
      <label htmlFor="homework-title">{t('作业标题')}<input id="homework-title" name="title" placeholder={t('例如：第三章课后练习')} maxLength={200} required autoFocus /></label>
      <label htmlFor="homework-course">{t('所属课程')}<input id="homework-course" name="course" placeholder={t('例如：高等数学 A')} maxLength={120} required /></label>
      <div className="form-columns"><label htmlFor="homework-platform">{t('归属平台')}<select id="homework-platform" name="platform" defaultValue="chaoxing">{Object.entries(platformMeta).map(([key, meta]) => <option value={key} key={key}>{t(meta.label)}</option>)}</select></label><label htmlFor="homework-deadline">{t('截止时间')}<span className="field-hint">{t('北京时间 · 可留空')}</span><input type="datetime-local" id="homework-deadline" name="deadline" min="2000-01-01T00:00" max="2099-12-31T23:59" /></label></div>
      <label htmlFor="homework-notes">{t('备注')}<span className="field-hint">{t('选填')}</span><textarea id="homework-notes" name="notes" rows={3} maxLength={2000} placeholder={t('填写作业要求或补充说明')} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button type="submit" className="button button-primary" disabled={pending} aria-busy={pending}>{t(pending ? '正在保存…' : '保存作业')}<Check size={15} /></button></div>
    </form>
  </DialogContent></Dialog>
}

export function HomeworkDetails({ item, now, onClose, onToggle, onCloseAutoFocus }: { item: Homework | null; now: number; onClose: () => void; onToggle: (id: string) => void; onCloseAutoFocus: (event: Event) => void }) {
  const { t, formatDate, formatTime, relativeDeadline } = useI18n()
  return <Sheet open={Boolean(item)} onOpenChange={open => { if (!open) onClose() }}><SheetContent className="homework-details" onCloseAutoFocus={onCloseAutoFocus}>
    {item && <><SheetHeader><div className="detail-platform"><PlatformMark platform={item.platform} /><span>{t(platformMeta[item.platform].label)}<small>{t(item.source === 'demo' ? '演示记录 · 非平台数据' : '本地添加')}</small></span></div><SheetTitle>{item.title}</SheetTitle><SheetDescription>{item.course}</SheetDescription></SheetHeader>
      <div className="detail-status"><StatusPill item={item} />{item.score && <span>{t('得分 {score}', { score: item.score })}</span>}</div>
      <div className="detail-deadline"><CalendarDays size={20} /><div><span>{t('截止时间 · 北京时间')}</span><strong>{item.deadlineUtc ? `${formatDate(item.deadlineUtc)} ${formatTime(item.deadlineUtc)}` : t('尚未确认')}</strong><small>{relativeDeadline(item.deadlineUtc, now)}</small></div></div>
      <dl className="detail-facts"><div><dt>{t('提交状态记录')}</dt><dd>{t(statusLabels[item.status])}</dd></div><div><dt>{t('数据来源')}</dt><dd>{t(item.source === 'demo' ? '演示样例' : '本地记录')}</dd></div><div><dt>{t('最近平台同步')}</dt><dd>{item.syncedAt ? `${formatDate(item.syncedAt)} ${formatTime(item.syncedAt)}` : t('尚未同步')}</dd></div></dl>
      <div className="detail-notes"><h3><FileText size={15} />{t('备注')}</h3><p>{item.notes || t('还没有备注。')}</p></div>
      <div className="detail-actions"><p><Info size={14} />{t('本地处理标记不会改变平台的提交状态，也不会替你提交作业。')}</p><button className={`button ${item.locallyCompleted ? 'button-quiet' : 'button-primary'}`} onClick={() => onToggle(item.id)}>{item.locallyCompleted ? <RotateCcw size={16} /> : <Check size={16} />}{t(item.locallyCompleted ? '取消本地已处理' : '标记为本地已处理')}</button>{item.sourceUrl ? <a className="button button-quiet" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">{t('打开原页面')}<ArrowUpRight size={16} /></a> : <span className="detail-no-link">{t('此记录暂未提供平台原页面链接')}</span>}</div>
    </>}
  </SheetContent></Sheet>
}
