import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react'
import type { Currency, Monetization } from './money'
import type { DayStat, Video } from './library'
import type { UploadDefaults, VideoMeta } from './studio'

// Holat brauzerda (localStorage). Demo rejimida jarayon taymer bilan yuradi,
// haqiqiy (Google/backend) yuklashlarda progress YouTube'dan keladi.

export type Visibility = 'public' | 'unlisted' | 'private'
export type JobKind = 'shorts' | 'upload'
export type JobStatus = 'analyzing' | 'cutting' | 'uploading' | 'scheduled' | 'done' | 'failed'

export type Channel = {
  id: string
  name: string
  handle: string
  subs: number
  views30: number
  monetization: Monetization
  rpmLong?: number
  rpmShort?: number
  ytId?: string // haqiqiy YouTube kanal ID
  uploads?: string
  thumb?: string
  real?: boolean
}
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
  real?: boolean // haqiqiy YouTube yuklash
  studio?: boolean // Studio orqali yuklangan — video kutubxonada alohida turadi
  ytId?: string
  error?: string
}

export type IncomeSource = 'adsense' | 'network' | 'brand' | 'other'
export type Income = { id: string; channelId?: string; source: IncomeSource; amount: number; date: string; note: string }

export type Snapshot = { videos: Video[]; daily: DayStat[]; at: string; revenueAvailable: boolean }

export type Settings = { currency: Currency; rate: number; rateAt?: string }

export type DemoPlaylist = { id: string; channelId: string; title: string; privacy: string; videoIds: string[] }
export type Reply = { id: string; commentId: string; text: string; at: string }

type State = {
  channels: Channel[]
  jobs: Job[]
  incomes: Income[]
  platformIds: string[] // platforma orqali yuklangan YouTube video ID'lari
  settings: Settings
  // Studio
  videoMeta: Record<string, Partial<VideoMeta>> // video ID → tahrirlangan maydonlar
  studioVideos: Video[] // Studio orqali yuklangan (demo) videolar
  playlists: DemoPlaylist[]
  replies: Reply[]
  uploadDefaults: Record<string, UploadDefaults> // kanal ID → yuklash andozalari (YouTube'dagi "Upload defaults" API'da yo'q)
}

type Action =
  | { type: 'addJobs'; jobs: Job[] }
  | { type: 'patchJob'; id: string; patch: Partial<Job> }
  | { type: 'tick' }
  | { type: 'addChannel'; channel: Channel }
  | { type: 'updateChannel'; id: string; patch: Partial<Channel> }
  | { type: 'removeChannel'; id: string }
  | { type: 'removeJob'; id: string }
  | { type: 'publishNow'; id: string }
  | { type: 'addIncome'; income: Income }
  | { type: 'removeIncome'; id: string }
  | { type: 'addPlatformId'; ytId: string }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'patchVideo'; id: string; meta: Partial<VideoMeta>; video?: Partial<Video> }
  | { type: 'addStudioVideo'; video: Video; meta: Partial<VideoMeta> }
  | { type: 'addPlaylist'; playlist: DemoPlaylist }
  | { type: 'addReply'; reply: Reply }
  | { type: 'setUploadDefaults'; channelId: string; defaults: UploadDefaults | null }
  | { type: 'reset' }

const KEY = 'cc-state-v3'
const OLD_KEY = 'cc-state-v2'

export const uid = () => Math.random().toString(36).slice(2, 10)

