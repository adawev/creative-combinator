// Timeline: o'lchagich (taymkod), V2 (hook/matn), V1 (kadrlar lentasi bilan bo'laklar), A1 (to'lqin), ST (subtitr).
// Asboblar: tanlash (A) — sudrab tartiblash, chetlarini trim; pichoq (B) — bosilgan joyda kesish. Snapping (N).

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react'
import { Lock, Magnet, Minus, MousePointer2, Plus, Scissors, Volume2, VolumeX } from 'lucide-react'
import { editPoints, layout, moveClip, patchClip, splitAt, timecode, type Peaks, type Placed, type Plan, type StripMeta, type Word } from '@/lib/editor'
import { cn } from '@/lib/utils'
import { useClockTime, useSize, type Clock } from './clock'

export type Tool = 'select' | 'blade'
type Props = {
  plan: Plan
  duration: number
  clock: Clock
  strip: { src: string; meta: StripMeta } | null
  peaks: Peaks | null
  words: Word[]
  selected: Set<string>
  onSelect: (s: Set<string>) => void
  onChange: (p: Plan, tag?: string | null) => void
  tool: Tool
  setTool: (t: Tool) => void
  snap: boolean
  setSnap: (b: boolean) => void
  tall?: boolean
}

const HEAD = 92
const H = { ruler: 26, v2: 26, v1: 64, a1: 54, st: 22 }
const TICKS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200]
const shortTc = (s: number) => {
  const m = Math.floor(s / 60)
  const ss = s - m * 60
  return `${m}:${(ss < 10 ? '0' : '') + (Number.isInteger(ss) ? ss : ss.toFixed(1))}`
}

