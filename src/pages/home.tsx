import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Scissors } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardAction } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Timeline } from '@/components/timeline'
import { ClipCard, PageHeader, StatusBadge, Thumb } from '@/components/bits'
import { compact, dayMonth, tc, when } from '@/lib/format'
import { useStore } from '@/lib/store'
import { useLibrary } from '@/lib/use-library'
import { sumDays } from '@/lib/library'
import { money } from '@/lib/money'

const chartConfig = { views: { label: "Ko‘rishlar", color: 'var(--chart-1)' } } satisfies ChartConfig

export function Home() {
  const { state } = useStore()
  const [range, setRange] = useState('30')
  const lib = useLibrary('all')
  const data = useMemo(() => lib.daily.slice(-Number(range)).map((d) => ({ date: dayMonth(new Date(d.date)), views: d.views })), [lib.daily, range])
  const s30 = sumDays(lib.daily.slice(-30))
  const { currency, rate } = state.settings

  const live = state.jobs.find((j) => j.kind === 'shorts' && (j.status === 'analyzing' || j.status === 'cutting'))
  const next = state.jobs
    .filter((j) => j.status === 'scheduled' && j.at)
    .sort((a, b) => a.at!.localeCompare(b.at!))
    .slice(0, 4)
  const recentClips = state.jobs
    .filter((j) => j.kind === 'shorts' && j.status === 'done')
    .flatMap((j) => j.clips ?? [])
    .slice(0, 6)

  const kpis = [
    { label: "Ko‘rishlar · 30 kun", value: compact(s30.views) },
    { label: 'Daromad · 30 kun', value: money(s30.revenue, currency, rate, { compact: true }) },
    { label: 'Obunachilar', value: compact(state.channels.reduce((s, c) => s + c.subs, 0)) },
    { label: 'Navbatda', value: state.jobs.filter((j) => j.status !== 'done' && j.status !== 'failed').length },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="Bosh sahifa" />

      {/* Hozir kesilayotgan video — kesish lentasi */}
      <Card className="gap-0 overflow-hidden py-0">
        {live ? (
          <div className="p-5 md:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <h2 className="min-w-0 truncate text-xl font-semibold md:text-2xl" title={live.title}>
                {live.title}
              </h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {tc((live.progress / 100) * live.duration)} / {tc(live.duration)}
                </span>
                <StatusBadge status={live.status} />
              </div>
            </div>
            <Timeline duration={live.duration} clips={live.clips ?? []} playhead={live.progress / 100} scanning={live.status === 'analyzing'} />
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                <span className="text-foreground tabular-nums">{live.clips?.length ?? 0}</span> ta shorts
              </span>
              <Button asChild variant="ghost" size="sm">
                <Link to="/navbat">
                  Navbatni ochish
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-4 p-6 md:flex-row md:items-center">
            <div className="flex-1">
              <h2 className="text-xl font-semibold">Uzun videodan Shorts yasang</h2>
              <p className="mt-1 text-sm text-muted-foreground">Video yuklang — eng kuchli lahzalar vertikal kliplarga aylanadi.</p>
            </div>
            <Button asChild>
              <Link to="/shorts">
                <Scissors /> Video tanlash
              </Link>
            </Button>
          </div>
        )}
        <div className="grid grid-cols-2 border-t md:grid-cols-4">
          {kpis.map((k, i) => (
            <div key={k.label} className={`p-5 ${i % 2 ? 'border-l' : ''} ${i > 1 ? 'border-t md:border-t-0' : ''} ${i === 2 ? 'md:border-l' : ''}`}>
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-2 truncate font-heading text-2xl font-semibold tabular md:text-3xl">{k.value}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <Link to="/studio/statistika" className="underline-offset-4 hover:underline">
                Ko‘rishlar
              </Link>
            </CardTitle>
            <CardAction>
              <ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => v && setRange(v)}>
                <ToggleGroupItem value="7">7 kun</ToggleGroupItem>
                <ToggleGroupItem value="30">30 kun</ToggleGroupItem>
                <ToggleGroupItem value="90">90 kun</ToggleGroupItem>
              </ToggleGroup>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
              <AreaChart data={data} margin={{ left: 0, right: 0 }}>
                <defs>
                  <linearGradient id="fillViews" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-views)" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="var(--color-views)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="2 4" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={40} className="tabular-nums" />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
                <Area isAnimationActive={false} dataKey="views" type="monotone" stroke="var(--color-views)" strokeWidth={1.5} fill="url(#fillViews)" />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Keyingi</CardTitle>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link to="/jadval">Jadval</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            {next.map((j) => (
              <div key={j.id} className="flex items-center gap-3">
                <Thumb job={j} className="w-16" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{j.title}</p>
                  <p className="tabular-nums text-xs text-muted-foreground">{when(j.at!)}</p>
                </div>
              </div>
            ))}
            {next.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Jadval bo‘sh</p>}
          </CardContent>
        </Card>
      </div>

      {recentClips.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">So‘nggi shorts</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/navbat">Hammasi</Link>
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {recentClips.map((c, i) => (
              <ClipCard key={c.id} clip={c} index={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
