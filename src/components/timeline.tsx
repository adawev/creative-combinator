import { motion } from 'motion/react'
import { cn } from '@/lib/utils'
import { tc } from '@/lib/format'
import type { Clip } from '@/lib/store'

type Props = {
  duration: number
  clips: Clip[]
  selected?: Set<string>
  onToggle?: (id: string) => void
  playhead?: number // 0..1
  scanning?: boolean
  compact?: boolean
  className?: string
}

// Kesish lentasi: butun video shtrixlangan, AI topgan lahzalar — qora bloklar.
export function Timeline({ duration, clips, selected, onToggle, playhead, scanning, compact, className }: Props) {
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const order = [...clips].sort((a, b) => a.start - b.start)

  return (
    <div className={cn('w-full select-none', className)}>
      <div className={cn('hatch relative w-full overflow-hidden rounded-md border bg-background', compact ? 'h-9' : 'h-16')}>
        {!scanning &&
          order.map((c, i) => {
            const on = !selected || selected.has(c.id)
            const left = (c.start / duration) * 100
            const width = Math.max(0.9, ((c.end - c.start) / duration) * 100)
            return (
              <motion.button
                key={c.id}
                type="button"
                disabled={!onToggle}
                onClick={() => onToggle?.(c.id)}
                initial={{ scaleY: 0, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={{ delay: i * 0.05, duration: 0.25 }}
                title={`${tc(c.start)} – ${tc(c.end)}`}
                className={cn(
                  'absolute inset-y-1.5 origin-bottom rounded-[3px] border transition-colors disabled:cursor-default',
                  on ? 'border-foreground bg-foreground' : 'border-foreground/60 bg-background',
                )}
                style={{ left: `${left}%`, width: `${width}%` }}
              />
            )
          })}
        {scanning && (
          <motion.div
            className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-foreground/25 to-transparent"
            initial={{ left: '-10%' }}
            animate={{ left: '100%' }}
            transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
          />
        )}
        {playhead !== undefined && (
          <div className="absolute inset-y-0 w-px bg-foreground transition-[left] duration-700" style={{ left: `${playhead * 100}%` }}>
            <div className="-ml-[4px] h-0 w-0 border-x-[4.5px] border-t-[6px] border-x-transparent border-t-foreground" />
          </div>
        )}
      </div>
      {!compact && (
        <div className="mt-1.5 flex justify-between font-mono text-[10px] text-muted-foreground tabular">
          {ticks.map((t) => (
            <span key={t}>{tc(t * duration)}</span>
          ))}
        </div>
      )}
    </div>
  )
}
