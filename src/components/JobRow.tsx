import { Film, Scissors, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { statusLabel, statusTone, visibilityLabel, when } from '@/lib/format'
import { useStore, type Job } from '@/lib/store'

export function JobRow({ job, removable }: { job: Job; removable?: boolean }) {
  const { state, dispatch } = useStore()
  const channel = state.channels.find((c) => c.id === job.channelId)
  const Icon = job.kind === 'shorts' ? Scissors : Film
  const active = job.status === 'cutting' || job.status === 'uploading'

  const meta = [
    channel?.name,
    job.kind === 'shorts' && job.shorts ? `${job.shorts} ta shorts` : null,
    visibilityLabel[job.visibility],
    job.status === 'scheduled' && job.at ? when(job.at) : null,
  ].filter(Boolean)

  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{job.title}</p>
          <Badge tone={statusTone[job.status]}>{statusLabel[job.status]}</Badge>
        </div>
        <p className="mt-0.5 truncate text-xs text-neutral-500">{meta.join(' · ')}</p>
        {active && (
          <div className="mt-2 max-w-xs">
            <Progress value={job.progress} />
          </div>
        )}
      </div>
      {removable && (
        <button
          aria-label="O'chirish"
          onClick={() => dispatch({ type: 'removeJob', id: job.id })}
          className="rounded-md p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