export function Timeline(props: Props) {
  const { plan, clock, selected, onSelect, onChange, tool, setTool, snap, setSnap, tall } = props
  const { items, total } = useMemo(() => layout(plan.segments), [plan.segments])
  const [wrap, size] = useSize<HTMLDivElement>()
  const scroller = useRef<HTMLDivElement>(null)
  const [pps, setPps] = useState<number | null>(null) // piksel/soniya
  const fit = size.w > HEAD + 40 && total > 0 ? (size.w - HEAD - 40) / total : 20
  const z = pps ?? fit
  const width = Math.max(size.w - HEAD, total * z + 160)
  const a1 = tall ? 120 : H.a1

  // Ctrl/⌘ + g'ildirak — masshtab (sichqoncha nuqtasi atrofida)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const on = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const x = e.clientX - el.getBoundingClientRect().left + el.scrollLeft
      const t = x / z
      const nz = Math.min(400, Math.max(fit * 0.5, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
      setPps(nz)
      requestAnimationFrame(() => (el.scrollLeft = t * nz - (e.clientX - el.getBoundingClientRect().left)))
    }
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [z, fit])

  const xToT = (clientX: number) => {
    const el = scroller.current!
    return Math.max(0, Math.min(total, (clientX - el.getBoundingClientRect().left + el.scrollLeft) / z))
  }
  const snapT = (tt: number, except?: string) => {
    if (!snap) return tt
    const pts = [clock.t, ...editPoints(items.filter((p) => p.clip.id !== except))]
    let best = tt
    let d = 8 / z
    for (const p of pts)
      if (Math.abs(p - tt) < d) {
        d = Math.abs(p - tt)
        best = p
      }
    return best
  }

  const scrub = (e: RPE) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    clock.setPlaying(false)
    clock.seek(snapT(xToT(e.clientX)))
    const move = (ev: PointerEvent) => clock.seek(snapT(xToT(ev.clientX)))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const step = TICKS.find((s) => s * z >= 80) ?? 1200
  const ticks = Array.from({ length: Math.floor(width / z / step) + 2 }, (_, i) => i * step)

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#16161a] text-[11px] text-white/80 select-none" data-testid="timeline">
      {/* Asboblar paneli */}
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-white/8 bg-[#1c1c21] px-2">
        <ToolBtn on={tool === 'select'} onClick={() => setTool('select')} label="Tanlash (A)">
          <MousePointer2 className="size-3.5" />
        </ToolBtn>
        <ToolBtn on={tool === 'blade'} onClick={() => setTool('blade')} label="Pichoq (B)">
          <Scissors className="size-3.5" />
        </ToolBtn>
        <span className="mx-1 h-4 w-px bg-white/10" />
        <ToolBtn on={snap} onClick={() => setSnap(!snap)} label="Yopishish (N)">
          <Magnet className="size-3.5" />
        </ToolBtn>
        <span className="ml-2 font-mono text-[12px] tabular-nums text-amber-300" data-testid="tc">
          <Tc clock={clock} />
        </span>
        <span className="ml-2 font-mono text-white/60">/ {timecode(total)}</span>
        <span className="ml-3 text-white/60">{plan.segments.length} bo‘lak</span>
        <div className="ml-auto flex items-center gap-1">
          <ToolBtn on={false} onClick={() => setPps(Math.max(fit * 0.5, z / 1.4))} label="Kichraytirish (−)">
            <Minus className="size-3.5" />
          </ToolBtn>
          <input type="range" aria-label="Masshtab" className="w-28 accent-amber-400" min={0} max={100} value={Math.round((Math.log(z / (fit * 0.5)) / Math.log(400 / (fit * 0.5))) * 100) || 0} onChange={(e) => setPps(fit * 0.5 * Math.pow(400 / (fit * 0.5), +e.target.value / 100))} />
          <ToolBtn on={false} onClick={() => setPps(Math.min(400, z * 1.4))} label="Kattalashtirish (+)">
            <Plus className="size-3.5" />
          </ToolBtn>
          <button className="rounded px-2 py-1 text-white/60 hover:bg-white/10" onClick={() => setPps(null)}>
            Sig‘dirish
          </button>
        </div>
      </div>

      <div ref={wrap} className="flex min-h-0 w-full min-w-0 flex-1 overflow-hidden">
        {/* Trek sarlavhalari */}
        <div className="shrink-0 border-r border-white/8 bg-[#1c1c21]" style={{ width: HEAD }}>
          <div style={{ height: H.ruler }} className="border-b border-white/8" />
          <TrackHead name="V2" sub="Hook" h={H.v2} color="bg-primary" />
          <TrackHead name="V1" sub="Video" h={H.v1} color="bg-sky-500" />
          <TrackHead name="A1" sub="Ovoz" h={a1} color="bg-emerald-500" />
          <TrackHead name="ST" sub="Subtitr" h={H.st} color="bg-amber-400" dim={!plan.captions.enabled} />
        </div>

        <div ref={scroller} tabIndex={0} aria-label="Timeline treklari" className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden outline-none" style={{ cursor: tool === 'blade' ? 'crosshair' : undefined }}>
          <div className="relative" style={{ width }}>
            {/* O'lchagich */}
            <div className="relative cursor-text border-b border-white/8 bg-[#1c1c21]" style={{ height: H.ruler }} onPointerDown={scrub} data-testid="ruler">
              {ticks.map((s) => (
                <div key={s} className="absolute top-0 h-full border-l border-white/15 pl-1 font-mono text-[10px] leading-[14px] text-white/60" style={{ left: s * z }}>
                  {shortTc(s)}
                </div>
              ))}
              {plan.chapters.map((c, i) => (
                <div key={i} title={c.title} className="absolute bottom-0 size-0 border-x-[5px] border-b-[7px] border-x-transparent border-b-amber-400" style={{ left: c.t * z - 5 }} />
              ))}
            </div>
            {/* V2: hook */}
            <div className="relative border-b border-white/5" style={{ height: H.v2 }}>
              {plan.hook.text && <HookClip plan={plan} z={z} selected={selected.has('hook')} onSelect={() => onSelect(new Set(['hook']))} onChange={onChange} />}
            </div>
            {/* V1: video */}
            <V1 {...props} items={items} z={z} xToT={xToT} snapT={snapT} />
            {/* A1: ovoz */}
            <div className="relative border-b border-white/5" style={{ height: a1 }}>
              {items.map((p) => (
                <AudioClip key={p.clip.id} p={p} z={z} h={a1} peaks={props.peaks} master={plan.audio.gain} selected={selected.has(p.clip.id)} onClick={() => onSelect(new Set([p.clip.id]))} />
              ))}
            </div>
            {/* ST: subtitr so'zlari */}
            <SubTrack items={items} words={props.words} z={z} on={plan.captions.enabled} />
            <Playhead clock={clock} z={z} scroller={scroller} />
          </div>
        </div>
      </div>
    </div>
  )
}

