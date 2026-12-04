// Studio: video metama'lumoti (YouTube API maydonlariga mos), tekshiruvlar va fayl yordamchilari.

import type { Video } from './library'

export type Privacy = 'private' | 'unlisted' | 'public'

// YouTube Data API v3 `videos` resursidagi yoziladigan maydonlar.
export type VideoMeta = {
  title: string
  description: string
  tags: string[]
  categoryId: string
  privacy: Privacy
  publishAt?: string // ISO; faqat private bilan
  madeForKids: boolean | null // null — hali tanlanmagan (majburiy savol)
  synthetic: boolean | null // status.containsSyntheticMedia
  paidPromotion: boolean // paidProductPlacementDetails.hasPaidProductPlacement
  language: string // snippet.defaultLanguage + defaultAudioLanguage
  recordingDate?: string // YYYY-MM-DD
  license: 'youtube' | 'creativeCommon'
  embeddable: boolean
  publicStats: boolean
  localizations: Record<string, { title: string; description: string }>
  playlistIds: string[]
  thumb?: string // data URL yoki https
  captions: { lang: string; name: string }[]
}

export const emptyMeta = (title = ''): VideoMeta => ({
  title,
  description: '',
  tags: [],
  categoryId: '22',
  privacy: 'private',
  madeForKids: null,
  synthetic: null,
  paidPromotion: false,
  language: 'uz',
  license: 'youtube',
  embeddable: true,
  publicStats: true,
  localizations: {},
  playlistIds: [],
  captions: [],
})

// ---------- Yuklash andozalari (YouTube Studio → Settings → Upload defaults analogi) ----------
// YouTube'ning o'z andozalari faqat youtube.com/upload orqali brauzerdan yuklashga ta'sir qiladi va API'da yo'q —
// shuning uchun platforma ularni o'zi saqlaydi va API orqali yuklashda har bir videoga qo'llaydi.

export type UploadDefaults = {
  titleTemplate: string // {fayl} {kanal} {sana} {raqam}
  description: string // asosiy tavsif oxiriga qo'shiladi; {sarlavha} {kanal} {sana}
  tags: string[]
  categoryId: string
  privacy: Privacy
  language: string
  license: 'youtube' | 'creativeCommon'
  madeForKids: boolean | null // null — har safar so'ralsin
  synthetic: boolean | null
  paidPromotion: boolean
  embeddable: boolean
  publicStats: boolean
  playlistIds: string[]
}

export const emptyDefaults = (): UploadDefaults => ({
  titleTemplate: '',
  description: '',
  tags: [],
  categoryId: '22',
  privacy: 'private',
  language: 'uz',
  license: 'youtube',
  madeForKids: null,
  synthetic: null,
  paidPromotion: false,
  embeddable: true,
  publicStats: true,
  playlistIds: [],
})

export const TEMPLATE_VARS: [string, string][] = [
  ['{fayl}', 'fayl nomi'],
  ['{kanal}', 'kanal nomi'],
  ['{sana}', 'bugungi sana'],
  ['{raqam}', 'kanaldagi tartib raqami'],
]

type TemplateVar = 'fayl' | 'kanal' | 'sarlavha' | 'sana' | 'raqam'

/** Andozadagi o'zgaruvchilarni to'ldiradi. `only` berilsa — faqat o'shalar (qolganlari keyinroq, masalan har bir video uchun alohida to'ldiriladi). */
export function fillTemplate(t: string, v: { fayl?: string; kanal?: string; sarlavha?: string; raqam?: number; sana?: Date }, only?: TemplateVar[]) {
  const d = v.sana ?? new Date()
  const map: Record<TemplateVar, string> = {
    fayl: v.fayl ?? '',
    kanal: v.kanal ?? '',
    sarlavha: v.sarlavha ?? '',
    sana: `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`,
    raqam: String(v.raqam ?? 1),
  }
  let out = t
  for (const k of only ?? (Object.keys(map) as TemplateVar[])) out = out.replaceAll(`{${k}}`, map[k])
  // ketma-ket bo'sh joylarni bittaga (qator uzilishlari saqlanadi)
  return out.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim()
}

