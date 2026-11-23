import { translate, type Locale } from './messages'

const dateFormatters = {
  zh: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric' }),
  en: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', month: 'short', day: 'numeric' }),
}
const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const weekdayFormatters = {
  long: {
    zh: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'long' }),
    en: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'long' }),
  },
  short: {
    zh: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'short' }),
    en: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }),
  },
}

export function formatDate(value: string | number, locale: Locale) {
  return dateFormatters[locale].format(new Date(value))
}

export function formatTime(value: string | number) {
  return timeFormatter.format(new Date(value))
}

export function formatWeekday(value: string | number, locale: Locale, width: 'long' | 'short' = 'long') {
  return weekdayFormatters[width][locale].format(new Date(value))
}

export function relativeDeadline(deadline: string | null, now: number, locale: Locale): string {
  if (!deadline) return translate(locale, '截止时间待确认')
  const diff = Date.parse(deadline) - now
  if (diff <= 0) return translate(locale, '已截止')
  const minutes = Math.ceil(diff / 60_000)
  if (minutes < 60) return translate(locale, '{minutes} 分钟后截止', { minutes })
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest
      ? translate(locale, '{hours} 小时 {minutes} 分后截止', { hours, minutes: rest })
      : translate(locale, '{hours} 小时后截止', { hours })
  }
  return translate(locale, '{days} 天后截止', { days: Math.floor(minutes / 1440) })
}
