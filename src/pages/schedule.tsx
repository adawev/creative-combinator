import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Film, Scissors } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/bits'
import { dayMonth, hhmm, weekdays } from '@/lib/format'
import { useStore, type JobKind } from '@/lib/store'
import { cn } from '@/lib/utils'

type Ev = { id: string; title: string; kind: JobKind; at: Date; done: boolean }

const startOfWeek = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

export function Schedule() {
  const { state } = useStore()
  const [offset, setOffset] = useState(0)
  const week = useMemo(() => {
    const s = startOfWeek(new Date())
    s.setDate(s.getDate() + offset * 7)
    return Array.from({ length: 7 }, (_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i))
  }, [offset])

  // Har shorts klipi o'z vaqtida alohida joylanadi.
  const events = useMemo<Ev[]>(() => {
    const out: Ev[] = []
    for (const j of state.jobs) {
      const done = j.status === 'done'
      const base = new Date(j.at ?? j.createdAt)
      if (j.kind === 'shorts' && j.every && j.clips) {
        j.clips.forEach((c, i) =>
          out.push({ id: c.id, title: `${j.title} · ${i + 1}`, kind: 'shorts', at: new Date(base.getTime() + i * j.every! * 864e5), done }),
        )
      } else out.push({ id: j.id, title: j.title, kind: j.kind, at: base, done })
    }
    return out.sort((a, b) => a.at.getTime() - b.at.getTime())
  }, [state.jobs])

  const today = new Date().toDateString()
  const label = `${dayMonth(week[0])} — ${dayMonth(week[6])}`

  return (
    <div className="space-y-6">
      <PageHeader title="Jadval">
        <span className="mr-2 font-mono text-xs text-muted-foreground">{label}</span>
        <Button variant="outline" size="icon" aria-label="Oldingi hafta" onClick={() => setOffset((o) => o - 1)}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="sm" onClick={() => setOffset(0)}>
          Bugun
        </Button>
        <Button variant="outline" size="icon" aria-label="Keyingi hafta" onClick={() => setOffset((o) => o + 1)}>
          <ChevronRight />
        </Button>
      </PageHeader>

      <Card className="overflow-hidden py-0">
        <div className="grid md:grid-cols-7 md:divide-x">
          {week.map((d, i) => {
            const list = events.filter((e) => e.at.toDateString() === d.toDateString())
            const isToday = d.toDateString() === today
            return (
              <div key={i} className={cn('min-h-24 border-b md:min-h-[26rem] md:border-b-0', isToday && 'bg-muted/50')}>
                <div className="flex items-baseline justify-between px-3 pt-3 pb-2">
                  <span className="text-xs text-muted-foreground">{weekdays[i]}</span>
                  <span
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full font-heading text-sm font-semibold',
                      isToday && 'bg-primary text-primary-foreground',
                    )}
                  >
                    {d.getDate()}
                  </span>
                </div>
                <div className="space-y-1.5 px-2 pb-3">
                  {list.map((e) => {
                    const Icon = e.kind === 'shorts' ? Scissors : Film
                    return (
                      <div
                        key={e.id}
                        className={cn(
                          'rounded-md border px-2 py-1.5 text-xs',
                          e.done ? 'border-success/40 bg-success/15 text-success' : 'border-dashed border-primary/50 bg-primary/5 text-primary bg-background',
                        )}
                      >
                        <div className="flex items-center gap-1 font-mono text-[10px] opacity-70">
                          <Icon className="size-3" />
                          {hhmm(e.at)}
                        </div>
                        <p className="mt-0.5 line-clamp-2 leading-snug font-medium">{e.title}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm border border-dashed border-foreground/50" /> Rejada
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-success" /> Joylandi
        </span>
      </div>
    </div>
  )
}
