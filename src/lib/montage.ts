// AI montaj: katta faylni bo'laklab yuklash, Claude CLI montaj vazifasi, holatni kuzatish.
// Backend rejimida haqiqiy ish (server/app/montage.py); aks holda — demo simulyatsiya.

import { API_URL, mode } from './youtube'

export type Preset = 'shorts' | 'highlight' | 'clean' | 'promo' | 'custom'
export type Aspect = '9:16' | '1:1' | '4:5' | '16:9' | 'source'
export type Engine = 'claude' | 'resolve' | 'auto' | 'subscription'

export type Brief = {
  preset: Preset
  aspect: Aspect
  target: number // soniya; 0 — avto
  subtitles: boolean
  language: string
  instructions: string
  engine: Engine
  quality: 'fast' | 'high'
  grade: string // '' — Claude tanlaydi
  transition: string
}

export const PRESETS: Record<Preset, { label: string; hint: string; aspect: Aspect; target: number }> = {
  shorts: { label: 'Shorts', hint: '≤60 s, vertikal, kuchli hook', aspect: '9:16', target: 60 },
  highlight: { label: 'Highlight', hint: 'eng zo‘r lahzalar, ~3 daqiqa', aspect: '16:9', target: 180 },
  clean: { label: 'Toza montaj', hint: 'pauza, “ee-mm”, xatolar kesiladi', aspect: 'source', target: 0 },
  promo: { label: 'Reklama', hint: '30 s treyler', aspect: '9:16', target: 30 },
  custom: { label: 'Erkin', hint: 'faqat sizning ko‘rsatmangiz', aspect: 'source', target: 0 },
}

export const GRADES: [string, string][] = [
  ['', 'Claude tanlaydi'],
  ['natural', 'Tabiiy'],
  ['warm', 'Iliq'],
  ['cool', 'Sovuq'],
  ['cinematic', 'Kino (teal-orange)'],
  ['vivid', 'Yorqin'],
  ['bw', 'Oq-qora'],
  ['none', "O‘zgarishsiz"],
]
export const TRANSITIONS: [string, string][] = [
  ['', 'Claude tanlaydi'],
  ['cut', 'Kesish'],
  ['crossfade', 'Crossfade'],
  ['dip', 'Qora orqali'],
]

export type Probe = { duration: number; width: number; height: number; fps: string; audio: boolean }
export type Media = { id: string; filename: string; size: number; received: number; complete: boolean; probe: Probe | null; chunkSize: number }
export type Segment = { start: number; end: number; reason: string; zoom?: number; speed?: number; push?: boolean }
export type LogLine = { t: number; kind: 'system' | 'text' | 'tool' | 'error' | 'result' | 'stage'; text: string }
export type Result = {
  title: string
  description: string
  tags: string[]
  hook?: string
  chapters?: { t: number; title: string }[]
  segments: Segment[]
  transition?: string
  grade?: string
  captions?: number
  notes: string
  duration: number
  width: number
  height: number
  size: number
  sourceDuration: number
  files: string[]
  version?: number
}
export type Job = {
  id: string
  mediaId: string
  status: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'canceled'
  stage: string
  progress: number
  engine: Engine | null
  brief: Brief
  result: Result | null
  error: string | null
  cost: number | null
  createdAt: string
  log: LogLine[]
  logNext: number
  editor?: import('./editor').EditorInfo
}
export type ClaudeAccount = { connected: boolean; shared: boolean; hint?: string; model?: string; spent?: number; jobs?: number; verifiedAt?: number }
export type ClaudeStatus = {
  installed: boolean
  path: string | null
  version: string | null
  auth: 'user_key' | 'shared' | 'none'
  model: string | null
  whisper: boolean
  ffmpeg: boolean
  resolve: string[]
  account: ClaudeAccount
  models: Record<string, string>
}

export const backend = mode === 'backend'

