// Muharrir (DaVinci Resolve uslubi): timeline holati, undo/redo, vaqt hisoblari, rang/ovoz, backend API.
// Vaqtlar: "manba" (source, asl video soniyalari) va "timeline" (montaj natijasi soniyalari).

import { API_URL } from './youtube'
import { ensureSession, type Aspect, type Brief, type Probe } from './montage'

export type Color = { exposure: number; contrast: number; saturation: number; temperature: number; tint: number }
export type Clip = {
  id: string
  start: number
  end: number
  reason: string
  speed: number
  zoom: number
  push: boolean
  focusX: number
  focusY: number
  gain: number
  mute: boolean
}
export type Plan = {
  title: string
  description: string
  tags: string[]
  notes: string
  chapters: { t: number; title: string }[]
  segments: Clip[]
  transition: 'cut' | 'crossfade' | 'dip'
  transitionDuration: number
  grade: string
  captions: { enabled: boolean; style: 'shorts' | 'classic' }
  hook: { text: string; seconds: number }
  audio: { normalize: boolean; denoise: boolean; gain: number }
  color: Color
}
export type Word = { word: string; start: number; end: number }
export type StripMeta = { every: number; count: number; tileW: number; tileH: number; width: number }
export type Peaks = { rate: number; data: number[] }
export type EditorInfo = {
  assets: { proxy: boolean; strip: StripMeta | null; peaks: boolean; building: boolean }
  planVersion: number
  transcript: boolean
  revise: { state: 'running' | 'done' | 'error'; instruction: string; message: string; at: number } | null
  busy: boolean
}

