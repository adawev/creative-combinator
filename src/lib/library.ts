// Video kutubxonasi va kunlik statistika — demo generator va umumiy turlar.
// Haqiqiy Google ulanishida xuddi shu shakldagi ma'lumot YouTube API'dan keladi (src/lib/youtube.ts).

import { potentialRpm, rpmFor, type Monetization } from './money'

export type VideoKind = 'short' | 'long'
export type VideoSource = 'platform' | 'external'

export type Video = {
  id: string
  channelId: string
  title: string
  kind: VideoKind
  source: VideoSource // platforma orqali joylangan yoki YouTube Studio'da to'g'ridan
  publishedAt: string
  duration: number
  views: number
  likes: number
  comments: number
  watchHours: number
  revenue: number // USD, ijodkorga tushgan (taxminiy yoki API)
  potential: number // USD, YPP bo'lganda
  thumb?: string // URL (haqiqiy) — demo'da yo'q
  ytId?: string
}

export type DayStat = {
  date: string // YYYY-MM-DD
  views: number
  platform: number
  external: number
  revenue: number
  potential: number
  subs: number
  watchHours: number
}

export type ChannelData = { videos: Video[]; daily: DayStat[]; real: boolean }

export type ChannelMeta = { id: string; name: string; monetization: Monetization; rpmLong?: number; rpmShort?: number; subs: number }

const DAY = 864e5
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10)

export function rng(seed: number) {
  let s = Math.abs(Math.round(seed)) % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const hash = (str: string) => [...str].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)

const T = {
  a: ['Podkast', 'Intervyu', 'Vlog', 'Sharh', 'Tarix', 'Retsept', 'Montaj', 'Startap', 'Futbol', 'Sayohat', 'Kino', 'Texno', 'Biznes', 'Ingliz tili', 'Avto'],
  b: [
    'sirlari',
    'haqida rost gap',
    '— 1 daqiqada',
    'kim yutdi?',
    'eng zo‘r lahza',
    'hech kim aytmagan',
    'boshlovchilar uchun',
    'qanday pul topadi',
    '— kutilmagan final',
    'TOP-5',
    'xatolar',
    'Toshkentda',
    'Samarqand',
    'savol-javob',
    '— qism',
  ],
}

function title(r: () => number, i: number) {
  const a = T.a[Math.floor(r() * T.a.length)]
  const b = T.b[Math.floor(r() * T.b.length)]
  return b === '— qism' ? `${a} — ${1 + (i % 40)}-qism` : `${a} ${b}`
}

// Ko'rishlar taqsimoti: chiqqan kuni cho'qqi, keyin so'nib boradi.
function curve(kind: VideoKind) {
  const half = kind === 'short' ? 2.2 : 9
  return (d: number) => Math.pow(0.5, d / half)
}

// Ko'rish modeli o'zgarishlari: 24-avgustdan keyin +6%, 16-noyabrdan TV co-view ~ +9%.
const COUNT_BOOST = [
  { t: Date.parse('2026-08-24'), k: 1.06 },
  { t: Date.parse('2026-11-16'), k: 1.09 },
]
const boost = (t: number) => COUNT_BOOST.reduce((m, c) => (t >= c.t ? m * c.k : m), 1)

