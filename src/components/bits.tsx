import { Check, Film, Scissors } from 'lucide-react'
import { cn } from '@/lib/utils'
import { statusLabel, tc } from '@/lib/format'
import type { Clip, Job, JobStatus } from '@/lib/store'
import { seedOf, type Video } from '@/lib/library'

// Rasm yo'q bo'lsa: kadr o'rniga oq-qora sxematik "kadr". Urug'ga qarab 5 xil sahna — devor bir xil ko'rinmasin.
export function FrameArt({ seed, vertical }: { seed: number; vertical?: boolean }) {
  const w = vertical ? 90 : 160
  const h = vertical ? 160 : 90
  const variant = vertical ? (seed * 7) % 5 : 0
  const tone = 10 + ((seed * 13) % 5) * 7 // fon to'qligi, %
  // Devor rangli bo'lsin: har kadrga palitradan bitta rang (urug'ga qarab)
  const hue = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--primary)'][(seed * 5) % 6]
  const id = `g${seed}${vertical ? 'v' : 'h'}${variant}`
  const ink = 'color-mix(in oklch, var(--foreground) 55%, transparent)'
  const x = (vertical ? 45 : 60 + (seed % 3) * 20) + ((seed * 7) % 9) - 4
  const r = vertical ? 17 + (seed % 3) * 2 : 13
  const cy = vertical ? 62 : 38
  const person = (px: number, pr: number, pcy: number) => (
    <>
      <circle cx={px} cy={pcy} r={pr} fill={ink} />
      <path d={`M${px - pr * 2.3} ${h} Q${px - pr * 2} ${pcy + pr * 1.5} ${px} ${pcy + pr * 1.4} Q${px + pr * 2} ${pcy + pr * 1.5} ${px + pr * 2.3} ${h} Z`} fill={ink} />
    </>
  )
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`color-mix(in oklch, ${hue} 18%, var(--muted))`} />
          <stop offset="1" stopColor={`color-mix(in oklch, ${hue} ${tone + 38}%, var(--muted))`} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${id})`} />
      {variant === 0 && person(x, r, cy)}
      {variant === 1 && (
        <>
          {person(26, 12, 70)}
          {person(66, 13, 64)}
        </>
      )}
      {variant === 2 && (
        <g fill={ink}>
          <rect x="12" y="38" width="66" height="10" rx="2" />
          <rect x="12" y="52" width={44 + (seed % 4) * 5} height="10" rx="2" />
          <rect x="12" y="66" width="30" height="10" rx="2" />
        </g>
      )}
      {variant === 3 && (
        <>
          <circle cx={30 + (seed % 30)} cy="48" r="12" fill="var(--background)" opacity=".85" />
          <path d={`M0 ${100 + (seed % 10)} L30 82 L52 98 L74 76 L90 92 L90 160 L0 160 Z`} fill={ink} />
        </>
      )}
      {variant === 4 && (
        <>
          <circle cx="45" cy="70" r="34" fill={ink} />
          <rect x="20" y="114" width="50" height="46" rx="20" fill={ink} />
        </>
      )}
      {vertical && variant !== 2 && (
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
        'inline-flex h-5 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        status === 'done' && 'border-success/40 bg-success/12 text-success-ink',
        status === 'scheduled' && 'border-dashed border-warning/60 bg-warning/10 text-warning-ink',
        status === 'failed' && 'border-destructive/40 bg-destructive/10 text-destructive-ink',
        active && 'border-info/40 bg-info/10 text-info-ink',
        className,
      )}
    >
      {status === 'done' && <Check className="size-3" />}
      {active && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-info" />}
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
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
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
        <img src={clip.thumb} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <FrameArt seed={index + clip.start} vertical />
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-8 text-white">
        <div className="flex items-end justify-between tabular-nums text-[11px]">
          <span>{tc(clip.start)}</span>
          <span>{clip.end - clip.start}s</span>
        </div>
      </div>
      <div className="absolute top-2 right-2 rounded-sm bg-background/90 px-1.5 py-0.5 tabular-nums text-[11px] font-medium text-foreground">{clip.score}</div>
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
      <h1 className="text-[1.625rem] leading-tight font-semibold md:text-[2rem]">{title}</h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

// Kutubxona videosi uchun kichik rasm: haqiqiy URL bo'lsa — rasm, bo'lmasa sxematik kadr.
export function VideoThumb({ video, className, vertical }: { video: Video; className?: string; vertical?: boolean }) {
  return (
    <div className={cn('grain relative shrink-0 overflow-hidden rounded-md border bg-muted', vertical ? 'aspect-[9/16]' : 'aspect-video', className)}>
      {video.thumb ? (
        <img src={video.thumb} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : (
        <FrameArt seed={seedOf(video.id) % 997} vertical={vertical} />
      )}
    </div>
  )
}
