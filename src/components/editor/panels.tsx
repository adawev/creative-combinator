// Muharrir panellari: Inspector (Edit), Rang (Color), Mikser (Audio), Chiqarish (Deliver), Media, Claude yordamchisi.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Bot, Copy, CopyPlus, Download, FileJson, Film, Loader2, Rocket, Scissors, SendHorizontal, Sparkles, Trash2, Undo2, Volume2, VolumeX, Wand2 } from 'lucide-react'
import {
  ASPECTS,
  COLOR_RANGE,
  LOOKS,
  NEUTRAL,
  clipDur,
  colorMatrix,
  cropRect,
  layout,
  locate,
  newId,
  outAspectOf,
  timecode,
  toWire,
  type Clip,
  type Color,
  type Peaks,
  type Plan,
  type StripMeta,
  type Word,
} from '@/lib/editor'
import type { Aspect, Job, LogLine, Probe } from '@/lib/montage'
import { cn } from '@/lib/utils'
import { useClockTime, type Clock } from './clock'
import { Section, Seg, Slider, Toggle, field } from './controls'
import { ClaudeConnect } from '@/components/claude-connect'

type SetPlan = (p: Plan, tag?: string | null) => void
type Strip = { src: string; meta: StripMeta } | null

// Kadrlar lentasidan manba vaqtidagi kadr (fon sifatida)
function Frame({ strip, t, h, className, style }: { strip: Strip; t: number; h: number; className?: string; style?: React.CSSProperties }) {
  if (!strip) return <div className={cn('bg-white/5', className)} style={{ height: h, ...style }} />
  const k = h / strip.meta.tileH
  const i = Math.min(strip.meta.count - 1, Math.max(0, Math.floor(t / strip.meta.every)))
  return (
    <div
      className={className}
      style={{
        height: h,
        width: strip.meta.tileW * k,
        backgroundImage: `url(${strip.src})`,
        backgroundSize: `${strip.meta.width * k}px ${h}px`,
        backgroundPosition: `-${i * strip.meta.tileW * k}px 0`,
        ...style,
      }}
    />
  )
}

// ---------------- Inspector (Edit sahifasi) ----------------

