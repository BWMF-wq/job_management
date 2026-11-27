import { useEffect, useRef, useState } from 'react'
import { AppWindow, ExternalLink, RefreshCw } from 'lucide-react'
import type { PlatformCode } from '@deadline/contracts'
import { cancelBrowserLogin, pollBrowserLogin, startBrowserLogin, type BrowserLoginState } from '../../features/api/client'
import { useI18n } from '../../i18n/locale'
import type { MessageKey } from '../../i18n/messages'

const POLL_MS = 2000

type ViewState = BrowserLoginState | 'idle' | 'opening' | 'error'
export type BrowserLoginPlatform = Extract<PlatformCode, 'icourse163' | 'educoder'>

const STATE_TEXT: Record<ViewState, MessageKey> = {
  idle: '点击下方按钮，在弹出的窗口里登录',
  opening: '正在打开登录窗口…',
  waiting: '请在弹出的窗口里完成登录',
  confirmed: '登录成功，正在检查连接…',
  expired: '登录超时，窗口已关闭',
  cancelled: '登录窗口已关闭',
  failed: '登录失败',
  error: '登录窗口打开失败',
}

const TITLE: Record<BrowserLoginPlatform, MessageKey> = {
  icourse163: '窗口登录中国大学 MOOC',
  educoder: '窗口登录头歌',
}

const HOW: Record<BrowserLoginPlatform, MessageKey> = {
  icourse163: '窗口里可用网易账号、手机号或扫码登录，登录后窗口会自动关闭。',
  educoder: '窗口里可用微信扫码或账号登录，登录后窗口会自动关闭。',
}

const RETRY_STATES: ViewState[] = ['expired', 'cancelled', 'failed', 'error']

/**
 * MOOC / 头歌 window login: the API opens a real browser window on the platform's own login page
 * and captures the session after the user logs in. This box only starts it and shows progress.
 */
export function BrowserLogin({ platform, onConfirmed }: { platform: BrowserLoginPlatform; onConfirmed: () => void | Promise<void> }) {
  const { t } = useI18n()
  const [state, setState] = useState<ViewState>('idle')
  const [detail, setDetail] = useState('')
  const [attempt, setAttempt] = useState(0)
  const confirmed = useRef(onConfirmed)
  confirmed.current = onConfirmed

  useEffect(() => {
    if (attempt === 0) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let sessionId = ''
    let finished = false
    setState('opening')
    setDetail('')

    const fail = (cause: unknown) => {
      if (!alive) return
      finished = true
      setState('error')
      setDetail(cause instanceof Error ? cause.message : '')
    }

    async function poll() {
      try {
        const result = await pollBrowserLogin(sessionId)
        if (!alive) return
        setState(result.state)
        setDetail(result.message ?? '')
        if (result.state === 'waiting') {
          timer = setTimeout(() => void poll(), POLL_MS)
          return
        }
        finished = true
        if (result.state === 'confirmed') await confirmed.current()
      } catch (cause) {
        fail(cause)
      }
    }

    void (async () => {
      try {
        const started = await startBrowserLogin(platform)
        sessionId = started.sessionId
        if (!alive) {
          void cancelBrowserLogin(sessionId).catch(() => undefined)
          return
        }
        setState('waiting')
        timer = setTimeout(() => void poll(), POLL_MS)
      } catch (cause) {
        fail(cause)
      }
    })()

    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      // Leaving the form closes the window instead of leaving it open behind the page.
      if (sessionId && !finished) void cancelBrowserLogin(sessionId).catch(() => undefined)
    }
  }, [attempt, platform])

  const busy = state === 'opening' || state === 'waiting' || state === 'confirmed'
  const label = t(STATE_TEXT[state])
  const extra = detail && detail !== label ? ` · ${detail}` : ''
  return <div className="qr-login window-login" data-platform={platform}>
    <div className="window-login-mark" data-state={state} aria-hidden="true"><AppWindow size={26} /></div>
    <div className="qr-copy">
      <strong>{t(TITLE[platform])}</strong>
      <p role="status" aria-live="polite" data-state={state}>{label}{extra}</p>
      <p className="form-hint">{t(HOW[platform])}</p>
      {!busy && <button type="button" className="button button-primary compact" onClick={() => setAttempt(value => value + 1)}>
        {RETRY_STATES.includes(state) ? <RefreshCw size={14} aria-hidden="true" /> : <ExternalLink size={14} aria-hidden="true" />}
        {t(RETRY_STATES.includes(state) ? '重新打开登录窗口' : '打开登录窗口')}
      </button>}
      {state === 'waiting' && <button type="button" className="button button-quiet compact" onClick={() => setAttempt(value => value + 1)}>
        <RefreshCw size={14} aria-hidden="true" />{t('没看到窗口？重新打开')}
      </button>}
    </div>
  </div>
}