// Andoza kaliti: haqiqiy kanalda YouTube ID (kanal uzib qayta ulansa ham andoza saqlanadi), demo kanalda — mahalliy ID.
export const defaultsKey = (c: { id: string; ytId?: string }) => c.ytId ?? c.id

/** Andozani yangi videoga qo'llaydi. `given` — montaj/AI bergan maydonlar (ular ustun), andoza qolganini to'ldiradi. */
export function applyDefaults(base: VideoMeta, d: UploadDefaults | undefined, ctx: { fayl: string; kanal: string; raqam: number }, given: Partial<VideoMeta> = {}): VideoMeta {
  if (!d) return { ...base, ...given, title: (given.title ?? base.title).slice(0, 100) }
  const title = (given.title || (d.titleTemplate ? fillTemplate(d.titleTemplate, ctx) : '') || base.title).slice(0, 100)
  const footer = d.description ? fillTemplate(d.description, { ...ctx, sarlavha: title }) : ''
  const description = [given.description ?? '', footer].filter(Boolean).join('\n\n').slice(0, 5000)
  return {
    ...base,
    ...given,
    title,
    description,
    tags: [...new Set([...(given.tags ?? []), ...d.tags])].slice(0, 30),
    categoryId: given.categoryId ?? d.categoryId,
    privacy: given.privacy ?? d.privacy,
    language: given.language ?? d.language,
    license: given.license ?? d.license,
    madeForKids: given.madeForKids ?? d.madeForKids,
    synthetic: given.synthetic ?? d.synthetic,
    paidPromotion: given.paidPromotion ?? d.paidPromotion,
    embeddable: given.embeddable ?? d.embeddable,
    publicStats: given.publicStats ?? d.publicStats,
    playlistIds: [...new Set([...(given.playlistIds ?? []), ...d.playlistIds])],
  }
}

// YouTube standart kategoriyalari (ID — API'dagi qiymat).
export const CATEGORIES: [string, string][] = [
  ['1', 'Film va animatsiya'],
  ['2', 'Avtomobillar'],
  ['10', 'Musiqa'],
  ['15', 'Uy hayvonlari'],
  ['17', 'Sport'],
  ['19', 'Sayohat va voqealar'],
  ['20', "O‘yinlar"],
  ['22', 'Odamlar va bloglar'],
  ['23', 'Komediya'],
  ['24', "Ko‘ngilochar"],
  ['25', 'Yangiliklar va siyosat'],
  ['26', "Uslub va maslahatlar"],
  ['27', "Ta’lim"],
  ['28', 'Fan va texnologiya'],
  ['29', 'Notijorat va faollik'],
]

export const LANGUAGES: [string, string][] = [
  ['uz', "O‘zbekcha"],
  ['ru', 'Ruscha'],
  ['en', 'Inglizcha'],
  ['tr', 'Turkcha'],
  ['kk', 'Qozoqcha'],
  ['ky', "Qirg‘izcha"],
  ['tg', 'Tojikcha'],
  ['ar', 'Arabcha'],
]

export const privacyLabel: Record<Privacy, string> = { private: 'Shaxsiy', unlisted: "Ro‘yxatsiz", public: 'Ommaviy' }

// YouTube teglar limitini qanday hisoblaydi: vergullar ham, bo'shliqli teg — qo'shtirnoq bilan.
export const tagsLength = (tags: string[]) => tags.reduce((s, t) => s + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, tags.length - 1)

export const byteLength = (s: string) => new TextEncoder().encode(s).length

export const badChars = (s: string) => /[<>]/.test(s)

// Video uchun to'liq metama'lumot: tahrirlangan maydonlar + (demo'da) takrorlanadigan standart qiymatlar.
export function metaFor(v: Video, over: Partial<VideoMeta> = {}): VideoMeta {
  const h = Math.abs([...v.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))
  const base: VideoMeta = {
    ...emptyMeta(v.title),
    description: v.ytId ? '' : `${v.title}.\n\n00:00 Kirish\n01:10 Asosiy qism\n\n#uzbekistan ${v.kind === 'short' ? '#shorts' : ''}`.trim(),
    tags: v.ytId ? [] : ['uzbekistan', v.title.split(' ')[0].toLowerCase()],
    privacy: h % 17 === 0 ? 'private' : h % 11 === 0 ? 'unlisted' : 'public',
    madeForKids: false,
    synthetic: false,
    categoryId: CATEGORIES[h % CATEGORIES.length][0],
    thumb: v.thumb,
  }
  return { ...base, ...over }
}

