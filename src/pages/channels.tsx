import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Loader2, Plus, RefreshCw, Tv, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { Area, AreaChart } from 'recharts'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'
import { PageHeader } from '@/components/bits'
import { compact } from '@/lib/format'
import { money, monetizationLabel } from '@/lib/money'
import { sumDays } from '@/lib/library'
import { useLibrary } from '@/lib/use-library'
import { setSnapshot, uid, useStore, type Channel } from '@/lib/store'
import { backendChannels, connectGoogle, mode, syncChannel, type RemoteChannel } from '@/lib/youtube'

const cfg = { v: { label: "Ko‘rish", color: 'var(--chart-1)' } } satisfies ChartConfig

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1A5.98 5.98 0 0 1 6 12.2a5.98 5.98 0 0 1 6-5.98c1.84 0 3.07.78 3.78 1.46l2.58-2.48C16.76 3.7 14.6 2.7 12 2.7a9.5 9.5 0 0 0 0 19c5.48 0 9.12-3.85 9.12-9.28 0-.62-.07-1.1-.17-1.57Z" />
    </svg>
  )
}

const toLocal = (r: RemoteChannel): Channel => ({
  id: uid(),
  name: r.name,
  handle: r.handle,
  subs: r.subs,
  views30: 0,
  monetization: 'none',
  ytId: r.ytId,
  uploads: r.uploads,
  thumb: r.thumb,
  real: true,
})

