// Muharrir uchun ixcham boshqaruvlar: rangli trekli slayder (ikki marta bosish — asl qiymat), raqam maydoni, kalit.

import { useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  def,
  onChange,
  format = (v) => v.toFixed(2),
  track,
  tag,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  def?: number
  onChange: (v: number, tag?: string) => void
  format?: (v: number) => string
  track?: string // CSS gradient
  tag: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const session = useRef('')
  const pct = ((value - min) / (max - min)) * 100
  const zero = def !== undefined ? ((def - min) / (max - min)) * 100 : 0
  const setFrom = (x: number) => {
    const r = ref.current!.getBoundingClientRect()
    const raw = min + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (max - min)
    onChange(+(Math.round(raw / step) * step).toFixed(4), session.current)
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-white/60">{label}</span>
        <span className="font-mono tabular-nums text-white/85">{format(value)}</span>
      </div>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        className="relative h-4 cursor-pointer touch-none outline-none focus-visible:ring-1 focus-visible:ring-amber-300"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          session.current = `${tag}:${Date.now()}`
          setFrom(e.clientX)
        }}
        onPointerMove={(e) => e.buttons === 1 && setFrom(e.clientX)}
        onDoubleClick={() => def !== undefined && onChange(def)}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0
          if (!d) return
          e.preventDefault()
          onChange(+Math.min(max, Math.max(min, value + d * (e.shiftKey ? 10 : 1))).toFixed(4), `${tag}:key`)
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/12" style={track ? { background: track } : undefined} />
        {!track && def !== undefined && <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-amber-400/80" style={{ left: `${Math.min(zero, pct)}%`, width: `${Math.abs(pct - zero)}%` }} />}
        <div className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/40 bg-white shadow" style={{ left: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Toggle({ label, on, onChange, hint }: { label: ReactNode; on: boolean; onChange: (b: boolean) => void; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 rounded-md px-1 py-1 text-left text-[12px] hover:bg-white/5">
      <span>
        <span className="text-white/85">{label}</span>
        {hint && <span className="block text-[10.5px] text-white/60">{hint}</span>}
      </span>
      <span className={cn('relative h-4 w-7 shrink-0 rounded-full transition-colors', on ? 'bg-amber-400' : 'bg-white/15')}>
        <span className={cn('absolute top-0.5 size-3 rounded-full bg-white transition-all', on ? 'left-3.5' : 'left-0.5')} />
      </span>
    </button>
  )
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-white/8 px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[11.5px] font-medium text-white/70">{title}</h2>
        {right}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md bg-white/6 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cn('flex-1 rounded px-1.5 py-1 text-[11px] text-white/60', value === v && 'bg-white/15 text-white')}>
          {l}
        </button>
      ))}
    </div>
  )
}

export const field = 'w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-[12px] text-white outline-none placeholder:text-white/60 focus:border-amber-300/60'