// ---------- Fayl yordamchilari ----------

export type Probe = { duration: number; width: number; height: number }

export function probeVideo(file: File): Promise<Probe> {
  return new Promise((res) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    const url = URL.createObjectURL(file)
    v.src = url
    const done = (p: Probe) => {
      URL.revokeObjectURL(url)
      res(p)
    }
    v.onloadedmetadata = () => done({ duration: Math.round(v.duration || 0), width: v.videoWidth, height: v.videoHeight })
    v.onerror = () => done({ duration: 0, width: 0, height: 0 })
  })
}

// Videodan 3 ta kadr (25/50/75%) — avtomatik muqova variantlari.
export async function grabFrames(file: File, n = 3): Promise<string[]> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true
  v.preload = 'auto'
  v.src = url
  try {
    await new Promise<void>((res, rej) => {
      v.onloadeddata = () => res()
      v.onerror = () => rej()
    })
    const out: string[] = []
    const w = 480
    for (let i = 1; i <= n; i++) {
      v.currentTime = (v.duration * i) / (n + 1)
      await new Promise<void>((res) => (v.onseeked = () => res()))
      const c = document.createElement('canvas')
      const ratio = v.videoHeight / v.videoWidth || 9 / 16
      c.width = w
      c.height = Math.round(w * ratio)
      c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height)
      out.push(c.toDataURL('image/jpeg', 0.82))
    }
    return out
  } catch {
    return []
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const readAsDataUrl = (f: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(f)
  })

export async function dataUrlToBlob(u: string) {
  return (await fetch(u)).blob()
}

// ---------- Tekshiruvlar (Studio'dagi "Checks" bosqichi) ----------

export type Check = { id: string; label: string; level: 'ok' | 'warn' | 'error' | 'info'; note: string }

export function runChecks(meta: VideoMeta, probe: Probe | null, library: Video[]): Check[] {
  const c: Check[] = []
  const t = meta.title.trim()
  c.push(
    !t
      ? { id: 'title', label: 'Sarlavha', level: 'error', note: 'Sarlavha majburiy' }
      : badChars(t) || t.length > 100
        ? { id: 'title', label: 'Sarlavha', level: 'error', note: '100 belgigacha, < va > bo‘lmasin' }
        : { id: 'title', label: 'Sarlavha', level: 'ok', note: `${t.length}/100` },
  )
  c.push(
    meta.madeForKids === null
      ? { id: 'kids', label: 'Auditoriya', level: 'error', note: 'Bolalar uchunmi — javob berilishi shart' }
      : { id: 'kids', label: 'Auditoriya', level: 'ok', note: meta.madeForKids ? 'Bolalar uchun' : 'Bolalar uchun emas' },
  )
  c.push(
    meta.synthetic === null
      ? { id: 'ai', label: "O‘zgartirilgan kontent (AI)", level: 'warn', note: 'Javob bering — realistik AI kontent oshkor qilinishi kerak' }
      : { id: 'ai', label: "O‘zgartirilgan kontent (AI)", level: 'ok', note: meta.synthetic ? 'Oshkor qilindi' : "Yo‘q" },
  )
  if (byteLength(meta.description) > 5000 || badChars(meta.description)) c.push({ id: 'desc', label: 'Tavsif', level: 'error', note: '5000 baytgacha, < va > bo‘lmasin' })
  if (tagsLength(meta.tags) > 500) c.push({ id: 'tags', label: 'Teglar', level: 'error', note: `${tagsLength(meta.tags)}/500` })
  if (!meta.paidPromotion && /reklama|homiy|sponsor|promo|hamkorlik/i.test(meta.description))
    c.push({ id: 'paid', label: 'Pullik reklama', level: 'warn', note: 'Tavsifda reklama so‘zlari bor — "Pullik reklama" belgisini qo‘ying' })

  if (probe && probe.duration) {
    const vertical = probe.height >= probe.width
    if (probe.duration <= 180 && vertical) c.push({ id: 'shorts', label: 'Shorts', level: 'info', note: `Vertikal, ${probe.duration} s — Shorts sifatida chiqadi` })
    if (Math.min(probe.width, probe.height) < 720) c.push({ id: 'res', label: 'Sifat', level: 'warn', note: `${probe.width}×${probe.height} — kamida 720p tavsiya` })
  }

  const same = library.filter((v) => v.title.trim().toLowerCase() === t.toLowerCase()).length
  if (t && same) c.push({ id: 'dup', label: 'Takroriy sarlavha', level: 'warn', note: `Kanalda shu nomli ${same} ta video bor` })

  // Noaslik (inauthentic) xavfi: 7 kunda bir xil boshlanadigan sarlavhalar ko'p bo'lsa
  const week = Date.now() - 7 * 864e5
  const stem = t.toLowerCase().split(/\s+/).slice(0, 2).join(' ')
  const similar = stem.length > 3 ? library.filter((v) => Date.parse(v.publishedAt) > week && v.title.toLowerCase().startsWith(stem)).length : 0
  if (similar >= 5) c.push({ id: 'repeat', label: 'Takroriy kontent xavfi', level: 'warn', note: `7 kunda ${similar} ta o‘xshash sarlavha — YPP "noaslik" qoidasi` })

  if (meta.privacy === 'private' && meta.publishAt && Date.parse(meta.publishAt) < Date.now() + 5 * 60_000)
    c.push({ id: 'when', label: 'Jadval', level: 'error', note: 'Vaqt kamida 5 daqiqa keyin bo‘lsin' })

  c.push({ id: 'cid', label: 'Mualliflik huquqi (Content ID)', level: 'info', note: 'YouTube yuklangandan keyin tekshiradi — natija Studio’da' })
  return c
}