export function Inspector({
  plan,
  set,
  selected,
  probe,
  aspect,
  strip,
  onSplit,
  onDelete,
}: {
  plan: Plan
  set: SetPlan
  selected: string[]
  probe: Probe
  aspect: Aspect
  strip: Strip
  onSplit: () => void
  onDelete: () => void
}) {
  const clip = selected.length === 1 ? plan.segments.find((c) => c.id === selected[0]) : undefined
  const idx = clip ? plan.segments.indexOf(clip) : -1
  const patch = (p: Partial<Clip>, tag?: string) => clip && set({ ...plan, segments: plan.segments.map((c) => (c.id === clip.id ? { ...c, ...p } : c)) }, tag)

  if (selected.length > 1)
    return (
      <Section title={`${selected.length} ta bo‘lak tanlandi`}>
        <button className="flex w-full items-center justify-center gap-2 rounded-md bg-red-500/15 py-2 text-[12px] text-red-300 hover:bg-red-500/25" onClick={onDelete}>
          <Trash2 className="size-3.5" /> Olib tashlash (ripple)
        </button>
      </Section>
    )

  if (!clip)
    return (
      <>
        <Section title="Timeline">
          <div className="space-y-1">
            <p className="text-[11px] text-white/60">O‘tish</p>
            <Seg label="O‘tish" value={plan.transition} options={[['cut', 'Kesish'], ['crossfade', 'Crossfade'], ['dip', 'Qora']]} onChange={(v) => set({ ...plan, transition: v })} />
          </div>
          {plan.transition !== 'cut' && <Slider tag="trd" label="O‘tish davomiyligi" value={plan.transitionDuration} min={0.1} max={1} def={0.35} format={(v) => `${v.toFixed(2)} s`} onChange={(v, t) => set({ ...plan, transitionDuration: v }, t)} />}
          <p className="text-[10.5px] text-white/60">Ko‘rish oynasida o‘tishlar kesish sifatida ko‘rinadi; render’da qo‘llanadi.</p>
        </Section>
        <Section title="Hook (V2)">
          <input className={field} value={plan.hook.text} maxLength={80} placeholder="Ekrandagi qisqa yozuv, masalan: Buni ko‘ring" onChange={(e) => set({ ...plan, hook: { ...plan.hook, text: e.target.value } }, 'hook-text')} aria-label="Hook matni" />
          <Slider tag="hooks" label="Ko‘rinish vaqti" value={plan.hook.seconds} min={0.5} max={5} step={0.1} def={2.5} format={(v) => `${v.toFixed(1)} s`} onChange={(v, t) => set({ ...plan, hook: { ...plan.hook, seconds: v } }, t)} />
        </Section>
        <Section title="Subtitr (ST)">
          <Toggle label="Subtitrlarni yoqish" on={plan.captions.enabled} onChange={(b) => set({ ...plan, captions: { ...plan.captions, enabled: b } })} hint="So‘zma-so‘z, nutq matnidan" />
          <Seg label="Uslub" value={plan.captions.style} options={[['shorts', 'Shorts (karaoke)'], ['classic', 'Klassik']]} onChange={(v) => set({ ...plan, captions: { ...plan.captions, style: v } })} />
        </Section>
        <Section title="YouTube ma’lumotlari">
          <input className={field} value={plan.title} maxLength={100} placeholder="Sarlavha" onChange={(e) => set({ ...plan, title: e.target.value }, 'title')} aria-label="Sarlavha" />
          <textarea className={cn(field, 'min-h-20 resize-y')} value={plan.description} placeholder="Tavsif" onChange={(e) => set({ ...plan, description: e.target.value }, 'desc')} aria-label="Tavsif" />
          <input className={field} value={plan.tags.join(', ')} placeholder="teglar, vergul bilan" onChange={(e) => set({ ...plan, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) }, 'tags')} aria-label="Teglar" />
        </Section>
        {plan.notes && (
          <Section title="Claude izohi">
            <p className="flex gap-2 text-[12px] leading-relaxed text-white/70">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" /> {plan.notes}
            </p>
          </Section>
        )}
      </>
    )

  const oa = outAspectOf(aspect, probe)
  return (
    <>
      <Section
        title={`Bo‘lak ${idx + 1} / ${plan.segments.length}`}
        right={
          <div className="flex gap-1">
            <IconBtn label="Playhead’da kesish (Ctrl+B)" onClick={onSplit}>
              <Scissors className="size-3.5" />
            </IconBtn>
            <IconBtn label="Nusxa" onClick={() => {
              const segs = [...plan.segments]
              segs.splice(idx + 1, 0, { ...clip, id: newId() })
              set({ ...plan, segments: segs })
            }}>
              <CopyPlus className="size-3.5" />
            </IconBtn>
            <IconBtn label="O‘chirish (Delete)" onClick={onDelete} danger>
              <Trash2 className="size-3.5" />
            </IconBtn>
          </div>
        }
      >
        <input className={field} value={clip.reason} placeholder="Izoh" onChange={(e) => patch({ reason: e.target.value }, `reason:${clip.id}`)} aria-label="Bo‘lak izohi" />
        <div className="grid grid-cols-2 gap-2">
          <TimeField label="Manba In" value={clip.start} onChange={(v) => patch({ start: Math.max(0, Math.min(clip.end - 0.3, v)) })} />
          <TimeField label="Manba Out" value={clip.end} onChange={(v) => patch({ end: Math.min(probe.duration, Math.max(clip.start + 0.3, v)) })} />
        </div>
        <p className="font-mono text-[11px] text-white/50">Davomiylik: {clipDur(clip).toFixed(2)} s {clip.speed !== 1 && `(manbada ${(clip.end - clip.start).toFixed(2)} s)`}</p>
      </Section>
      <Section title="Transform · kadrlash">
        <Slider tag={`zoom:${clip.id}`} label="Zoom" value={clip.zoom} min={1} max={1.6} def={1} format={(v) => `${v.toFixed(2)}×`} onChange={(v, t) => patch({ zoom: v }, t)} />
        <Toggle label="Sekin yaqinlashish (push-in)" on={clip.push} onChange={(b) => patch({ push: b })} />
        <FocusPad clip={clip} probe={probe} oa={oa} strip={strip} onChange={(x, y, t) => patch({ focusX: x, focusY: y }, t)} />
        <div className="grid grid-cols-2 gap-2">
          <Slider tag={`fx:${clip.id}`} label="Fokus X" value={clip.focusX} min={0} max={1} def={0.5} onChange={(v, t) => patch({ focusX: v }, t)} />
          <Slider tag={`fy:${clip.id}`} label="Fokus Y" value={clip.focusY} min={0} max={1} def={0.45} onChange={(v, t) => patch({ focusY: v }, t)} />
        </div>
      </Section>
      <Section title="Tezlik · ovoz">
        <Slider tag={`spd:${clip.id}`} label="Tezlik" value={clip.speed} min={0.5} max={2} step={0.05} def={1} format={(v) => `${v.toFixed(2)}×`} onChange={(v, t) => patch({ speed: v }, t)} />
        <Slider tag={`gain:${clip.id}`} label="Ovoz" value={clip.gain} min={-30} max={12} step={0.5} def={0} format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`} onChange={(v, t) => patch({ gain: v }, t)} />
        <Toggle label="Ovozsiz (mute)" on={clip.mute} onChange={(b) => patch({ mute: b })} />
      </Section>
    </>
  )
}

function IconBtn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className={cn('grid size-6 place-items-center rounded text-white/60 hover:bg-white/10 hover:text-white', danger && 'hover:bg-red-500/20 hover:text-red-300')}>
      {children}
    </button>
  )
}

function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [txt, setTxt] = useState(value.toFixed(2))
  useEffect(() => setTxt(value.toFixed(2)), [value])
  return (
    <label className="space-y-1">
      <span className="text-[11px] text-white/60">{label}</span>
      <input
        className={cn(field, 'font-mono')}
        inputMode="decimal"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => (Number.isFinite(+txt) ? onChange(+(+txt).toFixed(3)) : setTxt(value.toFixed(2)))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <span className="block font-mono text-[10px] text-white/60">{timecode(value)}</span>
    </label>
  )
}

// Fokus nuqtasi: manba kadri ustida qaysi qism chiqishga tushishini ko'rsatadi; bosib/sudrab o'zgartiriladi
function FocusPad({ clip, probe, oa, strip, onChange }: { clip: Clip; probe: Probe; oa: number; strip: Strip; onChange: (x: number, y: number, tag: string) => void }) {
  const W = 268
  const Hh = (W * probe.height) / probe.width
  const r = cropRect(clip, probe.width, probe.height, oa)
  const k = W / probe.width
  const tag = useRef('')
  const at = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect()
    onChange(+Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)).toFixed(3), +Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)).toFixed(3), tag.current)
  }
  return (
    <div
      className="relative mx-auto cursor-crosshair touch-none overflow-hidden rounded border border-white/10 bg-black"
      style={{ width: W, height: Hh }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        tag.current = `focus:${clip.id}:${Date.now()}`
        at(e)
      }}
      onPointerMove={(e) => e.buttons === 1 && at(e)}
      aria-label="Fokus nuqtasi"
      data-testid="focus-pad"
    >
      <Frame strip={strip} t={(clip.start + clip.end) / 2} h={Hh} className="absolute inset-0 opacity-70" style={{ width: W, backgroundSize: strip ? `${strip.meta.width * (Hh / strip.meta.tileH)}px ${Hh}px` : undefined }} />
      <div className="absolute border-2 border-amber-300 shadow-[0_0_0_999px_rgba(0,0,0,.55)]" style={{ left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k }} />
      <div className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" style={{ left: clip.focusX * W, top: clip.focusY * Hh }} />
    </div>
  )
}

// ---------------- Rang (Color sahifasi) ----------------

const TRACK: Partial<Record<keyof Color, string>> = {
  temperature: 'linear-gradient(90deg,#3b82f6,#9ca3af,#f59e0b)',
  tint: 'linear-gradient(90deg,#22c55e,#9ca3af,#d946ef)',
  saturation: 'linear-gradient(90deg,#9ca3af,#ef4444 50%,#eab308 75%,#22c55e)',
  exposure: 'linear-gradient(90deg,#111,#fff)',
  contrast: 'linear-gradient(90deg,#6b7280,#111 50%,#fff)',
}

export function ColorPanel({ plan, set, strip, clock, bypass, setBypass }: { plan: Plan; set: SetPlan; strip: Strip; clock: Clock; bypass: boolean; setBypass: (b: boolean) => void }) {
  const t = useClockTime(clock)
  const { items } = useMemo(() => layout(plan.segments), [plan.segments])
  const src = locate(items, t)?.src ?? 0
  const dirty = (Object.keys(NEUTRAL) as (keyof Color)[]).some((k) => Math.abs(plan.color[k] - NEUTRAL[k]) > 1e-3)
  return (
    <>
      <svg width="0" height="0" className="absolute">
        {LOOKS.map(([k]) => (
          <filter key={k} id={`look-${k}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrix(k, plan.color)} />
          </filter>
        ))}
      </svg>
      <Section title="Look" right={<div className="w-24"><Toggle label="Asl" on={bypass} onChange={setBypass} /></div>}>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Look">
          {LOOKS.map(([k, l]) => (
            <button key={k} role="radio" aria-checked={plan.grade === k} onClick={() => set({ ...plan, grade: k })} className={cn('overflow-hidden rounded-md border text-left', plan.grade === k ? 'border-amber-300 ring-1 ring-amber-300' : 'border-white/10 hover:border-white/30')}>
              <div className="relative h-14 overflow-hidden bg-black">
                <Frame strip={strip} t={src} h={56} className="absolute top-0 left-1/2 -translate-x-1/2" style={{ filter: `url(#look-${k})` }} />
              </div>
              <p className="px-1.5 py-1 text-[11px] text-white/75">{l}</p>
            </button>
          ))}
        </div>
      </Section>
      <Section
        title="Primaries"
        right={
          dirty && (
            <button className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white" onClick={() => set({ ...plan, color: { ...NEUTRAL } })}>
              <Undo2 className="size-3" /> Tiklash
            </button>
          )
        }
      >
        {(Object.keys(COLOR_RANGE) as (keyof Color)[]).map((k) => {
          const [lo, hi, step, label] = COLOR_RANGE[k]
          return <Slider key={k} tag={`col:${k}`} label={label} value={plan.color[k]} min={lo} max={hi} step={step} def={NEUTRAL[k]} track={TRACK[k]} format={(v) => (k === 'contrast' || k === 'saturation' ? v.toFixed(2) : `${v > 0 ? '+' : ''}${v.toFixed(2)}`)} onChange={(v, tg) => set({ ...plan, color: { ...plan.color, [k]: v } }, tg)} />
        })}
        <p className="text-[10.5px] leading-relaxed text-white/60">Rang butun timeline’ga qo‘llanadi (look + primaries). Ikki marta bosish — asl qiymat. Render’da ffmpeg eq/colorbalance bilan aynan shu sozlamalar ishlaydi.</p>
      </Section>
    </>
  )
}

