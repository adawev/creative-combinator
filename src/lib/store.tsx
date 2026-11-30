import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react'

// Hozircha backend yo'q: holat brauzerda (localStorage), jarayon soxta taymer bilan yuradi.

export type Visibility = 'public' | 'unlisted' | 'private'
export type JobKind = 'shorts' | 'upload'
export type JobStatus = 'analyzing' | 'cutting' | 'uploading' | 'scheduled' | 'done'

export type Channel = { id: string; name: string; handle: string; subs: number; views30: number }
export type Clip = { id: string; start: number; end: number; score: number; thumb?: string }

export type Job = {
  id: string
  kind: JobKind
  title: string
  channelId: string
  status: JobStatus
  progress: number
  visibility: Visibility
  duration: number // soniya
  clips?: Clip[]
  thumb?: string
  at?: string // rejalashtirilgan vaqt (ISO)
  every?: number // shorts jadvalda: har nechi kunda bittadan
  createdAt: string
  views?: number
}

type State = { channels: Channel[]; jobs: Job[] }

type Action =
  | { type: 'addJobs'; jobs: Job[] }
  | { type: 'tick' }
  | { type: 'addChannel'; channel: Channel }
  | { type: 'removeChannel'; id: string }
  | { type: 'removeJob'; id: string }
  | { type: 'publishNow'; id: string }
  | { type: 'reset' }

const KEY = 'cc-state-v2'

export const uid = () => Math.random().toString(36).slice(2, 10)

// Takrorlanadigan "tasodif": bir xil urug' — bir xil natija.
export function rng(seed: number) {
  let s = seed % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

// Uzun videodan AI topgan lahzalar (demo): 20–55 soniyalik bo'laklar.
export function detectClips(duration: number, seed = duration): Clip[] {
  const r = rng(Math.round(seed * 7 + 13))
  const n = Math.max(3, Math.min(12, Math.round(duration / 240)))
  const slot = duration / n
  return Array.from({ length: n }, (_, i) => {
    const len = 20 + Math.round(r() * 35)
    const start = Math.round(i * slot + r() * Math.max(1, slot - len))
    return { id: uid(), start, end: Math.min(duration, start + len), score: 62 + Math.round(r() * 36) }
  }).sort((a, b) => b.score - a.score)
}

const now = Date.now()
const iso = (min: number) => new Date(now + min * 60_000).toISOString()

const seed = (): State => ({
  channels: [
    { id: 'c1', name: 'Creative Uz', handle: '@creativeuz', subs: 12_400, views30: 184_300 },
    { id: 'c2', name: 'Vlog Studio', handle: '@vlogstudio', subs: 3_120, views30: 41_900 },
  ],
  jobs: [
    { id: 'j1', kind: 'shorts', title: 'Podkast #14 — Startap va pul', channelId: 'c1', status: 'cutting', progress: 30, visibility: 'public', duration: 2538, clips: detectClips(2538).slice(0, 6), createdAt: iso(-4) },
    { id: 'j2', kind: 'upload', title: 'Samarqand vlog', channelId: 'c2', status: 'scheduled', progress: 0, visibility: 'public', duration: 812, at: iso(60 * 20), createdAt: iso(-30) },
    { id: 'j5', kind: 'upload', title: 'Buxoro: eski shahar', channelId: 'c2', status: 'scheduled', progress: 0, visibility: 'public', duration: 640, at: iso(60 * 44), createdAt: iso(-30) },
    { id: 'j6', kind: 'shorts', title: 'Montaj sirlari — 3-qism', channelId: 'c1', status: 'scheduled', progress: 0, visibility: 'public', duration: 1710, clips: detectClips(1710).slice(0, 5), at: iso(60 * 70), createdAt: iso(-90) },
    { id: 'j3', kind: 'shorts', title: 'Intervyu: Montajchi kasbi', channelId: 'c1', status: 'done', progress: 100, visibility: 'public', duration: 3120, clips: detectClips(3120).slice(0, 8), createdAt: iso(-60 * 26), views: 48_210 },
    { id: 'j4', kind: 'upload', title: 'Kamera sharhi', channelId: 'c2', status: 'done', progress: 100, visibility: 'unlisted', duration: 954, createdAt: iso(-60 * 50), views: 6_930 },
    { id: 'j7', kind: 'shorts', title: 'Podkast #13 — Sotuv', channelId: 'c1', status: 'done', progress: 100, visibility: 'public', duration: 2890, clips: detectClips(2890).slice(0, 5), createdAt: iso(-60 * 80), views: 91_540 },
  ],
})

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as State
  } catch {
    /* buzilgan — boshidan */
  }
  return seed()
}

const due = (j: Job) => !j.at || new Date(j.at).getTime() <= Date.now()

function step(j: Job): Job {
  const inc = (a: number, b: number) => Math.min(100, j.progress + a + Math.random() * b)
  switch (j.status) {
    case 'analyzing': {
      const p = inc(8, 8)
      return p >= 100 ? { ...j, status: 'cutting', progress: 0 } : { ...j, progress: p }
    }
    case 'cutting': {
      const p = inc(3, 5)
      return p >= 100 ? { ...j, status: due(j) ? 'uploading' : 'scheduled', progress: 0 } : { ...j, progress: p }
    }
    case 'scheduled':
      return due(j) ? { ...j, status: 'uploading', progress: 0 } : j
    case 'uploading': {
      const p = inc(5, 8)
      return p >= 100 ? { ...j, status: 'done', progress: 100, views: 0 } : { ...j, progress: p }
    }
    default:
      return j
  }
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'addJobs':
      return { ...s, jobs: [...a.jobs, ...s.jobs] }
    case 'tick':
      return s.jobs.some((j) => j.status !== 'done' && (j.status !== 'scheduled' || due(j))) ? { ...s, jobs: s.jobs.map(step) } : s
    case 'addChannel':
      return { ...s, channels: [...s.channels, a.channel] }
    case 'removeChannel':
      return { ...s, channels: s.channels.filter((c) => c.id !== a.id) }
    case 'removeJob':
      return { ...s, jobs: s.jobs.filter((j) => j.id !== a.id) }
    case 'publishNow':
      return { ...s, jobs: s.jobs.map((j) => (j.id === a.id ? { ...j, at: undefined, status: j.status === 'scheduled' ? 'uploading' : j.status } : j)) }
    case 'reset':
      return seed()
  }
}

const Ctx = createContext<{ state: State; dispatch: React.Dispatch<Action> } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load)

  useEffect(() => {
    // Rasm (data URL) katta — localStorage to'lib qolmasin, kesib saqlaymiz.
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      const slim = { ...state, jobs: state.jobs.map((j) => ({ ...j, thumb: undefined, clips: j.clips?.map((c) => ({ ...c, thumb: undefined })) })) }
      localStorage.setItem(KEY, JSON.stringify(slim))
    }
  }, [state])

  useEffect(() => {
    const t = setInterval(() => dispatch({ type: 'tick' }), 1000)
    return () => clearInterval(t)
  }, [])

  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('StoreProvider yo‘q')
  return v
}