async function api<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  await ensureSession()
  const r = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: init.body && !(init.body instanceof Blob) ? { 'Content-Type': 'application/json', ...(init.headers || {}) } : init.headers,
  })
  if (r.status === 401 && !retried) {
    // Google'siz foydalanish: mehmon sessiyasi
    await fetch(`${API_URL}/auth/guest`, { method: 'POST', credentials: 'include' })
    return api<T>(path, init, true)
  }
  if (!r.ok) {
    let msg = `${r.status}`
    try {
      msg = (await r.json()).detail ?? msg
    } catch {
      /* */
    }
    const e = new Error(msg) as Error & { status?: number }
    e.status = r.status
    throw e
  }
  return r.json() as Promise<T>
}

// Sessiya (mehmon yoki Google) bo'lmasa — oldindan ochamiz, konsolda 401 chiqmasin
let session: Promise<unknown> | null = null
export const ensureSession = () => (session ??= fetch(`${API_URL}/auth/guest`, { method: 'POST', credentials: 'include' }).catch(() => null))

export const claudeStatus = () => api<ClaudeStatus>('/api/claude/status')
// Har bir foydalanuvchining o'z Claude akkaunti (Anthropic API kaliti, serverda shifrlangan)
export const connectClaude = (apiKey: string, model: string) => api<ClaudeAccount>('/api/claude/account', { method: 'PUT', body: JSON.stringify({ apiKey, model }) })
export const setClaudeModel = (model: string) => api<ClaudeAccount>('/api/claude/account', { method: 'PUT', body: JSON.stringify({ model }) })
export const disconnectClaude = () => api('/api/claude/account', { method: 'DELETE' })
// Claude obunasi (Pro/Max): foydalanuvchi o'z Claude'iga platformani konnektor (MCP) sifatida qo'shadi
export type Connector = { active: boolean; createdAt?: number; lastUsed?: number | null; calls?: number; base?: string; url?: string }
export const connectorStatus = () => api<Connector>('/api/connector')
export const createConnector = () => api<Connector>('/api/connector', { method: 'POST' })
export const revokeConnector = () => api('/api/connector', { method: 'DELETE' })
export const listJobs = () => api<Omit<Job, 'log'>[]>('/api/montage')
export const getJob = (id: string, since = 0) => api<Job>(`/api/montage/${id}?since=${since}`)
export const cancelJob = (id: string) => api(`/api/montage/${id}/cancel`, { method: 'POST' })
export const startJob = (mediaId: string, brief: Brief) => api<{ id: string }>('/api/montage', { method: 'POST', body: JSON.stringify({ mediaId, brief }) })
export const fileUrl = (id: string, name: string, download = false) => `${API_URL}/api/montage/${id}/files/${name}${download ? '?download=1' : ''}`

// ---------- Bo'laklab yuklash (uzilsa davom etadi) ----------

const keyOf = (f: File) => `cc-media:${f.name}:${f.size}:${f.lastModified}`

export async function uploadMedia(file: File, onProgress: (sent: number, total: number) => void, signal?: AbortSignal): Promise<Media> {
  let m: Media | null = null
  const saved = localStorage.getItem(keyOf(file))
  if (saved) {
    try {
      m = await api<Media>(`/api/media/${saved}`)
      if (m.complete) return m
    } catch {
      m = null
    }
  }
  if (!m) {
    m = await api<Media>('/api/media', { method: 'POST', body: JSON.stringify({ filename: file.name, size: file.size, type: file.type }) })
    localStorage.setItem(keyOf(file), m.id)
  }
  let offset = m.received
  let fails = 0
  onProgress(offset, file.size)
  while (offset < file.size) {
    if (signal?.aborted) throw new Error('To‘xtatildi')
    const chunk = file.slice(offset, offset + m.chunkSize)
    try {
      const r = await fetch(`${API_URL}/api/media/${m.id}?offset=${offset}`, { method: 'PUT', body: chunk, credentials: 'include', signal })
      if (r.status === 409) {
        offset = (await r.json()).received
        continue
      }
      if (!r.ok) throw new Error(`Yuklash: ${r.status}`)
      offset = (await r.json()).received
      fails = 0
      onProgress(offset, file.size)
    } catch (e) {
      if (signal?.aborted) throw new Error('To‘xtatildi')
      if (++fails > 5) throw e
      await new Promise((res) => setTimeout(res, 1000 * fails)) // tarmoq uzilsa — qayta urinish
      const cur = await api<Media>(`/api/media/${m.id}`).catch(() => null)
      if (cur) offset = cur.received
    }
  }
  const done = await api<Media>(`/api/media/${m.id}/complete`, { method: 'POST' })
  localStorage.removeItem(keyOf(file))
  return done
}

