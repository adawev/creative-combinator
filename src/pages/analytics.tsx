import { useMemo, useState } from 'react'
import { Download, Info } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, ComposedChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { PageHeader, VideoThumb } from '@/components/bits'
import { ChannelSelect, CurrencyToggle, Delta, Kpi, RangeToggle, downloadCsv } from '@/components/filters'
import { compact, dayMonth, tc } from '@/lib/format'
import { money, monetizationLabel, VIEW_COUNT_CHANGES } from '@/lib/money'
import { sumDays, type Video } from '@/lib/library'
import { useLibrary } from '@/lib/use-library'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

const viewsCfg = {
  platform: { label: 'Platforma orqali', color: 'var(--chart-1)' },
  external: { label: 'Tashqi (YouTube Studio)', color: 'var(--chart-2)' },
} satisfies ChartConfig
const revCfg = {
  revenue: { label: 'Daromad', color: 'var(--chart-1)' },
  potential: { label: 'Salohiyat (YPP bo‘lsa)', color: 'var(--chart-2)' },
} satisfies ChartConfig

type Src = 'all' | 'platform' | 'external'

export function Analytics() {
  const { state } = useStore()
  const [ch, setCh] = useState('all')
  const [range, setRange] = useState('28')
  const [src, setSrc] = useState<Src>('all')
  const [q, setQ] = useState('')
  const lib = useLibrary(ch)
  const { currency, rate } = state.settings
  const $ = (v: number, c = false) => money(v, currency, rate, { compact: c })
  const days = Number(range)

  const cur = useMemo(() => lib.daily.slice(-days), [lib.daily, days])
  const prev = useMemo(() => lib.daily.slice(-days * 2, -days), [lib.daily, days])
  const S = sumDays(cur)
  const P = sumDays(prev)
  const rpm = S.views ? (S.revenue / S.views) * 1000 : 0

  // 90/365 kunda haftalik yig'amiz — grafik o'qiladigan bo'lsin.
  const chart = useMemo(() => {
    const bucket = days > 90 ? 7 : 1
    const out: { date: string; iso: string; platform: number; external: number; revenue: number; potential: number }[] = []
    for (let i = 0; i < cur.length; i += bucket) {
      const part = cur.slice(i, i + bucket)
      const s = sumDays(part)
      out.push({ date: dayMonth(new Date(part[0].date)), iso: part[0].date, platform: s.platform, external: s.external, revenue: +s.revenue.toFixed(2), potential: +s.potential.toFixed(2) })
    }
    return out
  }, [cur, days])

  const marks = VIEW_COUNT_CHANGES.map((m) => ({ ...m, x: chart.find((c) => c.iso >= m.date)?.date })).filter((m) => m.x && chart[0]?.iso <= m.date)

  // Muhim: `since` faqat useMemo ichida — aks holda har renderda yangi massiv jadvalni cheksiz qayta chizdiradi.
  const vids = useMemo(() => {
    const since = Date.now() - days * 864e5
    const qq = q.trim().toLowerCase()
    return lib.videos.filter(
      (v) => (src === 'all' || v.source === src) && (!qq || v.title.toLowerCase().includes(qq)) && (days >= 365 || Date.parse(v.publishedAt) >= since),
    )
  }, [lib.videos, src, q, days])

  const perChannel = state.channels
    .filter((c) => ch === 'all' || c.id === ch)
    .map((c) => {
      const s = sumDays(lib.byChannel[c.id]?.daily.slice(-days) ?? [])
      return { c, s, real: lib.byChannel[c.id]?.real }
    })

  const columns = useMemo<ColumnDef<Video>[]>(
    () => [
      {
        id: 'title',
        header: 'Video',
        accessorFn: (v) => v.title,
        cell: ({ row: { original: v } }) => (
          <div className="flex min-w-60 items-center gap-3">
            <VideoThumb video={v} className="w-16" />
            <div className="min-w-0">
              <p className="max-w-72 truncate font-medium">{v.title}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {v.kind === 'short' ? 'Shorts' : 'Video'} · {tc(v.duration)} · {dayMonth(new Date(v.publishedAt))}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'source',
        header: 'Manba',
        accessorFn: (v) => v.source,
        cell: ({ row: { original: v } }) => (
          <span className={cn('rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap', v.source === 'platform' ? 'border-chart-1/40 bg-chart-1/12 text-chart-1' : 'border-chart-2/40 bg-chart-2/10 text-chart-2')}>
            {v.source === 'platform' ? 'Platforma' : 'Tashqi'}
          </span>
        ),
      },
      { id: 'views', header: "Ko'rish", accessorFn: (v) => v.views, cell: ({ getValue }) => <span className="font-mono text-xs tabular">{compact(getValue<number>())}</span> },
      { id: 'hours', header: 'Soat', accessorFn: (v) => v.watchHours, cell: ({ getValue }) => <span className="font-mono text-xs tabular">{compact(Math.round(getValue<number>()))}</span> },
      { id: 'revenue', header: 'Daromad', accessorFn: (v) => v.revenue, cell: ({ getValue }) => <span className="font-mono text-xs tabular">{$(getValue<number>(), true)}</span> },
      {
        id: 'rpm',
        header: 'RPM',
        accessorFn: (v) => (v.views ? (v.revenue / v.views) * 1000 : 0),
        cell: ({ getValue }) => <span className="font-mono text-xs text-muted-foreground tabular">{$(getValue<number>())}</span>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currency, rate],
  )
  const [sorting, setSorting] = useState<SortingState>([{ id: 'views', desc: true }])
  const table = useReactTable({ data: vids, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getRowId: (r) => r.id, autoResetAll: false })
  const [limit, setLimit] = useState(25)
  const rows = table.getRowModel().rows

  const exportCsv = () =>
    downloadCsv(`statistika-${range}k.csv`, [
      ['Video', 'Kanal', 'Turi', 'Manba', 'Sana', "Ko'rish", 'Soat', 'Daromad USD', 'YouTube ID'],
      ...rows.map(({ original: v }) => [
        v.title,
        state.channels.find((c) => c.id === v.channelId)?.name ?? '',
        v.kind,
        v.source,
        v.publishedAt.slice(0, 10),
        v.views,
        v.watchHours.toFixed(1),
        v.revenue.toFixed(2),
        v.ytId ?? '',
      ]),
    ])

  const share = S.views ? Math.round((S.platform / S.views) * 100) : 0

  return (
    <div className="space-y-6">
      <PageHeader title="Statistika">
        <ChannelSelect value={ch} onChange={setCh} />
        <CurrencyToggle />
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangeToggle value={range} onChange={setRange} />
        <span className="font-mono text-[11px] text-muted-foreground">{Object.values(lib.byChannel).some((d) => d.real) ? 'YouTube API' : 'Demo ma’lumot'}</span>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-2 divide-x divide-y md:grid-cols-3 md:divide-y-0 xl:grid-cols-6 [&>*]:border-border">
          <Kpi label="Ko'rishlar" value={compact(S.views)} sub={<Delta now={S.views} prev={P.views} />} />
          <Kpi label="Platforma orqali" value={compact(S.platform)} sub={`${share}% ulush`} />
          <Kpi label="Tashqi" value={compact(S.external)} sub={`${100 - share}% ulush`} />
          <Kpi label="Daromad" value={$(S.revenue, true)} sub={<Delta now={S.revenue} prev={P.revenue} />} />
          <Kpi label="RPM" value={$(rpm)} sub="1000 ko‘rishga" />
          <Kpi label="Tomosha soati" value={compact(Math.round(S.watchHours))} sub={`+${compact(S.subs)} obunachi`} />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Ko'rishlar: platforma va tashqi</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={viewsCfg} className="aspect-auto h-64 w-full">
              <AreaChart data={chart} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} strokeDasharray="2 4" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={36} className="font-mono" />
                <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v) => compact(v)} className="font-mono" />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
                {marks.map((m) => (
                  <ReferenceLine key={m.date} x={m.x} stroke="var(--foreground)" strokeDasharray="3 3" label={{ value: m.label, position: 'insideTopRight', fontSize: 10, fill: 'var(--muted-foreground)' }} />
                ))}
                <Area isAnimationActive={false} dataKey="external" stackId="v" type="monotone" stroke="var(--color-external)" fill="var(--color-external)" fillOpacity={0.15} strokeWidth={1.25} />
                <Area isAnimationActive={false} dataKey="platform" stackId="v" type="monotone" stroke="var(--color-platform)" fill="var(--color-platform)" fillOpacity={0.25} strokeWidth={1.5} />
                <ChartLegend content={<ChartLegendContent />} />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Daromad</CardTitle>
            <CardAction className="font-mono text-xs text-muted-foreground">{$(S.potential, true)} salohiyat</CardAction>
          </CardHeader>
          <CardContent>
            <ChartContainer config={revCfg} className="aspect-auto h-64 w-full">
              <ComposedChart data={chart} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} strokeDasharray="2 4" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={36} className="font-mono" />
                <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v) => (currency === 'USD' ? `$${compact(Math.round(v))}` : compact(Math.round(v * rate)))} className="font-mono" />
                <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(v, n) => `${revCfg[n as keyof typeof revCfg]?.label}: ${$(Number(v))}`} />} />
                <Bar isAnimationActive={false} dataKey="revenue" fill="var(--color-revenue)" radius={2} />
                <Line isAnimationActive={false} dataKey="potential" type="monotone" stroke="var(--color-potential)" strokeDasharray="4 3" dot={false} strokeWidth={1.25} />
                <ChartLegend content={<ChartLegendContent />} />
              </ComposedChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {['Kanal', 'Monetizatsiya', "Ko'rish", 'Platforma', 'Daromad', 'RPM', 'Manba'].map((h) => (
                <TableHead key={h} className="h-10 text-xs first:pl-4">
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {perChannel.map(({ c, s, real }) => (
              <TableRow key={c.id}>
                <TableCell className="py-3 pl-4 font-medium">{c.name}</TableCell>
                <TableCell className="text-muted-foreground">{monetizationLabel[c.monetization]}</TableCell>
                <TableCell className="font-mono text-xs tabular">{compact(s.views)}</TableCell>
                <TableCell className="font-mono text-xs tabular">{s.views ? Math.round((s.platform / s.views) * 100) : 0}%</TableCell>
                <TableCell className="font-mono text-xs tabular">{$(s.revenue, true)}</TableCell>
                <TableCell className="font-mono text-xs tabular">{$(s.views ? (s.revenue / s.views) * 1000 : 0)}</TableCell>
                <TableCell className="font-mono text-[11px] text-muted-foreground">{real ? 'API' : 'demo'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Videolar <span className="font-mono text-sm font-normal text-muted-foreground">{vids.length}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish" className="h-8 w-44" aria-label="Video qidirish" />
            <Tabs value={src} onValueChange={(v) => setSrc(v as Src)}>
              <TabsList>
                <TabsTrigger value="all">Hammasi</TabsTrigger>
                <TabsTrigger value="platform">Platforma</TabsTrigger>
                <TabsTrigger value="external">Tashqi</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download /> CSV
            </Button>
          </div>
        </div>
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id} className="hover:bg-transparent">
                  {hg.headers.map((h) => (
                    <TableHead key={h.id} className="h-10 text-xs first:pl-4">
                      <button type="button" className="inline-flex items-center gap-1" onClick={h.column.getToggleSortingHandler()}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {{ asc: '↑', desc: '↓' }[h.column.getIsSorted() as string] ?? ''}
                      </button>
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((r) => (
                <TableRow key={r.id}>
                  {r.getVisibleCells().map((c) => (
                    <TableCell key={c.id} className="py-2.5 first:pl-4">
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-28 text-center text-muted-foreground">
                    Bo'sh
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {rows.length > limit && (
            <div className="border-t p-2 text-center">
              <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + 50)}>
                Yana {Math.min(50, rows.length - limit)} ta
              </Button>
            </div>
          )}
        </Card>
      </section>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        24-avgustdan uzun videolar ko'rishi 1-kadrdan, 16-noyabrdan TV'dagi birgalikda ko'rish (co-view) ham hisoblanadi. Daromad va YPP talablari bu o'zgarishdan ta'sirlanmaydi.
      </p>
    </div>
  )
}
