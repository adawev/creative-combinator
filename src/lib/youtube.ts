// YouTube bilan haqiqiy integratsiya.
// Ikki rejim:
//  1) VITE_API_URL berilgan — Python backend (server/) orqali: OAuth, yuklash, sinxronlash serverda.
//  2) Faqat VITE_GOOGLE_CLIENT_ID — brauzerdan to'g'ridan (Google Identity Services token).
// Ikkalasi ham yo'q bo'lsa — demo rejim (src/lib/library.ts).

import { dailyFrom, isoDay, type ChannelData, type DayStat, type Video } from './library'

export const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || ''
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined)?.trim() || '').replace(/\/$/, '')

export type Mode = 'backend' | 'google' | 'demo'
export const mode: Mode = API_URL ? 'backend' : CLIENT_ID ? 'google' : 'demo'

export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.force-ssl', // tahrirlash, pleylist, izoh, subtitr
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly',
]

export type RemoteChannel = { ytId: string; name: string; handle: string; subs: number; views: number; videos: number; thumb?: string; uploads?: string }

// ---------- Token (brauzer rejimi) ----------

type Tok = { access: string; exp: number }
const TOK_KEY = 'cc-yt-tokens'

function readTokens(): Record<string, Tok> {
  try {
    return JSON.parse(sessionStorage.getItem(TOK_KEY) || '{}')
  } catch {
    return {}
  }
}
function saveToken(key: string, t: Tok) {
  const all = readTokens()
  all[key] = t
  sessionStorage.setItem(TOK_KEY, JSON.stringify(all))
}
export const tokenFor = (ytId: string) => {
  const t = readTokens()[ytId]
  return t && t.exp > Date.now() + 30_000 ? t.access : null
}

let gisLoading: Promise<void> | null = null
function loadGis() {
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve()
  gisLoading ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => res()
    s.onerror = () => rej(new Error('Google skripti yuklanmadi'))
    document.head.appendChild(s)
  })
  return gisLoading
}

async function requestToken(silent = false): Promise<Tok> {
  await loadGis()
  return new Promise((res, rej) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES.join(' '),
      prompt: silent ? '' : 'consent select_account',
      callback: (r: any) => {
        if (r.error || !r.access_token) rej(new Error(r.error_description || r.error || 'Ruxsat berilmadi'))
        else res({ access: r.access_token, exp: Date.now() + Number(r.expires_in || 3600) * 1000 })
      },
      error_callback: (e: any) => rej(new Error(e?.message || 'Oyna yopildi')),
    })
    client.requestAccessToken()
  })
}

async function g<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } })
  if (!r.ok) {
    let msg = `${r.status}`
    try {
      const j = await r.json()
      msg = j.error?.message || msg
    } catch {
      /* */
    }
    const e = new Error(msg) as Error & { status?: number }
    e.status = r.status
    throw e
  }
  return r.json() as Promise<T>
}

async function ensureToken(ytId: string) {
  const t = tokenFor(ytId)
  if (t) return t
  const tok = await requestToken(true)
  saveToken(ytId, tok)
  return tok.access
}

// ---------- Kanal ulash ----------

export async function connectGoogle(): Promise<RemoteChannel[]> {
  if (mode === 'backend') {
    // Backend OAuth sahifasiga yo'naltiradi, qaytgach /#/kanallar?connected=1
    window.location.href = `${API_URL}/auth/google/start?return=${encodeURIComponent(window.location.origin + window.location.pathname + '#/kanallar')}`
    return new Promise(() => {})
  }
  const tok = await requestToken()
  const j = await g<any>(tok.access, 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true')
  const list: RemoteChannel[] = (j.items || []).map((c: any) => ({
    ytId: c.id,
    name: c.snippet.title,
    handle: c.snippet.customUrl || '@' + c.id.slice(0, 8),
    subs: Number(c.statistics.subscriberCount || 0),
    views: Number(c.statistics.viewCount || 0),
    videos: Number(c.statistics.videoCount || 0),
    thumb: c.snippet.thumbnails?.default?.url,
    uploads: c.contentDetails?.relatedPlaylists?.uploads,
  }))
  for (const c of list) saveToken(c.ytId, tok)
  return list
}

export async function backendChannels(): Promise<RemoteChannel[]> {
  const r = await fetch(`${API_URL}/api/channels`, { credentials: 'include' })
  if (!r.ok) throw new Error(`Backend: ${r.status}`)
  return r.json()
}

// ---------- Sinxronlash: videolar + kunlik statistika + daromad ----------

const parseDur = (iso: string) => {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '') || []
  return (+(m[1] || 0)) * 86400 + (+(m[2] || 0)) * 3600 + (+(m[3] || 0)) * 60 + +(m[4] || 0)
}