export function demoChannelData(ch: ChannelMeta, platformExtra: Video[] = []): ChannelData {
  const r = rng(hash(ch.id) + 101)
  const now = Date.now()
  const size = Math.max(20, Math.min(900, Math.round(ch.subs / 30) + 40))
  const shortShare = 0.55 + r() * 0.35
  const scale = Math.max(200, ch.subs * (0.6 + r()))
  const vids: Video[] = []
  for (let i = 0; i < size; i++) {
    const kind: VideoKind = r() < shortShare ? 'short' : 'long'
    const age = Math.pow(r(), 1.25) * 365
    const publishedAt = new Date(now - age * DAY - r() * 6e7).toISOString()
    const viral = r() > 0.965 ? 8 + r() * 30 : 1
    const base = (kind === 'short' ? 2.4 : 0.9) * scale * (0.15 + r() * 1.4) * viral
    const views = Math.round(base * Math.min(1, 0.25 + age / 20))
    const duration = kind === 'short' ? 12 + Math.round(r() * 48) : 240 + Math.round(r() * 2400)
    const avgPct = kind === 'short' ? 0.75 : 0.32 + r() * 0.2
    const watchHours = (views * duration * avgPct) / 3600
    const rpm = rpmFor(kind, ch.monetization, kind === 'short' ? ch.rpmShort : ch.rpmLong)
    const pot = potentialRpm(kind, kind === 'short' ? ch.rpmShort : ch.rpmLong)
    vids.push({
      id: `${ch.id}-v${i}`,
      channelId: ch.id,
      title: title(r, i),
      kind,
      source: r() < 0.38 ? 'platform' : 'external',
      publishedAt,
      duration,
      views,
      likes: Math.round(views * (0.02 + r() * 0.05)),
      comments: Math.round(views * (0.001 + r() * 0.004)),
      watchHours,
      revenue: (views / 1000) * rpm * (0.7 + r() * 0.6),
      potential: (views / 1000) * pot,
    })
  }
  const videos = [...platformExtra.filter((v) => v.channelId === ch.id), ...vids].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  return { videos, daily: dailyFrom(videos, ch.subs, hash(ch.id)), real: false }
}

// Videolar ro'yxatidan oxirgi 365 kunlik kunlik qatorni yig'adi.
export function dailyFrom(videos: Video[], subs: number, seed = 1): DayStat[] {
  const now = Date.now()
  const start = now - 364 * DAY
  const days: DayStat[] = Array.from({ length: 365 }, (_, i) => ({
    date: isoDay(start + i * DAY),
    views: 0,
    platform: 0,
    external: 0,
    revenue: 0,
    potential: 0,
    subs: 0,
    watchHours: 0,
  }))
  for (const v of videos) {
    const pub = Date.parse(v.publishedAt)
    const first = Math.max(0, Math.floor((pub - start) / DAY))
    if (first > 364) continue
    const f = curve(v.kind)
    let norm = 0
    for (let d = first; d < 365; d++) norm += f(d - first)
    if (!norm) continue
    for (let d = first; d < 365; d++) {
      const w = f(d - first) / norm
      if (w < 1e-4) break
      const day = days[d]
      const k = boost(Date.parse(day.date))
      const views = v.views * w * k
      day.views += views
      if (v.source === 'platform') day.platform += views
      else day.external += views
      day.revenue += v.revenue * w
      day.potential += v.potential * w
      day.watchHours += v.watchHours * w
    }
  }
  const r = rng(seed + 9)
  const total = days.reduce((s, d) => s + d.views, 0) || 1
  for (const d of days) {
    d.views = Math.round(d.views)
    d.platform = Math.round(d.platform)
    d.external = Math.round(d.external)
    d.subs = Math.max(0, Math.round((d.views / total) * subs * 0.55 * (0.7 + r() * 0.6)))
  }
  return days
}

export function sumDays(days: DayStat[]) {
  return days.reduce(
    (s, d) => ({
      views: s.views + d.views,
      platform: s.platform + d.platform,
      external: s.external + d.external,
      revenue: s.revenue + d.revenue,
      potential: s.potential + d.potential,
      subs: s.subs + d.subs,
      watchHours: s.watchHours + d.watchHours,
    }),
    { views: 0, platform: 0, external: 0, revenue: 0, potential: 0, subs: 0, watchHours: 0 },
  )
}

// Bir nechta kanal qatorlarini sana bo'yicha qo'shadi.
export function mergeDaily(list: DayStat[][]): DayStat[] {
  const map = new Map<string, DayStat>()
  for (const days of list)
    for (const d of days) {
      const m = map.get(d.date)
      if (!m) map.set(d.date, { ...d })
      else {
        m.views += d.views
        m.platform += d.platform
        m.external += d.external
        m.revenue += d.revenue
        m.potential += d.potential
        m.subs += d.subs
        m.watchHours += d.watchHours
      }
    }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export const seedOf = (id: string) => Math.abs(hash(id))
