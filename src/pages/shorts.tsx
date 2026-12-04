import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useDropzone } from 'react-dropzone'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { ArrowRight, Link2, Upload, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Timeline } from '@/components/timeline'
import { ClipCard, PageHeader } from '@/components/bits'
import { PublishSettings, defaultPublish, slotAt, startInPast, type Publish } from '@/components/publish-settings'
import { detectClips, uid, useStore, type Clip } from '@/lib/store'
import { grabFrames } from '@/lib/frames'
import { tc } from '@/lib/format'
import { API_URL, mode } from '@/lib/youtube'
import { defaultsKey, fillTemplate } from '@/lib/studio'
import { cn } from '@/lib/utils'

type Source = { title: string; duration: number; file?: File; ytId?: string }

// YouTube havolasidan video ID: watch?v=, youtu.be/, /shorts/, /live/, /embed/
export function parseYouTubeId(url: string): string | null {
  const m = url.trim().match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/)
  return m ? m[1] : null
}

async function oembedTitle(id: string) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`)
    if (!r.ok) return null
    return ((await r.json()) as { title?: string }).title ?? null
  } catch {
    return null
  }
}

export function Shorts() {
  const { state, dispatch } = useStore()
  const navigate = useNavigate()
  const [source, setSource] = useState<Source | null>(null)
  const [phase, setPhase] = useState<'pick' | 'analyzing' | 'review'>('pick')
  const [clips, setClips] = useState<Clip[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [link, setLink] = useState('')
  const [pub, setPub] = useState<Publish>(() => defaultPublish(state.channels[0]?.id))
  // Kanal andozasi (Studio → Andozalar): ko'rinish — kanal tanlanganda; tavsif/teglar/kategoriya/til — yuklashda
  const pubChannel = state.channels.find((c) => c.id === pub.channelId)
  const defaults = pubChannel ? state.uploadDefaults[defaultsKey(pubChannel)] : undefined
  const applied = useRef<Publish['visibility'] | undefined>(undefined)
  useEffect(() => {
    // andoza qo'ygan ko'rinish foydalanuvchi tegmagan bo'lsa, andozasiz kanalda standartga qaytadi
    const was = applied.current
    applied.current = defaults?.privacy
    setPub((p) => {
      if (defaults) return { ...p, visibility: defaults.privacy }
      return was !== undefined && p.visibility === was ? { ...p, visibility: defaultPublish().visibility } : p
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub.channelId])

  const start = async (src: Source) => {
    setSource(src)
    setPhase('analyzing')
    let duration = src.duration
    let found: Clip[] = []
    const wait = new Promise((r) => setTimeout(r, 2600))
    try {
      if (src.file) {
        const meta = await grabFrames(src.file, [])
        duration = meta.duration || duration
        found = detectClips(duration)
        const { frames } = await grabFrames(src.file, found.map((c) => c.start + (c.end - c.start) / 2), 220)
        found = found.map((c, i) => ({ ...c, thumb: frames[i] }))
      } else {
        found = detectClips(duration, src.title.length * 97)
        // Havola bo'lsa — YouTube kadrlari (1/2/3.jpg — video bo'ylab avtomatik kadrlar)
        if (src.ytId) found = found.map((c, i) => ({ ...c, thumb: `https://i.ytimg.com/vi/${src.ytId}/${(i % 3) + 1}.jpg` }))
      }
    } catch {
      found = detectClips(duration)
    }
    await wait
    setSource({ ...src, duration })
    setClips(found)
    setSelected(new Set(found.slice(0, Math.min(5, found.length)).map((c) => c.id)))
    setPhase('review')
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: { 'video/*': [] },
    multiple: false,
    noClick: true,
    onDrop: (files) => files[0] && start({ title: files[0].name.replace(/\.[^.]+$/, ''), duration: 1800, file: files[0] }),
  })

  const reset = () => {
    setPhase('pick')
    setSource(null)
    setClips([])
    setLink('')
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const chosen = useMemo(() => clips.filter((c) => selected.has(c.id)), [clips, selected])

  const submit = () => {
    if (!source || !chosen.length || !pub.channelId) return
    const channel = state.channels.find((c) => c.id === pub.channelId)
    const real = !!channel?.real
    if (real && (mode !== 'backend' || !source.file)) {
      // Haqiqiy kesish ffmpeg talab qiladi — u Python backendda (server/app/shorts.py).
      toast.error(mode !== 'backend' ? 'Haqiqiy kanalga shorts kesib joylash uchun backend (VITE_API_URL) kerak' : 'Havola bo‘yicha kesish uchun faylni yuklang')
      return
    }
    const id = uid()
    dispatch({
      type: 'addJobs',
      jobs: [
        {
          id,
          kind: 'shorts',
          title: source.title,
          channelId: pub.channelId,
          status: real ? 'uploading' : 'cutting',
          progress: 0,
          visibility: pub.visibility,
          duration: source.duration,
          clips: chosen,
          at: slotAt(pub, 0),
          every: pub.when === 'later' ? Number(pub.every) : undefined,
          createdAt: new Date().toISOString(),
          real,
        },
      ],
    })
    if (real && channel?.ytId && source.file) {
      const fd = new FormData()
      fd.append('file', source.file)
      fd.append(
        'meta',
        JSON.stringify({
          title: source.title,
          clips: chosen.map(({ start, end }) => ({ start, end })),
          privacy: pub.visibility,
          subtitles: pub.subtitles,
          start: slotAt(pub, 0) ?? null,
          everyDays: pub.when === 'later' ? Number(pub.every) : 0,
          ...(defaults && {
            description: defaults.description ? fillTemplate(defaults.description, { fayl: source.title, kanal: channel.name, sarlavha: source.title }) : '',
            tags: defaults.tags,
            categoryId: defaults.categoryId,
            language: defaults.language,
            madeForKids: defaults.madeForKids === true,
          }),
        }),
      )
      const x = new XMLHttpRequest()
      x.open('POST', `${API_URL}/api/channels/${channel.ytId}/shorts`)
      x.withCredentials = true
      x.upload.onprogress = (e) => e.lengthComputable && dispatch({ type: 'patchJob', id, patch: { progress: (e.loaded / e.total) * 100 } })
      x.onload = () => {
        if (x.status >= 200 && x.status < 300) {
          const ids: string[] = JSON.parse(x.responseText).ids ?? []
          ids.forEach((ytId) => dispatch({ type: 'addPlatformId', ytId }))
          dispatch({ type: 'patchJob', id, patch: { status: pub.when === 'later' ? 'scheduled' : 'done', progress: 100, views: 0 } })
        } else dispatch({ type: 'patchJob', id, patch: { status: 'failed', error: `Backend: ${x.status}` } })
      }
      x.onerror = () => dispatch({ type: 'patchJob', id, patch: { status: 'failed', error: 'Tarmoq xatosi' } })
      x.send(fd)
    }
    toast.success(`${chosen.length} ta shorts navbatga qo‘shildi`)
    navigate('/navbat')
  }

  useEffect(() => {
    if (!pub.channelId && state.channels[0]) setPub((p) => ({ ...p, channelId: state.channels[0].id }))
  }, [state.channels, pub.channelId])

  return (
    <div className="space-y-6">
      <PageHeader title="Shorts yasash">
        {phase !== 'pick' && (
          <Button variant="outline" size="sm" onClick={reset}>
            <X /> Boshqa video
          </Button>
        )}
      </PageHeader>

      {phase === 'pick' && (
        <div className="space-y-4">
          <div
            {...getRootProps()}
            className={cn(
              'relative flex min-h-80 flex-col items-center justify-center gap-5 overflow-hidden rounded-xl border-2 border-dashed p-8 text-center transition-colors',
              isDragActive ? 'border-foreground bg-muted' : 'border-border',
            )}
          >
            <input {...getInputProps()} />
            <div className="hatch pointer-events-none absolute inset-x-0 bottom-0 h-16 opacity-60 [mask-image:linear-gradient(to_top,black,transparent)]" />
            <div className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Upload className="size-6" />
            </div>
            <div>
              <p className="font-heading text-2xl font-semibold">Videoni shu yerga tashlang</p>
              <p className="mt-1 tabular-nums text-xs text-muted-foreground">MP4 · MOV · MKV</p>
            </div>
            <Button onClick={open}>Fayl tanlash</Button>
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const id = parseYouTubeId(link)
              if (!id) {
                toast.error('YouTube havolasi noto‘g‘ri')
                return
              }
              oembedTitle(id).then((t) => start({ title: t ?? 'YouTube video', duration: 2538, ytId: id }))
            }}
          >
            <div className="relative flex-1">
              <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="yoki YouTube havola" aria-label="YouTube havola" className="h-10 pl-9" />
            </div>
            <Button type="submit" variant="outline" className="h-10" disabled={!link.trim()}>
              Tahlil <ArrowRight />
            </Button>
          </form>
        </div>
      )}

      {phase === 'analyzing' && source && (
        <Card>
          <CardContent className="space-y-5 py-2">
            <div className="flex items-center justify-between gap-4">
              <p className="truncate font-medium">{source.title}</p>
              <span className="stripes-move rounded-full border px-2.5 py-0.5 text-xs font-medium">AI lahzalarni qidiryapti</span>
            </div>
            <Timeline duration={source.duration} clips={[]} scanning />
          </CardContent>
        </Card>
      )}

      {phase === 'review' && source && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <Card>
              <CardContent className="space-y-4 py-1">
                <div className="flex items-center justify-between gap-4">
                  <p className="truncate font-medium">{source.title}</p>
                  <span className="tabular-nums text-xs text-muted-foreground">{tc(source.duration)}</span>
                </div>
                <Timeline duration={source.duration} clips={clips} selected={selected} onToggle={toggle} />
              </CardContent>
            </Card>

            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">
                Topilgan lahzalar <span className="tabular-nums text-sm font-normal text-muted-foreground">{clips.length}</span>
              </h2>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(clips.map((c) => c.id)))}>
                  Hammasi
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                  Hech biri
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {clips.map((c, i) => (
                <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <ClipCard clip={c} index={i} selected={selected.has(c.id)} onToggle={() => toggle(c.id)} />
                </motion.div>
              ))}
            </div>
          </div>

          <Card className="lg:sticky lg:top-20">
            <CardHeader>
              <CardTitle className="flex items-baseline justify-between">
                <span>Joylash</span>
                <span className="tabular-nums text-sm font-normal text-muted-foreground">{chosen.length} ta</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <PublishSettings value={pub} onChange={setPub} count={chosen.length} subtitles />
              {defaults && (
                <p className="text-xs text-muted-foreground">
                  Tavsif va teglar — andozadan.{' '}
                  <Link to="/studio/andozalar" className="underline underline-offset-4 hover:text-foreground">
                    O‘zgartirish
                  </Link>
                </p>
              )}
              <Separator />
              <Button className="w-full" size="lg" disabled={!chosen.length || !pub.channelId || startInPast(pub)} onClick={submit}>
                YouTube’ga joylash
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
