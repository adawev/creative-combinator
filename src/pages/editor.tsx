// Muharrir — DaVinci Resolve uslubidagi to'liq ekranli NLE: Media · Edit · Color · Audio · Deliver.
// Claude yordamchisi istalgan sahifada timeline'ni topshiriq bo'yicha qayta tuzadi; hammasi undo/redo bilan.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useDropzone } from 'react-dropzone'
import { toast } from 'sonner'
import {
  ArrowLeft,
  AudioLines,
  Check,
  ChevronFirst,
  ChevronLast,
  CircleAlert,
  Film,
  FolderOpen,
  Keyboard,
  Loader2,
  Palette,
  Pause,
  Play,
  Redo2,
  Rocket,
  SkipBack,
  SkipForward,
  Undo2,
  Upload,
  Wand2,
  Grid2x2,
} from 'lucide-react'
import {
  asset,
  commit,
  demoRevise,
  editPoints,
  getDemoSession,
  getJson,
  initHistory,
  insertClip,
  layout,
  loadProject,
  localPeaks,
  localStrip,
  redo,
  removeClips,
  renderProject,
  reviseProject,
  savePlan,
  setDemoSession,
  splitAt,
  toPlan,
  toWire,
  undo,
  wordsFrom,
  type EditorInfo,
  type History,
  type Peaks,
  type Plan,
  type StripMeta,
  type Word,
} from '@/lib/editor'
import { backend, demoPlan, demoProbe, fileUrl, getJob, type Aspect, type Brief, type Job, type LogLine, type Probe } from '@/lib/montage'
import { UploadWizard } from '@/components/studio/upload-wizard'
import { Clock, useClockPlaying } from '@/components/editor/clock'
import { Viewer } from '@/components/editor/viewer'
import { Timeline, type Tool } from '@/components/editor/timeline'
import { AudioPanel, ClaudePanel, ClipStrip, ColorPanel, DeliverPanel, Inspector, MediaPanel, type Msg } from '@/components/editor/panels'
import { cn } from '@/lib/utils'
import { useClaude, useConnector } from '@/components/claude-connect'

type Page = 'media' | 'edit' | 'color' | 'audio' | 'deliver'
const PAGES: [Page, string, typeof Film][] = [
  ['media', 'Media', FolderOpen],
  ['edit', 'Edit', Film],
  ['color', 'Color', Palette],
  ['audio', 'Audio', AudioLines],
  ['deliver', 'Deliver', Rocket],
]

type Project = {
  id: string
  demo: boolean
  src: string // ko'ruvchi uchun video (proxy / manba / mahalliy)
  filename: string
  probe: Probe
  brief: Brief
  file?: File
}

const DEFAULT_BRIEF: Brief = { preset: 'custom', aspect: '16:9', target: 0, subtitles: false, language: 'uz', instructions: '', engine: 'claude', quality: 'fast', grade: '', transition: '' }