export function Channels() {
  const { state, dispatch } = useStore()
  const lib = useLibrary('all')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const { currency, rate } = state.settings

  const sync = async (c: Channel) => {
    if (!c.ytId) return
    setBusy(c.id)
    try {
      const platformIds = new Set(state.platformIds)
      const d = await syncChannel({ id: c.id, ytId: c.ytId, uploads: c.uploads, subs: c.subs }, platformIds)
      setSnapshot(c.id, { videos: d.videos, daily: d.daily, at: new Date().toISOString(), revenueAvailable: d.revenueAvailable })
      const v30 = d.daily.slice(-30).reduce((s, x) => s + x.views, 0)
      dispatch({ type: 'updateChannel', id: c.id, patch: { views30: v30, monetization: d.revenueAvailable && d.daily.some((x) => x.revenue > 0) ? 'ypp' : c.monetization } })
      toast.success(`${c.name}: ${d.videos.length} ta video sinxronlandi`)
      if (!d.revenueAvailable) toast('Daromad ma’lumoti yopiq — kanal monetizatsiya qilinmagan yoki ruxsat berilmagan')
    } catch (e) {
      toast.error(`Sinxronlash xatosi: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const add = (list: RemoteChannel[]) => {
    const fresh = list.filter((r) => !state.channels.some((c) => c.ytId === r.ytId)).map(toLocal)
    fresh.forEach((channel) => dispatch({ type: 'addChannel', channel }))
    return fresh
  }

  const connect = async () => {
    if (mode === 'demo') {
      const n = state.channels.length + 1
      dispatch({ type: 'addChannel', channel: { id: uid(), name: `Yangi kanal ${n}`, handle: `@kanal${n}`, subs: 800 + Math.round(Math.random() * 4000), views30: 0, monetization: 'none' } })
      setOpen(false)
      toast.success('Demo kanal qo‘shildi')
      return
    }
    setBusy('connect')
    try {
      const list = await connectGoogle()
      const fresh = add(list)
      setOpen(false)
      if (!fresh.length) toast('Bu kanal allaqachon ulangan')
      else {
        toast.success(`${fresh.length} ta kanal ulandi`)
        fresh.forEach(sync)
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  // Backend OAuth'dan qaytganda kanallarni olib kelamiz.
  useEffect(() => {
    if (mode !== 'backend' || !window.location.hash.includes('connected=1')) return
    backendChannels()
      .then((list) => {
        const fresh = add(list)
        fresh.forEach(sync)
        window.history.replaceState(null, '', window.location.pathname + '#/kanallar')
      })
      .catch((e) => toast.error((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
              <DialogDescription>{mode === 'demo' ? 'Demo rejim: soxta kanal qo‘shiladi.' : 'Yuklash, statistika va daromadni o‘qish uchun ruxsat so‘raladi.'}</DialogDescription>
            </DialogHeader>
            <Button size="lg" variant="outline" className="w-full" onClick={connect} disabled={busy === 'connect'}>
              {busy === 'connect' ? <Loader2 className="animate-spin" /> : <GoogleMark />} Google bilan kirish
            </Button>
          </DialogContent>
        </Dialog>
      </PageHeader>

      {state.channels.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            <Tv className="size-5" />
          </span>
          <div>
            <p className="font-medium">Hali kanal ulanmagan</p>
            <p className="mt-1 text-sm text-muted-foreground">YouTube kanalingizni ulang — yuklash, statistika va daromad shu yerda ko‘rinadi.</p>
          </div>
          <Button onClick={() => setOpen(true)}>
            <Plus /> Kanal ulash
          </Button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state.channels.map((c) => {
          const data = lib.byChannel[c.id]
          const s = sumDays(data?.daily.slice(-30) ?? [])
          const posted = state.jobs.filter((j) => j.channelId === c.id && j.status === 'done').length
          return (
            <Card key={c.id} className="gap-0 pb-0">
              <CardContent className="space-y-5">
                <div className="flex items-center gap-3">
                  {c.thumb ? (
                    <img src={c.thumb} alt="" className="size-11 rounded-full" />
                  ) : (
                    <div className="flex size-11 items-center justify-center rounded-full bg-primary font-heading text-base font-semibold text-primary-foreground">
                      {c.name
                        .split(' ')
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.handle}</p>
                  </div>
                  {c.real && (
                    <Button variant="ghost" size="icon" aria-label="Sinxronlash" onClick={() => sync(c)} disabled={busy === c.id}>
                      <RefreshCw className={busy === c.id ? 'animate-spin' : ''} />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${c.name} — kanalni uzish`}
                    title="Kanalni uzish"
                    className="text-muted-foreground hover:text-destructive-ink"
                    onClick={() => {
                      dispatch({ type: 'removeChannel', id: c.id })
                      toast(`${c.name} uzildi`, { action: { label: 'Qaytarish', onClick: () => dispatch({ type: 'addChannel', channel: c }) } })
                    }}
                  >
                    <Unlink />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['Obunachi', compact(c.subs)],
                    ["Ko‘rish, 30 kun", compact(s.views)],
                    ['Daromad, 30 kun', money(s.revenue, currency, rate, { compact: true })],
                  ].map(([l, v]) => (
                    <div key={l} className="min-w-0">
                      <p className="truncate text-xs text-muted-foreground">{l}</p>
                      <p className="truncate font-heading text-xl font-semibold tabular">{v}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>{monetizationLabel[c.monetization]}</span>
                  <span className="tabular-nums">
                    Platformadan {s.views ? Math.round((s.platform / s.views) * 100) : 0}% · {posted} ta joylangan
                  </span>
                </div>
                {c.ytId && (
                  <a
                    href={`https://studio.youtube.com/channel/${c.ytId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    <ExternalLink className="size-3" /> YouTube Studio
                  </a>
                )}
              </CardContent>
              <div className="mt-4 border-t">
                <Spark data={data?.daily.slice(-30).map((d) => ({ v: d.views })) ?? []} />
              </div>
            </Card>
          )
        })}

      </div>
    </div>
  )
}

function Spark({ data }: { data: { v: number }[] }) {
  const d = useMemo(() => (data.length ? data : [{ v: 0 }, { v: 0 }]), [data])
  return (
    <ChartContainer config={cfg} className="aspect-auto h-14 w-full">
      <AreaChart data={d} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
        <Area dataKey="v" type="monotone" stroke="var(--color-v)" strokeWidth={1.25} fill="var(--color-v)" fillOpacity={0.06} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  )
}
