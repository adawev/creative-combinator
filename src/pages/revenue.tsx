import { useMemo, useState } from 'react'
import { Info, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { PageHeader, VideoThumb } from '@/components/bits'
import { ChannelSelect, CurrencyToggle, Kpi } from '@/components/filters'
import { compact } from '@/lib/format'
import { money, monetizationLabel, yppProgress, YPP, type Monetization } from '@/lib/money'
import { sumDays } from '@/lib/library'
import { useLibrary } from '@/lib/use-library'
import { uid, useStore, type IncomeSource } from '@/lib/store'

const cfg = {
  youtube: { label: 'YouTube (AdSense/MCN)', color: 'var(--chart-1)' },
  manual: { label: 'Boshqa (homiylik va h.k.)', color: 'var(--chart-2)' },
} satisfies ChartConfig

const sourceLabel: Record<IncomeSource, string> = { adsense: 'AdSense', network: 'Tarmoq (MCN)', brand: 'Homiylik / reklama', other: 'Boshqa' }
const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']

export function Revenue() {
  const { state, dispatch } = useStore()
  const [ch, setCh] = useState('all')
  const lib = useLibrary(ch)
  const { currency, rate } = state.settings
  const $ = (v: number, c = true) => money(v, currency, rate, { compact: c })

  const incomes = state.incomes.filter((i) => ch === 'all' || i.channelId === ch)
  const d30 = sumDays(lib.daily.slice(-30))
  const d365 = sumDays(lib.daily)
  const monthStart = new Date()
  monthStart.setDate(1)
  const ms = monthStart.toISOString().slice(0, 10)
  const thisMonth = sumDays(lib.daily.filter((d) => d.date >= ms))
  const manual30 = incomes.filter((i) => Date.parse(i.date) >= Date.now() - 30 * 864e5).reduce((s, i) => s + i.amount, 0)
  const manualAll = incomes.reduce((s, i) => s + i.amount, 0)

  // Oylik: YouTube + qo'lda kiritilgan
  const monthly = useMemo(() => {
    const map = new Map<string, { key: string; month: string; youtube: number; manual: number }>()
    for (const d of lib.daily) {
      const k = d.date.slice(0, 7)
      const m = map.get(k) ?? { key: k, month: `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`, youtube: 0, manual: 0 }
      m.youtube += d.revenue
      map.set(k, m)
    }
    for (const i of incomes) {
      const m = map.get(i.date.slice(0, 7))
      if (m) m.manual += i.amount
    }
    return [...map.values()].map((m) => ({ ...m, youtube: +m.youtube.toFixed(2), manual: +m.manual.toFixed(2) }))
  }, [lib.daily, incomes])

  const top = useMemo(() => [...lib.videos].sort((a, b) => b.revenue - a.revenue).slice(0, 15), [lib.videos])

  const channels = state.channels.filter((c) => ch === 'all' || c.id === ch)

  return (
    <div className="space-y-6">
      <PageHeader title="Daromad">
        <ChannelSelect value={ch} onChange={setCh} />
        <CurrencyToggle />
      </PageHeader>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-2 divide-x divide-y md:grid-cols-5 md:divide-y-0">
          <Kpi label="Shu oy" value={$(thisMonth.revenue)} sub="YouTube" />
          <Kpi label="30 kun" value={$(d30.revenue + manual30)} sub={`${$(manual30)} qo‘lda`} />
          <Kpi label="12 oy" value={$(d365.revenue + manualAll)} sub="jami" />
          <Kpi label="RPM · 30 kun" value={money(d30.views ? (d30.revenue / d30.views) * 1000 : 0, currency, rate)} sub="1000 ko‘rishga" />
          <Kpi label="Salohiyat · 12 oy" value={$(d365.potential)} sub="YPP ochilsa" className="col-span-2 md:col-span-1" />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Oylar kesimida</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={cfg} className="aspect-auto h-64 w-full">
              <BarChart data={monthly} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} strokeDasharray="2 4" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} className="tabular-nums" />
                <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => (currency === 'USD' ? `$${compact(Math.round(v))}` : compact(Math.round(v * rate)))} className="tabular-nums" />
                <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(v, n) => `${cfg[n as keyof typeof cfg]?.label}: ${money(Number(v), currency, rate)}`} />} />
                <Bar isAnimationActive={false} dataKey="youtube" stackId="r" fill="var(--color-youtube)" />
                <Bar isAnimationActive={false} dataKey="manual" stackId="r" fill="var(--color-manual)" radius={[2, 2, 0, 0]} />
                <ChartLegend content={<ChartLegendContent />} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Boshqa daromadlar</CardTitle>
            <CardAction>
              <IncomeDialog defaultChannel={ch === 'all' ? state.channels[0]?.id : ch} />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2">
            {incomes.slice(0, 8).map((i) => (
              <div key={i.id} className="flex items-center gap-3 rounded-md border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.note || sourceLabel[i.source]}</p>
                  <p className="tabular-nums text-xs text-muted-foreground">
                    {sourceLabel[i.source]} · {state.channels.find((c) => c.id === i.channelId)?.name ?? '—'} · {i.date}
                  </p>
                </div>
                <span className="tabular-nums text-sm">{$(i.amount)}</span>
                <Button variant="ghost" size="icon" className="size-7" aria-label="O‘chirish" onClick={() => dispatch({ type: 'removeIncome', id: i.id })}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
            {incomes.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Hali yo‘q</p>}
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Qaysi video qancha olib keldi</h2>
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {['#', 'Video', 'Manba', "Ko‘rish", 'RPM', 'Daromad', 'Salohiyat'].map((h) => (
                  <TableHead key={h} className="h-10 text-xs first:pl-4">
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {top.map((v, i) => (
                <TableRow key={v.id}>
                  <TableCell className="pl-4 tabular-nums text-xs text-muted-foreground">{i + 1}</TableCell>
                  <TableCell>
                    <div className="flex min-w-56 items-center gap-3">
                      <VideoThumb video={v} className="w-14" />
                      <div className="min-w-0">
                        <p className="max-w-72 truncate font-medium">{v.title}</p>
                        <p className="tabular-nums text-xs text-muted-foreground">
                          {state.channels.find((c) => c.id === v.channelId)?.name} · {v.kind === 'short' ? 'Shorts' : 'Video'}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{v.source === 'platform' ? 'Platforma' : 'Tashqi'}</TableCell>
                  <TableCell className="tabular-nums">{compact(v.views)}</TableCell>
                  <TableCell className="tabular-nums">{money(v.views ? (v.revenue / v.views) * 1000 : 0, currency, rate)}</TableCell>
                  <TableCell className="tabular-nums font-medium">{$(v.revenue)}</TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{$(v.potential)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Monetizatsiya va YPP</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {channels.map((c) => {
            const data = lib.byChannel[c.id]
            const since90 = Date.now() - 90 * 864e5
            const v90 = data?.videos.filter((v) => Date.parse(v.publishedAt) >= since90) ?? []
            const x = {
              subs: c.subs,
              watchHours12m: (data?.videos ?? []).filter((v) => v.kind === 'long').reduce((s, v) => s + v.watchHours, 0),
              shortsViews90: v90.filter((v) => v.kind === 'short').reduce((s, v) => s + v.views, 0),
              uploads90: v90.length,
            }
            const p = yppProgress(x)
            return (
              <Card key={c.id}>
                <CardHeader>
                  <CardTitle className="text-base">{c.name}</CardTitle>
                  <CardAction>
                    <Select value={c.monetization} onValueChange={(v) => dispatch({ type: 'updateChannel', id: c.id, patch: { monetization: v as Monetization } })}>
                      <SelectTrigger size="sm" className="w-40" aria-label="Monetizatsiya turi">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(monetizationLabel) as Monetization[]).map((m) => (
                          <SelectItem key={m} value={m}>
                            {monetizationLabel[m]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </CardAction>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {[
                    ['Obunachi', x.subs, YPP.full.subs],
                    ['Tomosha soati (12 oy)', Math.round(x.watchHours12m), YPP.full.watchHours],
                    ["Shorts ko‘rish (90 kun)", x.shortsViews90, YPP.full.shortsViews90],
                  ].map(([l, v, goal]) => (
                    <div key={l as string} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">{l}</span>
                        <span className="tabular-nums">
                          {compact(v as number)} / {compact(goal as number)}
                        </span>
                      </div>
                      <Progress value={Math.min(100, ((v as number) / (goal as number)) * 100)} className="h-1" aria-label={`${l as string} — talabga nisbatan`} />
                    </div>
                  ))}
                  <p className="tabular-nums text-xs text-muted-foreground">
                    {p.fullOk ? '✓ To‘liq YPP talablari bajarilgan' : p.expOk ? '✓ Kengaytirilgan YPP (500 obunachi) talablari bajarilgan' : 'Talablar hali bajarilmagan'}
                  </p>
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`rpm-${c.id}`} className="text-xs text-muted-foreground">
                      RPM (uzun), $
                    </Label>
                    <Input
                      id={`rpm-${c.id}`}
                      type="number"
                      step="0.05"
                      min="0"
                      value={c.rpmLong ?? ''}
                      placeholder="1.10"
                      onChange={(e) => dispatch({ type: 'updateChannel', id: c.id, patch: { rpmLong: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) } })}
                      className="h-8 w-24 tabular-nums text-xs"
                    />
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        O‘zbekistonda YouTube hamkorlik dasturi (YPP) hozircha ishlamaydi: daromad xorijiy auditoriya, tarmoq (MCN) yoki xorijda ro‘yxatdan o‘tgan kanal orqali. "Salohiyat" — YPP ochilsa 1000
        ko‘rishga $0.8–1.4 (uzun) va ~$0.06 (Shorts) stavkada taxmin. Haqiqiy kanal ulanganda raqamlar YouTube Analytics’dan olinadi.
      </p>
    </div>
  )
}

function IncomeDialog({ defaultChannel }: { defaultChannel?: string }) {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ channelId: defaultChannel ?? '', source: 'brand' as IncomeSource, amount: '', date: new Date().toISOString().slice(0, 10), note: '' })
  const { currency, rate } = state.settings

  const save = () => {
    const amt = Number(f.amount)
    if (!amt || amt <= 0) return toast.error('Summani kiriting')
    // Ichkarida doim USD saqlaymiz
    const usd = currency === 'UZS' ? amt / rate : amt
    dispatch({ type: 'addIncome', income: { id: uid(), channelId: f.channelId || undefined, source: f.source, amount: +usd.toFixed(2), date: f.date, note: f.note.trim() } })
    setOpen(false)
    setF((x) => ({ ...x, amount: '', note: '' }))
    toast.success('Qo‘shildi')
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus /> Qo‘shish
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">Daromad qo‘shish</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <div className="grid gap-1.5">
            <Label>Kanal</Label>
            <Select value={f.channelId} onValueChange={(v) => setF({ ...f, channelId: v })}>
              <SelectTrigger aria-label="Kanal" className="w-full">
                <SelectValue placeholder="Tanlang" />
              </SelectTrigger>
              <SelectContent>
                {state.channels.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Manba</Label>
            <Select value={f.source} onValueChange={(v) => setF({ ...f, source: v as IncomeSource })}>
              <SelectTrigger aria-label="Manba" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(sourceLabel) as IncomeSource[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {sourceLabel[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="inc-amt">Summa, {currency === 'UZS' ? "so‘m" : '$'}</Label>
              <Input id="inc-amt" type="number" min="0" step="any" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="tabular-nums" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="inc-date">Sana</Label>
              <Input id="inc-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="tabular-nums text-xs" required />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="inc-note">Izoh</Label>
            <Input id="inc-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Masalan: integratsiya" />
          </div>
          <Button type="submit" className="w-full">
            Saqlash
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
