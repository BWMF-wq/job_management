import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { translate, translateText, type Locale, type MessageKey } from './messages'
import { formatDate, formatTime, formatWeekday, relativeDeadline } from './format'

export const LOCALE_KEY = 'deadline.locale'

function readLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

interface I18nValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
  tt: (text: string) => string
  formatDate: (value: string | number) => string
  formatTime: (value: string | number) => string
  formatWeekday: (value: string | number, width?: 'long' | 'short') => string
  relativeDeadline: (deadline: string | null, now: number) => string
}

const LocaleContext = createContext<I18nValue | null>(null)

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readLocale)
  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale])
  const tt = useCallback((text: string) => translateText(locale, text), [locale])

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    document.title = t('课序 · 作业管理')
  }, [locale, t])

  function setLocale(next: Locale) {
    setLocaleState(next)
    try {
      localStorage.setItem(LOCALE_KEY, next)
    } catch {
      // Current-session switching still works when storage is unavailable.
    }
  }

  const value = useMemo<I18nValue>(() => ({
    locale,
    setLocale,
    t,
    tt,
    formatDate: value => formatDate(value, locale),
    formatTime,
    formatWeekday: (value, width = 'long') => formatWeekday(value, locale, width),
    relativeDeadline: (deadline, now) => relativeDeadline(deadline, now, locale),
  }), [locale, t, tt])

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useI18n() {
  const value = useContext(LocaleContext)
  if (!value) throw new Error('useI18n must be used within LocaleProvider')
  return value
}