// Color sahifasi pastidagi bo'laklar qatori (Resolve'dagi clip strip kabi)
export function ClipStrip({ plan, strip, clock, selected, onPick }: { plan: Plan; strip: Strip; clock: Clock; selected: string[]; onPick: (c: Clip, t0: number) => void }) {
  const { items } = useMemo(() => layout(plan.segments), [plan.segments])
  const t = useClockTime(clock)
  const cur = locate(items, t)?.item.clip.id
  return (
    <div className="flex h-full gap-2 overflow-x-auto bg-[#16161a] p-2" data-testid="clip-strip" aria-label="Bo‘laklar">
      {items.map((p) => (
        <button key={p.clip.id} onClick={() => onPick(p.clip, p.t0)} className={cn('shrink-0 overflow-hidden rounded-md border text-left', cur === p.clip.id ? 'border-amber-300' : selected.includes(p.clip.id) ? 'border-sky-400' : 'border-white/10')}>
          <div className="relative h-16 w-28 overflow-hidden bg-black">
            <Frame strip={strip} t={(p.clip.start + p.clip.end) / 2} h={64} className="absolute top-0 left-1/2 -translate-x-1/2" style={{ filter: `url(#look-${plan.grade})` }} />
          </div>
          <p className="flex justify-between gap-2 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
            <span>{String(p.index + 1).padStart(2, '0')}</span>
            <span>{timecode(p.t0).slice(3)}</span>
          </p>
        </button>
      ))}
    </div>
  )
}

