import { useEffect, useMemo, useRef, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, Info, Loader2, Plus, Upload, X, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useNavigate } from 'react-router'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DetailsForm, Field, Radio } from './details-form'
import { applyDefaults, blocking, defaultsKey, emptyMeta, grabFrames, LANGUAGES, probeVideo, privacyLabel, runChecks, type Check as CheckT, type Privacy, type Probe, type VideoMeta } from '@/lib/studio'
import { addToSnapshot, saveToYouTube, type CaptionFile } from '@/lib/studio-actions'
import { toLocalInput, tc } from '@/lib/format'
import { useLibrary } from '@/lib/use-library'
import { uid, useStore } from '@/lib/store'
import { uploadVideo } from '@/lib/youtube'
import { cn } from '@/lib/utils'

const STEPS = ['Tafsilotlar', 'Video elementlari', 'Tekshiruvlar', "Ko‘rinish"] as const

type Up = { pct: number; id?: string; error?: string; startedAt: number }

export function UploadWizard({
  open,
  onOpenChange,
  channelId,
  initialFile,
  initialMeta,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  channelId?: string
  initialFile?: File // masalan, AI montaj natijasi
  initialMeta?: Partial<VideoMeta>
}) {
  const { state, dispatch } = useStore()
  const navigate = useNavigate()
  const [chId, setChId] = useState(channelId ?? state.channels[0]?.id ?? '')
  const channel = state.channels.find((c) => c.id === chId)
  const lib = useLibrary(chId || 'all')
  const [notify, setNotify] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string>()
  const [probe, setProbe] = useState<Probe | null>(null)
  const [frames, setFrames] = useState<string[]>([])
  const [meta, setMeta] = useState<VideoMeta>(emptyMeta())
  const [step, setStep] = useState(0)
  const [up, setUp] = useState<Up | null>(null)
  const [caps, setCaps] = useState<CaptionFile[]>([])
  const [when, setWhen] = useState<'now' | 'schedule'>('now')
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 864e5)
    d.setHours(19, 0, 0, 0)
    return toLocalInput(d)
  })
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<{ id: string; label: string } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (channelId) setChId(channelId)
  }, [channelId])

  // Tayyor fayl berilgan bo'lsa — darhol yuklashni boshlab, metama'lumotni to'ldiramiz
  const seeded = useRef<File | null>(null)
  useEffect(() => {
    if (!open || !initialFile || seeded.current === initialFile || !channel) return
    seeded.current = initialFile
    start(initialFile).then(() => {
      if (!initialMeta) return
      const fayl = initialFile.name.replace(/\.[^.]+$/, '').slice(0, 100)
      setMeta((m) => applyDefaults({ ...m, description: '', tags: [] }, state.uploadDefaults[defaultsKey(channel)], { fayl, kanal: channel.name, raqam: state.jobs.filter((j) => j.channelId === channel.id).length + 1 }, initialMeta))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile, channel?.id])

  // Oyna yopilganda tozalash (yuklash fonda davom etadi — haqiqiy kanalda YouTube'da shaxsiy qoralama sifatida qoladi)
  const reset = () => {
    if (url) URL.revokeObjectURL(url)
    if (timer.current) clearInterval(timer.current)
    setFile(null)
    setUrl(undefined)
    setProbe(null)
    setFrames([])
    setMeta(emptyMeta())
    setStep(0)
    setUp(null)
    setCaps([])
    setWhen('now')
    setDone(null)
  }

  const start = async (f: File) => {
    if (!channel) return toast.error('Avval kanal ulang')
    setFile(f)
    setUrl(URL.createObjectURL(f))
    // Kanal andozalari (Studio → Andozalar) — YouTube'ning o'z "Upload defaults"i API orqali ishlamaydi
    const fayl = f.name.replace(/\.[^.]+$/, '').slice(0, 100)
    setMeta(applyDefaults(emptyMeta(fayl), state.uploadDefaults[defaultsKey(channel)], { fayl, kanal: channel.name, raqam: state.jobs.filter((j) => j.channelId === channel.id).length + 1 }))
    probeVideo(f).then(setProbe)
    grabFrames(f).then((fr) => {
      setFrames(fr)
      setMeta((m) => (m.thumb ? m : { ...m, thumb: fr[0] }))
    })
    const u: Up = { pct: 0, startedAt: Date.now() }
    setUp(u)
    if (channel.real && channel.ytId) {
      // Studio kabi: fayl darhol "Shaxsiy" qoralama bo'lib yuklanadi, tafsilotlar keyin yoziladi.
      abort.current = new AbortController()
      uploadVideo(channel.ytId, f, { title: f.name.replace(/\.[^.]+$/, '').slice(0, 100), privacy: 'private', notifySubscribers: notify }, (p) => setUp((x) => x && { ...x, pct: p }), abort.current.signal)
        .then((id) => {
          setUp((x) => x && { ...x, pct: 100, id })
          dispatch({ type: 'addPlatformId', ytId: id })
        })
        .catch((e: Error) => setUp((x) => x && { ...x, error: e.message }))
    } else {
      const total = Math.min(9000, 2500 + f.size / 4e5)
      timer.current = setInterval(() => {
        setUp((x) => {
          if (!x) return x
          const pct = Math.min(100, ((Date.now() - x.startedAt) / total) * 100)
          if (pct >= 100 && timer.current) clearInterval(timer.current)
          return { ...x, pct, id: pct >= 100 ? `demo-${uid()}` : undefined }
        })
      }, 200)
    }
  }

  const drop = useDropzone({ accept: { 'video/*': [] }, multiple: false, onDrop: (f) => f[0] && start(f[0]) })

  const finalMeta: VideoMeta = useMemo(
    () => (when === 'schedule' ? { ...meta, privacy: 'private', publishAt: new Date(at).toISOString() } : { ...meta, publishAt: undefined }),
    [meta, when, at],
  )
  const checks = useMemo(() => runChecks(finalMeta, probe, lib.videos), [finalMeta, probe, lib.videos])
  const uploaded = !!up?.id
  const canSave = uploaded && !blocking(checks) && !saving

  const save = async () => {
    if (!channel || !up?.id || !file) return
    setSaving(true)
    try {
      const kind = probe && probe.duration <= 180 && probe.height >= probe.width ? 'short' : 'long'
      if (channel.real) {
        await saveToYouTube(channel, up.id, finalMeta, { playlistIds: [] }, caps)
        addToSnapshot(channel, {
          id: up.id,
          ytId: up.id,
          channelId: channel.id,
          title: finalMeta.title,
          kind,
          source: 'platform',
          publishedAt: finalMeta.publishAt ?? new Date().toISOString(),
          duration: probe?.duration ?? 0,
          views: 0,
          likes: 0,
          comments: 0,
          watchHours: 0,
          revenue: 0,
          potential: 0,
          thumb: finalMeta.thumb,
        })
      } else {
        dispatch({
          type: 'addStudioVideo',
          video: {
            id: up.id,
            channelId: channel.id,
            title: finalMeta.title,
            kind,
            source: 'platform',
            publishedAt: finalMeta.publishAt ?? new Date().toISOString(),
            duration: probe?.duration ?? 0,
            views: 0,
            likes: 0,
            comments: 0,
            watchHours: 0,
            revenue: 0,
            potential: 0,
            thumb: finalMeta.thumb,
          },
          meta: { ...finalMeta, captions: caps.map(({ lang, name }) => ({ lang, name })) },
        })
      }
      dispatch({
        type: 'addJobs',
        jobs: [
          {
            id: uid(),
            kind: 'upload',
            title: finalMeta.title,
            channelId: channel.id,
            status: finalMeta.publishAt ? 'scheduled' : 'done',
            progress: 100,
            visibility: finalMeta.privacy,
            duration: probe?.duration ?? 0,
            thumb: finalMeta.thumb,
            at: finalMeta.publishAt,
            createdAt: new Date().toISOString(),
            views: 0,
            real: channel.real,
            studio: true, // kutubxonaga ikkinchi marta qo'shilmasin
            ytId: channel.real ? up.id : undefined,
          },
        ],
      })
      setDone({ id: up.id, label: finalMeta.publishAt ? 'Jadvalga qo‘yildi' : finalMeta.privacy === 'public' ? 'Video chop etildi' : 'Video saqlandi' })
    } catch (e) {
      toast.error(`Saqlab bo‘lmadi: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  // Demo kanalda haqiqiy havola yo'q — soxta youtu.be ko'rsatmaymiz
  const link = up?.id && channel?.real ? `https://youtu.be/${up.id}` : null
  const left = up && !uploaded && up.pct > 2 ? Math.max(1, Math.round((((Date.now() - up.startedAt) / up.pct) * (100 - up.pct)) / 1000)) : null

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl" showCloseButton={false}>
        <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
          <DialogTitle className="truncate font-heading text-lg">{file ? meta.title || file.name : 'Video yuklash'}</DialogTitle>
          <DialogDescription className="sr-only">YouTube’ga video yuklash: tafsilotlar, elementlar, tekshiruvlar va ko‘rinish</DialogDescription>
          <Button variant="ghost" size="icon" aria-label="Yopish" onClick={() => (reset(), onOpenChange(false))}>
            <X />
          </Button>
        </div>

        {!file ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
            <div
              {...drop.getRootProps()}
              className={cn('flex w-full max-w-xl cursor-pointer flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-14 text-center transition-colors', drop.isDragActive && 'bg-muted')}
            >
              <input {...drop.getInputProps()} aria-label="Video fayl" />
              <span className="flex size-24 items-center justify-center rounded-full bg-muted">
                <Upload className="size-9" />
              </span>
              <div>
                <p className="font-medium">Yuklash uchun videofaylni shu yerga tashlang</p>
                <p className="mt-1 text-sm text-muted-foreground">Video chop etilmaguncha shaxsiy bo‘lib turadi.</p>
              </div>
              <Button type="button">Fayl tanlash</Button>
            </div>
            <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Label className="text-muted-foreground">Kanal</Label>
                <Select value={chId} onValueChange={setChId}>
                  <SelectTrigger className="w-44" aria-label="Kanal">
                    <SelectValue placeholder="Tanlang" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.channels.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} {c.real ? '' : '· demo'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={notify} onCheckedChange={(c) => setNotify(!!c)} /> Obunachilarga xabar berish
              </label>
            </div>
            <p className="max-w-xl text-center text-xs text-muted-foreground">
              YouTube’ga video yuklash orqali YouTube foydalanish shartlari va hamjamiyat qoidalariga rozilik bildirasiz. Boshqalarning mualliflik huquqi va maxfiyligini buzmang.
            </p>
          </div>
        ) : done ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 p-10 text-center">
            <CheckCircle2 className="size-12 text-success-ink" />
            <h3 className="font-heading text-2xl font-semibold">{done.label}</h3>
            {link && (
              <div className="flex items-center gap-2 rounded-md border px-3 py-2 tabular-nums text-sm">
                {link}
                <Button variant="ghost" size="icon" className="size-7" aria-label="Havolani nusxalash" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Nusxalandi'))}>
                  <Copy className="size-3.5" />
                </Button>
              </div>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  const id = done.id
                  reset()
                  onOpenChange(false)
                  navigate(`/studio/video/${encodeURIComponent(id)}`)
                }}
              >
                Tahrirlash
              </Button>
              <Button onClick={() => (reset(), onOpenChange(false))}>Yopish</Button>
            </div>
          </div>
        ) : (
          <>
            <nav aria-label="Bosqichlar" className="flex items-center gap-1 overflow-x-auto border-b px-5 py-3">
              {STEPS.map((s, i) => (
                <div key={s} className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    aria-current={step === i ? 'step' : undefined}
                    className={cn('flex items-center gap-2 rounded-md px-2 py-1 text-sm', step === i ? 'font-semibold' : 'text-muted-foreground hover:text-foreground')}
                  >
                    <span className={cn('flex size-5 items-center justify-center rounded-full border text-[11px] tabular-nums', i < step && 'border-primary bg-primary text-primary-foreground', step === i && 'border-primary text-primary')}>
                      {i < step ? <Check className="size-3" /> : i + 1}
                    </span>
                    {s}
                  </button>
                  {i < STEPS.length - 1 && <span className="h-px w-6 bg-border" />}
                </div>
              ))}
            </nav>

            {/* Aylanadigan hudud klaviaturadan ham aylantiriladi (ichida fokuslanadigan element bo'lmagan bosqichlarda ham) */}
            <div role="region" aria-label={STEPS[step]} tabIndex={0} className="grid min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset md:grid-cols-[1fr_300px]">
              <div className="min-w-0 space-y-6 p-5 md:p-6">
                {step === 0 && (
                  <>
                    <h3 className="font-heading text-xl font-semibold">Tafsilotlar</h3>
                    <DetailsForm value={meta} onChange={setMeta} channel={channel} frames={frames} videoId={channel?.real ? up?.id : undefined} />
                  </>
                )}
                {step === 1 && <Elements caps={caps} setCaps={setCaps} videoId={channel?.real ? up?.id : undefined} />}
                {step === 2 && <Checks checks={checks} up={up} />}
                {step === 3 && (
                  <div className="space-y-6">
                    <h3 className="font-heading text-xl font-semibold">Ko‘rinish</h3>
                    <p className="text-sm text-muted-foreground">Qachon chop etilishini va kim ko‘ra olishini tanlang.</p>
                    <Radio
                      name="Chop etish usuli"
                      value={when}
                      onChange={setWhen}
                      options={[
                        ['now', 'Saqlash yoki chop etish', 'Videoni ommaviy, ro‘yxatsiz yoki shaxsiy qilish'],
                        ['schedule', 'Jadval', 'Videoni ommaviy qilish sanasini tanlash'],
                      ]}
                    />
                    {when === 'now' ? (
                      <div className="ml-7">
                        <Radio
                          name="Ko‘rinish"
                          value={meta.privacy}
                          onChange={(v: Privacy) => setMeta({ ...meta, privacy: v })}
                          options={[
                            ['private', privacyLabel.private, 'Faqat siz va siz tanlaganlar ko‘radi'],
                            ['unlisted', privacyLabel.unlisted, 'Havolasi bor har kim ko‘ra oladi'],
                            ['public', privacyLabel.public, 'Hamma ko‘ra oladi'],
                          ]}
                        />
                      </div>
                    ) : (
                      <div className="ml-7 space-y-2">
                        <Field label="Ommaviy bo‘ladigan vaqt" hint={`Mahalliy vaqt (${Intl.DateTimeFormat().resolvedOptions().timeZone}). Shu paytgacha video shaxsiy bo‘ladi.`}>
                          <Input type="datetime-local" value={at} min={toLocalInput(new Date())} onChange={(e) => setAt(e.target.value)} className="w-60 tabular-nums text-xs" aria-label="Chop etish vaqti" />
                        </Field>
                      </div>
                    )}
                    <div className="rounded-md border border-dashed p-4 text-sm">
                      <p className="font-medium">Chop etishdan oldin tekshiring</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                        <li>Videoda bolalar shaxsiy ma’lumotlari yoki ularni xavf ostiga qo‘yadigan sahnalar yo‘qmi?</li>
                        <li>Musiqa, kadrlar va boshqa materiallardan foydalanishga huquqingiz bormi?</li>
                        <li>AI bilan realistik o‘zgartirilgan bo‘lsa — “O‘zgartirilgan kontent” belgilanganmi?</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>

              <aside className="space-y-3 border-t bg-muted/30 p-5 md:sticky md:top-0 md:self-start md:border-t-0 md:border-l">
                <div className="overflow-hidden rounded-lg border bg-black">
                  {url && <video src={url} controls className={cn('w-full bg-black', probe && probe.height > probe.width ? 'aspect-[9/16] max-h-80 object-contain' : 'aspect-video')} />}
                </div>
                <div className="space-y-2 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Video havolasi</p>
                    {link ? (
                      <div className="flex items-center gap-1">
                        <span className="truncate tabular-nums text-xs">{link}</span>
                        <Button variant="ghost" size="icon" className="size-6" aria-label="Havolani nusxalash" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Nusxalandi'))}>
                          <Copy className="size-3" />
                        </Button>
                      </div>
                    ) : (
                      <p className="tabular-nums text-xs text-muted-foreground">{channel?.real ? 'yuklanmoqda…' : uploaded ? 'demo — havola yo‘q' : 'yuklanmoqda…'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Fayl nomi</p>
                    <p className="truncate text-xs">{file.name}</p>
                  </div>
                  {probe && probe.duration > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground">Davomiylik · o‘lcham</p>
                      <p className="tabular-nums text-xs">
                        {tc(probe.duration)} · {probe.width}×{probe.height}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs text-muted-foreground">Kanal</p>
                    <p className="text-xs">
                      {channel?.name} {channel?.real ? '' : '(demo — YouTube’ga yuborilmaydi)'}
                    </p>
                  </div>
                </div>
              </aside>
            </div>

            <footer className="flex flex-wrap items-center gap-3 border-t px-5 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3 text-xs">
                {up?.error ? (
                  <span className="flex items-center gap-1.5 text-destructive-ink">
                    <XCircle className="size-4" /> {up.error}
                  </span>
                ) : uploaded ? (
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-4 text-success-ink" /> Yuklandi · {blocking(checks) ? 'tekshiruvda xato bor' : 'tekshiruvlar tugadi'}
                  </span>
                ) : (
                  <>
                    <Loader2 className="size-4 shrink-0 animate-spin" />
                    <span className="shrink-0 tabular-nums">Yuklanmoqda {Math.floor(up?.pct ?? 0)}%</span>
                    {left !== null && <span className="text-muted-foreground">~{left} s qoldi</span>}
                    <Progress value={up?.pct ?? 0} aria-label="Yuklash jarayoni" className="h-1 max-w-40" />
                  </>
                )}
              </div>
              {step > 0 && (
                <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
                  Orqaga
                </Button>
              )}
              {step < STEPS.length - 1 ? (
                <Button onClick={() => setStep((s) => s + 1)}>Keyingi</Button>
              ) : (
                <Button onClick={save} disabled={!canSave} title={!uploaded ? 'Yuklash tugashini kuting' : blocking(checks) ? 'Tekshiruvlardagi xatolarni tuzating' : undefined}>
                  {saving && <Loader2 className="animate-spin" />}
                  {when === 'schedule' ? 'Jadvalga qo‘yish' : meta.privacy === 'public' ? 'Chop etish' : 'Saqlash'}
                </Button>
              )}
            </footer>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Elements({ caps, setCaps, videoId }: { caps: CaptionFile[]; setCaps: (c: CaptionFile[]) => void; videoId?: string }) {
  const [lang, setLang] = useState('uz')
  const ref = useRef<HTMLInputElement>(null)
  const studio = (path: string) => (videoId ? `https://studio.youtube.com/video/${videoId}/${path}` : null)
  return (
    <div className="space-y-5">
      <h3 className="font-heading text-xl font-semibold">Video elementlari</h3>
      <p className="text-sm text-muted-foreground">Subtitrlar auditoriyani kengaytiradi; yakuniy ekran va kartochkalar boshqa videolaringizga olib boradi.</p>

      <div className="rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Subtitrlar qo‘shish</p>
            <p className="text-xs text-muted-foreground">.srt yoki .vtt fayl — chop etilgandan keyin YouTube’ga yuklanadi</p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={lang} onValueChange={setLang}>
              <SelectTrigger size="sm" className="w-32" aria-label="Subtitr tili">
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
            <Button size="sm" variant="outline" onClick={() => ref.current?.click()}>
              <Plus /> Fayl
            </Button>
            <input
              ref={ref}
              type="file"
              accept=".srt,.vtt,.sbv,text/vtt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (!f) return
                if (f.size > 100 * 1024 * 1024) return toast.error('Subtitr fayli juda katta')
                setCaps([...caps.filter((c) => c.lang !== lang), { lang, name: LANGUAGES.find(([k]) => k === lang)?.[1] ?? lang, file: f }])
                e.target.value = ''
              }}
            />
          </div>
        </div>
        {caps.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {caps.map((c) => (
              <li key={c.lang} className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-1.5 text-sm">
                <span>
                  {c.name} <span className="tabular-nums text-xs text-muted-foreground">· {c.file.name}</span>
                </span>
                <Button variant="ghost" size="icon" className="size-6" aria-label="O‘chirish" onClick={() => setCaps(caps.filter((x) => x.lang !== c.lang))}>
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {[
        ['Yakuniy ekran qo‘shish', 'Oxirgi 5–20 soniyada boshqa video, pleylist yoki obuna tugmasini ko‘rsatish', 'editor'],
        ['Kartochkalar qo‘shish', 'Video davomida tegishli kontentni tavsiya qilish', 'editor'],
      ].map(([t, d, p]) => (
        <div key={t} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
          <div>
            <p className="font-medium">{t}</p>
            <p className="text-xs text-muted-foreground">{d}</p>
          </div>
          {studio(p) ? (
            <Button asChild size="sm" variant="outline">
              <a href={studio(p)!} target="_blank" rel="noreferrer">
                <ExternalLink /> YouTube Studio’da
              </a>
            </Button>
          ) : (
            <span className="tabular-nums text-xs text-muted-foreground">API’da yo‘q · yuklangach Studio’da</span>
          )}
        </div>
      ))}
    </div>
  )
}

function Checks({ checks, up }: { checks: CheckT[]; up: Up | null }) {
  const icon = { ok: CheckCircle2, warn: AlertTriangle, error: XCircle, info: Info }
  const tone = { ok: 'text-success-ink', warn: 'text-warning-ink', error: 'text-destructive-ink', info: 'text-info-ink' }
  return (
    <div className="space-y-5">
      <h3 className="font-heading text-xl font-semibold">Tekshiruvlar</h3>
      <p className="text-sm text-muted-foreground">Videongizni ko‘rinishi cheklanishi mumkin bo‘lgan muammolarga tekshiramiz. Xatolar tuzatilmaguncha chop etib bo‘lmaydi.</p>
      <ul className="divide-y rounded-lg border">
        <li className="flex items-center gap-3 px-4 py-3">
          {up?.id ? <CheckCircle2 className="size-4 shrink-0 text-success-ink" /> : up?.error ? <XCircle className="size-4 shrink-0 text-destructive-ink" /> : <Loader2 className="size-4 shrink-0 animate-spin" />}
          <span className="flex-1 text-sm font-medium">Yuklash</span>
          <span className="text-xs text-muted-foreground">{up?.id ? 'Tayyor' : up?.error ?? `${Math.floor(up?.pct ?? 0)}%`}</span>
        </li>
        {checks.map((c) => {
          const I = icon[c.level]
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <I className={cn('size-4 shrink-0', tone[c.level])} />
              <span className="flex-1 text-sm font-medium">{c.label}</span>
              <span className={cn('max-w-[60%] text-right text-xs text-muted-foreground', c.level === 'error' && 'text-destructive-ink')}>{c.note}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