type V1Props = Props & { items: Placed[]; z: number; xToT: (x: number) => number; snapT: (t: number, except?: string) => number }

function V1(p: V1Props) {
  const { plan, selected, onSelect, onChange, tool, clock } = p
  const dragRef = useRef<{ id: string; dx: number; to: number } | null>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number; to: number } | null>(null)
  const down = (e: RPE, it: Placed, mode: 'body' | 'l' | 'r') => {
    e.stopPropagation()
    if (e.button !== 0) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX
    const c0 = it.clip
    if (tool === 'blade' && mode === 'body') {
      onChange(splitAt(plan, p.snapT(p.xToT(e.clientX))))
      return
    }
    const sel = e.shiftKey || e.metaKey || e.ctrlKey ? new Set([...selected, c0.id]) : selected.has(c0.id) ? selected : new Set([c0.id])
    onSelect(sel)
    let moved = false
    const tag = `${mode}:${c0.id}:${Date.now()}`
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      if (!moved && Math.abs(dx) < 4) return
      moved = true
      if (mode === 'body') {
        const center = (it.t0 + it.t1) / 2 + dx / p.z
        let to = p.items.findIndex((q) => q.clip.id !== c0.id && center < (q.t0 + q.t1) / 2)
        if (to < 0) to = p.items.length
        dragRef.current = { id: c0.id, dx, to }
        setDrag(dragRef.current)
      } else {
        const dsrc = (dx / p.z) * c0.speed
        if (mode === 'l') {
          let start = Math.max(0, Math.min(c0.end - 0.3, c0.start + dsrc))
          const edgeT = p.snapT(it.t1 - (c0.end - start) / c0.speed, c0.id)
          start = Math.max(0, Math.min(c0.end - 0.3, c0.end - (it.t1 - edgeT) * c0.speed))
          onChange(patchClip(plan, c0.id, { start: +start.toFixed(3) }), tag)
        } else {
          let end = Math.min(p.duration, Math.max(c0.start + 0.3, c0.end + dsrc))
          const edgeT = p.snapT(it.t0 + (end - c0.start) / c0.speed, c0.id)
          end = Math.min(p.duration, Math.max(c0.start + 0.3, c0.start + (edgeT - it.t0) * c0.speed))
          onChange(patchClip(plan, c0.id, { end: +end.toFixed(3) }), tag)
        }
      }
    }
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      if (mode === 'body') {
        const d = dragRef.current
        dragRef.current = null
        setDrag(null)
        if (moved && d) onChange(moveClip(plan, c0.id, d.to))
        else if (!moved) clock.seek(p.xToT(ev.clientX))
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const dropX = drag ? (drag.to >= p.items.length ? (p.items[p.items.length - 1]?.t1 ?? 0) : p.items[drag.to].t0) * p.z : 0
  return (
    <div className="relative border-b border-white/5 bg-[#131316]" style={{ height: H.v1 }} onPointerDown={(e) => e.target === e.currentTarget && onSelect(new Set())}>
      {p.items.map((it) => (
        <VideoClip
          key={it.clip.id}
          it={it}
          z={p.z}
          strip={p.strip}
          selected={selected.has(it.clip.id)}
          dragging={drag?.id === it.clip.id ? drag.dx : null}
          onDown={(e, m) => down(e, it, m)}
        />
      ))}
      {drag && <div className="pointer-events-none absolute top-0 z-20 h-full w-0.5 bg-amber-300" style={{ left: dropX - 1 }} />}
    </div>
  )
}

function Tc({ clock }: { clock: Clock }) {
  return <>{timecode(useClockTime(clock))}</>
}

function Playhead({ clock, z, scroller }: { clock: Clock; z: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const t = useClockTime(clock)
  // Ijro paytida playhead ko'rinib tursin
  useEffect(() => {
    const el = scroller.current
    if (!el || !clock.playing) return
    const x = t * z
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = x - 60
  }, [t, z, clock.playing, scroller])
  return (
    <div className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-red-500" style={{ left: t * z }}>
      <div className="absolute -top-0 -left-[5px] size-0 border-x-[5.5px] border-t-[8px] border-x-transparent border-t-red-500" />
    </div>
  )
}

function ToolBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={cn('grid size-7 place-items-center rounded text-white/70 hover:bg-white/10', on && 'bg-amber-400/20 text-amber-300')}>
      {children}
    </button>
  )
}