// Takrorlanadigan "tasodif": bir xil urug' — bir xil natija.
export function rng(seed: number) {
  let s = Math.abs(Math.round(seed)) % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

// Uzun videodan AI topgan lahzalar (demo): 20–55 soniyalik bo'laklar, bir-birini qoplamaydi.
export function detectClips(duration: number, seed = duration): Clip[] {
  const r = rng(Math.round(seed * 7 + 13))
  const n = Math.max(3, Math.min(12, Math.round(duration / 240)))
  const slot = duration / n
  return Array.from({ length: n }, (_, i) => {
    const len = Math.min(Math.max(8, Math.floor(slot) - 1), 20 + Math.round(r() * 35))
    const start = Math.round(i * slot + r() * Math.max(0, slot - len))
    return { id: uid(), start, end: Math.min(duration, start + len), score: 62 + Math.round(r() * 36) }
  }).sort((a, b) => b.score - a.score)
}

const now = Date.now()
const iso = (min: number) => new Date(now + min * 60_000).toISOString()

const DEFAULT_SETTINGS: Settings = { currency: 'USD', rate: 12_100 }

const seed = (): State => ({
  channels: [
    { id: 'c1', name: 'Creative Uz', handle: '@creativeuz', subs: 12_400, views30: 184_300, monetization: 'network' },
    { id: 'c2', name: 'Vlog Studio', handle: '@vlogstudio', subs: 3_120, views30: 41_900, monetization: 'none' },
    { id: 'c3', name: 'Tarix Faceless', handle: '@tarixfaceless', subs: 18_900, views30: 402_000, monetization: 'ypp', rpmLong: 1.3 },
    { id: 'c4', name: 'Oshxona Shorts', handle: '@oshxonashorts', subs: 7_650, views30: 266_500, monetization: 'none' },
  ],
  jobs: [
    { id: 'j1', kind: 'shorts', title: 'Podkast #14 — Startap va pul', channelId: 'c1', status: 'cutting', progress: 30, visibility: 'public', duration: 2538, clips: detectClips(2538).slice(0, 6), createdAt: iso(-4) },
    { id: 'j2', kind: 'upload', title: 'Samarqand vlog', channelId: 'c2', status: 'scheduled', progress: 0, visibility: 'public', duration: 812, at: iso(60 * 20), createdAt: iso(-30) },
    { id: 'j5', kind: 'upload', title: 'Buxoro: eski shahar', channelId: 'c2', status: 'scheduled', progress: 0, visibility: 'public', duration: 640, at: iso(60 * 44), createdAt: iso(-30) },
    { id: 'j6', kind: 'shorts', title: 'Montaj sirlari — 3-qism', channelId: 'c1', status: 'scheduled', progress: 0, visibility: 'public', duration: 1710, clips: detectClips(1710).slice(0, 5), at: iso(60 * 70), every: 1, createdAt: iso(-90) },
    { id: 'j3', kind: 'shorts', title: 'Intervyu: Montajchi kasbi', channelId: 'c1', status: 'done', progress: 100, visibility: 'public', duration: 3120, clips: detectClips(3120).slice(0, 8), createdAt: iso(-60 * 26), views: 48_210 },
    { id: 'j4', kind: 'upload', title: 'Kamera sharhi', channelId: 'c2', status: 'done', progress: 100, visibility: 'unlisted', duration: 954, createdAt: iso(-60 * 50), views: 6_930 },
    { id: 'j7', kind: 'shorts', title: 'Podkast #13 — Sotuv', channelId: 'c1', status: 'done', progress: 100, visibility: 'public', duration: 2890, clips: detectClips(2890).slice(0, 5), createdAt: iso(-60 * 80), views: 91_540 },
  ],
  incomes: [
    { id: 'i1', channelId: 'c1', source: 'brand', amount: 450, date: iso(-60 * 24 * 12).slice(0, 10), note: 'Integratsiya: bank ilovasi' },
    { id: 'i2', channelId: 'c4', source: 'brand', amount: 180, date: iso(-60 * 24 * 26).slice(0, 10), note: 'Retsept: yog‘ brendi' },
  ],
  platformIds: [],
  settings: DEFAULT_SETTINGS,
  videoMeta: {},
  studioVideos: [],
  playlists: [
    { id: 'pl1', channelId: 'c1', title: 'Podkastlar', privacy: 'public', videoIds: [] },
    { id: 'pl2', channelId: 'c1', title: 'Intervyular', privacy: 'public', videoIds: [] },
    { id: 'pl3', channelId: 'c3', title: 'Tarix: qisqa', privacy: 'public', videoIds: [] },
  ],
  replies: [],
  uploadDefaults: {},
})

// Eski (v2) holatni yangi shaklga o'tkazadi.
function migrate(raw: any): State {
  const base = seed()
  return {
    channels: (raw.channels ?? base.channels).map((c: any) => ({ monetization: 'none', ...c })),
    jobs: raw.jobs ?? base.jobs,
    incomes: raw.incomes ?? [],
    platformIds: raw.platformIds ?? [],
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
    videoMeta: raw.videoMeta ?? {},
    studioVideos: raw.studioVideos ?? [],
    playlists: raw.playlists ?? base.playlists,
    replies: raw.replies ?? [],
    uploadDefaults: raw.uploadDefaults ?? {},
  }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY)
    if (raw) return migrate(JSON.parse(raw))
  } catch {
    /* buzilgan — boshidan */
  }
  return seed()
}

