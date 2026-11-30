import { Check, Film, Scissors } from 'lucide-react'
import { cn } from '@/lib/utils'
import { statusLabel, tc } from '@/lib/format'
import type { Clip, Job, JobStatus } from '@/lib/store'

// Rasm yo'q bo'lsa: kadr o'rniga oq-qora sxematik "kadr" (odam + subtitr).
export function FrameArt({ seed, vertical }: { seed: number; vertical?: boolean }) {
  const w = vertical ? 90 : 160
  const h = vertical ? 160 : 90
  const x = (vertical ? 45 : 60 + (seed % 3) * 20) + ((seed * 7) % 9) - 4
  const r = vertical ? 17 + (seed % 3) * 2 : 13
  const cy = vertical ? 62 : 38
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <defs>
        <linearGradient id={`g${seed}${vertical ? 'v' : 'h'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--muted)" />
          <stop offset="1" stopColor="color-mix(in oklch, var(--foreground) 22%, var(--muted))" />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#g${seed}${vertical ? 'v' : 'h'})`} />
      <circle cx={x} cy={cy} r={r} fill="color-mix(in oklch, var(--foreground) 55%, transparent)" />
      <path d={`M${x - r * 2.3} ${h} Q${x - r * 2} ${cy + r * 1.5} ${x} ${cy + r * 1.4} Q${x + r * 2} ${cy + r * 1.5} ${x + r * 2.3} ${h} Z`} fill="color-mix(in oklch, var(--foreground) 55%, transparent)" />
      {vertical && (
        <g>
          <rect x="14" y="104" width="62" height="9" rx="2" fill="white" />
          <rect x="22" y="115" width="46" height="9" rx="2" fill="white" />
          <rect x="18" y="107" width={34 + (seed % 4) * 4} height="3" rx="1.5" fill="black" />
          <rect x="26" y="118" width={22 + (seed % 3) * 5} height="3" rx="1.5" fill="black" />
        </g>
      )}
    </svg>
  )
}

export function StatusBadge({ status, className }: { status: JobStatus; className?: string }) {
  const active = status === 'analyzing' || status === 'cutting' || status === 'uploading'
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap',
        status === 'done' && 'border-foreground bg-foreground text-background',
        status === 'scheduled' && 'border-dashed border-foreground/50',
        active && 'stripes-move border-foreground/30',
        className,
      )}
    >
      {status === 'done' && <Check className="size-3" />}
      {statusLabel[status]}
    </span>
  )
}

export function Thumb({ job, className }: { job: Job; className?: string }) {
  const src = job.thumb ?? job.clips?.[0]?.thumb
  const Icon = job.kind === 'shorts' ? Scissors : Film
  return (
    <div className={cn('grain relative flex aspect-video shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted', className)}>
      {src ? (
        <img src={src} alt="" className="absolute inset-0 size-full object-cover grayscale" />
      ) : (
        <>
          <FrameArt seed={[...job.id].reduce((a, c) => a + c.charCodeAt(0), 0)} />
          <Icon className="relative size-3.5 text-background drop-shadow" />
        </>
      )}
    </div>
  )
}

export function ClipCard({
  clip,
  index,
  selected,
  onToggle,
  className,
}: {
  clip: Clip
  index: number
  selected?: boolean
  onToggle?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!onToggle}
      className={cn(
        'group relative aspect-[9/16] w-full overflow-hidden rounded-lg border bg-muted text-left transition disabled:cursor-default',
        onToggle && !selected && 'opacity-45 hover:opacity-80',
        selected && onToggle && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
        className,
      )}
    >
      {clip.thumb ? (
        <img src={clip.thumb} alt="" className="absolute inset-0 size-full object-cover grayscale" />
      ) : (
        <FrameArt seed={index + clip.start} vertical />
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-8 text-white">
        <div className="flex items-end justify-between font-mono text-[10px] tabular">
          <span>{tc(clip.start)}</span>
          <span>{clip.end - clip.start}s</span>
        </div>
      </div>
      <div className="absolute top-2 right-2 rounded-sm bg-background/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground tabular">{clip.score}</div>
      {onToggle && (
        <div
          className={cn(
            'absolute top-2 left-2 flex size-5 items-center justify-center rounded-sm border border-white/70',
            selected ? 'bg-white text-black' : 'bg-black/30',
          )}
        >
          {selected && <Check className="size-3.5" />}
        </div>
      )}
    </button>
  )
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-3xl font-semibold md:text-[2.5rem] md:leading-none">{title}</h1>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  )
}