function TrackHead({ name, sub, h, color, dim }: { name: string; sub: string; h: number; color: string; dim?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2 border-b border-white/5 px-2', dim && 'opacity-40')} style={{ height: h }}>
      <span className={cn('h-3/5 w-1 rounded-full', color)} />
      <div className="leading-tight">
        <p className="font-mono font-semibold text-white/85">{name}</p>
        <p className="text-[10px] text-white/60">{sub}</p>
      </div>
      <Lock className="ml-auto size-3 text-white/20" />
    </div>
  )
}

function VideoClip({ it, z, strip, selected, dragging, onDown }: { it: Placed; z: number; strip: Props['strip']; selected: boolean; dragging: number | null; onDown: (e: RPE, m: 'body' | 'l' | 'r') => void }) {
  const c = it.clip
  const w = Math.max(2, (it.t1 - it.t0) * z)
  const th = H.v1 - 18
  let tiles: { x: number; i: number; tw: number }[] = []
  if (strip) {
    const k = th / strip.meta.tileH
    const tw = strip.meta.tileW * k
    const n = Math.min(200, Math.ceil(w / tw))
    tiles = Array.from({ length: n }, (_, j) => {
      const src = c.start + ((j + 0.5) * tw * c.speed) / z
      return { x: j * tw, i: Math.min(strip.meta.count - 1, Math.max(0, Math.floor(src / strip.meta.every))), tw }
    })
  }
  return (
    <div
      className={cn(
        'group absolute top-1 bottom-1 overflow-hidden rounded-[4px] border bg-sky-900/80',
        selected ? 'z-10 border-amber-300 ring-1 ring-amber-300' : 'border-sky-400/40',
        dragging !== null && 'z-20 opacity-80 shadow-xl',
      )}
      style={{ left: it.t0 * z, width: w, transform: dragging !== null ? `translateX(${dragging}px)` : undefined }}
      onPointerDown={(e) => onDown(e, 'body')}
      data-testid="clip"
      title={`${c.reason || 'bo‘lak'} · ${timecode(c.start)} → ${timecode(c.end)}`}
    >
      <div className="flex h-[17px] items-center gap-1 truncate bg-sky-700/90 px-1.5 text-[10px] text-white">
        <span className="font-mono opacity-70">{it.index + 1}</span>
        <span className="truncate">{c.reason || 'bo‘lak'}</span>
        {c.speed !== 1 && <span className="rounded bg-black/30 px-1 font-mono">{c.speed}x</span>}
        {c.zoom > 1 && <span className="rounded bg-black/30 px-1 font-mono">Z{c.zoom.toFixed(2)}</span>}
        {c.push && <span className="rounded bg-black/30 px-1">push</span>}
      </div>
      <div className="relative overflow-hidden" style={{ height: th }}>
        {strip &&
          tiles.map((x, j) => (
            <div
              key={j}
              className="absolute top-0 h-full"
              style={{
                left: x.x,
                width: x.tw,
                backgroundImage: `url(${strip.src})`,
                backgroundSize: `${strip.meta.width * (th / strip.meta.tileH)}px ${th}px`,
                backgroundPosition: `-${x.i * x.tw}px 0`,
              }}
            />
          ))}
      </div>
      <div className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-amber-300/0 hover:bg-amber-300/70" onPointerDown={(e) => onDown(e, 'l')} role="separator" aria-orientation="vertical" aria-label="Boshini trim" />
      <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-amber-300/0 hover:bg-amber-300/70" onPointerDown={(e) => onDown(e, 'r')} role="separator" aria-orientation="vertical" aria-label="Oxirini trim" />
    </div>
  )
}

