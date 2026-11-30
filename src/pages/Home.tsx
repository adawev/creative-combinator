import { ArrowRight, Scissors, Upload } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { JobRow } from '@/components/JobRow'
import { useStore } from '@/lib/store'

export function Home() {
  const { state } = useStore()
  const done = state.jobs.filter((j) => j.status === 'done').length
  const waiting = state.jobs.length - done

  const stats = [
    { label: 'Joylandi', value: done },
    { label: 'Navbatda', value: waiting },
    { label: 'Kanallar', value: state.channels.length },
  ]

  const actions = [
    { to: '#/yangi?tur=shorts', icon: Scissors, title: 'Uzun video → Shorts' },
    { to: '#/yangi?tur=joylash', icon: Upload, title: 'Videolarni joylash' },
  ]

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Bosh sahifa</h1>

      <div className="grid gap-3 sm:grid-cols-2">
        {actions.map((a) => (
          <a key={a.to} href={a.to} className="group">
            <Card className="flex items-center gap-4 p-5 transition-colors group-hover:border-neutral-300">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-neutral-900 text-white">
                <a.icon className="h-5 w-5" />
              </div>
              <span className="flex-1 font-medium">{a.title}</span>
              <ArrowRight className="h-4 w-4 text-neutral-400 transition-transform group-hover:translate-x-0.5" />
            </Card>
          </a>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-xs text-neutral-500">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</p>
          </Card>
        ))}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-neutral-500">So'nggi ishlar</h2>
          <a href="#/navbat" className="text-sm text-neutral-500 hover:text-neutral-900">
            Hammasi
          </a>
        </div>
        <Card className="divide-y divide-neutral-100">
          {state.jobs.slice(0, 5).map((j) => (
            <JobRow key={j.id} job={j} />
          ))}
          {state.jobs.length === 0 && <p className="p-6 text-center text-sm text-neutral-400">Hali ish yo'q</p>}
        </Card>
      </section>
    </div>
  )
}
