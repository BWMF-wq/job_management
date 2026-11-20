import { useState, type FormEvent } from 'react'
import { ArrowUpRight, CalendarDays, Check, FileText, Info, RotateCcw } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet'
import { formatDate, formatTime, parseDeadlineInput, platformMeta, relativeDeadline, statusLabels, type Homework } from '../../features/homework/model'
import { PlatformMark, StatusPill } from './primitives'

export function AddHomeworkDialog({ open, onOpenChange, onSave, onCloseAutoFocus }: { open: boolean; onOpenChange: (open: boolean) => void; onSave: (item: Homework) => Promise<boolean>; onCloseAutoFocus: (event: Event) => void }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title') ?? '').trim()
    const course = String(data.get('course') ?? '').trim()
    if (!title || !course) { setError('请填写作业标题和所属课程，不能只输入空格。'); return }
    try {
      const deadlineUtc = parseDeadlineInput(String(data.get('deadline') ?? ''))
      setPending(true)
      const saved = await onSave({ id: crypto.randomUUID(), title, course,
        platform: data.get('platform') as PlatformCode, deadlineUtc, status: 'pending', syncedAt: null,
        source: 'local', locallyCompleted: false, notes: String(data.get('notes') ?? '').trim(),
      })
      if (saved) { setError(''); onOpenChange(false) }
      else setError('作业未保存，请检查页面中的存储提示。')
    } catch (cause) { setError(cause instanceof Error ? cause.message : '请检查输入内容') }
    finally { setPending(false) }
  }
  return <Dialog open={open} onOpenChange={value => { if (pending) return; setError(''); onOpenChange(value) }}><DialogContent className="workspace-dialog" onCloseAutoFocus={onCloseAutoFocus}>
    <DialogHeader><span className="dialog-kicker">A NEW LITTLE GOAL</span><DialogTitle>添加一项作业</DialogTitle><DialogDescription>记录在当前浏览器中，不会向教育平台提交任何内容。</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="homework-form">
      <label htmlFor="homework-title">作业标题<input id="homework-title" name="title" placeholder="例如：第三章课后练习" maxLength={200} required autoFocus /></label>
      <label htmlFor="homework-course">所属课程<input id="homework-course" name="course" placeholder="例如：高等数学 A" maxLength={120} required /></label>
      <div className="form-columns"><label htmlFor="homework-platform">归属平台<select id="homework-platform" name="platform" defaultValue="chaoxing">{Object.entries(platformMeta).map(([key, meta]) => <option value={key} key={key}>{meta.label}</option>)}</select></label><label htmlFor="homework-deadline">截止时间<span className="field-hint">北京时间 · 可留空</span><input type="datetime-local" id="homework-deadline" name="deadline" min="2000-01-01T00:00" max="2099-12-31T23:59" /></label></div>
      <label htmlFor="homework-notes">备注<span className="field-hint">选填</span><textarea id="homework-notes" name="notes" rows={3} maxLength={2000} placeholder="给未来的自己留一点提示…" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><span><Info size={13} />未知截止不会自动推算</span><button type="submit" className="button button-primary" disabled={pending} aria-busy={pending}>{pending ? '正在保存…' : '保存作业'}<Check size={15} /></button></div>
    </form>
  </DialogContent></Dialog>
}

export function HomeworkDetails({ item, now, onClose, onToggle, onCloseAutoFocus }: { item: Homework | null; now: number; onClose: () => void; onToggle: (id: string) => void; onCloseAutoFocus: (event: Event) => void }) {
  return <Sheet open={Boolean(item)} onOpenChange={open => { if (!open) onClose() }}><SheetContent className="homework-details" onCloseAutoFocus={onCloseAutoFocus}>
    {item && <><SheetHeader><span className="dialog-kicker">ASSIGNMENT DETAILS</span><div className="detail-platform"><PlatformMark platform={item.platform} /><span>{platformMeta[item.platform].label}<small>{item.source === 'demo' ? '演示记录 · 非平台数据' : '本地添加 · 未与平台同步'}</small></span></div><SheetTitle>{item.title}</SheetTitle><SheetDescription>{item.course}</SheetDescription></SheetHeader>
      <div className="detail-status"><StatusPill item={item} />{item.score && <span>得分 {item.score}</span>}</div>
      <div className="detail-deadline"><CalendarDays size={20} /><div><span>截止时间 · 北京时间</span><strong>{item.deadlineUtc ? `${formatDate(item.deadlineUtc)} ${formatTime(item.deadlineUtc)}` : '尚未确认'}</strong><small>{relativeDeadline(item.deadlineUtc, now)}</small></div></div>
      <dl className="detail-facts"><div><dt>提交状态记录</dt><dd>{statusLabels[item.status]}</dd></div><div><dt>数据来源</dt><dd>{item.source === 'demo' ? '演示样例' : '本地记录'}</dd></div><div><dt>最近平台同步</dt><dd>{item.syncedAt ? `${formatDate(item.syncedAt)} ${formatTime(item.syncedAt)}` : '尚未同步'}</dd></div></dl>
      <div className="detail-notes"><h3><FileText size={15} />备注</h3><p>{item.notes || '还没有备注。'}</p></div>
      <div className="detail-actions"><p><Info size={14} />本地处理标记不会改变平台的提交状态，也不会替你提交作业。</p><button className={`button ${item.locallyCompleted ? 'button-quiet' : 'button-primary'}`} onClick={() => onToggle(item.id)}>{item.locallyCompleted ? <RotateCcw size={16} /> : <Check size={16} />}{item.locallyCompleted ? '取消本地已处理' : '标记为本地已处理'}</button>{item.sourceUrl ? <a className="button button-quiet" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">打开原页面<ArrowUpRight size={16} /></a> : <span className="detail-no-link">此记录暂未提供平台原页面链接</span>}</div>
    </>}
  </SheetContent></Sheet>
}
