import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react'

// Hozircha backend yo'q: hamma narsa brauzerda (localStorage) va jarayon soxta taymer bilan yuradi.

export type Visibility = 'public' | 'unlisted' | 'private'
export type JobKind = 'shorts' | 'upload'
export type JobStatus = 'cutting' | 'uploading' | 'scheduled' | 'done'

export type Channel = { id: string; name: string; subs: string }

export type Job = {
  id: string
  kind: JobKind
  title: string
  channelId: string
  status: JobStatus
  progress: number
  visibility: Visibility
  shorts?: number
  at?: string // ISO, rejalashtirilgan vaqt
  createdAt: string
}

type State = { channels: Channel[]; jobs: Job[] }

type Action =
  | { type: 'addJobs'; jobs: Job[] }
  | { type: 'tick' }
  | { type: 'addChannel'; channel: Channel }
  | { type: 'removeChannel'; id: string }
  | { type: 'removeJob'; id: string }

const KEY = 'cc-state-v1'

const now = Date.now()
const iso = (offsetMin: number) => new Date(now + offsetMin * 60_000).toISOString()

const seed: State = {
  channels: [
    { id: 'c1', name: 'Creative Uz', subs: '12,4 ming' },
    { id: 'c2', name: 'Vlog Studio', subs: '3,1 ming' },
  ],
  jobs: [
    { id: 'j1', kind: 'shorts', title: 'Podkast #14 — Startap va pul', channelId: 'c1', status: 'cutting', progress: 35, visibility: 'public', shorts: 5, createdAt: iso(-5) },
    { id: 'j2', kind: 'upload', title: 'Samarqand vlog', channelId: 'c2', status: 'scheduled', progress: 0, visibility: 'public', at: iso(60 * 20), createdAt: iso(-30) },
    { id: 'j3', kind: 'shorts', title: 'Intervyu: Montajchi kasbi', channelId: 'c1', status: 'done', progress: 100, visibility: 'public', shorts: 8, createdAt: iso(-60 * 26) },
    { id: 'j4', kind: 'upload', title: 'Kamera sharhi', channelId: 'c2', status: 'done', progress: 100, visibility: 'unlisted', createdAt: iso(-60 * 50) },
  ],
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as State
  } catch {
    /* buzilgan bo'lsa — boshidan */
  }
  return seed
}

function step(j: Job): Job {
  if (j.status === 'scheduled') {
    return j.at && new Date(j.at).getTime() <= Date.now() ? { ...j, status: 'uploading', progress: 0 } : j
  }
  if (j.status === 'cutting') {
    const p = Math.min(100, j.progress + 4 + Math.random() * 6)
    return p >= 100 ? { ...j, status: j.at ? 'scheduled' : 'uploading', progress: 0 } : { ...j, progress: p }
  }
  if (j.status === 'uploading') {
    const p = Math.min(100, j.progress + 6 + Math.random() * 8)
    return p >= 100 ? { ...j, status: 'done', progress: 100 } : { ...j, progress: p }
  }
  return j
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'addJobs':
      return { ...s, jobs: [...a.jobs, ...s.jobs] }
    case 'tick':
      return s.jobs.some((j) => j.status !== 'done') ? { ...s, jobs: s.jobs.map(step) } : s
    case 'addChannel':
      return { ...s, channels: [...s.channels, a.channel] }
    case 'removeChannel':
      return { ...s, channels: s.channels.filter((c) => c.id !== a.id) }
    case 'removeJob':
      return { ...s, jobs: s.jobs.filter((j) => j.id !== a.id) }
  }
}

const Ctx = createContext<{ state: State; dispatch: React.Dispatch<Action> } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state))
  }, [state])

  useEffect(() => {
    const t = setInterval(() => dispatch({ type: 'tick' }), 1200)
    return () => clearInterval(t)
  }, [])

  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('StoreProvider yo‘q')
  return v
}

export const uid = () => Math.random().toString(36).slice(2, 10)
