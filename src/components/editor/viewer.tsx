// Dastur (program) ko'ruvchisi: timeline'ni bitta <video> orqali jonli ijro qiladi —
// bo'lakdan bo'lakka sakraydi, tezlik/ovoz, kadrlash (reframe/zoom/push), rang (SVG matritsa), hook va subtitrlar.

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { colorMatrix, cropRect, layout, locate, outAspectOf, type Plan, type Word } from '@/lib/editor'
import type { Aspect, Probe } from '@/lib/montage'
import { cn } from '@/lib/utils'
import { useClockTime, useSize, type Clock } from './clock'

type Props = {
  src: string
  plan: Plan
  probe: Probe
  aspect: Aspect
  clock: Clock
  words: Word[]
  bypass?: boolean // rangni o'chirib ko'rish (Asl)
  guides?: boolean // xavfsiz zona
  focusOf?: string | null // tanlangan bo'lak fokus nuqtasi
  className?: string
}

const DB = (g: number) => Math.pow(10, g / 20)

export function Viewer({ src, plan, probe, aspect, clock, words, bypass, guides, focusOf, className }: Props) {
  const [box, size] = useSize<HTMLDivElement>()
  const video = useRef<HTMLVideoElement>(null)
  const cur = useRef(0) // joriy bo'lak indeksi
  const fid = useId().replace(/:/g, '')
  const { items, total } = useMemo(() => layout(plan.segments), [plan.segments])
  const live = useRef({ items, total, plan })
  live.current = { items, total, plan }
  const [ready, setReady] = useState(false)

  const oa = outAspectOf(aspect, probe)
  const fw = size.w && size.h ? Math.min(size.w, size.h * oa) : 0
  const fh = fw / oa

  // Kadrlash va ovozni joriy bo'lakka moslash (React render'siz, to'g'ridan-to'g'ri style)
  const apply = (idx: number, srcT: number) => {
    const v = video.current
    const it = live.current.items[idx]
    if (!v || !it || !fw) return
    const c = it.clip
    const prog = (srcT - c.start) / Math.max(0.01, c.end - c.start)
    const r = cropRect(c, probe.width, probe.height, oa, prog)
    const k = fw / r.w
    v.style.width = `${probe.width * k}px`
    v.style.height = `${probe.height * k}px`
    v.style.transform = `translate(${-r.x * k}px, ${-r.y * k}px)`
    v.muted = c.mute
    v.volume = Math.min(1, DB(c.gain + live.current.plan.audio.gain))
  }

  const seekTo = (t: number) => {
    const v = video.current
    const hit = locate(live.current.items, t)
    if (!v || !hit) return
    cur.current = hit.item.index
    if (Math.abs(v.currentTime - hit.src) > 0.02) v.currentTime = hit.src
    v.playbackRate = hit.item.clip.speed * Math.max(1, clock.rate)
    apply(hit.item.index, hit.src)
  }

  // Tashqi sakrash / reja o'zgarishi / o'lcham
  useEffect(() => {
    let last = -1
    const on = () => {
      if (clock.seekId !== last) {
        last = clock.seekId
        seekTo(clock.t)
      }
    }
    on()
    return clock.subscribe(on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, fw, oa, ready])

  useEffect(() => {
    if (!clock.playing) seekTo(Math.min(clock.t, total))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, fw, oa, plan.audio.gain])

  // Ijro tsikli
  useEffect(() => {
    let raf = 0
    let prevPlaying = false
    let lastNow = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const v = video.current
      const { items: its, total: tot } = live.current
      const dt = (now - lastNow) / 1000
      lastNow = now
      if (!v || !its.length) return
      if (clock.playing !== prevPlaying) {
        prevPlaying = clock.playing
        if (clock.playing) {
          if (clock.t >= tot - 0.02) clock.seek(0)
          seekTo(clock.t)
          if (clock.rate > 0) v.play().catch(() => clock.setPlaying(false))
        } else v.pause()
      }
      if (!clock.playing) return
      if (clock.rate < 0) {
        // J: orqaga shuttle — kadrma-kadr sakrash
        v.pause()
        const t = Math.max(0, clock.t + dt * clock.rate)
        clock.tick(t)
        seekTo(t)
        if (t <= 0) clock.setPlaying(false)
        return
      }
      const it = its[cur.current]
      if (!it) return
      const c = it.clip
      if (v.currentTime >= c.end - 0.03 || v.ended) {
        const next = its[cur.current + 1]
        if (!next) {
          v.pause()
          clock.tick(tot)
          clock.setPlaying(false)
          return
        }
        cur.current = next.index
        v.currentTime = next.clip.start
        v.playbackRate = next.clip.speed * clock.rate
        apply(next.index, next.clip.start)
        clock.tick(next.t0)
        return
      }
      if (v.playbackRate !== c.speed * clock.rate) v.playbackRate = c.speed * clock.rate
      const t = it.t0 + Math.max(0, v.currentTime - c.start) / c.speed
      apply(cur.current, v.currentTime)
      clock.tick(Math.min(t, it.t1))
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, fw, oa])

  const matrix = bypass ? null : colorMatrix(plan.grade, plan.color)

  return (
    <div ref={box} className={cn('relative flex min-h-0 min-w-0 items-center justify-center', className)}>
      <svg width="0" height="0" className="absolute">
        <filter id={`g${fid}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={matrix ?? '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0'} />
        </filter>
      </svg>
      <div className="relative overflow-hidden bg-black shadow-[0_0_0_1px_rgba(255,255,255,.06)]" style={{ width: fw, height: fh }} data-testid="program">
        <video
          ref={video}
          src={src}
          playsInline
          preload="auto"
          className="absolute top-0 left-0 max-w-none origin-top-left"
          style={{ filter: matrix ? `url(#g${fid})` : undefined }}
          onLoadedData={() => setReady(true)}
        />
        <Overlays plan={plan} items={items} clock={clock} words={words} w={fw} h={fh} />
        {guides && (
          <>
            <div className="pointer-events-none absolute inset-[5%] border border-dashed border-white/25" />
            <div className="pointer-events-none absolute inset-[10%] border border-dashed border-amber-300/30" />
          </>
        )}
        {focusOf && <FocusMark plan={plan} id={focusOf} probe={probe} oa={oa} w={fw} />}
        {!ready && <div className="absolute inset-0 grid place-items-center text-xs text-white/60">Video yuklanmoqda…</div>}
      </div>
    </div>
  )
}

function Overlays({ plan, items, clock, words, w, h }: { plan: Plan; items: ReturnType<typeof layout>['items']; clock: Clock; words: Word[]; w: number; h: number }) {
  const t = useClockTime(clock)
  const hit = locate(items, t)
  const shorts = plan.captions.style === 'shorts'
  const fs = Math.max(10, h * (shorts ? 0.042 : 0.034))
  let caption: { text: string; on: boolean }[] = []
  if (plan.captions.enabled && hit && words.length) {
    const c = hit.item.clip
    const inClip = words.filter((x) => x.start >= c.start - 0.05 && x.end <= c.end + 0.05)
    const i = inClip.findIndex((x) => hit.src >= x.start && hit.src < x.end + 0.15)
    if (i >= 0) {
      const n = shorts ? 3 : 8
      const g = Math.floor(i / n) * n
      caption = inClip.slice(g, g + n).map((x, k) => ({ text: shorts ? x.word.toUpperCase() : x.word, on: shorts && g + k === i }))
    }
  }
  return (
    <>
      {plan.hook.text && t < plan.hook.seconds && (
        <div className="pointer-events-none absolute inset-x-0 top-[12%] flex justify-center px-[6%]">
          <span className="rounded-md bg-[#5b3fd9] px-[0.6em] py-[0.25em] text-center leading-tight font-extrabold text-white shadow-lg" style={{ fontSize: Math.max(11, h * 0.045) }}>
            {plan.hook.text}
          </span>
        </div>
      )}
      {caption.length > 0 && (
        <div className={cn('pointer-events-none absolute inset-x-0 flex justify-center px-[8%] text-center', shorts ? 'top-[62%]' : 'bottom-[7%]')}>
          <p
            className={cn('leading-snug', shorts ? 'font-black tracking-wide' : 'rounded bg-black/55 px-2 py-0.5 font-semibold')}
            style={{ fontSize: fs, textShadow: shorts ? '0 0 4px #000, 0 2px 0 #000' : undefined, maxWidth: w * 0.84 }}
          >
            {caption.map((x, i) => (
              <span key={i} className={x.on ? 'text-amber-300' : 'text-white'}>
                {x.text}{' '}
              </span>
            ))}
          </p>
        </div>
      )}
    </>
  )
}

function FocusMark({ plan, id, probe, oa, w }: { plan: Plan; id: string; probe: Probe; oa: number; w: number }) {
  const c = plan.segments.find((s) => s.id === id)
  if (!c) return null
  const r = cropRect(c, probe.width, probe.height, oa)
  const k = w / r.w
  const x = (c.focusX * probe.width - r.x) * k
  const y = (c.focusY * probe.height - r.y) * k
  return (
    <div className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300/90" style={{ left: x, top: y }}>
      <div className="absolute top-1/2 left-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
    </div>
  )
}