export const blocking = (checks: Check[]) => checks.some((c) => c.level === 'error')

// ---------- Demo izohlar ----------

const AUTHORS = ['Aziz T.', 'Malika', 'Sardor_uz', 'Dilnoza R.', 'Jasur', 'Nodira', 'Otabek', 'Kamola', 'Bekzod', 'Shahzod', 'Gulnoza', 'Timur']
const TEXTS = [
  'Zo‘r video, davomini kutamiz!',
  'Ovoz biroz past, keyingisida balandroq qiling',
  'Rahmat, juda foydali bo‘ldi',
  'Qaysi kamerada suratga olgansiz?',
  '3:15 dagi joy eng zo‘ri 🔥',
  'Ruscha subtitr qo‘shsangiz yaxshi bo‘lardi',
  'Montaj zo‘r chiqibdi',
  'Shu mavzuda yana video qiling iltimos',
  'Musiqa nomi nima?',
  'Birinchi! 😄',
  'Kanal o‘sib boryapti, omad',
  'Samarqanddan salom!',
]

export type DemoComment = { id: string; videoId: string; author: string; text: string; at: string; likes: number }

export function demoComments(videos: Video[], perVideo = 3): DemoComment[] {
  const out: DemoComment[] = []
  for (const v of videos) {
    const h = Math.abs([...v.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 3))
    const n = Math.min(perVideo, Math.max(0, Math.round(Math.log10(v.views + 1))))
    for (let i = 0; i < n; i++) {
      const k = h + i * 7
      out.push({
        id: `${v.id}-c${i}`,
        videoId: v.id,
        author: AUTHORS[k % AUTHORS.length],
        text: TEXTS[(k >> 2) % TEXTS.length],
        at: new Date(Math.max(Date.parse(v.publishedAt), Date.now() - ((k % 72) + 1) * 36e5)).toISOString(),
        likes: k % 40,
      })
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

// Video uchun kunlik ko'rish (Studio > video > Analitika): chiqqan kundan boshlab so'nish egri chizig'i.
export function videoDaily(v: Video, days = 28) {
  const half = v.kind === 'short' ? 2.2 : 9
  const pub = Date.parse(v.publishedAt)
  const age = Math.max(1, Math.floor((Date.now() - pub) / 864e5) + 1)
  const w = Array.from({ length: age }, (_, d) => Math.pow(0.5, d / half))
  const sum = w.reduce((a, b) => a + b, 0) || 1
  const all = w.map((x, d) => ({ date: new Date(pub + d * 864e5).toISOString().slice(0, 10), views: Math.round((v.views * x) / sum) }))
  return all.slice(-days)
}
