import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Copy, ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { VideoThumb } from '@/components/bits'
import { Kpi } from '@/components/filters'
import { DetailsForm, Field } from '@/components/studio/details-form'
import { CommentList, useComments } from '@/pages/studio'
import { compact, dayMonth, tc, toLocalInput } from '@/lib/format'
import { money } from '@/lib/money'
import { useLibrary } from '@/lib/use-library'
import { badChars, blocking, byteLength, LANGUAGES, metaFor, privacyLabel, runChecks, tagsLength, videoDaily, type Privacy, type VideoMeta } from '@/lib/studio'
import { saveToYouTube, type CaptionFile } from '@/lib/studio-actions'
import { useStore } from '@/lib/store'
import { getVideoFull, listCaptions } from '@/lib/youtube'

type Tab = 'details' | 'analytics' | 'comments' | 'subtitles'
const cfg = { views: { label: "Ko‘rishlar", color: 'var(--chart-1)' } } satisfies ChartConfig

// YouTube API javobini Studio formasiga o'tkazish
function fromApi(it: any, base: VideoMeta): VideoMeta {
  return {
    ...base,
    title: it.snippet.title,
    description: it.snippet.description ?? '',
    tags: it.snippet.tags ?? [],
    categoryId: it.snippet.categoryId ?? base.categoryId,
    language: it.snippet.defaultLanguage ?? it.snippet.defaultAudioLanguage ?? base.language,
    privacy: it.status.privacyStatus,
    publishAt: it.status.publishAt,
    madeForKids: it.status.selfDeclaredMadeForKids ?? it.status.madeForKids ?? null,
    synthetic: it.status.containsSyntheticMedia ?? null,
    license: it.status.license ?? 'youtube',
    embeddable: it.status.embeddable ?? true,
    publicStats: it.status.publicStatsViewable ?? true,
    paidPromotion: it.paidProductPlacementDetails?.hasPaidProductPlacement ?? false,
    recordingDate: it.recordingDetails?.recordingDate?.slice(0, 10),
    localizations: Object.fromEntries(Object.entries(it.localizations ?? {}).filter(([k]) => k !== it.snippet.defaultLanguage)) as VideoMeta['localizations'],
    thumb: it.snippet.thumbnails?.maxres?.url ?? it.snippet.thumbnails?.high?.url ?? base.thumb,
  }
}

