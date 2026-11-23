import { useState, type FormEvent } from 'react'
import { BookOpen } from 'lucide-react'
import { useI18n } from '../../i18n/locale'
import { apiEnabled } from '../../features/api/client'
import { useAuth } from '../../features/api/auth-context'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog'

export type AuthMode = 'login' | 'register'

interface Props {
  mode: AuthMode | null
  onModeChange: (mode: AuthMode | null) => void
  onCloseAutoFocus: (event: Event) => void
}

export function AuthDialog({ mode, onModeChange, onCloseAutoFocus }: Props) {
  return <Dialog open={mode !== null} onOpenChange={open => { if (!open) onModeChange(null) }}>
    <DialogContent className="workspace-dialog auth-dialog" onCloseAutoFocus={onCloseAutoFocus}>
      {mode && <AuthForm key={mode} mode={mode} onModeChange={onModeChange} />}
    </DialogContent>
  </Dialog>
}

function AuthForm({ mode, onModeChange }: { mode: AuthMode; onModeChange: (mode: AuthMode | null) => void }) {
  const { t } = useI18n()
  const { signIn, signUp } = useAuth()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const registering = mode === 'register'
  const label = registering ? t('注册') : t('登录')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')
    if (registering && data.get('password') !== data.get('confirmation')) {
      setError(t('两次输入的密码不一致。'))
      return
    }
    if (!apiEnabled()) {
      setError(registering ? t('账号服务尚未接通，暂时无法注册。') : t('账号服务尚未接通，暂时无法登录。'))
      return
    }
    setSubmitting(true)
    try {
      if (registering) await signUp(email, password)
      else await signIn(email, password)
      onModeChange(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('登录或注册失败，请稍后重试。'))
    } finally {
      setSubmitting(false)
    }
  }

  return <>
    <DialogHeader>
      <div className="auth-brand"><BookOpen size={24} /><span>{t('课序')}</span></div>
      <DialogTitle>{t(registering ? '注册课序' : '登录课序')}</DialogTitle>
      <DialogDescription>{t(apiEnabled() ? '使用邮箱与密码登录课序账号。' : '账号服务尚未接通，表单不会发送或保存账号信息。')}</DialogDescription>
    </DialogHeader>
    <form className="homework-form auth-form" onSubmit={submit}>
      <label htmlFor="auth-email">{t('邮箱')}
        <input id="auth-email" name="email" type="email" autoComplete="email" placeholder={t('请输入邮箱')} required autoFocus />
      </label>
      <label htmlFor="auth-password">{t('密码')}
        <input id="auth-password" name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} placeholder={t('请输入密码')} required />
      </label>
      {registering && <label htmlFor="auth-confirmation">{t('确认密码')}
        <input id="auth-confirmation" name="confirmation" type="password" autoComplete="new-password" placeholder={t('再次输入密码')} required />
      </label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? t('正在提交…') : label}</button>
    </form>
    <div className="auth-switch">
      <span>{t(registering ? '已有账号？' : '还没有账号？')}</span>
      <button type="button" onClick={() => onModeChange(registering ? 'login' : 'register')}>{t(registering ? '去登录' : '去注册')}</button>
    </div>
  </>
}