export async function syncChannel(
  local: { id: string; ytId: string; uploads?: string; subs: number },
  platformIds: Set<string>,
): Promise<ChannelData & { revenueAvailable: boolean }> {
  if (mode === 'backend') {
    const r = await fetch(`${API_URL}/api/channels/${local.ytId}/snapshot`, { credentials: 'include' })
    if (!r.ok) throw new Error(`Backend: ${r.status}`)
    const j = await r.json()
    return { ...j, real: true }
  }
  const token = await ensureToken(local.ytId)

  // 1) Yuklangan videolar ro'yxati (oxirgi 500 tagacha)
  let uploads = local.uploads
  if (!uploads) {
    const c = await g<any>(token, `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${local.ytId}`)
    uploads = c.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  }
  const ids: string[] = []
  let page = ''
  for (let i = 0; i < 10 && uploads; i++) {
    const pl = await g<any>(token, `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${page ? `&pageToken=${page}` : ''}`)
    ids.push(...(pl.items || []).map((x: any) => x.contentDetails.videoId))
    page = pl.nextPageToken
    if (!page) break
  }

  const videos: Video[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const v = await g<any>(token, `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${ids.slice(i, i + 50).join(',')}`)
    for (const it of v.items || []) {
      const duration = parseDur(it.contentDetails.duration)
      videos.push({
        id: it.id,
        ytId: it.id,
        channelId: local.id,
        title: it.snippet.title,
        kind: duration <= 180 ? 'short' : 'long',
        source: platformIds.has(it.id) ? 'platform' : 'external',
        publishedAt: it.snippet.publishedAt,
        duration,
        views: Number(it.statistics.viewCount || 0),
        likes: Number(it.statistics.likeCount || 0),
        comments: Number(it.statistics.commentCount || 0),
        watchHours: 0,
        revenue: 0,
        potential: 0,
        thumb: it.snippet.thumbnails?.medium?.url || it.snippet.thumbnails?.default?.url,
      })
    }
  }

  // 2) YouTube Analytics — kunlik va video kesimida (daromad ruxsati bo'lmasa — usiz)
  const end = isoDay(Date.now())
  const start = isoDay(Date.now() - 364 * 864e5)
  const base = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${start}&endDate=${end}`
  let revenueAvailable = true
  let daily: DayStat[] = []
  const q = async (metrics: string, dims: string, extra = '') => g<any>(token, `${base}&metrics=${metrics}&dimensions=${dims}${extra}`)
  try {
    let rep
    try {
      rep = await q('views,estimatedMinutesWatched,subscribersGained,estimatedRevenue', 'day', '&sort=day')
    } catch (e: any) {
      if (e.status !== 403) throw e
      revenueAvailable = false
      rep = await q('views,estimatedMinutesWatched,subscribersGained', 'day', '&sort=day')
    }
    daily = (rep.rows || []).map((r: any[]) => ({
      date: r[0],
      views: r[1],
      watchHours: r[2] / 60,
      subs: r[3],
      revenue: revenueAvailable ? r[4] : 0,
      potential: 0,
      platform: 0,
      external: r[1],
    }))
    const byVideo = await q(revenueAvailable ? 'views,estimatedMinutesWatched,estimatedRevenue' : 'views,estimatedMinutesWatched', 'video', '&sort=-views&maxResults=200')
    const map = new Map<string, any[]>((byVideo.rows || []).map((r: any[]) => [r[0], r]))
    for (const v of videos) {
      const row = map.get(v.id)
      if (row) {
        v.watchHours = row[2] / 60
        v.revenue = revenueAvailable ? row[3] : 0
      }
    }
  } catch {
    // Analytics yopiq bo'lsa — videolar asosida taxminiy qator
    daily = dailyFrom(videos, local.subs)
  }

  // Platforma/tashqi ulushini videolar bo'yicha taqsimlaymiz (Analytics bu kesimni bermaydi)
  const fromVideos = dailyFrom(videos, local.subs)
  const share = new Map(fromVideos.map((d) => [d.date, d.views ? d.platform / d.views : 0]))
  for (const d of daily) {
    d.platform = Math.round(d.views * (share.get(d.date) ?? 0))
    d.external = d.views - d.platform
  }
  return { videos, daily: daily.length ? daily : fromVideos, real: true, revenueAvailable }
}

// ---------- Yuklash (resumable upload) ----------

export type UploadMeta = {
  title: string
  description?: string
  tags?: string[]
  categoryId?: string
  privacy: 'public' | 'unlisted' | 'private'
  publishAt?: string // ISO — YouTube o'zi o'z vaqtida ochadi (privacy=private bo'lishi shart)
  madeForKids?: boolean
  synthetic?: boolean
  paidPromotion?: boolean
  language?: string
  recordingDate?: string
  license?: 'youtube' | 'creativeCommon'
  embeddable?: boolean
  publicStats?: boolean
  localizations?: Record<string, { title: string; description: string }>
  notifySubscribers?: boolean
}

// API `videos` resursi tanasi — insert va update uchun bir xil.
export function videoBody(meta: UploadMeta, id?: string) {
  const status: Record<string, unknown> = { privacyStatus: meta.publishAt ? 'private' : meta.privacy }
  if (meta.madeForKids !== undefined) status.selfDeclaredMadeForKids = meta.madeForKids
  if (meta.publishAt) status.publishAt = meta.publishAt
  if (meta.synthetic !== undefined) status.containsSyntheticMedia = meta.synthetic
  if (meta.license) status.license = meta.license
  if (meta.embeddable !== undefined) status.embeddable = meta.embeddable
  if (meta.publicStats !== undefined) status.publicStatsViewable = meta.publicStats
  const snippet: Record<string, unknown> = {
    title: meta.title.slice(0, 100),
    description: meta.description?.slice(0, 5000) ?? '',
    tags: meta.tags ?? [],
    categoryId: meta.categoryId ?? '22',
  }
  if (meta.language) {
    snippet.defaultLanguage = meta.language
    snippet.defaultAudioLanguage = meta.language
  }
  const body: Record<string, unknown> = { snippet, status }
  if (id) body.id = id
  if (meta.recordingDate) body.recordingDetails = { recordingDate: `${meta.recordingDate}T00:00:00Z` }
  if (meta.paidPromotion !== undefined) body.paidProductPlacementDetails = { hasPaidProductPlacement: meta.paidPromotion }
  if (meta.localizations && Object.keys(meta.localizations).length) body.localizations = meta.localizations
  return body
}

export const videoParts = (body: Record<string, unknown>) => Object.keys(body).filter((k) => k !== 'id').join(',')

export async function uploadVideo(ytId: string, file: File, meta: UploadMeta, onProgress: (p: number) => void, signal?: AbortSignal): Promise<string> {
  const body = videoBody(meta)
  const parts = videoParts(body)
  const notify = meta.notifySubscribers === false ? '&notifySubscribers=false' : ''

  if (mode === 'backend') {
    const fd = new FormData()
    fd.append('meta', JSON.stringify({ ...body, notifySubscribers: meta.notifySubscribers !== false }))
    fd.append('file', file)
    return xhr('POST', `${API_URL}/api/channels/${ytId}/upload`, fd, {}, onProgress, signal, true).then((t) => JSON.parse(t).id)
  }

  const token = await ensureToken(ytId)
  const init = await fetch(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${parts}${notify}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(file.size),
      'X-Upload-Content-Type': file.type || 'video/*',
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!init.ok) throw new Error(`Yuklash boshlanmadi: ${init.status}`)
  const loc = init.headers.get('Location')
  if (!loc) throw new Error('Yuklash manzili kelmadi')
  const text = await xhr('PUT', loc, file, { 'Content-Type': file.type || 'video/*' }, onProgress, signal)
  return JSON.parse(text).id as string
}

// ---------- Studio: Data API so'rovlari (google — to'g'ridan, backend — proksi orqali) ----------

export async function yt<T = any>(ytId: string, path: string, init: RequestInit = {}): Promise<T> {
  if (mode === 'backend') {
    const r = await fetch(`${API_URL}/api/channels/${ytId}/yt/${path}`, {
      ...init,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    })
    if (!r.ok) throw new Error(`Backend: ${r.status}`)
    return r.status === 204 ? (undefined as T) : r.json()
  }
  const token = await ensureToken(ytId)
  return g<T>(token, `https://www.googleapis.com/youtube/v3/${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } })
}