// ---------- Demo simulyatsiya (backend yo'q) ----------

export function demoProbe(file: File): Promise<Probe> {
  return new Promise((res) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    const url = URL.createObjectURL(file)
    v.src = url
    v.onloadedmetadata = () => {
      res({ duration: v.duration || 60, width: v.videoWidth, height: v.videoHeight, fps: '30/1', audio: true })
      URL.revokeObjectURL(url)
    }
    v.onerror = () => res({ duration: 60, width: 1920, height: 1080, fps: '30/1', audio: true })
  })
}

export function demoPlan(duration: number, brief: Brief, title: string): Result {
  const target = brief.target || Math.min(duration * 0.7, duration - 2)
  const n = Math.max(2, Math.min(8, Math.round(target / 8)))
  const len = Math.min(target / n, duration / n - 0.5)
  const segments: Segment[] = Array.from({ length: n }, (_, i) => {
    const start = +(i * (duration / n) + (duration / n - len) * 0.4).toFixed(2)
    return { start, end: +(start + len).toFixed(2), reason: ['hook — kuchli boshlanish', 'asosiy fikr', 'kulgili lahza', 'misol', 'xulosa'][i % 5], zoom: i % 3 === 1 ? 1.2 : 1 }
  })
  const out = segments.reduce((s, x) => s + x.end - x.start, 0)
  const dims: Record<Aspect, [number, number]> = { '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080], source: [1920, 1080] }
  return {
    title: `${title} — eng zo‘r lahzalar`.slice(0, 100),
    description: 'Demo: haqiqiy montaj backend va Claude CLI bilan bajariladi.',
    tags: ['uzbekistan', 'shorts', 'vlog'],
    hook: 'Buni ko‘ring',
    segments,
    transition: brief.transition || 'crossfade',
    grade: brief.grade || 'natural',
    captions: brief.subtitles ? 42 : 0,
    notes: `Demo reja: ${n} bo‘lak, pauzalar kesildi, hook boshida.`,
    duration: out,
    width: dims[brief.aspect][0],
    height: dims[brief.aspect][1],
    size: 0,
    sourceDuration: duration,
    files: [],
  }
}

export const DEMO_LOG: [LogLine['kind'], string][] = [
  ['stage', 'Tahlil: davomiylik, pauzalar, sahnalar, kadrlar'],
  ['stage', '37 ta pauza topildi'],
  ['stage', '8 ta kadr varag‘i tayyor'],
  ['system', 'Claude ishga tushdi · model: (demo)'],
  ['tool', 'Read: probe.json'],
  ['tool', 'Read: silences.json'],
  ['tool', 'Read: sheets/sheet_01.jpg'],
  ['text', 'Video — suhbat. Boshidagi 12 soniya sekin, hook uchun 1:45 dagi kulgili joyni oldinga olaman.'],
  ['tool', 'Bash: ffmpeg -ss 105 -i input.mp4 -frames:v 1 f_105.jpg'],
  ['tool', 'Read: f_105.jpg'],
  ['text', 'Yuz kadrning chap tomonida — vertikal kesimda focusX=0.35.'],
  ['tool', 'Write: edl.json'],
  ['result', 'Montaj rejasi tayyor.'],
  ['stage', 'Reja: bo‘laklar, crossfade, kino rang, subtitr'],
  ['stage', 'render: bo‘laklar'],
  ['stage', 'render: yakuniy (rang, subtitr, -14 LUFS)'],
  ['stage', 'Tayyor'],
]
