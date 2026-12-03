import { useMemo, useSyncExternalStore } from 'react'
import { demoChannelData, mergeDaily, type ChannelData, type DayStat, type Video } from './library'
import { potentialRpm, rpmFor } from './money'
import { getSnapshots, subscribeSnapshots, useStore, type Channel, type Job } from './store'

// Platformada "Joylandi" bo'lgan demo ishlar — platforma videolari sifatida kutubxonaga qo'shiladi.
function jobVideos(jobs: Job[], channels: Channel[]): Video[] {
  const out: Video[] = []
  for (const j of jobs) {
    if (j.status !== 'done' || j.real || j.studio) continue
    const ch = channels.find((c) => c.id === j.channelId)
    if (!ch) continue
    const ageH = Math.max(1, (Date.now() - Date.parse(j.createdAt)) / 36e5)
    const parts = j.kind === 'shorts' ? (j.clips ?? []).map((c) => ({ id: c.id, dur: c.end - c.start, score: c.score })) : [{ id: j.id, dur: j.duration, score: 70 }]
    parts.forEach((p, i) => {
      const kind = j.kind === 'shorts' ? 'short' : 'long'
      const views = j.views !== undefined && parts.length === 1 ? j.views : Math.round((j.views ?? ageH * 140) * (p.score / 80) * (1 / Math.max(1, parts.length / 2)))
      out.push({
        id: `job-${j.id}-${p.id}`,
        channelId: j.channelId,
        title: parts.length > 1 ? `${j.title} · ${i + 1}` : j.title,
        kind,
        source: 'platform',
        publishedAt: j.createdAt,
        duration: p.dur,
        views,
        likes: Math.round(views * 0.04),
        comments: Math.round(views * 0.002),
        watchHours: (views * p.dur * 0.6) / 3600,
        revenue: (views / 1000) * rpmFor(kind, ch.monetization),
        potential: (views / 1000) * potentialRpm(kind),
        thumb: undefined,
      })
    })
  }
  return out
}

export type Library = {
  byChannel: Record<string, ChannelData>
  videos: Video[]
  daily: DayStat[]
}

export function useLibrary(channelId: string | 'all' = 'all'): Library {
  const { state } = useStore()
  const snaps = useSyncExternalStore(subscribeSnapshots, getSnapshots)
  // Faqat yakunlangan ishlar o'zgarganda qayta hisoblaymiz (taymer har soniyada yuradi).
  const doneKey = state.jobs
    .filter((j) => j.status === 'done')
    .map((j) => j.id)
    .join(',')
  const metaKey = Object.entries(state.videoMeta)
    .map(([k, m]) => `${k}:${m.title ?? ''}:${m.thumb?.length ?? 0}`)
    .join('|')
  const studioKey = state.studioVideos.map((v) => `${v.id}:${v.title}:${v.thumb ? 1 : 0}`).join(',')
  const chKey = state.channels.map((c) => `${c.id}:${c.monetization}:${c.rpmLong ?? ''}:${c.rpmShort ?? ''}:${c.subs}`).join('|')

  const byChannel = useMemo(() => {
    const extra = [...state.studioVideos, ...jobVideos(state.jobs, state.channels)]
    const out: Record<string, ChannelData> = {}
    for (const c of state.channels) {
      const snap = snaps[c.id]
      out[c.id] = snap ? { videos: snap.videos, daily: snap.daily, real: true } : demoChannelData(c, extra)
    }
    // Studio'da tahrirlangan sarlavha va muqova hamma sahifada ko'rinsin
    const vm = state.videoMeta
    if (Object.keys(vm).length)
      for (const id of Object.keys(out))
        out[id] = { ...out[id], videos: out[id].videos.map((v) => (vm[v.id] ? { ...v, title: vm[v.id].title ?? v.title, thumb: vm[v.id].thumb ?? v.thumb } : v)) }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneKey, chKey, snaps, studioKey, metaKey])

  return useMemo(() => {
    const ids = channelId === 'all' ? Object.keys(byChannel) : [channelId].filter((id) => byChannel[id])
    const videos = ids.flatMap((id) => byChannel[id].videos)
    const daily = mergeDaily(ids.map((id) => byChannel[id].daily))
    return { byChannel, videos, daily }
  }, [byChannel, channelId])
}
