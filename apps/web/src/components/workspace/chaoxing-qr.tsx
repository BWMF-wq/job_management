import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Smartphone } from 'lucide-react'
import { pollChaoxingQr, startChaoxingQr, type QrState } from '../../features/api/client'
import { useI18n } from '../../i18n/locale'
import type { MessageKey } from '../../i18n/messages'

const POLL_MS = 2000

type ViewState = QrState | 'loading' | 'error'

const STATE_TEXT: Record<ViewState, MessageKey> = {
  loading: '正在生成二维码…',
  waiting: '请用学习通 App 扫码',
  scanned: '已扫码，请在手机上确认登录',
  confirmed: '登录成功，正在检查连接…',
  expired: '二维码已过期',
  cancelled: '已在手机上取消登录',
  error: '二维码获取失败',
}

const RETRY_STATES: ViewState[] = ['expired', 'cancelled', 'error']

/** 学习通 QR login: the server talks to the platform; this box only shows the code and polls its state. */
export function ChaoxingQrLogin({ onConfirmed }: { onConfirmed: () => void | Promise<void> }) {
  const { t } = useI18n()
  const [attempt, setAttempt] = useState(0)
  const [image, setImage] = useState('')
  const [state, setState] = useState<ViewState>('loading')
  const [detail, setDetail] = useState('')
  const confirmed = useRef(onConfirmed)
  confirmed.current = onConfirmed

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    setState('loading')
    setImage('')
    setDetail('')

    const fail = (cause: unknown) => {
      if (!alive) return
      setState('error')
      setDetail(cause instanceof Error ? cause.message : '')
    }

    async function poll(sessionId: string) {
      try {
        const result = await pollChaoxingQr(sessionId)
        if (!alive) return
        setState(result.state)
        setDetail(result.nickname ?? result.message ?? '')
        if (result.state === 'confirmed') {
          await confirmed.current()
          return
        }
        if (result.state === 'waiting' || result.state === 'scanned') {
          timer = setTimeout(() => void poll(sessionId), POLL_MS)
        }
      } catch (cause) {
        fail(cause)
      }
    }

    void (async () => {
      try {
        const started = await startChaoxingQr()
        if (!alive) return
        setImage(started.image)
        setState('waiting')
        void poll(started.sessionId)
      } catch (cause) {
        fail(cause)
      }
    })()

    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [attempt])

  const showImage = Boolean(image) && !RETRY_STATES.includes(state)
  return <div className="qr-login">
    <div className="qr-frame" data-state={state}>
      {showImage
        ? <img src={image} alt={t('学习通登录二维码')} width={148} height={148} />
        : <Smartphone size={28} aria-hidden="true" />}
    </div>
    <div className="qr-copy">
      <strong>{t('扫码连接学习通')}</strong>
      <p role="status" aria-live="polite" data-state={state}>{t(STATE_TEXT[state])}{detail ? ` · ${detail}` : ''}</p>
      <p className="form-hint">{t('打开学习通 App，点右上角扫一扫。不需要输入密码。')}</p>
      {RETRY_STATES.includes(state) && <button type="button" className="button button-quiet compact" onClick={() => setAttempt(value => value + 1)}>
        <RefreshCw size={14} aria-hidden="true" />{t('刷新二维码')}
      </button>}
    </div>
  </div>
}
