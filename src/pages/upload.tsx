import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useDropzone } from 'react-dropzone'
import { toast } from 'sonner'
import { Plus, Upload as UploadIcon, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { PageHeader } from '@/components/bits'
import { PublishSettings, defaultPublish, slotAt, startInPast, type Publish } from '@/components/publish-settings'
import { uid, useStore, type Job } from '@/lib/store'
import { uploadVideo } from '@/lib/youtube'
import { grabFrames } from '@/lib/frames'
import { tc, when } from '@/lib/format'
import { cn } from '@/lib/utils'
import { defaultsKey, fillTemplate } from '@/lib/studio'

const fileSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB`)

type Item = { id: string; title: string; auto: string; size: number; duration?: number; thumb?: string; file: File } // auto — andoza bo'yicha qo'yilgan sarlavha (qo'lda o'zgartirilmagan bo'lsa, kanal almashganda yangilanadi)

export function Upload() {
  const { state, dispatch } = useStore()
  const navigate = useNavigate()
  const [items, setItems] = useState<Item[]>([])
  const [pub, setPub] = useState<Publish>(() => defaultPublish(state.channels[0]?.id))
  const [desc, setDesc] = useState('')
  const [kids, setKids] = useState(false)
  const channel = state.channels.find((c) => c.id === pub.channelId)
  const defaults = channel ? state.uploadDefaults[defaultsKey(channel)] : undefined

  // Andoza bo'yicha sarlavha: {fayl} {kanal} {sana} {raqam}; andoza bo'lmasa — fayl nomi
  const autoTitle = (f: File, index: number) => {
    const fayl = f.name.replace(/\.[^.]+$/, '')
    const t = defaults?.titleTemplate ? fillTemplate(defaults.titleTemplate, { fayl, kanal: channel?.name, raqam: state.jobs.filter((j) => j.channelId === channel?.id).length + index + 1 }) : ''
    return (t || fayl).slice(0, 100)
  }

  // Kanal andozalari (Studio → Andozalar): tavsif, ko'rinish, auditoriya, sarlavhalar — kanal tanlanganda qo'llanadi.
  // Qo'lda yozilgan tavsif va sarlavhalarga tegilmaydi; andozasiz kanalga o'tilsa, oldingi kanal andozasi olib tashlanadi.
  const lastFooter = useRef('')
  const applied = useRef<{ visibility?: Publish['visibility']; kids?: boolean }>({})
  useEffect(() => {
    const prev = lastFooter.current
    // {kanal} va {sana} hamma videoga bir xil — darhol; {sarlavha}/{fayl}/{raqam} har bir video uchun yuklash paytida to'ldiriladi
    const footer = defaults?.description ? fillTemplate(defaults.description, { kanal: channel?.name }, ['kanal', 'sana']) : ''
    lastFooter.current = footer
    setDesc((d) => (d === '' || d === prev ? footer : d))
    setItems((s) =>
      s.map((x, i) => {
        if (x.title !== x.auto) return x
        const t = autoTitle(x.file, i)
        return { ...x, title: t, auto: t }
      }),
    )
    // Ko'rinish va auditoriya: andoza qo'ygan qiymat foydalanuvchi tegmagan bo'lsa, andozasiz kanalda standartga qaytadi
    const was = applied.current
    applied.current = defaults ? { visibility: defaults.privacy, kids: defaults.madeForKids ?? undefined } : {}
    setPub((p) => {
      if (defaults) return { ...p, visibility: defaults.privacy }
      return was.visibility !== undefined && p.visibility === was.visibility ? { ...p, visibility: defaultPublish().visibility } : p
    })
    setKids((k) => (defaults && defaults.madeForKids !== null ? defaults.madeForKids : was.kids !== undefined && k === was.kids ? false : k))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub.channelId])

  // Tavsifda har bir video uchun alohida to'ldiriladigan o'zgaruvchilar qolgan bo'lsa — foydalanuvchiga aytamiz
  const perVideo = ['{sarlavha}', '{fayl}', '{raqam}'].filter((v) => desc.includes(v))

  const add = (files: File[]) => {
    const fresh = files.map((f, i) => {
      const t = autoTitle(f, items.length + i)
      return { id: uid(), title: t, auto: t, size: f.size, file: f }
    })
    setItems((s) => [...s, ...fresh])
    fresh.forEach(async (it) => {
      try {
        const meta = await grabFrames(it.file, [])
        const { frames } = await grabFrames(it.file, [Math.min(3, meta.duration / 2)], 200)
        setItems((s) => s.map((x) => (x.id === it.id ? { ...x, duration: meta.duration, thumb: frames[0] } : x)))
      } catch {
        /* kadr olinmasa — oddiy belgi qoladi */
      }
    })
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({ accept: { 'video/*': [] }, noClick: true, onDrop: add })

  useEffect(() => {
    if (!pub.channelId && state.channels[0]) setPub((p) => ({ ...p, channelId: state.channels[0].id }))
  }, [state.channels, pub.channelId])

  // Haqiqiy kanal: fayl YouTube'ga to'g'ridan yuklanadi (resumable). Jadval — YouTube'ning publishAt'i orqali.
  const realUpload = (job: Job, it: Item, at: string | undefined, raqam: number) => {
    if (!channel?.ytId) return
    const ytChannel = channel.ytId
    let last = 0
    uploadVideo(
      ytChannel,
      it.file,
      {
        title: job.title,
        description: perVideo.length ? fillTemplate(desc, { fayl: it.file.name.replace(/\.[^.]+$/, ''), sarlavha: job.title, raqam }, ['fayl', 'sarlavha', 'raqam']) : desc,
        privacy: job.visibility,
        publishAt: at,
        madeForKids: kids,
        ...(defaults && {
          tags: defaults.tags,
          categoryId: defaults.categoryId,
          language: defaults.language,
          license: defaults.license,
          embeddable: defaults.embeddable,
          publicStats: defaults.publicStats,
          paidPromotion: defaults.paidPromotion,
          ...(defaults.synthetic !== null && { synthetic: defaults.synthetic }),
        }),
      },
      (p) => {
        if (p - last >= 2 || p === 100) {
          last = p
          dispatch({ type: 'patchJob', id: job.id, patch: { progress: p } })
        }
      },
    )
      .then((ytId) => {
        dispatch({ type: 'addPlatformId', ytId })
        dispatch({ type: 'patchJob', id: job.id, patch: { status: at ? 'scheduled' : 'done', progress: 100, ytId, views: 0, createdAt: new Date().toISOString() } })
        toast.success(`Yuklandi: ${job.title}`)
      })
      .catch((e: Error) => {
        dispatch({ type: 'patchJob', id: job.id, patch: { status: 'failed', error: e.message } })
        toast.error(`${job.title}: ${e.message}`)
      })
  }

  const submit = () => {
    if (!items.length || !pub.channelId) return
    const real = !!channel?.real
    const jobs = items.map((it, i) => {
      const at = slotAt(pub, i)
      const job: Job = {
        id: uid(),
        kind: 'upload',
        title: it.title.trim() || 'Nomsiz video',
        channelId: pub.channelId,
        status: real ? 'uploading' : at ? 'scheduled' : 'uploading',
        progress: 0,
        visibility: pub.visibility,
        duration: it.duration ?? 0,
        thumb: it.thumb,
        at,
        createdAt: new Date().toISOString(),
        real,
      }
      return { job, it, at }
    })
    dispatch({ type: 'addJobs', jobs: jobs.map((j) => j.job) })
    const before = state.jobs.filter((j) => j.channelId === pub.channelId).length
    if (real) jobs.forEach(({ job, it, at }, i) => realUpload(job, it, at, before + i + 1))
    toast.success(pub.when === 'later' ? `${items.length} ta video jadvalga qo‘shildi` : `${items.length} ta video joylanmoqda`)
    navigate(real || pub.when !== 'later' ? '/navbat' : '/jadval')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Videolarni joylash" />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div
          {...getRootProps()}
          className={cn('rounded-xl border-2 border-dashed transition-colors', isDragActive ? 'border-foreground bg-muted' : 'border-border', items.length && 'border-solid')}
        >
          <input {...getInputProps()} />
          {items.length === 0 ? (
            <div className="flex min-h-80 flex-col items-center justify-center gap-5 p-8 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <UploadIcon className="size-6" />
              </div>
              <div>
                <p className="font-heading text-2xl font-semibold">Videolarni tashlang</p>
                <p className="mt-1 tabular-nums text-xs text-muted-foreground">bir nechtasini birdan</p>
              </div>
              <Button onClick={open}>Fayl tanlash</Button>
            </div>
          ) : (
            <div>
              <ul className="divide-y">
                {items.map((it, i) => {
                  const at = slotAt(pub, i)
                  return (
                    <li key={it.id} className="flex items-center gap-3 p-3">
                      <span className="w-5 text-center tabular-nums text-xs text-muted-foreground">{i + 1}</span>
                      <div className="grain relative aspect-video w-24 shrink-0 overflow-hidden rounded-md border bg-muted">
                        {it.thumb && <img src={it.thumb} alt="" className="absolute inset-0 size-full object-cover" />}
                        {it.duration !== undefined && (
                          <span className="absolute right-1 bottom-1 rounded-sm bg-black/75 px-1 tabular-nums text-[11px] text-white">{tc(it.duration)}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Input
                          value={it.title}
                          maxLength={100}
                          aria-label={`${i + 1}-video sarlavhasi`}
                          onChange={(e) => setItems((s) => s.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x)))}
                          className="h-8 border-transparent px-2 shadow-none hover:border-input focus-visible:border-input"
                        />
                        <p className="px-2 tabular-nums text-xs text-muted-foreground">
                          {fileSize(it.size)} · {at ? when(at) : 'hozir'}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon" aria-label="Olib tashlash" onClick={() => setItems((s) => s.filter((x) => x.id !== it.id))}>
                        <X />
                      </Button>
                    </li>
                  )
                })}
              </ul>
              <div className="border-t p-3">
                <Button variant="ghost" size="sm" onClick={open}>
                  <Plus /> Yana qo‘shish
                </Button>
              </div>
            </div>
          )}
        </div>

        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="flex items-baseline justify-between">
              <span>Joylash</span>
              <span className="tabular-nums text-sm font-normal text-muted-foreground">{items.length} ta</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <PublishSettings value={pub} onChange={setPub} count={items.length} />
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor="desc" className="text-muted-foreground">
                  Tavsif
                </Label>
                <Link to="/studio/andozalar" className="-my-1 rounded-sm py-1 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline">
                  {defaults ? 'Andoza qo‘llandi' : 'Andoza sozlash'}
                </Link>
              </div>
              <textarea
                id="desc"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                rows={3}
                maxLength={5000}
                aria-describedby={perVideo.length ? 'desc-hint' : undefined}
                className="w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                placeholder="#shorts #uzbekistan"
              />
              {perVideo.length > 0 && (
                <p id="desc-hint" className="text-xs text-muted-foreground">
                  <span className="font-mono">{perVideo.join(' ')}</span> — har bir videoga o‘ziniki qo‘yiladi
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="kids" className="text-muted-foreground">
                Bolalar uchun
              </Label>
              <Switch id="kids" checked={kids} onCheckedChange={setKids} />
            </div>
            {items.length > 100 && <p className="text-xs text-destructive-ink">YouTube API standart kvotasi — kuniga 100 ta yuklash</p>}
            {channel && !channel.real && <p className="tabular-nums text-xs text-muted-foreground">Demo kanal — fayl YouTube’ga yuborilmaydi</p>}
            <Separator />
            <Button className="w-full" size="lg" disabled={!items.length || !pub.channelId || startInPast(pub)} onClick={submit}>
              {pub.when === 'later' ? 'Jadvalga qo‘shish' : 'YouTube’ga joylash'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