export const NEUTRAL: Color = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0 }
export const COLOR_RANGE: Record<keyof Color, [number, number, number, string]> = {
  exposure: [-1, 1, 0.01, 'Ekspozitsiya'],
  contrast: [0.5, 1.5, 0.01, 'Kontrast'],
  saturation: [0, 2, 0.01, 'To‘yinganlik'],
  temperature: [-1, 1, 0.01, 'Harorat'],
  tint: [-1, 1, 0.01, 'Tint'],
}
export const LOOKS: [string, string][] = [
  ['none', 'Asl'],
  ['natural', 'Tabiiy'],
  ['warm', 'Iliq'],
  ['cool', 'Sovuq'],
  ['cinematic', 'Kino'],
  ['vivid', 'Yorqin'],
  ['bw', 'Oq-qora'],
]
export const ASPECTS: [Aspect, string, number | null][] = [
  ['9:16', 'Shorts / Reels', 9 / 16],
  ['1:1', 'Kvadrat', 1],
  ['4:5', 'Instagram', 4 / 5],
  ['16:9', 'YouTube', 16 / 9],
  ['source', 'Manba', null],
]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
let seq = 0
export const newId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`

// Backenddan kelgan reja → muharrir rejasi (yetishmagan maydonlar to'ldiriladi)
export function toPlan(raw: Partial<Plan> & { segments?: Partial<Clip>[] }, duration: number): Plan {
  // montaj natijasi (Result) ham qabul qilinadi: hook — matn, captions — so'zlar soni
  const r = raw as unknown as Record<string, unknown>
  if (typeof r.hook === 'string') raw = { ...raw, hook: { text: r.hook, seconds: 2.5 } }
  if (typeof r.captions === 'number') raw = { ...raw, captions: { enabled: r.captions > 0, style: 'shorts' } }
  return {
    title: raw.title ?? '',
    description: raw.description ?? '',
    tags: raw.tags ?? [],
    notes: raw.notes ?? '',
    chapters: raw.chapters ?? [],
    segments: (raw.segments ?? []).map((s) => ({
      id: newId(),
      start: clamp(s.start ?? 0, 0, duration),
      end: clamp(s.end ?? duration, 0, duration),
      reason: s.reason ?? '',
      speed: s.speed ?? 1,
      zoom: s.zoom ?? 1,
      push: !!s.push,
      focusX: s.focusX ?? 0.5,
      focusY: s.focusY ?? 0.45,
      gain: s.gain ?? 0,
      mute: !!s.mute,
    })),
    transition: (raw.transition as Plan['transition']) ?? 'cut',
    transitionDuration: raw.transitionDuration ?? 0.35,
    grade: raw.grade ?? 'natural',
    captions: { enabled: raw.captions?.enabled ?? false, style: raw.captions?.style ?? 'classic' },
    hook: { text: raw.hook?.text ?? '', seconds: raw.hook?.seconds ?? 2.5 },
    audio: { normalize: raw.audio?.normalize ?? true, denoise: !!raw.audio?.denoise, gain: raw.audio?.gain ?? 0 },
    color: { ...NEUTRAL, ...(raw.color ?? {}) },
  }
}

// Backendga yuboriladigan shakl (id'siz)
export const toWire = (p: Plan) => ({ ...p, segments: p.segments.map(({ id: _id, ...s }) => s) })

// ---------- Timeline hisoblari ----------

export type Placed = { clip: Clip; index: number; t0: number; t1: number }

export const clipDur = (c: Clip) => (c.end - c.start) / c.speed

export function layout(clips: Clip[]): { items: Placed[]; total: number } {
  let t = 0
  const items = clips.map((clip, index) => {
    const t0 = t
    t += clipDur(clip)
    return { clip, index, t0, t1: t }
  })
  return { items, total: t }
}

export function locate(items: Placed[], t: number): { item: Placed; src: number } | null {
  if (!items.length) return null
  const item = items.find((p) => t < p.t1) ?? items[items.length - 1]
  const local = clamp(t - item.t0, 0, item.t1 - item.t0)
  return { item, src: item.clip.start + local * item.clip.speed }
}

export const editPoints = (items: Placed[]) => [0, ...items.map((p) => p.t1)]

// Kadrlash: chiqish formatiga manbadan qaysi to'rtburchak olinadi (backend seg_video_filter bilan bir xil)
export function cropRect(c: Clip, W: number, H: number, outAspect: number, progress = 0) {
  const zoom = c.zoom * (c.push ? 1 + 0.08 * progress : 1)
  let cw = W / H > outAspect ? H * outAspect : W
  let ch = W / H > outAspect ? H : W / outAspect
  cw /= zoom
  ch /= zoom
  const x = clamp(c.focusX * W - cw / 2, 0, W - cw)
  const y = clamp(c.focusY * H - ch / 2, 0, H - ch)
  return { x, y, w: cw, h: ch }
}

export const outAspectOf = (aspect: Aspect, probe: Probe) => ASPECTS.find(([a]) => a === aspect)?.[2] ?? probe.width / Math.max(1, probe.height)

// ---------- Rang: SVG feColorMatrix (render bilan taxminan bir xil) ----------

const LOOK: Record<string, Partial<{ c: number; s: number; r: number; g: number; b: number; br: number }>> = {
  none: {},
  natural: { c: 1.05, s: 1.08 },
  warm: { c: 1.04, s: 1.1, r: 0.045, g: 0.012, b: -0.045 },
  cool: { c: 1.04, r: -0.035, b: 0.05 },
  cinematic: { c: 1.1, s: 0.92, r: -0.015, b: 0.035 },
  vivid: { c: 1.08, s: 1.3 },
  bw: { c: 1.12, s: 0 },
}

export function colorMatrix(look: string, col: Color): string {
  const L = LOOK[look] ?? {}
  const s = (L.s ?? 1) * col.saturation
  const c = (L.c ?? 1) * col.contrast
  const br = col.exposure * 0.25
  const off = [(L.r ?? 0) + col.temperature * 0.08, (L.g ?? 0) - col.tint * 0.06, (L.b ?? 0) - col.temperature * 0.08]
  // to'yinganlik (Rec.709 luma)
  const lr = 0.2126
  const lg = 0.7152
  const lb = 0.0722
  const sat = [
    [lr + (1 - lr) * s, lg - lg * s, lb - lb * s],
    [lr - lr * s, lg + (1 - lg) * s, lb - lb * s],
    [lr - lr * s, lg - lg * s, lb + (1 - lb) * s],
  ]
  // feColorMatrix: 4x5 qatorlar (R G B A offset); kontrast 0.5 atrofida
  const m = sat.map((row, i) => [...row.map((v) => v * c), 0, 0.5 - 0.5 * c + br + off[i]])
  return [...m.flat(), 0, 0, 0, 1, 0].map((v) => +v.toFixed(4)).join(' ')
}

// ---------- Undo / redo ----------

export type History = { past: Plan[]; present: Plan; future: Plan[]; tag: string | null }

export const initHistory = (p: Plan): History => ({ past: [], present: p, future: [], tag: null })

// tag — slayderni sudrash kabi ketma-ket o'zgarishlarni bitta qadam qilib birlashtiradi
export function commit(h: History, next: Plan, tag: string | null = null): History {
  if (next === h.present) return h
  if (tag && tag === h.tag) return { ...h, present: next }
  return { past: [...h.past.slice(-99), h.present], present: next, future: [], tag }
}
export const undo = (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], tag: null } : h)
export const redo = (h: History): History => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), tag: null } : h)

// ---------- Timeline amallari ----------

export function splitAt(p: Plan, t: number): Plan {
  const { items } = layout(p.segments)
  const hit = locate(items, t)
  if (!hit) return p
  const { item, src } = hit
  const c = item.clip
  if (src - c.start < 0.3 || c.end - src < 0.3) return p
  const a = { ...c, end: +src.toFixed(3) }
  const b = { ...c, id: newId(), start: +src.toFixed(3) }
  const segs = [...p.segments]
  segs.splice(item.index, 1, a, b)
  return { ...p, segments: segs }
}

export const removeClips = (p: Plan, ids: Set<string>): Plan => ({ ...p, segments: p.segments.filter((c) => !ids.has(c.id)) })

export function moveClip(p: Plan, id: string, to: number): Plan {
  const from = p.segments.findIndex((c) => c.id === id)
  if (from < 0) return p
  const segs = [...p.segments]
  const [c] = segs.splice(from, 1)
  segs.splice(clamp(to > from ? to - 1 : to, 0, segs.length), 0, c)
  return { ...p, segments: segs }
}

export const patchClip = (p: Plan, id: string, patch: Partial<Clip>): Plan => ({ ...p, segments: p.segments.map((c) => (c.id === id ? { ...c, ...patch } : c)) })

export function insertClip(p: Plan, at: number, start: number, end: number, reason = 'qo‘lda qo‘shildi'): Plan {
  const { items } = layout(p.segments)
  const idx = items.findIndex((x) => at < (x.t0 + x.t1) / 2)
  const segs = [...p.segments]
  const clip: Clip = { id: newId(), start, end, reason, speed: 1, zoom: 1, push: false, focusX: 0.5, focusY: 0.45, gain: 0, mute: false }
  segs.splice(idx < 0 ? segs.length : idx, 0, clip)
  return { ...p, segments: segs }
}

// ---------- Format ----------

export function timecode(sec: number, fps = 30) {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = Math.floor(s % 60)
  const f = Math.floor((s - Math.floor(s)) * fps)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(h)}:${p(m)}:${p(ss)}:${p(f)}`
}

