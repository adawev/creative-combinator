// Studio'dagi o'zgarishlarni saqlash: haqiqiy kanal — YouTube API, demo — mahalliy holat.

import { toast } from 'sonner'
import { dataUrlToBlob, type VideoMeta } from './studio'
import { getSnapshots, setSnapshot, type Channel } from './store'
import type { Video } from './library'
import { addToPlaylist, setThumbnail, updateVideo, uploadCaption, type UploadMeta } from './youtube'

export const toUploadMeta = (m: VideoMeta, notifySubscribers?: boolean): UploadMeta => ({
  title: m.title.trim(),
  description: m.description,
  tags: m.tags,
  categoryId: m.categoryId,
  privacy: m.privacy,
  publishAt: m.publishAt,
  madeForKids: m.madeForKids ?? false,
  synthetic: m.synthetic ?? false,
  paidPromotion: m.paidPromotion,
  language: m.language,
  recordingDate: m.recordingDate,
  license: m.license,
  embeddable: m.embeddable,
  publicStats: m.publicStats,
  localizations: Object.fromEntries(Object.entries(m.localizations).filter(([, l]) => l.title.trim())),
  notifySubscribers,
})

export type CaptionFile = { lang: string; name: string; file: File }

// Haqiqiy kanal: metama'lumot, muqova, pleylist va subtitrlarni YouTube'ga yozadi. Qisman xatolar ogohlantirish bilan.
export async function saveToYouTube(channel: Channel, videoId: string, meta: VideoMeta, prev?: Partial<VideoMeta>, captions: CaptionFile[] = []) {
  if (!channel.ytId) throw new Error('Kanal YouTube’ga ulanmagan')
  await updateVideo(channel.ytId, videoId, toUploadMeta(meta))
  const warn: string[] = []
  if (meta.thumb?.startsWith('data:') && meta.thumb !== prev?.thumb) {
    try {
      await setThumbnail(channel.ytId, videoId, await dataUrlToBlob(meta.thumb))
    } catch (e) {
      warn.push(`muqova (${(e as Error).message}) — kanal tasdiqlanmagan bo‘lishi mumkin`)
    }
  }
  for (const pl of meta.playlistIds.filter((id) => !prev?.playlistIds?.includes(id))) {
    try {
      await addToPlaylist(channel.ytId, pl, videoId)
    } catch (e) {
      warn.push(`pleylist (${(e as Error).message})`)
    }
  }
  for (const c of captions) {
    try {
      await uploadCaption(channel.ytId, videoId, c.lang, c.name, c.file)
    } catch (e) {
      warn.push(`subtitr ${c.lang} (${(e as Error).message})`)
    }
  }
  if (warn.length) toast.warning(`Saqlandi, lekin: ${warn.join('; ')}`)

  // Mahalliy snapshotni ham yangilaymiz — sinxronlashni kutmasdan ko'rinsin
  const snap = getSnapshots()[channel.id]
  if (snap) setSnapshot(channel.id, { ...snap, videos: snap.videos.map((v) => (v.id === videoId ? { ...v, title: meta.title, thumb: meta.thumb?.startsWith('data:') ? meta.thumb : v.thumb } : v)) })
}

export function addToSnapshot(channel: Channel, video: Video) {
  const snap = getSnapshots()[channel.id]
  if (snap) setSnapshot(channel.id, { ...snap, videos: [video, ...snap.videos.filter((v) => v.id !== video.id)] })
}
