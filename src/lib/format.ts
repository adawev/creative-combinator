import type { JobStatus, Visibility } from './store'

export const statusLabel: Record<JobStatus, string> = {
  cutting: 'Kesilmoqda',
  uploading: 'Joylanmoqda',
  scheduled: 'Rejada',
  done: 'Joylandi',
}

export const statusTone: Record<JobStatus, 'blue' | 'amber' | 'green' | 'gray'> = {
  cutting: 'blue',
  uploading: 'blue',
  scheduled: 'amber',
  done: 'green',
}

export const visibilityLabel: Record<Visibility, string> = {
  public: 'Ommaviy',
  unlisted: 'Havola orqali',
  private: 'Shaxsiy',
}

const months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']

export function when(isoStr: string) {
  const d = new Date(isoStr)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getDate()}-${months[d.getMonth()]}, ${hh}:${mm}`
}