// ---------- Backend API ----------

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  await ensureSession()
  const r = await fetch(`${API_URL}${path}`, { ...init, credentials: 'include', headers: init.body ? { 'Content-Type': 'application/json' } : undefined })
  if (!r.ok) {
    let msg = `${r.status}`
    try {
      msg = (await r.json()).detail ?? msg
    } catch {
      /* */
    }
    throw new Error(msg)
  }
  return r.json() as Promise<T>
}

export type Loaded = { plan: Plan; brief: Brief; probe: Probe; filename: string; editor: EditorInfo }

export async function loadProject(id: string): Promise<Loaded> {
  const r = await call<Omit<Loaded, 'plan'> & { plan: Partial<Plan> }>(`/api/montage/${id}/plan`)
  return { ...r, plan: toPlan(r.plan as Plan, r.probe.duration) }
}
export const savePlan = (id: string, p: Plan) => call<{ plan: Plan; editor: EditorInfo }>(`/api/montage/${id}/plan`, { method: 'PUT', body: JSON.stringify({ plan: toWire(p) }) })
export const renderProject = (id: string, p: Plan, aspect: Aspect, quality: 'fast' | 'high') =>
  call(`/api/montage/${id}/render`, { method: 'POST', body: JSON.stringify({ plan: toWire(p), aspect, quality }) })