// ---------------- Ovoz (Audio / mikser) ----------------

export function AudioPanel({ plan, set, peaks, clock }: { plan: Plan; set: SetPlan; peaks: Peaks | null; clock: Clock }) {
  return (
    <>
      <Section title="Master (A1)">
        <div className="flex gap-4">
          <Meter plan={plan} peaks={peaks} clock={clock} />
          <div className="min-w-0 flex-1 space-y-3">
            <Slider tag="master" label="Master gain" value={plan.audio.gain} min={-12} max={12} step={0.5} def={0} format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`} onChange={(v, t) => set({ ...plan, audio: { ...plan.audio, gain: v } }, t)} />
            <Toggle label="Balandlikni tekislash" hint="YouTube standarti: −14 LUFS, true-peak −1.5 dB" on={plan.audio.normalize} onChange={(b) => set({ ...plan, audio: { ...plan.audio, normalize: b } })} />
            <Toggle label="Shovqinni tozalash" hint="Fon shovqini (afftdn)" on={plan.audio.denoise} onChange={(b) => set({ ...plan, audio: { ...plan.audio, denoise: b } })} />
          </div>
        </div>
      </Section>
      <Section title="Bo‘laklar ovozi">
        <div className="space-y-2">
          {plan.segments.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className="w-5 font-mono text-[10px] text-white/60">{i + 1}</span>
              <button aria-label={c.mute ? 'Ovozni yoqish' : 'Ovozsiz'} onClick={() => set({ ...plan, segments: plan.segments.map((x) => (x.id === c.id ? { ...x, mute: !x.mute } : x)) })} className={cn('grid size-6 place-items-center rounded', c.mute ? 'bg-red-500/20 text-red-300' : 'text-white/50 hover:bg-white/10')}>
                {c.mute ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <Slider tag={`gain:${c.id}`} label={c.reason || `Bo‘lak ${i + 1}`} value={c.gain} min={-30} max={12} step={0.5} def={0} format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`} onChange={(v, t) => set({ ...plan, segments: plan.segments.map((x) => (x.id === c.id ? { ...x, gain: v } : x)) }, t)} />
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  )
}