function AudioClip({ p, z, h, peaks, master, selected, onClick }: { p: Placed; z: number; h: number; peaks: Peaks | null; master: number; selected: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const c = p.clip
  const w = Math.max(2, (p.t1 - p.t0) * z)
  const cw = Math.min(4000, Math.ceil(w))
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const g = cv.getContext('2d')!
    cv.width = cw
    cv.height = h - 8
    g.clearRect(0, 0, cw, cv.height)
    const mid = cv.height / 2
    const amp = c.mute ? 0 : Math.min(2, Math.pow(10, (c.gain + master) / 20))
    g.fillStyle = c.mute ? 'rgba(255,255,255,.18)' : 'rgba(110,231,183,.85)'
    for (let x = 0; x < cw; x++) {
      let v = 0.08
      if (peaks?.data.length) {
        const a = c.start + ((x / cw) * w * c.speed) / z
        const b = c.start + (((x + 1) / cw) * w * c.speed) / z
        const i0 = Math.floor(a * peaks.rate)
        const i1 = Math.max(i0 + 1, Math.floor(b * peaks.rate))
        let m = 0
        for (let i = i0; i < i1 && i < peaks.data.length; i++) m = Math.max(m, peaks.data[i])
        v = m / 255
      }
      const y = Math.max(0.5, Math.min(mid, v * amp * mid))
      g.fillRect(x, mid - y, 1, y * 2)
    }
  }, [cw, h, c.start, c.speed, c.gain, c.mute, master, peaks, w, z])
  return (
    <div
      className={cn('absolute top-1 bottom-1 overflow-hidden rounded-[4px] border bg-emerald-950/70', selected ? 'border-amber-300' : 'border-emerald-500/35')}
      style={{ left: p.t0 * z, width: w }}
      onPointerDown={onClick}
    >
      <canvas ref={ref} className="h-full w-full" />
      <span className="absolute top-0.5 left-1 flex items-center gap-1 text-[9px] text-emerald-100/70">
        {c.mute ? <VolumeX className="size-2.5" /> : <Volume2 className="size-2.5" />}
        {c.gain ? `${c.gain > 0 ? '+' : ''}${c.gain} dB` : ''}
      </span>
    </div>
  )
}

function SubTrack({ items, words, z, on }: { items: Placed[]; words: Word[]; z: number; on: boolean }) {
  const blocks = useMemo(() => {
    const out: { l: number; w: number; text: string }[] = []
    if (!words.length) return out
    for (const p of items) {
      const c = p.clip
      for (const w of words) {
        if (w.start < c.start || w.end > c.end) continue
        out.push({ l: p.t0 + (w.start - c.start) / c.speed, w: (w.end - w.start) / c.speed, text: w.word })
        if (out.length > 4000) return out
      }
    }
    return out
  }, [items, words])
  return (
    <div className={cn('relative border-b border-white/5', !on && 'opacity-35')} style={{ height: H.st }}>
      {blocks.map((b, i) => (
        <div key={i} className="absolute top-1 bottom-1 overflow-hidden rounded-sm bg-amber-400/25 px-0.5 text-[9px] leading-[14px] whitespace-nowrap text-amber-100" style={{ left: b.l * z, width: Math.max(1, b.w * z - 1) }}>
          {b.w * z > 22 ? b.text : ''}
        </div>
      ))}
      {!words.length && <p className="px-2 leading-[22px] text-white/60">Nutq matni yo‘q (serverda faster-whisper o‘rnatilsa paydo bo‘ladi)</p>}
    </div>
  )
}

function HookClip({ plan, z, selected, onSelect, onChange }: { plan: Plan; z: number; selected: boolean; onSelect: () => void; onChange: Props['onChange'] }) {
  const resize = (e: RPE) => {
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX
    const s0 = plan.hook.seconds
    const tag = `hook:${Date.now()}`
    const move = (ev: PointerEvent) => onChange({ ...plan, hook: { ...plan.hook, seconds: +Math.min(5, Math.max(0.5, s0 + (ev.clientX - x0) / z)).toFixed(2) } }, tag)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  return (
    <div
      className={cn('absolute top-1 bottom-1 truncate rounded-[4px] border bg-[#5b3fd9] px-1.5 text-[10px] leading-[16px] text-white', selected ? 'border-amber-300' : 'border-primary')}
      style={{ left: 0, width: plan.hook.seconds * z }}
      onPointerDown={(e) => {
        e.stopPropagation()
        onSelect()
      }}
    >
      T · {plan.hook.text}
      <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-amber-300/70" onPointerDown={resize} />
    </div>
  )
}