export const due = (j: Job) => !j.at || new Date(j.at).getTime() <= Date.now()

function step(j: Job): Job {
  if (j.real) return j // haqiqiy yuklash progressi tashqaridan keladi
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
      return p >= 100 ? { ...j, status: 'done', progress: 100, views: 0, createdAt: new Date().toISOString() } : { ...j, progress: p }
    }
    default:
      return j
  }
}

const busy = (j: Job) => !j.real && j.status !== 'done' && j.status !== 'failed' && (j.status !== 'scheduled' || due(j))

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'addJobs':
      return { ...s, jobs: [...a.jobs, ...s.jobs] }
    case 'patchJob':
      return { ...s, jobs: s.jobs.map((j) => (j.id === a.id ? { ...j, ...a.patch } : j)) }
    case 'tick':
      return s.jobs.some(busy) ? { ...s, jobs: s.jobs.map(step) } : s
    case 'addChannel':
      if (a.channel.ytId && s.channels.some((c) => c.ytId === a.channel.ytId)) return s
      return { ...s, channels: [...s.channels, a.channel] }
    case 'updateChannel':
      return { ...s, channels: s.channels.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) }
    case 'removeChannel':
      // Kanal uzilsa — uning navbatdagi ishlari ham o'chadi (yetim ishlar qolmasin).
      return {
        ...s,
        channels: s.channels.filter((c) => c.id !== a.id),
        jobs: s.jobs.filter((j) => j.channelId !== a.id || j.status === 'done'),
        incomes: s.incomes.map((i) => (i.channelId === a.id ? { ...i, channelId: undefined } : i)),
      }
    case 'removeJob':
      return { ...s, jobs: s.jobs.filter((j) => j.id !== a.id) }
    case 'publishNow':
      return { ...s, jobs: s.jobs.map((j) => (j.id === a.id ? { ...j, at: undefined, status: j.status === 'scheduled' ? 'uploading' : j.status } : j)) }
    case 'addIncome':
      return { ...s, incomes: [a.income, ...s.incomes] }
    case 'removeIncome':
      return { ...s, incomes: s.incomes.filter((i) => i.id !== a.id) }
    case 'addPlatformId':
      return s.platformIds.includes(a.ytId) ? s : { ...s, platformIds: [...s.platformIds, a.ytId] }
    case 'settings':
      return { ...s, settings: { ...s.settings, ...a.patch } }
    case 'patchVideo':
      return {
        ...s,
        videoMeta: { ...s.videoMeta, [a.id]: { ...s.videoMeta[a.id], ...a.meta } },
        studioVideos: a.video ? s.studioVideos.map((v) => (v.id === a.id ? { ...v, ...a.video } : v)) : s.studioVideos,
      }
    case 'setUploadDefaults': {
      const next = { ...s.uploadDefaults }
      if (a.defaults) next[a.channelId] = a.defaults
      else delete next[a.channelId]
      return { ...s, uploadDefaults: next }
    }
    case 'addStudioVideo':
      return { ...s, studioVideos: [a.video, ...s.studioVideos], videoMeta: { ...s.videoMeta, [a.video.id]: a.meta } }
    case 'addPlaylist':
      return { ...s, playlists: [...s.playlists, a.playlist] }
    case 'addReply':
      return { ...s, replies: [...s.replies, a.reply] }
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
      try {
        const slim = { ...state, jobs: state.jobs.map((j) => ({ ...j, thumb: undefined, clips: j.clips?.map((c) => ({ ...c, thumb: undefined })) })) }
        localStorage.setItem(KEY, JSON.stringify(slim))
      } catch {
        /* xotira to'lgan — sessiya davomida ishlayveradi */
      }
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

// ---------- Haqiqiy kanal snapshotlari (alohida kalit — asosiy holatni og'irlashtirmasin) ----------

const SNAP_KEY = 'cc-snapshots-v1'
const listeners = new Set<() => void>()
let snaps: Record<string, Snapshot> = (() => {
  try {
    return JSON.parse(localStorage.getItem(SNAP_KEY) || '{}')
  } catch {
    return {}
  }
})()

export const getSnapshots = () => snaps
export function setSnapshot(channelId: string, snap: Snapshot | null) {
  snaps = { ...snaps }
  if (snap) snaps[channelId] = snap
  else delete snaps[channelId]
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(snaps))
  } catch {
    /* sig'masa — faqat xotirada */
  }
  listeners.forEach((l) => l())
}
export const subscribeSnapshots = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
