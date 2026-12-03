import type { JobStatus, Visibility } from './store'

export const statusLabel: Record<JobStatus, string> = {
  analyzing: 'Tahlil',
  cutting: 'Kesilmoqda',
  uploading: 'Joylanmoqda',
  scheduled: 'Rejada',
  done: 'Joylandi',
  failed: 'Xato',
}

export const visibilityLabel: Record<Visibility, string> = {
  public: 'Ommaviy',
  unlisted: 'Havola orqali',
  private: 'Shaxsiy',
}

export const tc = (sec: number) => {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']
export const weekdays = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
export const dayMonth = (d: Date) => `${d.getDate()}-${months[d.getMonth()]}`

export function when(isoStr: string) {
  const d = new Date(isoStr)
  const today = new Date()
  const tomorrow = new Date(Date.now() + 864e5)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  const yesterday = new Date(Date.now() - 864e5)
  const day = same(d, today)
    ? 'Bugun'
    : same(d, tomorrow)
      ? 'Ertaga'
      : same(d, yesterday)
        ? 'Kecha'
        : d.getFullYear() !== today.getFullYear()
          ? `${dayMonth(d)} ${d.getFullYear()}`
          : dayMonth(d)
  return `${day}, ${hhmm(d)}`
}

export const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace('.0', '')}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '')}K` : String(n)

export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
