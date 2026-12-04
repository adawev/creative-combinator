import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Flame, Pause, Play } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Toggle } from '@/components/ui/toggle'
import { FrameArt, PageHeader, VideoThumb } from '@/components/bits'
import { ChannelSelect, CurrencyToggle } from '@/components/filters'
import { compact, dayMonth, tc } from '@/lib/format'
import { money } from '@/lib/money'
import { seedOf, type Video } from '@/lib/library'
import { useLibrary } from '@/lib/use-library'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

// Video devor: bitta sahifada yuzlab-minglab video. Faqat ko'rinib turgan qatorlar chiziladi (virtual ro'yxat).

const SIZES = { xs: 44, s: 72, m: 112, l: 168 } as const
type Size = keyof typeof SIZES
type Sort = 'new' | 'views' | 'revenue'
type Kind = 'all' | 'short' | 'long'
type Src = 'all' | 'platform' | 'external'
const GAP = 4

const Tile = memo(function Tile({ v, size, heat, onOpen }: { v: Video; size: Size; heat: number | null; onOpen: (v: Video) => void }) {
  const small = size === 'xs'
  return (
    <button
      type="button"
      onClick={() => onOpen(v)}
      title={`${v.title} · ${compact(v.views)}`}
      className="group relative aspect-[9/16] w-full overflow-hidden rounded-[3px] bg-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-foreground"
    >
      {v.thumb ? <img src={v.thumb} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]" /> : <FrameArt seed={seedOf(v.id) % 997} vertical />}
      {heat !== null && <div className="absolute inset-0 bg-black" style={{ opacity: 0.82 - heat * 0.82 }} />}
      {v.source === 'platform' && <span className="absolute top-1 left-1 size-2 rounded-full bg-primary ring-2 ring-white/80" role="img" aria-label="Platforma orqali" />}
      {!small && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 pt-6 pb-1 text-left text-white">
          <span className="block tabular-nums text-[11px] leading-none">{compact(v.views)}</span>
          {size === 'l' && <span className="mt-1 line-clamp-2 block text-xs leading-tight font-medium">{v.title}</span>}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 ring-foreground transition group-hover:ring-2" />
    </button>
  )
})

export function Wall() {
  const { state } = useStore()
  const [ch, setCh] = useState('all')
  const [size, setSize] = useState<Size>('s')
  const [sort, setSort] = useState<Sort>('new')
  const [kind, setKind] = useState<Kind>('all')
  const [src, setSrc] = useState<Src>('all')
  const [heatOn, setHeatOn] = useState(false)
  const [open, setOpen] = useState<Video | null>(null)
  const [auto, setAuto] = useState(false)
  const lib = useLibrary(ch)
  const { currency, rate } = state.settings

  const list = useMemo(() => {
    const l = lib.videos.filter((v) => (kind === 'all' || v.kind === kind) && (src === 'all' || v.source === src))
    const key: Record<Sort, (v: Video) => number> = { new: (v) => Date.parse(v.publishedAt), views: (v) => v.views, revenue: (v) => v.revenue }
    return [...l].sort((a, b) => key[sort](b) - key[sort](a))
  }, [lib.videos, kind, src, sort])

  const maxLog = useMemo(() => Math.log10(Math.max(10, ...list.map((v) => v.views))), [list])
  const heat = (v: Video) => (heatOn ? Math.max(0, Math.min(1, Math.log10(Math.max(1, v.views)) / maxLog)) : null)

  const totals = useMemo(
    () => list.reduce((s, v) => ({ views: s.views + v.views, revenue: s.revenue + v.revenue, platform: s.platform + (v.source === 'platform' ? 1 : 0) }), { views: 0, revenue: 0, platform: 0 }),
    [list],
  )

  // "Jonli" hisoblagich — ko'rishlar o'sib borayotgandek (oxirgi 7 kun sur'atida).
  const perSec = useMemo(() => lib.daily.slice(-7).reduce((s, d) => s + d.views, 0) / (7 * 86400), [lib.daily])
  const [live, setLive] = useState(0)
  useEffect(() => {
    setLive(0)
    const t = setInterval(() => setLive((x) => x + perSec), 1000)
    return () => clearInterval(t)
  }, [perSec, ch])

  // Virtual setka
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [view, setView] = useState({ top: 0, h: 800 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    const onScroll = () => {
      const r = el.getBoundingClientRect()
      setView({ top: -r.top, h: window.innerHeight })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      ro.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const tileW = SIZES[size]
  const cols = Math.max(1, Math.floor((width + GAP) / (tileW + GAP)))
  const cellW = (width - GAP * (cols - 1)) / cols
  const rowH = (cellW * 16) / 9 + GAP
  const rows = Math.ceil(list.length / cols)
  const first = Math.max(0, Math.floor(view.top / rowH) - 2)
  const last = Math.min(rows, Math.ceil((view.top + view.h) / rowH) + 2)

  // Avtopilot: devor bo'ylab sekin aylanib chiqadi (Abondy uslubidagi namoyish).
  useEffect(() => {
    if (!auto) return
    const t = setInterval(() => {
      const bottom = document.documentElement.scrollHeight - window.innerHeight
      if (window.scrollY >= bottom - 2) window.scrollTo({ top: 0 })
      else window.scrollBy({ top: 2 })
    }, 16)
    const stop = () => setAuto(false)
    window.addEventListener('wheel', stop, { once: true })
    window.addEventListener('touchstart', stop, { once: true })
    return () => {
      clearInterval(t)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
    }
  }, [auto])

  return (
    <div className="space-y-5">
      <PageHeader title="Video devor">
        <ChannelSelect value={ch} onChange={setCh} />
        <CurrencyToggle />
      </PageHeader>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-2 divide-x md:grid-cols-4">
          {[
            ['Videolar', list.length.toLocaleString('ru-RU')],
            ["Ko‘rishlar", compact(Math.round(totals.views + live))],
            ['Platforma orqali', `${totals.platform.toLocaleString('ru-RU')} ta`],
            ['Daromad', money(totals.revenue, currency, rate, { compact: true })],
          ].map(([l, v], i) => (
            <div key={l} className={cn('p-4', i > 1 && 'border-t md:border-t-0')}>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {l}
                {i === 1 && <span className="size-1.5 animate-pulse rounded-full bg-destructive" role="img" aria-label="jonli" />}
              </p>
              <p className="mt-1 font-heading text-2xl font-semibold tabular">{v}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="sticky top-14 z-[5] -mx-1 flex flex-wrap items-center gap-2 bg-background/90 px-1 py-2 backdrop-blur">
        <ToggleGroup type="single" variant="outline" size="sm" value={kind} onValueChange={(v) => v && setKind(v as Kind)} aria-label="Turi">
          <ToggleGroupItem value="all">Hammasi</ToggleGroupItem>
          <ToggleGroupItem value="short">Shorts</ToggleGroupItem>
          <ToggleGroupItem value="long">Uzun</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup type="single" variant="outline" size="sm" value={src} onValueChange={(v) => v && setSrc(v as Src)} aria-label="Manba">
          <ToggleGroupItem value="all">Barcha manba</ToggleGroupItem>
          <ToggleGroupItem value="platform">Platforma</ToggleGroupItem>
          <ToggleGroupItem value="external">Tashqi</ToggleGroupItem>
        </ToggleGroup>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger size="sm" className="w-36" aria-label="Saralash">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="new">Yangilari</SelectItem>
            <SelectItem value="views">Ko‘p ko‘rilgan</SelectItem>
            <SelectItem value="revenue">Ko‘p daromad</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <Toggle variant="outline" size="sm" pressed={heatOn} onPressedChange={setHeatOn} aria-label="Issiqlik xaritasi">
            <Flame /> Issiqlik
          </Toggle>
          <Button variant="outline" size="sm" onClick={() => setAuto((a) => !a)} aria-pressed={auto}>
            {auto ? <Pause /> : <Play />} Avtopilot
          </Button>
          <ToggleGroup type="single" variant="outline" size="sm" value={size} onValueChange={(v) => v && setSize(v as Size)} aria-label="O‘lcham">
            <ToggleGroupItem value="xs" className="tabular-nums">
              XS
            </ToggleGroupItem>
            <ToggleGroupItem value="s" className="tabular-nums">
              S
            </ToggleGroupItem>
            <ToggleGroupItem value="m" className="tabular-nums">
              M
            </ToggleGroupItem>
            <ToggleGroupItem value="l" className="tabular-nums">
              L
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div ref={box} className="relative w-full" style={{ height: Math.max(rowH * rows - GAP, 120) }}>
        {Array.from({ length: Math.max(0, last - first) }, (_, k) => {
          const r = first + k
          return (
            <div key={r} className="absolute inset-x-0 grid" style={{ top: r * rowH, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: GAP }}>
              {list.slice(r * cols, r * cols + cols).map((v) => (
                <Tile key={v.id} v={v} size={size} heat={heat(v)} onOpen={setOpen} />
              ))}
            </div>
          )
        })}
        {list.length === 0 && <p className="py-16 text-center text-sm text-muted-foreground">Video topilmadi</p>}
      </div>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6 font-heading text-lg leading-snug">{open.title}</DialogTitle>
              </DialogHeader>
              <div className="flex gap-4">
                <VideoThumb video={open} vertical className="w-28" />
                <dl className="grid flex-1 grid-cols-2 content-start gap-x-3 gap-y-2 text-sm">
                  {[
                    ['Kanal', state.channels.find((c) => c.id === open.channelId)?.name ?? '—'],
                    ['Manba', open.source === 'platform' ? 'Platforma' : 'Tashqi'],
                    ['Turi', open.kind === 'short' ? 'Shorts' : 'Uzun video'],
                    ['Davomiylik', tc(open.duration)],
                    ['Chiqqan', dayMonth(new Date(open.publishedAt))],
                    ["Ko‘rish", compact(open.views)],
                    ['Layk', compact(open.likes)],
                    ['Izoh', compact(open.comments)],
                    ['Tomosha soati', compact(Math.round(open.watchHours))],
                    ['Daromad', money(open.revenue, currency, rate)],
                    ['RPM', money(open.views ? (open.revenue / open.views) * 1000 : 0, currency, rate)],
                    ['Salohiyat', money(open.potential, currency, rate)],
                  ].map(([k, v]) => (
                    <div key={k} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="truncate tabular-nums text-xs">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              {open.ytId && (
                <Button asChild variant="outline" className="w-full">
                  <a href={`https://studio.youtube.com/video/${open.ytId}/analytics`} target="_blank" rel="noreferrer">
                    <ExternalLink /> YouTube Studio’da ochish
                  </a>
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