export const reviseProject = (id: string, instruction: string) => call(`/api/montage/${id}/revise`, { method: 'POST', body: JSON.stringify({ instruction }) })
export const asset = (id: string, name: string, v?: number | string) => `${API_URL}/api/montage/${id}/files/${name}${v ? `?v=${v}` : ''}`
export async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { credentials: 'include' })
    return r.ok ? ((await r.json()) as T) : null
  } catch {
    return null
  }
}

export function wordsFrom(transcript: { words?: Word[]; start: number; end: number; text: string }[] | null): Word[] {
  if (!transcript) return []
  const out: Word[] = []
  for (const s of transcript) {
    if (s.words?.length) out.push(...s.words.map((w) => ({ word: w.word.trim(), start: w.start, end: w.end })))
    else {
      const ws = s.text.split(/\s+/).filter(Boolean)
      const d = (s.end - s.start) / Math.max(1, ws.length)
      ws.forEach((w, i) => out.push({ word: w, start: s.start + i * d, end: s.start + (i + 1) * d }))
    }
  }
  return out
}

// ---------- Demo (backend yo'q): mahalliy fayl bilan ----------

export type DemoSession = { url: string; filename: string; probe: Probe; brief: Brief; plan: Plan; file: File }
let demo: DemoSession | null = null
export const setDemoSession = (s: DemoSession | null) => {
  demo = s
}
export const getDemoSession = () => demo

// Mahalliy faylning ovoz to'lqini (WebAudio) — 400 MB gacha
export async function localPeaks(file: File, rate = 20): Promise<Peaks | null> {
  if (file.size > 400 * 1024 ** 2) return null
  try {
    const ctx = new OfflineAudioContext(1, 1, 8000)
    const buf = await ctx.decodeAudioData(await file.arrayBuffer())
    const ch = buf.getChannelData(0)
    const step = Math.max(1, Math.floor(buf.sampleRate / rate))
    const vals: number[] = []
    for (let i = 0; i < ch.length; i += step) {
      let m = 0
      for (let k = i; k < Math.min(ch.length, i + step); k += 4) m = Math.max(m, Math.abs(ch[k]))
      vals.push(m)
    }
    const top = Math.max(...vals, 1e-6)
    return { rate: buf.sampleRate / step, data: vals.map((v) => Math.min(255, Math.round(Math.sqrt(v / top) * 255))) }
  } catch {
    return null
  }
}

