import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Area, AreaChart } from 'recharts'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'
import { PageHeader } from '@/components/bits'
import { compact } from '@/lib/format'
import { rng, uid, useStore, type Channel } from '@/lib/store'

const cfg = { v: { label: "Ko'rish", color: 'var(--foreground)' } } satisfies ChartConfig

function Spark({ seed }: { seed: string }) {
  const data = useMemo(() => {
    const r = rng([...seed].reduce((s, c) => s + c.charCodeAt(0), 0))
    let v = 50
    return Array.from({ length: 30 }, () => ({ v: (v = Math.max(5, v + (r() - 0.45) * 18)) }))
  }, [seed])
  return (
    <ChartContainer config={cfg} className="aspect-auto h-14 w-full">
      <AreaChart data={data} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
        <Area dataKey="v" type="monotone" stroke="var(--color-v)" strokeWidth={1.25} fill="var(--color-v)" fillOpacity={0.06} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1A5.98 5.98 0 0 1 6 12.2a5.98 5.98 0 0 1 6-5.98c1.84 0 3.07.78 3.78 1.46l2.58-2.48C16.76 3.7 14.6 2.7 12 2.7a9.5 9.5 0 0 0 0 19c5.48 0 9.12-3.85 9.12-9.28 0-.62-.07-1.1-.17-1.57Z" />
    </svg>
  )
}

export function Channels() {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)

  // Haqiqiy ulanish keyin Google OAuth orqali bo'ladi; hozir demo kanal.
  const connect = () => {
    const n = state.channels.length + 1
    const ch: Channel = { id: uid(), name: `Yangi kanal ${n}`, handle: `@kanal${n}`, subs: 0, views30: 0 }
    dispatch({ type: 'addChannel', channel: ch })
    setOpen(false)
    toast.success('Kanal ulandi')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Kanallar">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus /> Kanal ulash
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-heading text-xl">YouTube kanalni ulash</DialogTitle>
            </DialogHeader>
            <Button size="lg" variant="outline" className="w-full" onClick={connect}>
              <GoogleMark /> Google bilan kirish
            </Button>
          </DialogContent>
        </Dialog>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state.channels.map((c) => {
          const posted = state.jobs.filter((j) => j.channelId === c.id && j.status === 'done').length
          return (
            <Card key={c.id} className="gap-0 pb-0">
              <CardContent className="space-y-5">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-full bg-foreground font-heading text-base font-semibold text-background">
                    {c.name
                      .split(' ')
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{c.handle}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => dispatch({ type: 'removeChannel', id: c.id })}>
                    Uzish
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['Obunachi', compact(c.subs)],
                    ["Ko'rish · 30k", compact(c.views30)],
                    ['Joylandi', String(posted)],
                  ].map(([l, v]) => (
                    <div key={l}>
                      <p className="text-[11px] text-muted-foreground">{l}</p>
                      <p className="font-heading text-xl font-semibold tabular">{v}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
              <div className="mt-4 border-t">
                <Spark seed={c.id} />
              </div>
            </Card>
          )
        })}

        <button
          onClick={() => setOpen(true)}
          className="hatch flex min-h-52 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <span className="flex size-10 items-center justify-center rounded-full border bg-background">
            <Plus className="size-4" />
          </span>
          Kanal ulash
        </button>
      </div>
    </div>
  )
}