export async function getVideoFull(ytId: string, videoId: string) {
  const j = await yt(ytId, `videos?part=snippet,status,recordingDetails,localizations,paidProductPlacementDetails,contentDetails,statistics&id=${videoId}`)
  return j.items?.[0] ?? null
}

export async function updateVideo(ytId: string, videoId: string, meta: UploadMeta) {
  const body = videoBody({ ...meta, notifySubscribers: undefined }, videoId)
  return yt(ytId, `videos?part=${videoParts(body)}`, { method: 'PUT', body: JSON.stringify(body) })
}

async function mediaPost(ytId: string, kind: 'thumbnail' | 'caption', url: string, blob: Blob, meta?: object) {
  if (mode === 'backend') {
    const fd = new FormData()
    fd.append('file', blob)
    if (meta) fd.append('meta', JSON.stringify(meta))
    const r = await fetch(`${API_URL}/api/channels/${ytId}/${kind}`, { method: 'POST', body: fd, credentials: 'include' })
    if (!r.ok) throw new Error(`Backend: ${r.status}`)
    return r.json()
  }
  const token = await ensureToken(ytId)
  let body: BodyInit = blob
  let type = blob.type || 'application/octet-stream'
  if (meta) {
    // multipart/related: JSON metadata + fayl
    const b = 'cc' + Math.random().toString(36).slice(2)
    body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`])
    type = `multipart/related; boundary=${b}`
  }
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body })
  if (!r.ok) throw new Error(`${kind}: ${r.status}`)
  return r.json()
}

export const setThumbnail = (ytId: string, videoId: string, blob: Blob) =>
  mediaPost(ytId, 'thumbnail', `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, blob, mode === 'backend' ? { videoId } : undefined)

export const uploadCaption = (ytId: string, videoId: string, lang: string, name: string, file: Blob) =>
  mediaPost(ytId, 'caption', 'https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart', file, {
    snippet: { videoId, language: lang, name, isDraft: false },
  })

export type Playlist = { id: string; title: string; count: number; privacy: string }

export async function listPlaylists(ytId: string): Promise<Playlist[]> {
  const j = await yt(ytId, 'playlists?part=snippet,contentDetails,status&mine=true&maxResults=50')
  return (j.items || []).map((p: any) => ({ id: p.id, title: p.snippet.title, count: p.contentDetails.itemCount, privacy: p.status.privacyStatus }))
}

export async function createPlaylist(ytId: string, title: string, privacy = 'public'): Promise<Playlist> {
  const p = await yt(ytId, 'playlists?part=snippet,status', { method: 'POST', body: JSON.stringify({ snippet: { title }, status: { privacyStatus: privacy } }) })
  return { id: p.id, title, count: 0, privacy }
}

export const addToPlaylist = (ytId: string, playlistId: string, videoId: string) =>
  yt(ytId, 'playlistItems?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }) })

export type Comment = { id: string; videoId: string; author: string; avatar?: string; text: string; at: string; likes: number; replies: number; replied?: boolean }

export async function listComments(ytId: string, videoId?: string): Promise<Comment[]> {
  const q = videoId ? `videoId=${videoId}` : `allThreadsRelatedToChannelId=${ytId}`
  const j = await yt(ytId, `commentThreads?part=snippet&maxResults=50&order=time&${q}`)
  return (j.items || []).map((t: any) => {
    const c = t.snippet.topLevelComment.snippet
    return { id: t.snippet.topLevelComment.id, videoId: t.snippet.videoId, author: c.authorDisplayName, avatar: c.authorProfileImageUrl, text: c.textOriginal, at: c.publishedAt, likes: c.likeCount, replies: t.snippet.totalReplyCount }
  })
}

export const replyComment = (ytId: string, parentId: string, text: string) =>
  yt(ytId, 'comments?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) })

export async function listCaptions(ytId: string, videoId: string) {
  const j = await yt(ytId, `captions?part=snippet&videoId=${videoId}`)
  return (j.items || []).map((c: any) => ({ id: c.id, lang: c.snippet.language, name: c.snippet.name, kind: c.snippet.trackKind }))
}

function xhr(method: string, url: string, body: XMLHttpRequestBodyInit, headers: Record<string, string>, onProgress: (p: number) => void, signal?: AbortSignal, cred = false) {
  return new Promise<string>((res, rej) => {
    const x = new XMLHttpRequest()
    x.open(method, url)
    x.withCredentials = cred
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v)
    x.upload.onprogress = (e) => e.lengthComputable && onProgress((e.loaded / e.total) * 100)
    x.onload = () => (x.status >= 200 && x.status < 300 ? res(x.responseText) : rej(new Error(`Yuklash xatosi: ${x.status}`)))
    x.onerror = () => rej(new Error('Tarmoq xatosi'))
    signal?.addEventListener('abort', () => {
      x.abort()
      rej(new Error('Bekor qilindi'))
    })
    x.send(body)
  })
}