export function Editor() {
  const { id = 'demo' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const clock = useMemo(() => new Clock(), [])
  const [proj, setProj] = useState<Project | null>(null)
  const [hist, setHist] = useState<History | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<EditorInfo | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [strip, setStrip] = useState<{ src: string; meta: StripMeta } | null>(null)
  const [peaks, setPeaks] = useState<Peaks | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [page, setPage] = useState<Page>('edit')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [tool, setTool] = useState<Tool>('select')
  const [snap, setSnap] = useState(true)
  const [bypass, setBypass] = useState(false)
  const [guides, setGuides] = useState(false)
  const [aspect, setAspect] = useState<Aspect>('16:9')
  const [quality, setQuality] = useState<'fast' | 'high'>('fast')
  const [ai, setAi] = useState(() => window.innerWidth >= 1440) // kichikroq ekranda ko'rish oynasiga joy
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [aiLog, setAiLog] = useState<LogLine[]>([])
  const [aiBusy, setAiBusy] = useState(false)
  const claude = useClaude()
  const connector = useConnector()
  const known = useRef(0) // serverdagi reja versiyasi (tashqi o'zgarishlarni aniqlash uchun)
  const [save, setSave] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [help, setHelp] = useState(false)
  const [publish, setPublish] = useState<File | null>(null)
  const plan = hist?.present ?? null
  const savedRef = useRef<Plan | null>(null)

  // ---------- Yuklash ----------
  const openDemo = useCallback(async (file: File, p?: Plan, probe?: Probe, brief?: Brief) => {
    const url = URL.createObjectURL(file)
    const pr = probe ?? (await demoProbe(file))
    const br = brief ?? { ...DEFAULT_BRIEF, aspect: pr.height > pr.width ? '9:16' : '16:9' }
    const pl = p ?? toPlan(demoPlan(pr.duration, br, file.name.replace(/\.[^.]+$/, '')) as unknown as Plan, pr.duration)
    setDemoSession({ url, filename: file.name, probe: pr, brief: br, plan: pl, file })
    setProj({ id: 'demo', demo: true, src: url, filename: file.name, probe: pr, brief: br, file })
    setAspect(br.aspect)
    setHist(initHistory(pl))
    savedRef.current = pl
    localPeaks(file).then(setPeaks)
    localStrip(url, pr.duration, Math.min(120, Math.max(30, Math.round(pr.duration / 2)))).then(setStrip)
  }, [])

  useEffect(() => {
    if (id === 'demo' || !backend) {
      const s = getDemoSession()
      if (s) openDemo(s.file, s.plan, s.probe, s.brief)
      return
    }
    let alive = true
    loadProject(id)
      .then((r) => {
        if (!alive) return
        setProj({ id, demo: false, src: asset(id, r.editor.assets.proxy ? 'proxy.mp4' : 'source'), filename: r.filename, probe: r.probe, brief: r.brief })
        setAspect(r.brief.aspect)
        setQuality(r.brief.quality)
        setHist(initHistory(r.plan))
        savedRef.current = r.plan
        setInfo(r.editor)
        known.current = r.editor.planVersion
      })
      .catch((e) => setErr((e as Error).message))
    getJob(id).then(setJob).catch(() => {})
    return () => {
      alive = false
    }
  }, [id, openDemo])

  // Yordamchi media (proxy, kadrlar lentasi, to'lqin, nutq matni) — tayyor bo'lguncha kuzatamiz
  useEffect(() => {
    if (!proj || proj.demo) return
    const a = info?.assets
    if (a?.strip && !strip) setStrip({ src: asset(proj.id, 'strip.jpg'), meta: a.strip })
    if (a?.peaks && !peaks) getJson<Peaks>(asset(proj.id, 'peaks.json')).then((p) => p && setPeaks(p))
    if (a?.proxy && !proj.src.includes('proxy.mp4')) {
      clock.setPlaying(false)
      setProj({ ...proj, src: asset(proj.id, 'proxy.mp4') })
    }
    if (info?.transcript && !words.length) getJson<Parameters<typeof wordsFrom>[0]>(asset(proj.id, 'transcript.json')).then((t) => setWords(wordsFrom(t)))
    if (a && (!a.proxy || !a.strip || !a.peaks) && a.building) {
      const t = setTimeout(() => getJob(proj.id).then((j) => j.editor && setInfo(j.editor)).catch(() => {}), 2500)
      return () => clearTimeout(t)
    }
  }, [info, proj, strip, peaks, words.length, clock])

  // ---------- O'zgartirish (undo bilan) ----------
  const set = useCallback((p: Plan, tag: string | null = null) => setHist((h) => (h ? commit(h, p, tag) : h)), [])
  const doUndo = () => setHist((h) => (h ? undo(h) : h))
  const doRedo = () => setHist((h) => (h ? redo(h) : h))

  // Avtosaqlash (backend) — 1 s jimlikdan keyin
  useEffect(() => {
    if (!plan || !proj) return
    if (plan === savedRef.current) return
    if (proj.demo) {
      const s = getDemoSession()
      if (s) setDemoSession({ ...s, plan })
      return
    }
    setSave('dirty')
    const t = setTimeout(() => flush(), 1000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan])

  useEffect(() => {
    if (save !== 'dirty' && save !== 'saving') return
    const on = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', on)
    return () => window.removeEventListener('beforeunload', on)
  }, [save])

  const flush = async () => {
    if (!plan || !proj || proj.demo || plan === savedRef.current) return
    const p = plan
    setSave('saving')
    try {
      const r = await savePlan(proj.id, p)
      known.current = r.editor.planVersion
      savedRef.current = p
      setSave('saved')
    } catch (e) {
      setSave('error')
      toast.error(`Saqlanmadi: ${(e as Error).message}`)
    }
  }

  // Orqaga: avval saqlaydi, keyin kelgan sahifaga (yoki AI montajga) qaytadi
  const goBack = async () => {
    clock.setPlaying(false)
    if (save === 'dirty' || save === 'saving') await flush()
    if (location.key !== 'default' && window.history.length > 1) navigate(-1)
    else navigate('/montaj')
  }

  // ---------- Timeline amallari ----------
  const sel = [...selected].filter((x) => plan?.segments.some((c) => c.id === x))
  const splitHere = () => plan && set(splitAt(plan, clock.t))
  const deleteSel = () => {
    if (!plan) return
    if (selected.has('hook')) set({ ...plan, hook: { ...plan.hook, text: '' } })
    else if (sel.length) {
      if (sel.length >= plan.segments.length) return toast('Kamida bitta bo‘lak qolishi kerak')
      set(removeClips(plan, new Set(sel)))
    }
    setSelected(new Set())
  }
  const jump = (dir: 1 | -1) => {
    if (!plan) return
    const pts = editPoints(layout(plan.segments).items)
    const t = clock.t
    const n = dir > 0 ? pts.find((p) => p > t + 0.01) : [...pts].reverse().find((p) => p < t - 0.01)
    clock.setPlaying(false)
    clock.seek(n ?? (dir > 0 ? pts[pts.length - 1] : 0))
  }

  // ---------- Klaviatura ----------
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,[contenteditable=true]')) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) doRedo()
        else doUndo()
      } else if (mod && k === 'y') {
        e.preventDefault()
        doRedo()
      } else if (mod && k === 'b') {
        e.preventDefault()
        splitHere()
      } else if (mod && k === 's') {
        e.preventDefault()
        flush()
      } else if (k === ' ' && !el.closest('button,[role=slider]')) {
        e.preventDefault()
        clock.toggle()
      } else if (k === 'k') clock.setPlaying(false)
      else if (k === 'l') clock.setPlaying(true, clock.playing && clock.rate > 0 ? Math.min(4, clock.rate * 2) : 1)
      else if (k === 'j') clock.setPlaying(true, clock.playing && clock.rate < 0 ? Math.max(-4, clock.rate * 2) : -1)
      else if (k === 'arrowleft' || k === 'arrowright') {
        if (el.closest('[role=slider]')) return
        e.preventDefault()
        clock.setPlaying(false)
        clock.seek(clock.t + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))
      } else if (k === 'arrowup') {
        e.preventDefault()
        jump(-1)
      } else if (k === 'arrowdown') {
        e.preventDefault()
        jump(1)
      } else if (k === 'home') clock.seek(0)
      else if (k === 'end' && plan) clock.seek(layout(plan.segments).total)
      else if (k === 'delete' || k === 'backspace') {
        e.preventDefault()
        deleteSel()
      } else if (!mod && k === 'b') setTool('blade')
      else if (!mod && k === 'a') setTool('select')
      else if (!mod && k === 'n') setSnap((s) => !s)
      else if (k === 'escape') setSelected(new Set())
      else if (k === '?') setHelp((h) => !h)
      else if (!mod && /^[1-5]$/.test(k) && e.shiftKey === false && e.altKey) setPage(PAGES[+k - 1][0])
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  // ---------- Claude ----------
  const sendAi = async (text: string) => {
    if (!plan || !proj) return
    setMsgs((m) => [...m, { role: 'user', text, at: Date.now() }])
    if (proj.demo) {
      const r = demoRevise(plan, text)
      if (r.plan !== plan) set(r.plan)
      setMsgs((m) => [...m, { role: 'claude', text: r.message, at: Date.now() }])
      return
    }
    setAiBusy(true)
    setAiLog([])
    try {
      await flush()
      const before = await getJob(proj.id)
      let next = before.logNext
      await reviseProject(proj.id, text)
      for (let i = 0; i < 900; i++) {
        await new Promise((r) => setTimeout(r, 1200))
        const j = await getJob(proj.id, next)
        next = j.logNext
        if (j.log.length) setAiLog((l) => [...l, ...j.log.filter((x) => x.kind !== 'stage')])
        const rv = j.editor?.revise
        if (rv && rv.state !== 'running' && !j.editor?.busy) {
          if (rv.state === 'done') {
            const r = await loadProject(proj.id)
            known.current = r.editor.planVersion
            savedRef.current = r.plan
            set(r.plan)
            setMsgs((m) => [...m, { role: 'claude', text: rv.message || 'Timeline yangilandi.', at: Date.now() }])
          } else setMsgs((m) => [...m, { role: 'claude', text: rv.message, at: Date.now(), error: true }])
          setJob(j)
          break
        }
      }
    } catch (e) {
      setMsgs((m) => [...m, { role: 'claude', text: (e as Error).message, at: Date.now(), error: true }])
    } finally {
      setAiBusy(false)
    }
  }

  // ---------- Tashqi o'zgarishlar: foydalanuvchining Claude'i (konnektor) timeline'ni yangilasa ----------
  useEffect(() => {
    if (!proj || proj.demo) return
    const t = setInterval(async () => {
      if (aiBusy || save !== 'saved') return
      const j = await getJob(proj.id, 1e9).catch(() => null)
      const v = j?.editor?.planVersion
      if (!j || !v || v === known.current) return
      known.current = v
      const r = await loadProject(proj.id).catch(() => null)
      if (!r) return
      known.current = r.editor.planVersion
      const cur = hist?.present
      if (cur && JSON.stringify(toWire(cur)) === JSON.stringify(toWire(r.plan))) return
      savedRef.current = r.plan
      set(r.plan)
      toast('Claude timeline’ni yangiladi', { description: 'Ctrl+Z — qaytarish' })
    }, 4000)
    return () => clearInterval(t)
  }, [proj, aiBusy, save, hist?.present, set])

  // ---------- Render (Deliver) ----------
  const startRender = async () => {
    if (!plan || !proj || proj.demo) return
    try {
      await renderProject(proj.id, plan, aspect, quality)
      savedRef.current = plan
      setSave('saved')
      setJob(await getJob(proj.id))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  useEffect(() => {
    if (!job || !proj || proj.demo) return
    if (job.status !== 'running' && job.status !== 'queued' && !job.editor?.busy) return
    if (aiBusy) return
    const t = setTimeout(async () => {
      const j = await getJob(proj.id, job.logNext).catch(() => null)
      if (!j) return
      setJob({ ...j, log: [] })
      if (j.status === 'done' && !j.editor?.busy && !j.error) toast.success('Render tayyor')
    }, 1500)
    return () => clearTimeout(t)
  }, [job, proj, aiBusy])

  const toPublish = async () => {
    if (!proj) return
    try {
      if (proj.demo) return proj.file && setPublish(proj.file)
      toast('Video tayyorlanmoqda…')
      const b = await (await fetch(fileUrl(proj.id, 'output.mp4'), { credentials: 'include' })).blob()
      setPublish(new File([b], `${(plan?.title || 'montaj').slice(0, 60)}.mp4`, { type: 'video/mp4' }))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  // ---------- Ko'rinish ----------
  const miniBar = (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-white/8 bg-[#1c1c21] px-2">
      <button onClick={goBack} className="flex h-8 items-center gap-1.5 rounded-md border border-white/10 px-2.5 text-[12px] text-white/80 hover:bg-white/10" data-testid="editor-back">
        <ArrowLeft className="size-4" /> Orqaga
      </button>
      <span className="text-[12.5px] text-white/70">Muharrir</span>
    </header>
  )
  if (err)
    return (
      <Shell>
        {miniBar}
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div className="space-y-3">
            <CircleAlert className="mx-auto size-8 text-red-400" />
            <p className="text-white/80">{err}</p>
            <Link to="/montaj" className="text-sm text-amber-300 underline">
              AI montajga qaytish
            </Link>
          </div>
        </div>
      </Shell>
    )
  if (!proj || !plan)
    return (
      <Shell>
        {miniBar}
        {id === 'demo' || !backend ? <DemoPick onFile={(f) => openDemo(f)} /> : <Busy text="Loyiha ochilmoqda…" />}
      </Shell>
    )

  const { total } = layout(plan.segments)
  const timeline = (tall = false) => (
    <Timeline
      plan={plan}
      duration={proj.probe.duration}
      clock={clock}
      strip={strip}
      peaks={peaks}
      words={words}
      selected={selected}
      onSelect={setSelected}
      onChange={set}
      tool={tool}
      setTool={setTool}
      snap={snap}
      setSnap={setSnap}
      tall={tall}
    />
  )
  const viewer = (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#101013]">
      <Viewer src={proj.src} plan={plan} probe={proj.probe} aspect={aspect} clock={clock} words={words} bypass={bypass} guides={guides} focusOf={page === 'edit' && sel.length === 1 ? sel[0] : null} className="flex-1 p-3" />
      <Transport clock={clock} total={total} onJump={jump} guides={guides} setGuides={setGuides} aspect={aspect} />
    </div>
  )

  return (
    <Shell>
      {/* Yuqori panel */}
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-white/8 bg-[#1c1c21] px-2">
        <button onClick={goBack} title="Orqaga (saqlab chiqadi)" className="flex h-8 items-center gap-1.5 rounded-md border border-white/10 px-2.5 text-[12px] text-white/80 hover:bg-white/10 hover:text-white" data-testid="editor-back">
          <ArrowLeft className="size-4" /> Orqaga
        </button>
        <span className="grid size-6 place-items-center rounded bg-gradient-to-br from-amber-400 via-rose-500 to-primary text-[10px] font-black text-white">CC</span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[12.5px] font-medium text-white">{plan.title || proj.filename}</p>
          <p className="truncate font-mono text-[10px] text-white/60">
            {proj.demo ? 'demo · mahalliy fayl' : `loyiha ${proj.id.slice(0, 8)}`} · {aspect} · {layout(plan.segments).items.length} bo‘lak
          </p>
        </div>
        <div className="ml-3 flex items-center gap-0.5">
          <HeadBtn label="Bekor qilish (Ctrl+Z)" onClick={doUndo} disabled={!hist?.past.length}>
            <Undo2 className="size-4" />
          </HeadBtn>
          <HeadBtn label="Qaytarish (Ctrl+Shift+Z)" onClick={doRedo} disabled={!hist?.future.length}>
            <Redo2 className="size-4" />
          </HeadBtn>
        </div>
        <SaveState s={proj.demo ? 'demo' : save} />
        {info?.assets.building && (
          <span className="flex items-center gap-1 text-[11px] text-white/60">
            <Loader2 className="size-3 animate-spin" /> proxy tayyorlanmoqda
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <HeadBtn label="Tugmalar (?)" onClick={() => setHelp(true)}>
            <Keyboard className="size-4" />
          </HeadBtn>
          <button onClick={() => setAi(!ai)} aria-pressed={ai} className={cn('flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12px]', ai ? 'bg-primary text-primary-foreground' : 'text-white/70 hover:bg-white/10')}>
            <Wand2 className="size-3.5" /> Claude
            {aiBusy && <Loader2 className="size-3 animate-spin" />}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1">
          {page === 'media' && (
            <Split bottom={timeline()}>
              <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(320px,40%)_minmax(0,1fr)]">
                <div className="min-h-0 border-r border-white/8">
                  <MediaPanel src={proj.src} probe={proj.probe} filename={proj.filename} plan={plan} words={words} onInsert={(a, b, r, end) => set(insertClip(plan, end ? Infinity : clock.t, a, b, r))} />
                </div>
                {viewer}
              </div>
            </Split>
          )}
          {page === 'edit' && (
            <Split bottom={timeline()}>
              <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_320px]">
                {viewer}
                <aside className="min-h-0 overflow-y-auto border-l border-white/8 bg-[#1c1c21]" aria-label="Inspector">
                  <p className="border-b border-white/8 px-3 py-2 text-[11px] font-semibold text-white/70">Inspector</p>
                  <Inspector plan={plan} set={set} selected={selected.has('hook') ? [] : sel} probe={proj.probe} aspect={aspect} strip={strip} onSplit={splitHere} onDelete={deleteSel} />
                </aside>
              </div>
            </Split>
          )}
          {page === 'color' && (
            <Split bottom={<ClipStrip plan={plan} strip={strip} clock={clock} selected={sel} onPick={(c, t0) => {
              clock.setPlaying(false)
              clock.seek(t0 + 0.01)
              setSelected(new Set([c.id]))
            }} />} small>
              <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_340px]">
                {viewer}
                <aside className="min-h-0 overflow-y-auto border-l border-white/8 bg-[#1c1c21]" aria-label="Rang">
                  <ColorPanel plan={plan} set={set} strip={strip} clock={clock} bypass={bypass} setBypass={setBypass} />
                </aside>
              </div>
            </Split>
          )}
          {page === 'audio' && (
            <Split bottom={timeline(true)} tall>
              <div className="grid h-full min-h-0 grid-cols-[360px_minmax(0,1fr)]">
                <aside className="min-h-0 overflow-y-auto border-r border-white/8 bg-[#1c1c21]" aria-label="Mikser">
                  <AudioPanel plan={plan} set={set} peaks={peaks} clock={clock} />
                </aside>
                {viewer}
              </div>
            </Split>
          )}
          {page === 'deliver' && (
            <DeliverPanel
              plan={plan}
              probe={proj.probe}
              aspect={aspect}
              setAspect={setAspect}
              quality={quality}
              setQuality={setQuality}
              job={job}
              demo={proj.demo}
              onRender={startRender}
              outputUrl={job?.result && !proj.demo ? asset(proj.id, 'output.mp4', job.result.version) : null}
              fileHref={(f) => fileUrl(proj.id, f, true)}
              onPublish={toPublish}
            />
          )}
        </div>
        {ai && (
          <aside className="w-[340px] shrink-0 border-l border-white/8">
            <ClaudePanel msgs={msgs} log={aiLog} busy={aiBusy} onSend={sendAi} demo={proj.demo} connected={claude ? claude.account.connected || claude.account.shared : null} viaConnector={!!connector?.active} filename={proj.filename} />
          </aside>
        )}
      </div>

      {/* Sahifalar (pastda, Resolve kabi) */}
      <nav className="flex h-11 shrink-0 items-center justify-center gap-1 border-t border-white/8 bg-[#1c1c21]" aria-label="Sahifalar">
        {PAGES.map(([p, l, I], i) => (
          <button key={p} onClick={() => setPage(p)} aria-current={page === p ? 'page' : undefined} title={`${l} (Alt+${i + 1})`} className={cn('flex h-9 w-20 flex-col items-center justify-center gap-0.5 rounded-md text-[10.5px] text-white/50 hover:text-white', page === p && 'bg-white/8 text-amber-300')}>
            <I className="size-4" />
            {l}
          </button>
        ))}
      </nav>

      {help && <Help onClose={() => setHelp(false)} />}
      {publish && plan && (
        <UploadWizard
          open
          onOpenChange={(o) => !o && setPublish(null)}
          initialFile={publish}
          initialMeta={{ title: plan.title, description: [plan.description, plan.chapters.length > 1 ? plan.chapters.map((c) => `${Math.floor(c.t / 60)}:${String(Math.floor(c.t % 60)).padStart(2, '0')} ${c.title}`).join('\n') : ''].filter(Boolean).join('\n\n'), tags: plan.tags }}
        />
      )}
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  const [small, setSmall] = useState(() => window.innerWidth < 900)
  useEffect(() => {
    document.title = 'Muharrir · Creative Combinator'
  }, [])
  return (
    <main aria-label="Muharrir" className="dark fixed inset-0 z-40 flex flex-col bg-[#101013] text-white [color-scheme:dark]">
      <h1 className="sr-only">Muharrir</h1>
      {children}
      {small && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-[#101013] p-6 text-center" role="dialog" aria-label="Kichik ekran">
          <div className="max-w-xs space-y-3">
            <Film className="mx-auto size-8 text-amber-300" />
            <p className="font-medium">Muharrir katta ekran uchun</p>
            <p className="text-sm text-white/60">Timeline bilan qulay ishlash uchun kompyuter yoki planshetni yotiq holatda oching. Claude orqali tahrirlash telefonda ham ishlaydi.</p>
            <div className="flex justify-center gap-2">
              <Link to="/montaj" className="rounded-md border border-white/15 px-3 py-1.5 text-sm hover:bg-white/10">
                Orqaga
              </Link>
              <button onClick={() => setSmall(false)} className="rounded-md bg-amber-400 px-3 py-1.5 text-sm font-medium text-black">
                Baribir ochish
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function Split({ children, bottom, small, tall }: { children: ReactNode; bottom: ReactNode; small?: boolean; tall?: boolean }) {
  return (
    <div className={cn('grid h-full min-h-0 grid-cols-[minmax(0,1fr)]', small ? 'grid-rows-[minmax(0,1fr)_104px]' : tall ? 'grid-rows-[minmax(0,1fr)_minmax(260px,46%)]' : 'grid-rows-[minmax(0,1fr)_minmax(230px,40%)]')}>
      <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
      <div className="min-h-0 min-w-0 overflow-hidden border-t border-white/10">{bottom}</div>
    </div>
  )
}

function Transport({ clock, total, onJump, guides, setGuides, aspect }: { clock: Clock; total: number; onJump: (d: 1 | -1) => void; guides: boolean; setGuides: (b: boolean) => void; aspect: Aspect }) {
  const playing = useClockPlaying(clock)
  return (
    <div className="relative flex h-10 shrink-0 items-center justify-center gap-1 border-t border-white/8 bg-[#16161a]">
      <span className="absolute left-3 hidden font-mono text-[10.5px] text-white/60 md:block">{aspect}</span>
      <HeadBtn label="Boshiga (Home)" onClick={() => clock.seek(0)}>
        <ChevronFirst className="size-4" />
      </HeadBtn>
      <HeadBtn label="Oldingi kesim (↑)" onClick={() => onJump(-1)}>
        <SkipBack className="size-4" />
      </HeadBtn>
      <button aria-label={playing ? 'Pauza (Space)' : 'Ijro (Space)'} onClick={() => clock.toggle()} className="grid size-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" data-testid="play">
        {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
      </button>
      <HeadBtn label="Keyingi kesim (↓)" onClick={() => onJump(1)}>
        <SkipForward className="size-4" />
      </HeadBtn>
      <HeadBtn label="Oxiriga (End)" onClick={() => clock.seek(total)}>
        <ChevronLast className="size-4" />
      </HeadBtn>
      <span className="mx-1 h-4 w-px bg-white/10" />
      <HeadBtn label="Xavfsiz zona" onClick={() => setGuides(!guides)} on={guides}>
        <Grid2x2 className="size-4" />
      </HeadBtn>
    </div>
  )
}

function HeadBtn({ label, onClick, disabled, on, children }: { label: string; onClick: () => void; disabled?: boolean; on?: boolean; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn('grid size-8 place-items-center rounded text-white/65 hover:bg-white/10 hover:text-white disabled:opacity-30', on && 'bg-amber-400/20 text-amber-300')}>
      {children}
    </button>
  )
}

function SaveState({ s }: { s: 'saved' | 'dirty' | 'saving' | 'error' | 'demo' }) {
  const m = {
    saved: [<Check className="size-3" key="i" />, 'Saqlangan', 'text-emerald-400'],
    dirty: [<span key="i" className="size-1.5 rounded-full bg-amber-300" />, 'O‘zgarishlar', 'text-amber-300'],
    saving: [<Loader2 key="i" className="size-3 animate-spin" />, 'Saqlanmoqda', 'text-white/60'],
    error: [<CircleAlert key="i" className="size-3" />, 'Saqlanmadi', 'text-red-400'],
    demo: [<span key="i" className="size-1.5 rounded-full bg-sky-400" />, 'Demo (brauzerda)', 'text-sky-300'],
  }[s] as [ReactNode, string, string]
  return (
    <span className={cn('ml-2 flex items-center gap-1 text-[11px]', m[2])} data-testid="save-state">
      {m[0]} {m[1]}
    </span>
  )
}

function Busy({ text }: { text: string }) {
  return (
    <div className="grid flex-1 place-items-center text-white/60">
      <p className="flex items-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" /> {text}
      </p>
    </div>
  )
}

function DemoPick({ onFile }: { onFile: (f: File) => void }) {
  const d = useDropzone({ accept: { 'video/*': [] }, multiple: false, onDrop: (f) => f[0] && onFile(f[0]) })
  return (
    <div className="grid flex-1 place-items-center p-6">
      <div {...d.getRootProps()} className={cn('flex max-w-lg cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-white/15 px-8 py-14 text-center hover:border-amber-300/50', d.isDragActive && 'border-amber-300 bg-amber-300/5')}>
        <input {...d.getInputProps()} aria-label="Video" />
        <span className="grid size-14 place-items-center rounded-full bg-white/8 text-amber-300">
          <Upload className="size-6" />
        </span>
        <p className="font-medium">Muharrirda ochish uchun video tanlang</p>
        <p className="text-sm text-white/50">Demo rejim: fayl brauzeringizdan chiqmaydi. To‘liq ishlash (Claude, render) uchun backend kerak.</p>
        <Link to="/montaj" onClick={(e) => e.stopPropagation()} className="text-xs text-amber-300 underline">
          AI montaj sahifasiga qaytish
        </Link>
      </div>
    </div>
  )
}

const KEYS: [string, string][] = [
  ['Space', 'Ijro / pauza'],
  ['J · K · L', 'Orqaga · to‘xtash · oldinga (qayta bosilsa tezroq)'],
  ['← / →', '1 kadr (Shift — 1 soniya)'],
  ['↑ / ↓', 'Oldingi / keyingi kesim'],
  ['Home / End', 'Boshi / oxiri'],
  ['A · B', 'Tanlash · pichoq asbobi'],
  ['Ctrl+B', 'Playhead’da kesish'],
  ['Delete', 'Tanlanganni olib tashlash (ripple)'],
  ['N', 'Yopishish (snapping)'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Bekor qilish / qaytarish'],
  ['Ctrl+S', 'Saqlash'],
  ['Ctrl + g‘ildirak', 'Timeline masshtabi'],
  ['I · O', 'Media: manbada In / Out'],
  ['Alt+1…5', 'Media · Edit · Color · Audio · Deliver'],
]

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-label="Klaviatura tugmalari">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#1c1c21] p-4" onClick={(e) => e.stopPropagation()}>
        <p className="mb-3 text-sm font-semibold">Klaviatura tugmalari</p>
        <dl className="space-y-1.5 text-[12.5px]">
          {KEYS.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="font-mono text-amber-300">{k}</dt>
              <dd className="text-right text-white/70">{v}</dd>
            </div>
          ))}
        </dl>
        <button onClick={onClose} className="mt-4 w-full rounded-md bg-white/10 py-1.5 text-sm hover:bg-white/15">
          Yopish
        </button>
      </div>
    </div>
  )
}