export function StudioVideo() {
  const { id = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') as Tab) || 'details'
  const { state, dispatch } = useStore()
  const lib = useLibrary('all')
  const video = lib.videos.find((v) => v.id === decodeURIComponent(id))
  const channel = state.channels.find((c) => c.id === video?.channelId)
  const stored = useMemo(() => (video ? metaFor(video, state.videoMeta[video.id]) : null), [video, state.videoMeta])
  const [meta, setMeta] = useState<VideoMeta | null>(stored)
  const [orig, setOrig] = useState<VideoMeta | null>(stored)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Haqiqiy video: to'liq ma'lumotni YouTube'dan olamiz
  useEffect(() => {
    if (!video || !stored) return
    setMeta(stored)
    setOrig(stored)
    if (channel?.real && channel.ytId && video.ytId) {
      setLoading(true)
      getVideoFull(channel.ytId, video.ytId)
        .then((it) => {
          if (!it) return
          const m = fromApi(it, stored)
          setMeta(m)
          setOrig(m)
        })
        .catch((e) => toast.error(`YouTube: ${(e as Error).message}`))
        .finally(() => setLoading(false))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id])

  if (!video || !meta || !orig) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-center">
        <p className="text-muted-foreground">Video topilmadi</p>
        <Button asChild variant="outline">
          <Link to="/studio/kontent">Kontentga qaytish</Link>
        </Button>
      </div>
    )
  }

  const dirty = JSON.stringify(meta) !== JSON.stringify(orig)
  const checks = runChecks(meta, null, lib.videos.filter((v) => v.channelId === video.channelId && v.id !== video.id))
  const invalid = blocking(checks.filter((c) => c.id !== 'when' || meta.publishAt !== orig.publishAt)) || badChars(meta.title) || byteLength(meta.description) > 5000 || tagsLength(meta.tags) > 500

  const save = async () => {
    setSaving(true)
    try {
      if (channel?.real && video.ytId) await saveToYouTube(channel, video.ytId, meta, orig)
      dispatch({ type: 'patchVideo', id: video.id, meta, video: { title: meta.title, thumb: meta.thumb } })
      setOrig(meta)
      toast.success('O‘zgarishlar saqlandi')
    } catch (e) {
      toast.error(`Saqlab bo‘lmadi: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const link = video.ytId ? `https://youtu.be/${video.ytId}` : null
  const setTab = (t: Tab) => setSp(t === 'details' ? {} : { tab: t }, { replace: true })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label="Kontentga qaytish">
          <Link to="/studio/kontent">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Video {tab === 'details' ? 'tafsilotlari' : tab === 'analytics' ? 'analitikasi' : tab === 'comments' ? 'izohlari' : 'subtitrlari'}</p>
          <h1 className="truncate text-2xl font-semibold">{orig.title}</h1>
        </div>
        {tab === 'details' && (
          <div className="flex gap-2">
            <Button variant="ghost" disabled={!dirty || saving} onClick={() => setMeta(orig)}>
              O‘zgarishlarni bekor qilish
            </Button>
            <Button disabled={!dirty || saving || invalid} onClick={save}>
              {saving && <Loader2 className="animate-spin" />} Saqlash
            </Button>
          </div>
        )}
      </div>

      {/* Faol bo'lim bitta TabsContent ichida — tab va panel aria-controls/aria-labelledby bilan bog'lanadi */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-5">
        <TabsList>
          <TabsTrigger value="details">Tafsilotlar</TabsTrigger>
          <TabsTrigger value="analytics">Analitika</TabsTrigger>
          <TabsTrigger value="comments">Izohlar</TabsTrigger>
          <TabsTrigger value="subtitles">Subtitrlar</TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="text-base">
      {tab === 'details' && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            {loading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> YouTube’dan yuklanmoqda…
              </p>
            ) : (
              <DetailsForm value={meta} onChange={setMeta} channel={channel} frames={video.thumb ? [video.thumb] : []} videoId={video.ytId} />
            )}
          </div>
          <aside className="space-y-4">
            <Card className="gap-3 py-0 pb-4">
              <VideoThumb video={{ ...video, thumb: meta.thumb ?? video.thumb }} className="w-full rounded-b-none border-0 border-b" />
              <CardContent className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Video havolasi</p>
                  {link ? (
                    <div className="flex items-center gap-1">
                      <a href={link} target="_blank" rel="noreferrer" className="truncate tabular-nums text-xs underline-offset-4 hover:underline">
                        {link}
                      </a>
                      <Button variant="ghost" size="icon" className="size-6" aria-label="Havolani nusxalash" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Nusxalandi'))}>
                        <Copy className="size-3" />
                      </Button>
                    </div>
                  ) : (
                    <p className="tabular-nums text-xs text-muted-foreground">demo video</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-muted-foreground">Davomiylik</p>
                    <p className="tabular-nums">{tc(video.duration)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Turi</p>
                    <p>{video.kind === 'short' ? 'Shorts' : 'Video'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Kanal</p>
                    <p className="truncate">{channel?.name}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Manba</p>
                    <p>{video.source === 'platform' ? 'Platforma' : 'Tashqi'}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="gap-3">
              <CardHeader>
                <CardTitle className="text-sm">Ko‘rinish</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Select value={meta.publishAt ? 'schedule' : meta.privacy} onValueChange={(v) => setMeta(v === 'schedule' ? { ...meta, privacy: 'private', publishAt: new Date(Date.now() + 864e5).toISOString() } : { ...meta, privacy: v as Privacy, publishAt: undefined })}>
                  <SelectTrigger className="w-full" aria-label="Ko‘rinish">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(privacyLabel) as Privacy[]).map((p) => (
                      <SelectItem key={p} value={p}>
                        {privacyLabel[p]}
                      </SelectItem>
                    ))}
                    {(!orig.publishAt || Date.parse(orig.publishAt) > Date.now()) && orig.privacy === 'private' && <SelectItem value="schedule">Jadval</SelectItem>}
                  </SelectContent>
                </Select>
                {meta.publishAt && (
                  <Field label="Chop etish vaqti">
                    <Input
                      type="datetime-local"
                      value={toLocalInput(new Date(meta.publishAt))}
                      min={toLocalInput(new Date())}
                      onChange={(e) => e.target.value && setMeta({ ...meta, publishAt: new Date(e.target.value).toISOString() })}
                      className="tabular-nums text-xs"
                      aria-label="Chop etish vaqti"
                    />
                  </Field>
                )}
                <p className="text-xs text-muted-foreground">Cheklovlar: {meta.madeForKids ? 'Bolalar uchun' : 'Yo‘q'}</p>
                {video.ytId && (
                  <a className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline" href={`https://studio.youtube.com/video/${video.ytId}/edit`} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3" /> YouTube Studio’da ochish
                  </a>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      )}

      {tab === 'analytics' && <VideoAnalytics videoId={video.id} />}
      {tab === 'comments' && <VideoComments channelId={video.channelId} videoId={video.id} />}
      {tab === 'subtitles' && <VideoSubtitles meta={meta} ytChannel={channel?.real ? channel.ytId : undefined} ytVideo={video.ytId} onAdd={(c) => { const m = { ...meta, captions: [...meta.captions.filter((x) => x.lang !== c.lang), { lang: c.lang, name: c.name }] }; setMeta(m); setOrig(m); dispatch({ type: 'patchVideo', id: video.id, meta: { captions: m.captions } }) }} channel={channel} videoKey={video.id} />}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function VideoAnalytics({ videoId }: { videoId: string }) {
  const { state } = useStore()
  const lib = useLibrary('all')
  const v = lib.videos.find((x) => x.id === videoId)!
  const { currency, rate } = state.settings
  const data = useMemo(() => videoDaily(v, 28).map((d) => ({ ...d, label: dayMonth(new Date(d.date)) })), [v])
  const avgView = v.views ? (v.watchHours * 3600) / v.views : 0
  return (
    <div className="space-y-5">
      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-2 divide-x divide-y md:grid-cols-6 md:divide-y-0">
          <Kpi label="Ko‘rishlar" value={compact(v.views)} />
          <Kpi label="Tomosha soati" value={compact(Math.round(v.watchHours))} />
          <Kpi label="O‘rtacha ko‘rish" value={tc(Math.round(avgView))} sub={v.duration ? `${Math.round((avgView / v.duration) * 100)}% videoning` : undefined} />
          <Kpi label="Layklar" value={compact(v.likes)} />
          <Kpi label="Izohlar" value={compact(v.comments)} />
          <Kpi label="Daromad" value={money(v.revenue, currency, rate, { compact: true })} sub={`RPM ${money(v.views ? (v.revenue / v.views) * 1000 : 0, currency, rate)}`} />
        </div>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ko‘rishlar · {data.length} kun</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={cfg} className="aspect-auto h-64 w-full">
            <AreaChart data={data} margin={{ left: 0, right: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="2 4" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} className="tabular-nums" />
              <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(x) => compact(x)} className="tabular-nums" />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
              <Area isAnimationActive={false} dataKey="views" type="monotone" stroke="var(--color-views)" fill="var(--color-views)" fillOpacity={0.08} strokeWidth={1.5} />
            </AreaChart>
          </ChartContainer>
          <p className="mt-2 text-xs text-muted-foreground">
            {v.ytId ? 'Kunlik taqsimot taxminiy; aniq hisobot — YouTube Analytics (kanal sinxronlashda).' : 'Demo ma’lumot.'} Manba: {v.source === 'platform' ? 'platforma orqali joylangan' : 'tashqi'}.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function VideoComments({ channelId, videoId }: { channelId: string; videoId: string }) {
  const { rows, loading } = useComments(channelId, videoId)
  return <CommentList rows={rows} loading={loading} showVideo={false} />
}

function VideoSubtitles({
  meta,
  ytChannel,
  ytVideo,
  onAdd,
  channel,
  videoKey,
}: {
  meta: VideoMeta
  ytChannel?: string
  ytVideo?: string
  onAdd: (c: CaptionFile) => void
  channel?: { name: string }
  videoKey: string
}) {
  const [remote, setRemote] = useState<{ id: string; lang: string; name: string; kind: string }[] | null>(null)
  const [lang, setLang] = useState('ru')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (ytChannel && ytVideo)
      listCaptions(ytChannel, ytVideo)
        .then(setRemote)
        .catch(() => setRemote([]))
  }, [ytChannel, ytVideo, videoKey])

  const add = async (f?: File) => {
    if (!f) return
    const name = LANGUAGES.find(([k]) => k === lang)?.[1] ?? lang
    setBusy(true)
    try {
      if (ytChannel && ytVideo) {
        const { uploadCaption } = await import('@/lib/youtube')
        await uploadCaption(ytChannel, ytVideo, lang, name, f)
        setRemote((r) => [...(r ?? []), { id: lang, lang, name, kind: 'standard' }])
      }
      onAdd({ lang, name, file: f })
      toast.success(`${name} subtitr qo‘shildi`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const list = remote ?? meta.captions.map((c) => ({ id: c.lang, lang: c.lang, name: c.name, kind: 'standard' }))
  return (
    <div className="max-w-2xl space-y-4">
      <Card className="divide-y py-0">
        <div className="flex items-center justify-between px-4 py-3 text-sm">
          <span className="font-medium">Asl til</span>
          <span className="text-muted-foreground">{LANGUAGES.find(([k]) => k === meta.language)?.[1] ?? meta.language}</span>
        </div>
        {list.map((c) => (
          <div key={c.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <span>{c.name}</span>
            <span className="tabular-nums text-xs text-muted-foreground">
              {c.lang} · {c.kind === 'asr' ? 'avtomatik' : 'yuklangan'}
            </span>
          </div>
        ))}
        {remote === null && ytVideo && <p className="px-4 py-3 text-sm text-muted-foreground">Yuklanmoqda…</p>}
        {!list.length && remote !== null && <p className="px-4 py-3 text-sm text-muted-foreground">Subtitr yo‘q</p>}
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={lang} onValueChange={setLang}>
          <SelectTrigger className="w-40" aria-label="Til">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map(([k, l]) => (
              <SelectItem key={k} value={k}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium hover:bg-muted">
          {busy ? 'Yuklanmoqda…' : 'Fayl yuklash (.srt / .vtt)'}
          <input type="file" accept=".srt,.vtt,.sbv" className="hidden" disabled={busy} onChange={(e) => add(e.target.files?.[0])} />
        </label>
        <span className="text-xs text-muted-foreground">{channel?.name}</span>
      </div>
    </div>
  )
}
