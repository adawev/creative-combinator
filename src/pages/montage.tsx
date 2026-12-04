import { useEffect, useMemo, useRef, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { useNavigate } from 'react-router'
import { Bot, CheckCircle2, Clapperboard, Copy, Download, ExternalLink, Film, Loader2, Pause, Play, SlidersHorizontal, Sparkles, Square, TriangleAlert, Upload, Wand2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/bits'
import { UploadWizard } from '@/components/studio/upload-wizard'
import { tc } from '@/lib/format'
import {
  backend,
  cancelJob,
  DEMO_LOG,
  demoPlan,
  demoProbe,
  fileUrl,
  getJob,
  GRADES,
  listJobs,
  PRESETS,
  startJob,
  TRANSITIONS,
  uploadMedia,
  type Aspect,
  type Brief,
  type ClaudeStatus,
  type Engine,
  type Job,
  type LogLine,
  type Media,
  type Preset,
  type Probe,
  type Result,
} from '@/lib/montage'
import { cn } from '@/lib/utils'
import { setDemoSession, toPlan, type Plan } from '@/lib/editor'
import { ClaudeConnectDialog, useClaude, useConnector } from '@/components/claude-connect'

const fmtSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`)
const JOB_KEY = 'cc-montage-job'

type Up = { sent: number; total: number; startedAt: number; done: boolean; error?: string }

export function Montage() {
  const navigate = useNavigate()
  const status = useClaude()
  const connector = useConnector()
  // API kaliti yo'q, lekin obuna konnektori bor — standart montajchi: obuna
  useEffect(() => {
    if (connector?.active && status && !status.account.connected) setBrief((b) => (b.engine === 'claude' ? { ...b, engine: 'subscription' } : b))
  }, [connector?.active, status])
  const [file, setFile] = useState<File | null>(null)
  const [localUrl, setLocalUrl] = useState<string>()
  const [up, setUp] = useState<Up | null>(null)
  const [media, setMedia] = useState<Media | null>(null)
  const [probe, setProbe] = useState<Probe | null>(null)
  const [brief, setBrief] = useState<Brief>({ preset: 'shorts', aspect: '9:16', target: 60, subtitles: true, language: 'uz', instructions: '', engine: 'claude', quality: 'fast', grade: '', transition: '' })
  const [job, setJob] = useState<Job | null>(null)
  const [history, setHistory] = useState<Omit<Job, 'log'>[]>([])
  const [publish, setPublish] = useState<{ file: File; result: Result } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const logBox = useRef<HTMLDivElement>(null)

  // Claude CLI holati va tarix
  useEffect(() => {
    if (!backend) return
    listJobs()
      .then(setHistory)
      .catch(() => {})
    const saved = sessionStorage.getItem(JOB_KEY)
    if (saved) getJob(saved).then(setJob).catch(() => sessionStorage.removeItem(JOB_KEY))
  }, [])

  // Vazifani kuzatish (har 1.5 s, logni qo'shib boramiz)
  useEffect(() => {
    if (!backend || !job || job.status === 'done' || job.status === 'failed' || job.status === 'canceled') return
    const t = setTimeout(async () => {
      try {
        const n = await getJob(job.id, job.logNext)
        setJob((j) => (j && j.id === n.id ? { ...n, log: [...j.log, ...n.log] } : n))
        if (n.status === 'done') toast.success('Montaj tayyor')
        if (n.status === 'failed') toast.error(n.error ?? 'Montaj xatosi')
        if (n.status !== 'running' && n.status !== 'queued') listJobs().then(setHistory).catch(() => {})
      } catch {
        /* keyingi urinish */
      }
    }, 1500)
    return () => clearTimeout(t)
  }, [job])

  useEffect(() => {
    logBox.current?.scrollTo({ top: logBox.current.scrollHeight })
  }, [job?.log.length])

  const pick = async (f: File) => {
    setFile(f)
    setJob(null)
    setMedia(null)
    sessionStorage.removeItem(JOB_KEY)
    if (localUrl) URL.revokeObjectURL(localUrl)
    setLocalUrl(URL.createObjectURL(f))
    setProbe(await demoProbe(f))
    if (!backend) {
      setUp({ sent: f.size, total: f.size, startedAt: Date.now(), done: true })
      return
    }
    abort.current = new AbortController()
    const startedAt = Date.now()
    setUp({ sent: 0, total: f.size, startedAt, done: false })
    try {
      const m = await uploadMedia(f, (sent, total) => setUp({ sent, total, startedAt, done: false }), abort.current.signal)
      setMedia(m)
      if (m.probe) setProbe(m.probe)
      setUp({ sent: f.size, total: f.size, startedAt, done: true })
    } catch (e) {
      setUp((u) => u && { ...u, error: (e as Error).message })
    }
  }

  const resume = () => file && pick(file)

  const drop = useDropzone({ accept: { 'video/*': [] }, multiple: false, onDrop: (f) => f[0] && pick(f[0]) })

  const setPreset = (p: Preset) => setBrief({ ...brief, preset: p, aspect: PRESETS[p].aspect, target: PRESETS[p].target })

  const start = async () => {
    if (!file) return
    if (!backend) return runDemo()
    if (!media) return
    try {
      const { id } = await startJob(media.id, brief)
      sessionStorage.setItem(JOB_KEY, id)
      setJob(await getJob(id))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  // Backend yo'q — jarayonni ko'rsatuvchi demo
  const runDemo = () => {
    const d = probe?.duration ?? 60
    const base: Job = { id: 'demo', mediaId: 'demo', status: 'running', stage: 'video tahlil qilinmoqda', progress: 2, engine: 'claude', brief, result: null, error: null, cost: null, createdAt: new Date().toISOString(), log: [], logNext: 0 }
    setJob(base)
    DEMO_LOG.forEach(([kind, text], i) =>
      setTimeout(() => {
        setJob((j) => {
          if (!j || j.id !== 'demo' || j.status === 'canceled') return j
          const last = i === DEMO_LOG.length - 1
          const line: LogLine = { t: Date.now() / 1000, kind, text }
          return {
            ...j,
            log: [...j.log, line],
            progress: last ? 100 : Math.round(((i + 1) / DEMO_LOG.length) * 100),
            stage: kind === 'stage' ? text : j.stage,
            status: last ? 'done' : 'running',
            result: last ? demoPlan(d, brief, file?.name.replace(/\.[^.]+$/, '') ?? 'Video') : null,
            cost: last ? 0 : null,
          }
        })
      }, 450 * (i + 1)),
    )
  }

  const busy = !!job && (job.status === 'running' || job.status === 'queued')
  const ready = !!file && (!backend || !!media) && !busy
  const pct = up ? (up.sent / up.total) * 100 : 0
  const speed = up && !up.done ? up.sent / Math.max(0.5, (Date.now() - up.startedAt) / 1000) : 0
  const eta = speed > 0 && up ? Math.round((up.total - up.sent) / speed) : null

  const toStudio = async () => {
    if (!job?.result) return
    try {
      if (!backend) {
        if (!file) return
        setPublish({ file, result: job.result })
        return
      }
      toast('Video tayyorlanmoqda…')
      const b = await (await fetch(fileUrl(job.id, 'output.mp4'), { credentials: 'include' })).blob()
      setPublish({ file: new File([b], `${job.result.title.slice(0, 60) || 'montaj'}.mp4`, { type: 'video/mp4' }), result: job.result })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  // DaVinci uslubidagi muharrir: backend — loyiha id bilan; demo — mahalliy fayl sessiyasi
  const openEditor = () => {
    if (!job?.result) return
    if (job.id !== 'demo') return navigate(`/montaj/editor/${job.id}`)
    if (!file || !probe) return
    setDemoSession({ url: localUrl ?? URL.createObjectURL(file), filename: file.name, probe, brief, plan: toPlan(job.result as unknown as Plan, probe.duration), file })
    navigate('/montaj/editor/demo')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="AI montaj">
        <ClaudePill status={status} />
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="min-w-0 space-y-6">
          {/* 1. Video */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-primary tabular-nums text-xs text-primary-foreground">1</span> Video
              </CardTitle>
              {file && (
                <CardAction>
                  <Button variant="ghost" size="sm" onClick={() => drop.open()} disabled={busy}>
                    Boshqa video
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              {!file ? (
                <div {...drop.getRootProps()} className={cn('flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors hover:border-primary/60', drop.isDragActive && 'border-primary bg-primary/5')}>
                  <input {...drop.getInputProps()} aria-label="Montaj uchun video" />
                  <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Upload className="size-7" />
                  </span>
                  <p className="font-medium">Videoni shu yerga tashlang yoki tanlang</p>
                  <p className="text-sm text-muted-foreground">MP4, MOV yoki MKV. Katta fayllar ham bo‘ladi — uzilsa, yuklash davom etadi.</p>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
                  <video src={localUrl} className="aspect-video w-full rounded-lg bg-black object-contain" muted controls />
                  <input {...drop.getInputProps()} aria-label="Montaj uchun video" />
                  <div className="min-w-0 space-y-2 text-sm">
                    <p className="truncate font-medium">{file.name}</p>
                    <p className="tabular-nums text-xs text-muted-foreground">
                      {fmtSize(file.size)}
                      {probe && ` · ${tc(Math.round(probe.duration))} · ${probe.width}×${probe.height}`}
                    </p>
                    {up && !up.done && !up.error && (
                      <div className="space-y-1">
                        <Progress value={pct} aria-label="Yuklash jarayoni" className="h-1.5" />
                        <p className="tabular-nums text-xs text-muted-foreground">
                          {pct.toFixed(1)}% · {fmtSize(up.sent)} / {fmtSize(up.total)}
                          {speed > 0 && ` · ${fmtSize(speed)}/s`}
                          {eta !== null && ` · ~${tc(eta)} qoldi`}
                        </p>
                        <Button size="sm" variant="outline" onClick={() => abort.current?.abort()}>
                          <Pause /> To‘xtatish
                        </Button>
                      </div>
                    )}
                    {up?.error && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-destructive-ink">
                        <XCircle className="size-4" /> {up.error}
                        <Button size="sm" variant="outline" onClick={resume}>
                          <Play /> Davom ettirish
                        </Button>
                      </div>
                    )}
                    {up?.done && (
                      <p className="flex items-center gap-1.5 text-xs text-success-ink">
                        <CheckCircle2 className="size-4" /> {backend ? 'Serverga yuklandi' : 'Tayyor'}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 3. Jarayon va natija */}
          {job && <JobView job={job} file={file} localUrl={localUrl} onCancel={async () => {
            if (job.id === 'demo') setJob({ ...job, status: 'canceled', stage: 'bekor qilindi' })
            else await cancelJob(job.id).then(() => getJob(job.id).then(setJob))
          }} onStudio={toStudio} onEditor={openEditor} logBox={logBox} />}

          {backend && history.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Oldingi montajlar</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => getJob(h.id).then((j) => (setJob(j), sessionStorage.setItem(JOB_KEY, j.id)))}
                    className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/60', job?.id === h.id && 'bg-accent')}
                  >
                    <StatusDot s={h.status} />
                    <span className="min-w-0 flex-1 truncate">{h.result?.title ?? PRESETS[h.brief.preset]?.label ?? 'Montaj'}</span>
                    <span className="tabular-nums text-xs text-muted-foreground">{h.result ? tc(Math.round(h.result.duration)) : `${Math.round(h.progress)}%`}</span>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* 2. Topshiriq */}
        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary tabular-nums text-xs text-primary-foreground">2</span> Topshiriq
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(PRESETS) as Preset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={brief.preset === p}
                  onClick={() => setPreset(p)}
                  className={cn('interactive rounded-lg border p-3 text-left', brief.preset === p && 'border-primary bg-primary/5 ring-1 ring-primary/25', p === 'custom' && 'col-span-2')}
                >
                  <span className="block text-sm font-medium">{PRESETS[p].label}</span>
                  <span className="block text-xs text-muted-foreground">{PRESETS[p].hint}</span>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="instr">Claude’ga ko‘rsatma</Label>
              <textarea
                id="instr"
                rows={4}
                value={brief.instructions}
                onChange={(e) => setBrief({ ...brief, instructions: e.target.value })}
                placeholder="Masalan: kirishni qisqartir, kulgili joylarni qoldir, oxirida obuna bo‘lishga chaqiruv bo‘lsin"
                className="w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Format</Label>
              <ToggleGroup type="single" variant="outline" size="sm" value={brief.aspect} onValueChange={(v) => v && setBrief({ ...brief, aspect: v as Aspect })} className="w-full">
                {(['9:16', '4:5', '1:1', '16:9', 'source'] as Aspect[]).map((a) => (
                  <ToggleGroupItem key={a} value={a} className="flex-1 tabular-nums text-xs">
                    {a === 'source' ? 'Asl' : a}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="target">Davomiylik, s</Label>
                <Input id="target" type="number" min={0} max={10800} value={brief.target} onChange={(e) => setBrief({ ...brief, target: Math.max(0, Number(e.target.value)) })} className="tabular-nums" />
                <p className="text-xs text-muted-foreground">0 — Claude o‘zi belgilaydi</p>
              </div>
              <div className="space-y-1.5">
                <Label>Til</Label>
                <Select value={brief.language} onValueChange={(v) => setBrief({ ...brief, language: v })}>
                  <SelectTrigger aria-label="Til" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="uz">O‘zbekcha</SelectItem>
                    <SelectItem value="ru">Ruscha</SelectItem>
                    <SelectItem value="en">Inglizcha</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Rang</Label>
                <Select value={brief.grade || 'auto'} onValueChange={(v) => setBrief({ ...brief, grade: v === 'auto' ? '' : v })}>
                  <SelectTrigger aria-label="Rang" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GRADES.map(([k, l]) => (
                      <SelectItem key={k || 'auto'} value={k || 'auto'}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>O‘tishlar</Label>
                <Select value={brief.transition || 'auto'} onValueChange={(v) => setBrief({ ...brief, transition: v === 'auto' ? '' : v })}>
                  <SelectTrigger aria-label="O‘tishlar" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TRANSITIONS.map(([k, l]) => (
                      <SelectItem key={k || 'auto'} value={k || 'auto'}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="subs">Subtitr (so‘zma-so‘z)</Label>
                <Switch id="subs" checked={brief.subtitles} onCheckedChange={(v) => setBrief({ ...brief, subtitles: v })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="hq">Yuqori sifat (sekinroq)</Label>
                <Switch id="hq" checked={brief.quality === 'high'} onCheckedChange={(v) => setBrief({ ...brief, quality: v ? 'high' : 'fast' })} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Montajchi</Label>
              <Select value={brief.engine} onValueChange={(v) => setBrief({ ...brief, engine: v as Engine })}>
                <SelectTrigger aria-label="Montajchi" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="subscription">Claude obunam (Pro/Max) — o‘z Claude’imda</SelectItem>
                  <SelectItem value="claude">Claude API kalitim + professional render</SelectItem>
                  <SelectItem value="resolve">Claude + DaVinci Resolve Studio</SelectItem>
                  <SelectItem value="auto">Avtomatik (Claude’siz)</SelectItem>
                </SelectContent>
              </Select>
              {brief.engine === 'subscription' && (
                <p className="text-xs text-muted-foreground">
                  Video tahlil qilinadi, so‘ng o‘z Claude’ingizga (claude.ai, Desktop yoki Claude Code) «montaj qil» deysiz — obunangiz limiti ishlatiladi.{' '}
                  {backend && connector && !connector.active && <span className="text-warning-ink">Avval yuqoridagi tugma orqali Claude’ingizni ulang.</span>}
                </p>
              )}
              {brief.engine === 'resolve' && (
                <p className="text-xs text-muted-foreground">DaVinci Resolve Studio ochiq bo‘lishi va MCP sozlangan bo‘lishi kerak (Sozlamalar). Bo‘lmasa — oddiy render natijasi qoladi.</p>
              )}
            </div>

            <Button className="w-full" size="lg" disabled={!ready} onClick={start}>
              {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} Montajni boshlash
            </Button>
            {backend && status && !status.account.connected && !status.account.shared && (brief.engine === 'claude' || brief.engine === 'resolve') && (
              <p className="text-center text-xs text-warning-ink">Claude akkauntingiz ulanmagan — montaj avtomatik rejimda (faqat pauzalar kesiladi). Yuqoridagi «Claude’ni ulang» tugmasini bosing.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {publish && (
        <UploadWizard
          open
          onOpenChange={(o) => !o && setPublish(null)}
          initialFile={publish.file}
          initialMeta={{ title: publish.result.title, description: [publish.result.description, chaptersText(publish.result)].filter(Boolean).join('\n\n'), tags: publish.result.tags }}
        />
      )}
    </div>
  )
}

function chaptersText(r: Result) {
  if (!r.chapters?.length || r.chapters.length < 3) return ''
  return r.chapters.map((c) => `${tc(Math.round(c.t))} ${c.title}`).join('\n')
}

function StatusDot({ s }: { s: Job['status'] }) {
  return <span className={cn('size-2 shrink-0 rounded-full', s === 'done' ? 'bg-success' : s === 'failed' ? 'bg-destructive' : s === 'canceled' ? 'bg-muted-foreground' : s === 'waiting' ? 'animate-pulse bg-warning' : 'animate-pulse bg-info')} />
}

function ClaudePill({ status }: { status: ClaudeStatus | null }) {
  const [open, setOpen] = useState(false)
  const connector = useConnector()
  if (!backend) return <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground">Demo rejim</span>
  if (!status) return <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground">Backend tekshirilmoqda…</span>
  const sub = connector?.active
  const on = status.account.connected || status.account.shared || !!sub
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs', on && (status.installed || sub) ? 'border-success/40 bg-success/10 text-success-ink' : 'border-warning/50 bg-warning/10 text-warning-ink hover:bg-warning/20')}
        data-testid="claude-pill"
      >
        <Bot className="size-3.5" />
        {sub ? `Claude obunangiz ulangan${status.account.connected ? ' · + API kalit' : ''}` : !status.installed ? 'Serverda Claude CLI yo‘q — avtomatik rejim' : status.account.connected ? `Claude ulangan · ${status.account.hint}` : on ? 'Platforma Claude’i' : 'Claude’ni ulang — hozir avtomatik rejim'}
      </button>
      <ClaudeConnectDialog open={open} onOpenChange={setOpen} />
    </>
  )
}

const kindStyle: Record<LogLine['kind'], string> = {
  system: 'text-info-ink',
  text: 'text-foreground',
  tool: 'text-muted-foreground',
  error: 'text-destructive-ink',
  result: 'text-success-ink',
  stage: 'text-primary',
}
const kindMark: Record<LogLine['kind'], string> = { system: '●', text: '›', tool: '$', error: '!', result: '✓', stage: '■' }

function WaitingForClaude({ job }: { job: Job }) {
  const connector = useConnector()
  const [open, setOpen] = useState(false)
  const name = job.log.find((l) => l.text.includes('Claude’ingizga yozing'))?.text.match(/“(.+)”/)?.[1]
  const prompt = `Creative Combinator’dagi “${name ?? 'oxirgi'}” videomni montaj qil`
  return (
    <div className="space-y-3 rounded-lg border border-warning/40 bg-warning/5 p-4" data-testid="waiting-claude">
      <p className="text-sm">
        Video tahlil qilindi. Endi <b>o‘z Claude’ingizda</b> (claude.ai, Claude Desktop yoki Claude Code — Pro/Max obunangiz bilan) shuni yozing:
      </p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border bg-background px-3 py-2 text-sm">{prompt}</code>
        <Button
          variant="outline"
          onClick={() => {
            navigator.clipboard?.writeText(prompt)
            toast.success('Nusxalandi')
          }}
        >
          <Copy /> Nusxa
        </Button>
        <Button asChild>
          <a href="https://claude.ai/new" target="_blank" rel="noreferrer">
            <ExternalLink /> Claude
          </a>
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" /> Claude rejani yuborishi bilan render shu yerda avtomatik boshlanadi.
        {connector && !connector.active && (
          <button className="ml-1 text-warning-ink underline" onClick={() => setOpen(true)}>
            Claude hali ulanmagan — ulash
          </button>
        )}
      </p>
      <ClaudeConnectDialog open={open} onOpenChange={setOpen} />
    </div>
  )
}

function JobView({ job, file, localUrl, onCancel, onStudio, onEditor, logBox }: { job: Job; file: File | null; localUrl?: string; onCancel: () => void; onStudio: () => void; onEditor: () => void; logBox: React.RefObject<HTMLDivElement | null> }) {
  const r = job.result
  const busy = job.status === 'running' || job.status === 'queued' || job.status === 'waiting'
  const src = r && job.id !== 'demo' ? fileUrl(job.id, 'output.mp4') : localUrl
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-primary tabular-nums text-xs text-primary-foreground">3</span>
          {job.status === 'done' ? 'Natija' : job.status === 'failed' ? 'Xato' : job.status === 'canceled' ? 'Bekor qilindi' : job.status === 'waiting' ? 'Claude’ingizda montaj qiling' : 'Claude montaj qilmoqda'}
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          {job.cost != null && job.cost > 0 && <span className="tabular-nums text-xs text-muted-foreground">${job.cost.toFixed(3)}</span>}
          {busy && (
            <Button size="sm" variant="outline" onClick={onCancel}>
              <Square /> To‘xtatish
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {job.status === 'waiting' && <WaitingForClaude job={job} />}
        {busy && job.status !== 'waiting' && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin text-primary" /> {job.stage}
              </span>
              <span className="tabular-nums">{Math.round(job.progress)}%</span>
            </div>
            <Progress value={job.progress} aria-label="Montaj jarayoni" className="h-1.5" />
          </div>
        )}
        {job.status === 'failed' && (
          <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive-ink">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {job.error}
          </p>
        )}

        {r && (
          <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
            <div className="space-y-2">
              <video key={src} src={src} controls playsInline className={cn('w-full rounded-lg bg-black', r.height > r.width ? 'aspect-[9/16]' : 'aspect-video')} />
              {job.id === 'demo' && <p className="text-xs text-muted-foreground">Demo: asl video ko‘rsatilmoqda</p>}
            </div>
            <div className="min-w-0 space-y-4">
              <div>
                <p className="text-lg font-semibold leading-snug">{r.title}</p>
                {r.description && <p className="mt-1 text-sm text-muted-foreground">{r.description}</p>}
                {r.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {r.tags.map((t) => (
                      <span key={t} className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 2xl:grid-cols-4">
                {[
                  ['Davomiylik', `${tc(Math.round(r.sourceDuration))} → ${tc(Math.round(r.duration))}`],
                  ["Bo‘laklar", String(r.segments.length)],
                  ['Format', `${r.width}×${r.height}`],
                  ['Rang · o‘tish', `${r.grade ?? '—'} · ${r.transition ?? 'cut'}`],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-md border p-2">
                    <p className="text-xs text-muted-foreground">{k}</p>
                    <p className="truncate tabular-nums text-xs">{v}</p>
                  </div>
                ))}
              </div>
              <SegmentBar segments={r.segments} total={r.sourceDuration} />
              {r.notes && (
                <p className="flex gap-2 rounded-md bg-primary/5 p-3 text-sm">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" /> {r.notes}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button onClick={onEditor} className="bg-amber-400 text-black hover:bg-amber-300">
                  <SlidersHorizontal /> Muharrirda ochish
                </Button>
                <Button onClick={onStudio}>
                  <Clapperboard /> YouTube’ga joylash
                </Button>
                {job.id !== 'demo' &&
                  (
                    [
                      ['output.mp4', 'MP4', Film],
                      ['timeline.fcpxml', 'DaVinci (FCPXML)', Download],
                      ['timeline.edl', 'EDL', Download],
                      ['captions.srt', 'SRT', Download],
                    ] as const
                  )
                    .filter(([f]) => r.files.includes(f))
                    .map(([f, l, I]) => (
                      <Button key={f} asChild variant="outline">
                        <a href={fileUrl(job.id, f, true)}>
                          <I /> {l}
                        </a>
                      </Button>
                    ))}
                <Button variant="ghost" onClick={() => navigator.clipboard.writeText(`${r.title}\n\n${r.description}\n\n${r.tags.map((t) => '#' + t).join(' ')}`).then(() => toast('Nusxalandi'))}>
                  <Copy /> Matn
                </Button>
              </div>
              {r.files.includes('timeline.fcpxml') && (
                <p className="text-xs text-muted-foreground">
                  DaVinci Resolve’da davom ettirish: File → Import → Timeline → <span className="font-mono">timeline.fcpxml</span> (bepul versiyada ham ishlaydi; manba video shu kompyuterda bo‘lishi kerak).
                </p>
              )}
            </div>
          </div>
        )}

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Bot className="size-3.5" /> Claude jurnali {file && <span className="truncate font-normal">· {file.name}</span>}
          </p>
          <div ref={logBox} role="log" aria-label="Claude jurnali" tabIndex={0} className="max-h-72 overflow-y-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11.5px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50" aria-live="polite">
            {job.log.length === 0 && <p className="text-muted-foreground">Navbatda…</p>}
            {job.log.map((l, i) => (
              <p key={i} className={cn('break-words whitespace-pre-wrap', kindStyle[l.kind])}>
                <span className="mr-2 opacity-60">{kindMark[l.kind]}</span>
                {l.text}
              </p>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// Manba videoning qaysi qismlari olinganini ko'rsatadi
function SegmentBar({ segments, total }: { segments: Result['segments']; total: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const colors = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3']
  const list = useMemo(() => segments.slice(0, 200), [segments])
  return (
    <div className="space-y-1.5">
      <div className="relative h-7 overflow-hidden rounded-md border bg-muted hatch">
        {list.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${tc(Math.round(s.start))}–${tc(Math.round(s.end))}: ${s.reason}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            className={cn('absolute inset-y-0 border-x border-background', colors[i % 3], hover === i && 'brightness-110 ring-2 ring-foreground')}
            style={{ left: `${(s.start / total) * 100}%`, width: `${Math.max(0.4, ((s.end - s.start) / total) * 100)}%` }}
          />
        ))}
      </div>
      <p className="min-h-4 tabular-nums text-xs text-muted-foreground">
        {hover !== null && list[hover]
          ? `${hover + 1}. ${tc(Math.round(list[hover].start))}–${tc(Math.round(list[hover].end))} · ${list[hover].reason}${list[hover].zoom && list[hover].zoom! > 1 ? ` · zoom ${list[hover].zoom}x` : ''}${list[hover].speed && list[hover].speed !== 1 ? ` · ${list[hover].speed}x` : ''}`
          : `Manbadan olingan ${list.length} ta bo‘lak — ustiga olib boring`}
      </p>
    </div>
  )
}