// Mahalliy faylning kadrlar lentasi (canvas sprite)
export async function localStrip(url: string, duration: number, count = 60, height = 68): Promise<{ src: string; meta: StripMeta } | null> {
  const v = document.createElement('video')
  v.muted = true
  v.preload = 'auto'
  v.src = url
  try {
    await new Promise((res, rej) => {
      v.onloadeddata = res
      v.onerror = rej
    })
    const w = Math.round((v.videoWidth / v.videoHeight) * height) || 120
    const cv = document.createElement('canvas')
    cv.width = w * count
    cv.height = height
    const g = cv.getContext('2d')!
    const every = duration / count
    for (let i = 0; i < count; i++) {
      v.currentTime = Math.min(duration - 0.05, i * every + every / 2)
      await new Promise((res) => (v.onseeked = res))
      g.drawImage(v, i * w, 0, w, height)
    }
    return { src: cv.toDataURL('image/jpeg', 0.6), meta: { every, count, tileW: w, tileH: height, width: w * count } }
  } catch {
    return null
  }
}

// Demo rejimdagi "Claude": oddiy buyruqlarni mahalliy bajaradi
export function demoRevise(p: Plan, text: string): { plan: Plan; message: string } {
  const t = text.toLowerCase()
  let plan = p
  const said: string[] = []
  const num = Number(t.match(/(\d+)\s*(s|sek|soniya)/)?.[1] ?? NaN)
  if (/oxirgi/.test(t) && /(olib tashla|o'chir|o‘chir|kes)/.test(t) && plan.segments.length > 1) {
    plan = { ...plan, segments: plan.segments.slice(0, -1) }
    said.push('oxirgi bo‘lak olib tashlandi')
  } else if (/birinchi/.test(t) && /(olib tashla|o'chir|o‘chir|kes)/.test(t) && plan.segments.length > 1) {
    plan = { ...plan, segments: plan.segments.slice(1) }
    said.push('birinchi bo‘lak olib tashlandi')
  }
  if (!Number.isNaN(num) && /(qisqart|gacha|ga )/.test(t)) {
    let left = num
    const segs: Clip[] = []
    for (const c of plan.segments) {
      if (left <= 0.5) break
      const d = Math.min(clipDur(c), left)
      segs.push({ ...c, end: +(c.start + d * c.speed).toFixed(3) })
      left -= d
    }
    plan = { ...plan, segments: segs }
    said.push(`${num} s ga qisqartirildi`)
  }
  const looks: [RegExp, string][] = [[/kino|cinem/, 'cinematic'], [/iliq|warm/, 'warm'], [/sovuq|cool/, 'cool'], [/oq-qora|oq qora|b\/w/, 'bw'], [/yorqin|vivid/, 'vivid'], [/tabiiy/, 'natural']]
  for (const [re, g] of looks)
    if (re.test(t)) {
      plan = { ...plan, grade: g }
      said.push(`rang: ${g}`)
      break
    }
  if (/tezlashtir|tezroq/.test(t)) {
    plan = { ...plan, segments: plan.segments.map((c) => ({ ...c, speed: 1.15 })) }
    said.push('tezlik 1.15x')
  }
  if (/zoom|yaqinlashtir/.test(t)) {
    plan = { ...plan, segments: plan.segments.map((c, i) => (i % 2 ? { ...c, zoom: 1.2 } : c)) }
    said.push('har ikkinchi bo‘lakka zoom 1.2')
  }
  if (/subtitr/.test(t)) {
    plan = { ...plan, captions: { ...plan.captions, enabled: !/(o'chir|o‘chir|kerak emas)/.test(t) } }
    said.push(`subtitr ${plan.captions.enabled ? 'yoqildi' : 'o‘chirildi'}`)
  }
  const hook = text.match(/hook[^"“«]*["“«]([^"”»]+)["”»]/i)?.[1]
  if (hook) {
    plan = { ...plan, hook: { ...plan.hook, text: hook.slice(0, 60) } }
    said.push('hook matni yangilandi')
  }
  return { plan, message: said.length ? `Demo: ${said.join(', ')}.` : 'Demo rejimda faqat oddiy buyruqlar tushuniladi (masalan: “oxirgi bo‘lakni olib tashla”, “30 soniyaga qisqartir”, “kino rang ber”). To‘liq tahrir uchun backend + Claude CLI kerak.' }
}