// Cho'qqi o'lchagichi: manbaning to'lqin ma'lumotidan + gain (jonli tahlilsiz, CORS talab qilmaydi)
function Meter({ plan, peaks, clock }: { plan: Plan; peaks: Peaks | null; clock: Clock }) {
  const t = useClockTime(clock)
  const playing = useSyncExternalStore(clock.subscribe, () => clock.playing)
  const { items } = useMemo(() => layout(plan.segments), [plan.segments])
  const hit = locate(items, t)
  let db = -60
  if (hit && peaks?.data.length && playing && !hit.item.clip.mute) {
    const v = (peaks.data[Math.floor(hit.src * peaks.rate)] ?? 0) / 255
    const lin = v * v * Math.pow(10, (hit.item.clip.gain + plan.audio.gain) / 20)
    db = Math.max(-60, 20 * Math.log10(Math.max(1e-4, lin)))
  }
  const h = ((db + 60) / 60) * 100
  return (
    <div className="flex gap-1.5" aria-label="Ovoz darajasi">
      <div className="flex flex-col justify-between py-0.5 font-mono text-[9px] text-white/60">
        {[0, -6, -12, -24, -48].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      {[0, 1].map((ch) => (
        <div key={ch} className="relative h-36 w-2.5 overflow-hidden rounded-sm bg-black/60">
          <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(to_top,#22c55e_0%,#22c55e_70%,#eab308_85%,#ef4444_97%)] transition-[height] duration-75" style={{ height: `${Math.max(0, h - ch * 2)}%`, clipPath: 'inset(0)' }} />
        </div>
      ))}
    </div>
  )
}

// ---------------- Chiqarish (Deliver) ----------------

export function DeliverPanel({
  plan,
  probe,
  aspect,
  setAspect,
  quality,
  setQuality,
  job,
  demo,
  onRender,
  outputUrl,
  fileHref,
  onPublish,
}: {
  plan: Plan
  probe: Probe
  aspect: Aspect
  setAspect: (a: Aspect) => void
  quality: 'fast' | 'high'
  setQuality: (q: 'fast' | 'high') => void
  job: Job | null
  demo: boolean
  onRender: () => void
  outputUrl: string | null
  fileHref: (name: string) => string
  onPublish: () => void
}) {
  const { total } = layout(plan.segments)
  const busy = !!job && (job.status === 'running' || job.status === 'queued' || !!job.editor?.busy)
  const r = job?.result
  return (
    <div className="grid h-full min-h-0 gap-0 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="min-h-0 overflow-y-auto border-r border-white/8 bg-[#1c1c21]">
        <Section title="Render sozlamalari">
          <p className="text-[11px] text-white/60">Format</p>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Format">
            {ASPECTS.map(([a, l]) => (
              <button key={a} role="radio" aria-checked={aspect === a} onClick={() => setAspect(a)} className={cn('rounded-md border px-2 py-1.5 text-left', aspect === a ? 'border-amber-300 bg-amber-300/10' : 'border-white/10 hover:border-white/25')}>
                <p className="font-mono text-[12px] text-white">{a === 'source' ? `${probe.width}×${probe.height}` : a}</p>
                <p className="text-[10.5px] text-white/60">{l}</p>
              </button>
            ))}
          </div>
          <p className="pt-1 text-[11px] text-white/60">Sifat</p>
          <Seg label="Sifat" value={quality} options={[['fast', 'Tez (CRF 21)'], ['high', 'Yuqori (CRF 18, slow)']]} onChange={setQuality} />
        </Section>
        <Section title="Xulosa">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
            {[
              ['Davomiylik', timecode(total)],
              ['Bo‘laklar', String(plan.segments.length)],
              ['O‘tish', plan.transition],
              ['Look', plan.grade],
              ['Subtitr', plan.captions.enabled ? plan.captions.style : 'yo‘q'],
              ['Ovoz', `${plan.audio.normalize ? '−14 LUFS' : 'asl'}${plan.audio.gain ? `, ${plan.audio.gain} dB` : ''}`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[10.5px] text-white/60">{k}</dt>
                <dd className="font-mono text-white/85">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <div className="space-y-2 p-3">
          <button disabled={busy || demo || !plan.segments.length} onClick={onRender} className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-400 py-2.5 text-[13px] font-semibold text-black hover:bg-amber-300 disabled:opacity-50" data-testid="render">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} {busy ? 'Render qilinmoqda…' : 'Render’ni boshlash'}
          </button>
          {demo && <p className="text-[11px] text-white/60">Demo rejim: render uchun backend kerak (server/). Reja JSON’ini yuklab olib, keyinroq ishlatish mumkin.</p>}
          <button
            onClick={() => {
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([JSON.stringify(toWire(plan), null, 1)], { type: 'application/json' }))
              a.download = 'plan.json'
              a.click()
            }}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-white/12 py-2 text-[12px] text-white/75 hover:bg-white/5"
          >
            <FileJson className="size-3.5" /> plan.json
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
        {job && busy && (
          <div className="rounded-lg border border-white/10 bg-white/5 p-3" data-testid="render-progress">
            <div className="mb-1.5 flex justify-between text-[12px]">
              <span className="flex items-center gap-1.5 text-white/80">
                <Loader2 className="size-3.5 animate-spin text-amber-300" /> {job.stage}
              </span>
              <span className="font-mono text-white/60">{Math.round(job.progress)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-amber-400 transition-all" style={{ width: `${job.progress}%` }} />
            </div>
          </div>
        )}
        {job?.error && !busy && <p className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-[12px] text-red-300">{job.error}</p>}
        {r && outputUrl && (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,320px)_1fr]">
            <video key={outputUrl} src={outputUrl} controls playsInline className="max-h-[70vh] w-full rounded-lg bg-black object-contain" style={{ aspectRatio: `${r.width} / ${r.height}` }} />
            <div className="space-y-3">
              <p className="text-[15px] font-semibold text-white">{r.title || 'Montaj'}</p>
              <p className="font-mono text-[11px] text-white/50">
                {timecode(r.duration)} · {r.width}×{r.height} · {(r.size / 1024 ** 2).toFixed(1)} MB
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={onPublish} className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground hover:opacity-90">
                  <Film className="size-3.5" /> YouTube’ga joylash
                </button>
                {(
                  [
                    ['output.mp4', 'MP4'],
                    ['timeline.fcpxml', 'FCPXML (Resolve)'],
                    ['timeline.edl', 'EDL'],
                    ['captions.srt', 'SRT'],
                  ] as const
                )
                  .filter(([f]) => r.files.includes(f))
                  .map(([f, l]) => (
                    <a key={f} href={fileHref(f)} className="flex items-center gap-1.5 rounded-md border border-white/12 px-3 py-1.5 text-[12px] text-white/80 hover:bg-white/5">
                      <Download className="size-3.5" /> {l}
                    </a>
                  ))}
              </div>
              <p className="text-[11px] leading-relaxed text-white/60">FCPXML’ni DaVinci Resolve’ga (bepul versiya ham) File → Import → Timeline orqali ochib, qo‘lda davom ettirish mumkin.</p>
            </div>
          </div>
        )}
        {!r && !busy && <p className="text-[12px] text-white/60">Hali render qilinmagan.</p>}
      </div>
    </div>
  )
}

// ---------------- Media (manba ko'ruvchi + nutq matni) ----------------

export function MediaPanel({
  src,
  probe,
  filename,
  plan,
  words,
  onInsert,
}: {
  src: string
  probe: Probe
  filename: string
  plan: Plan
  words: Word[]
  onInsert: (start: number, end: number, reason: string, atEnd: boolean) => void
}) {
  const v = useRef<HTMLVideoElement>(null)
  const [inP, setIn] = useState<number | null>(null)
  const [outP, setOut] = useState<number | null>(null)
  const sentences = useMemo(() => {
    const out: { start: number; end: number; text: string }[] = []
    let cur: Word[] = []
    const flush = () => {
      if (cur.length) out.push({ start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.word).join(' ') })
      cur = []
    }
    words.forEach((w, i) => {
      if (cur.length && (w.start - words[i - 1].end > 0.6 || cur.length > 18)) flush()
      cur.push(w)
      if (/[.!?]$/.test(w.word)) flush()
    })
    flush()
    return out
  }, [words])
  const used = plan.segments
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea')) return
      if (e.key === 'i' || e.key === 'I') setIn(v.current?.currentTime ?? 0)
      if (e.key === 'o' || e.key === 'O') setOut(v.current?.currentTime ?? 0)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  const ok = inP !== null && outP !== null && outP - inP >= 0.3
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1c1c21]">
      <div className="border-b border-white/8 px-3 py-2">
        <p className="truncate text-[12px] text-white/85">{filename}</p>
        <p className="font-mono text-[10.5px] text-white/60">
          {probe.width}×{probe.height} · {timecode(probe.duration)} · {probe.fps} · {probe.audio ? 'ovoz bor' : 'ovozsiz'}
        </p>
      </div>
      <div className="p-3">
        <video ref={v} src={src} controls playsInline className="aspect-video w-full rounded bg-black" data-testid="source-viewer" />
        <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-white/8" role="img" aria-label="Ishlatilgan qismlar">
          {used.map((c) => (
            <div key={c.id} className="absolute inset-y-0 bg-sky-400/70" style={{ left: `${(c.start / probe.duration) * 100}%`, width: `${((c.end - c.start) / probe.duration) * 100}%` }} />
          ))}
          {inP !== null && outP !== null && <div className="absolute inset-y-0 bg-amber-300/80" style={{ left: `${(inP / probe.duration) * 100}%`, width: `${(Math.max(0, outP - inP) / probe.duration) * 100}%` }} />}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <button className="rounded border border-white/12 px-2 py-1 text-white/80 hover:bg-white/5" onClick={() => setIn(v.current?.currentTime ?? 0)}>
            In (I) {inP !== null && <span className="font-mono text-amber-300">{timecode(inP).slice(3)}</span>}
          </button>
          <button className="rounded border border-white/12 px-2 py-1 text-white/80 hover:bg-white/5" onClick={() => setOut(v.current?.currentTime ?? 0)}>
            Out (O) {outP !== null && <span className="font-mono text-amber-300">{timecode(outP).slice(3)}</span>}
          </button>
          <button disabled={!ok} className="rounded bg-sky-500/80 px-2 py-1 text-white disabled:opacity-40" onClick={() => ok && onInsert(inP, outP, 'manbadan', false)}>
            Playhead’ga qo‘yish
          </button>
          <button disabled={!ok} className="rounded bg-sky-500/30 px-2 py-1 text-white disabled:opacity-40" onClick={() => ok && onInsert(inP, outP, 'manbadan', true)}>
            Oxiriga
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-white/8" tabIndex={0} aria-label="Nutq matni">
        <p className="sticky top-0 bg-[#1c1c21] px-3 py-2 text-[10.5px] font-semibold tracking-wider text-white/60 uppercase">Nutq matni</p>
        {sentences.length === 0 && <p className="px-3 pb-3 text-[11.5px] text-white/60">Transkripsiya yo‘q. Serverda faster-whisper o‘rnatilsa, gaplar shu yerda chiqadi va bittasini bosib timeline’ga qo‘shish mumkin.</p>}
        {sentences.map((s, i) => {
          const inUse = used.some((c) => s.start < c.end && s.end > c.start)
          return (
            <div key={i} className="group flex gap-2 px-3 py-1.5 hover:bg-white/5">
              <button className="font-mono text-[10.5px] text-sky-300" onClick={() => v.current && (v.current.currentTime = s.start)}>
                {timecode(s.start).slice(3, 8)}
              </button>
              <p className={cn('min-w-0 flex-1 text-[12px] leading-snug', inUse ? 'text-white/85' : 'text-white/60 line-through decoration-white/20')}>{s.text}</p>
              <button aria-label="Timeline’ga qo‘shish" className="text-white/60 opacity-0 group-hover:opacity-100 hover:text-amber-300" onClick={() => onInsert(Math.max(0, s.start - 0.1), Math.min(probe.duration, s.end + 0.15), s.text.slice(0, 40), true)}>
                <Copy className="size-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------------- Claude yordamchisi ----------------

export type Msg = { role: 'user' | 'claude'; text: string; at: number; error?: boolean }
const CHIPS = ['Hookni kuchliroq qil', 'Pauzalarni qisqartir', 'Oxirgi bo‘lakni olib tashla', 'Kino rang ber', '30 soniyaga qisqartir', 'Har bir urg‘uga zoom qo‘y']

export function ClaudePanel({ msgs, log, busy, onSend, demo, connected, viaConnector, filename }: { msgs: Msg[]; log: LogLine[]; busy: boolean; onSend: (t: string) => void; demo: boolean; connected: boolean | null; viaConnector?: boolean; filename?: string }) {
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [msgs.length, log.length])
  const send = (t: string) => {
    if (!t.trim() || busy) return
    onSend(t.trim())
    setText('')
  }
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1c1c21]" data-testid="claude-panel">
      <div className="flex items-center gap-2 border-b border-white/8 px-3 py-2.5">
        <span className="grid size-6 place-items-center rounded-md bg-primary/25 text-primary">
          <Wand2 className="size-3.5" />
        </span>
        <div className="leading-tight">
          <p className="text-[12.5px] font-medium text-white">Claude montajchi</p>
          <p className="text-[10.5px] text-white/60">{demo ? 'demo — oddiy buyruqlar' : connected === false ? (viaConnector ? 'obunangiz orqali (konnektor)' : 'akkauntingiz ulanmagan') : 'timeline’ni o‘zi tahrirlaydi'}</p>
        </div>
      </div>
      <div ref={box} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {msgs.length === 0 && (
          <p className="text-[12px] leading-relaxed text-white/50">
            Nima o‘zgartirishni yozing — Claude timeline’ni qayta tuzadi. Har bir o‘zgarish <span className="font-mono text-white/70">Ctrl+Z</span> bilan qaytariladi.
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn('max-w-[92%] rounded-lg px-3 py-2 text-[12.5px] leading-relaxed', m.role === 'user' ? 'ml-auto bg-[#5b3fd9] text-white' : m.error ? 'bg-red-500/15 text-red-200' : 'bg-white/7 text-white/85')}>
            {m.role === 'claude' && <Bot className="mb-1 size-3.5 text-primary" />}
            {m.text}
          </div>
        ))}
        {busy && (
          <div className="space-y-1 rounded-lg border border-white/8 bg-black/30 p-2 font-mono text-[10.5px] text-white/55">
            <p className="flex items-center gap-1.5 text-amber-300">
              <Loader2 className="size-3 animate-spin" /> Claude ishlayapti…
            </p>
            {log.slice(-8).map((l, i) => (
              <p key={i} className="truncate">
                {l.kind === 'tool' ? '› ' : '· '}
                {l.text}
              </p>
            ))}
          </div>
        )}
      </div>
      {!demo && connected === false && viaConnector ? (
        <div className="space-y-2 border-t border-white/8 p-3" data-testid="via-connector">
          <p className="text-[12px] font-medium text-white">Claude obunangiz orqali tahrirlang</p>
          <p className="text-[11.5px] leading-relaxed text-white/55">O‘z Claude’ingizda (claude.ai, Desktop yoki Claude Code) yozing — o‘zgarishlar shu timeline’da avtomatik paydo bo‘ladi va Ctrl+Z bilan qaytariladi:</p>
          <button
            className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-left text-[11.5px] text-amber-200 hover:border-amber-300/50"
            onClick={() => navigator.clipboard?.writeText(`Creative Combinator’dagi “${filename ?? ''}” loyihasining timeline’ini o‘zgartir: `)}
            title="Nusxalash"
          >
            Creative Combinator’dagi “{filename}” loyihasining timeline’ini o‘zgartir: …
          </button>
          <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="block text-center text-[11px] text-white/60 underline hover:text-white">
            claude.ai’ni ochish
          </a>
        </div>
      ) : !demo && connected === false ? (
        <div className="border-t border-white/8 p-3">
          <p className="mb-2 text-[12px] font-medium text-white">O‘z Claude akkauntingizni ulang</p>
          <ClaudeConnect compact />
        </div>
      ) : (
      <div className="border-t border-white/8 p-2">
        <div className="mb-2 flex flex-wrap gap-1">
          {CHIPS.map((c) => (
            <button key={c} disabled={busy} onClick={() => send(c)} className="rounded-full border border-white/10 px-2 py-0.5 text-[10.5px] text-white/65 hover:border-amber-300/50 hover:text-white disabled:opacity-40">
              {c}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(text)
              }
            }}
            rows={2}
            placeholder="Masalan: 2-bo‘lakni qisqartir, oxiriga xulosa qo‘sh…"
            className={cn(field, 'min-h-0 resize-none')}
            aria-label="Claude’ga topshiriq"
          />
          <button aria-label="Yuborish" disabled={busy || !text.trim()} onClick={() => send(text)} className="grid w-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-40">
            <SendHorizontal className="size-4" />
          </button>
        </div>
      </div>
      )}
    </div>
  )
}
