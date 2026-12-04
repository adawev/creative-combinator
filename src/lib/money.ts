// Daromad hisob-kitobi: RPM taxminlari, valyuta, YPP talablari.
//
// Manbalar (2026):
// - IIV (CERR) baholashi: O'zbekiston uchun reklama stavkasi 1000 ko'rishga $0.80–$1.40 (Kursiv, 23.09.2026).
// - YPP O'zbekistonda hali yo'q — daromad faqat xorijiy auditoriya, MCN/tarmoq yoki xorijda ro'yxatdan o'tgan kanal orqali.
// - Shorts: reklama puli umumiy fonddan, ijodkorga 45%; uzun video: 55%.

export type Monetization = 'ypp' | 'network' | 'none'
export type Currency = 'USD' | 'UZS'

export const monetizationLabel: Record<Monetization, string> = {
  ypp: 'YPP (AdSense)',
  network: 'Tarmoq (MCN)',
  none: 'Monetizatsiyasiz',
}

// 1000 ko'rishga sof daromad (ijodkor ulushi), USD.
export const RPM = {
  long: { low: 0.8, mid: 1.1, high: 1.4 },
  short: { low: 0.03, mid: 0.06, high: 0.1 },
}

// Tarmoq (MCN) odatda 20–30% ulush oladi.
export const NETWORK_SHARE = 0.75

export function rpmFor(kind: 'short' | 'long', m: Monetization, custom?: number) {
  const base = custom ?? RPM[kind].mid
  if (m === 'none') return 0
  if (m === 'network') return base * NETWORK_SHARE
  return base
}

// Monetizatsiya yo'q bo'lsa ham "agar YPP ochilsa" salohiyati.
export const potentialRpm = (kind: 'short' | 'long', custom?: number) => custom ?? RPM[kind].mid

export function money(usd: number, cur: Currency, rate: number, opts: { compact?: boolean } = {}) {
  if (cur === 'UZS') {
    const v = usd * rate
    if (opts.compact) {
      if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace('.0', '')} mlrd so‘m`
      if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace('.0', '')} mln so‘m`
      if (v >= 1e3) return `${(v / 1e3).toFixed(0)} ming so‘m`
    }
    return `${Math.round(v).toLocaleString('ru-RU').replace(/,/g, ' ')} so‘m`
  }
  if (opts.compact && usd >= 10_000) return `$${(usd / 1000).toFixed(1).replace('.0', '')}K`
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: usd < 100 ? 2 : 0, maximumFractionDigits: usd < 100 ? 2 : 0 })}`
}

// YPP talablari (YouTube Help, 2026).
export const YPP = {
  full: { subs: 1000, watchHours: 4000, shortsViews90: 10_000_000 },
  expanded: { subs: 500, uploads90: 3, watchHours: 3000, shortsViews90: 3_000_000 },
}

export type YppInput = { subs: number; watchHours12m: number; shortsViews90: number; uploads90: number }

export function yppProgress(x: YppInput) {
  const full = Math.min(
    1,
    Math.min(x.subs / YPP.full.subs, 1) * 0.5 + Math.max(Math.min(x.watchHours12m / YPP.full.watchHours, 1), Math.min(x.shortsViews90 / YPP.full.shortsViews90, 1)) * 0.5,
  )
  const fullOk = x.subs >= YPP.full.subs && (x.watchHours12m >= YPP.full.watchHours || x.shortsViews90 >= YPP.full.shortsViews90)
  const expOk =
    x.subs >= YPP.expanded.subs &&
    x.uploads90 >= YPP.expanded.uploads90 &&
    (x.watchHours12m >= YPP.expanded.watchHours || x.shortsViews90 >= YPP.expanded.shortsViews90)
  return { full, fullOk, expOk }
}

// Markaziy bank kursi (CBU ochiq JSON). Ishlamasa — qo'lda kiritiladi.
export async function fetchCbuRate(): Promise<number | null> {
  try {
    const r = await fetch('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/')
    if (!r.ok) return null
    const j = (await r.json()) as { Rate?: string }[]
    const v = Number(j?.[0]?.Rate)
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}

// YouTube hisoblash o'zgarishlari — grafikdagi belgilar.
export const VIEW_COUNT_CHANGES = [
  { date: '2026-08-24', label: "Ko‘rish 1-kadrdan" },
  { date: '2026-11-16', label: 'TV co-view' },
]
