import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { BarChart3, Captions, ExternalLink, Globe, Link2, Lock, MessageSquare, Pencil, Plus, Search, ThumbsUp } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PageHeader, VideoThumb } from '@/components/bits'
import { ChannelSelect, downloadCsv } from '@/components/filters'
import { CreateButton } from '@/components/studio/create-button'
import { usePlaylists } from '@/components/studio/details-form'
import { compact, dayMonth, tc, when } from '@/lib/format'
import { money } from '@/lib/money'
import { sumDays, type Video } from '@/lib/library'
import { useLibrary } from '@/lib/use-library'
import { demoComments, LANGUAGES, metaFor, privacyLabel, type Privacy } from '@/lib/studio'
import { uid, useStore, type Channel } from '@/lib/store'
import { listComments, replyComment, updateVideo, uploadCaption, type Comment } from '@/lib/youtube'
import { toUploadMeta } from '@/lib/studio-actions'
import { cn } from '@/lib/utils'

const privacyIcon: Record<Privacy, typeof Globe> = { public: Globe, unlisted: Link2, private: Lock }
const privacyTone: Record<Privacy, string> = { public: 'text-success-ink', unlisted: 'text-info-ink', private: 'text-muted-foreground' }

// Studio sahifalarida tanlangan kanal — sahifalar orasida saqlanadi.
function useStudioChannel() {
  const [ch, setCh] = useState(() => sessionStorage.getItem('cc-studio-ch') ?? 'all')
  useEffect(() => sessionStorage.setItem('cc-studio-ch', ch), [ch])
  return [ch, setCh] as const
}

export const videoHref = (v: Video) => `/studio/video/${encodeURIComponent(v.id)}`

// ======================= Panel (Dashboard) =======================

export function StudioDashboard() {
  const { state } = useStore()
  const [ch, setCh] = useStudioChannel()
  const lib = useLibrary(ch)
  const { currency, rate } = state.settings
  const s28 = sumDays(lib.daily.slice(-28))
  const p28 = sumDays(lib.daily.slice(-56, -28))
  const latest = useMemo(() => [...lib.videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0], [lib.videos])
  const top = useMemo(() => {
    const since = Date.now() - 28 * 864e5
    return lib.videos.filter((v) => Date.parse(v.publishedAt) > since).sort((a, b) => b.views - a.views).slice(0, 4)
  }, [lib.videos])
  const comments = useMemo(() => demoComments(lib.videos.slice(0, 40), 2).slice(0, 4), [lib.videos])
  const subs = state.channels.filter((c) => ch === 'all' || c.id === ch).reduce((s, c) => s + c.subs, 0)
  const pct = (a: number, b: number) => (b ? `${a >= b ? '↑' : '↓'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : '')

  return (
    <div className="space-y-6">
      <PageHeader title="Kanal paneli">
        <ChannelSelect value={ch} onChange={setCh} />
        <CreateButton channelId={ch} />
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>So‘nggi video</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {latest ? (
              <>
                <VideoThumb video={latest} className="w-full" />
                <p className="line-clamp-2 font-medium">{latest.title}</p>
                <dl className="space-y-1.5 text-sm">
                  {[
                    ["Ko‘rishlar", compact(latest.views)],
                    ['Tomosha soati', compact(Math.round(latest.watchHours))],
                    ['Layklar', compact(latest.likes)],
                    ['Daromad', money(latest.revenue, currency, rate)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="tabular-nums text-xs">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to={videoHref(latest)}>Video analitikasi</Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link to={`${videoHref(latest)}?tab=comments`}>Izohlar</Link>
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Hali video yo‘q</p>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Kanal statistikasi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground">Obunachilar</p>
              <p className="font-heading text-3xl font-semibold tabular">{subs.toLocaleString('ru-RU')}</p>
              <p className="tabular-nums text-xs text-muted-foreground">+{compact(s28.subs)} so‘nggi 28 kunda</p>
            </div>
            <div className="space-y-1.5 border-t pt-3 text-sm">
              <p className="text-xs font-medium">Xulosa · 28 kun</p>
              {[
                ["Ko‘rishlar", compact(s28.views), pct(s28.views, p28.views)],
                ['Tomosha soati', compact(Math.round(s28.watchHours)), pct(s28.watchHours, p28.watchHours)],
                ['Platforma orqali', compact(s28.platform), s28.views ? `${Math.round((s28.platform / s28.views) * 100)}%` : ''],
                ['Taxminiy daromad', money(s28.revenue, currency, rate, { compact: true }), pct(s28.revenue, p28.revenue)],
              ].map(([k, v, d]) => (
                <div key={k} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="tabular-nums text-xs">
                    {v} <span className="text-muted-foreground">{d}</span>
                  </span>
                </div>
              ))}
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/studio/statistika">Statistikaga o‘tish</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Ijodkor yangiliklari</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {[
              ['16-noyabr', 'TV’da birgalikda ko‘rish (co-view) endi ko‘rishlar soniga qo‘shiladi. Daromad va YPP talablari o‘zgarmaydi.'],
              ['4–5-fevral', 'Tashkent Content Market (TCM 2027). Fuqarolar uchun ro‘yxat 2026-yil oxirigacha bepul — tcm.uz.'],
              ['YPP', 'O‘zbekistonda YouTube hamkorlik dasturi hali ochilmagan — Daromad bo‘limida salohiyatni kuzating.'],
            ].map(([t, d]) => (
              <div key={t} className="border-l-2 border-primary pl-3">
                <p className="tabular-nums text-xs text-muted-foreground">{t}</p>
                <p>{d}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle>Eng yaxshi kontent · 28 kun</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {top.map((v, i) => (
              <Link key={v.id} to={videoHref(v)} className="flex items-center gap-3 rounded-md p-2 hover:bg-muted/50">
                <span className="w-4 tabular-nums text-xs text-muted-foreground">{i + 1}</span>
                <VideoThumb video={v} className="w-20" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{v.title}</span>
                <span className="tabular-nums text-xs">{compact(v.views)}</span>
              </Link>
            ))}
            {!top.length && <p className="text-sm text-muted-foreground">So‘nggi 28 kunda video yo‘q</p>}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>So‘nggi izohlar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {comments.map((c) => (
              <div key={c.id} className="flex gap-2.5 text-sm">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{c.author[0]}</span>
                <div className="min-w-0">
                  <p className="text-xs">
                    <span className="font-medium">{c.author}</span> <span className="text-muted-foreground">· {when(c.at)}</span>
                  </p>
                  <p className="line-clamp-2">{c.text}</p>
                </div>
              </div>
            ))}
            <Button asChild variant="outline" size="sm">
              <Link to="/studio/izohlar">Barcha izohlar</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ======================= Kontent =======================

type Tab = 'videos' | 'shorts' | 'playlists'
const PER = [10, 30, 50]

export function StudioContent() {
  const { state, dispatch } = useStore()
  const navigate = useNavigate()
  const [ch, setCh] = useStudioChannel()
  const lib = useLibrary(ch)
  const [tab, setTab] = useState<Tab>('videos')
  const [q, setQ] = useState('')
  const [vis, setVis] = useState<'all' | Privacy>('all')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [per, setPer] = useState(30)
  const [page, setPage] = useState(0)
  const { currency, rate } = state.settings

  const rows = useMemo(() => {
    const qq = q.trim().toLowerCase()
    return lib.videos
      .filter((v) => (tab === 'shorts' ? v.kind === 'short' : v.kind === 'long'))
      .map((v) => ({ v, m: metaFor(v, state.videoMeta[v.id]) }))
      .filter(({ v, m }) => (!qq || v.title.toLowerCase().includes(qq) || m.description.toLowerCase().includes(qq)) && (vis === 'all' || m.privacy === vis))
      .sort((a, b) => b.v.publishedAt.localeCompare(a.v.publishedAt))
  }, [lib.videos, tab, q, vis, state.videoMeta])

  useEffect(() => {
    setPage(0)
    setSel(new Set())
  }, [tab, q, vis, ch])

  const pageRows = rows.slice(page * per, page * per + per)
  const allSel = pageRows.length > 0 && pageRows.every((r) => sel.has(r.v.id))
  const chOf = (v: Video) => state.channels.find((c) => c.id === v.channelId)

  const setPrivacy = async (p: Privacy) => {
    const ids = [...sel]
    let fail = 0
    for (const id of ids) {
      const r = rows.find((x) => x.v.id === id)
      if (!r) continue
      const c = chOf(r.v)
      try {
        if (c?.real && c.ytId && r.v.ytId) await updateVideo(c.ytId, r.v.ytId, toUploadMeta({ ...r.m, privacy: p, publishAt: undefined }))
        dispatch({ type: 'patchVideo', id, meta: { privacy: p, publishAt: undefined } })
      } catch {
        fail++
      }
    }
    toast[fail ? 'warning' : 'success'](fail ? `${ids.length - fail} ta o‘zgardi, ${fail} ta xato` : `${ids.length} ta video: ${privacyLabel[p]}`)
    setSel(new Set())
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Kanal kontenti">
        <ChannelSelect value={ch} onChange={setCh} />
        <Button asChild variant="outline">
          <Link to="/joylash">Ommaviy yuklash</Link>
        </Button>
        <CreateButton channelId={ch} />
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger filter value="videos">Videolar</TabsTrigger>
          <TabsTrigger filter value="shorts">Shorts</TabsTrigger>
          <TabsTrigger filter value="playlists">Pleylistlar</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'playlists' ? (
        <Playlists ch={ch} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtr" aria-label="Kontentni qidirish" className="h-8 w-56 pl-8" />
            </div>
            <Select value={vis} onValueChange={(v) => setVis(v as typeof vis)}>
              <SelectTrigger size="sm" className="w-40" aria-label="Ko‘rinish filtri">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Barcha ko‘rinish</SelectItem>
                {(Object.keys(privacyLabel) as Privacy[]).map((p) => (
                  <SelectItem key={p} value={p}>
                    {privacyLabel[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sel.size > 0 && (
              <div className="ml-auto flex items-center gap-2 rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground">
                <span className="tabular-nums text-xs">{sel.size} tanlandi</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="secondary" className="h-7">
                      Ko‘rinishni o‘zgartirish
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {(Object.keys(privacyLabel) as Privacy[]).map((p) => (
                      <DropdownMenuItem key={p} onClick={() => setPrivacy(p)}>
                        {privacyLabel[p]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7"
                  onClick={() =>
                    downloadCsv('kontent.csv', [
                      ['Sarlavha', "Ko‘rinish", 'Sana', "Ko‘rish", 'Izoh', 'Layk', 'Daromad USD', 'YouTube ID'],
                      ...rows.filter((r) => sel.has(r.v.id)).map(({ v, m }) => [v.title, m.privacy, v.publishedAt.slice(0, 10), v.views, v.comments, v.likes, v.revenue.toFixed(2), v.ytId ?? '']),
                    ])
                  }
                >
                  CSV
                </Button>
              </div>
            )}
          </div>

          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10 pl-4">
                    <Checkbox
                      aria-label="Hammasini tanlash"
                      checked={allSel}
                      onCheckedChange={(c) => setSel(c ? new Set([...sel, ...pageRows.map((r) => r.v.id)]) : new Set([...sel].filter((id) => !pageRows.some((r) => r.v.id === id))))}
                    />
                  </TableHead>
                  {['Video', "Ko‘rinish", 'Cheklovlar', 'Sana', "Ko‘rishlar", 'Izohlar', 'Layklar', 'Daromad'].map((h) => (
                    <TableHead key={h} className="h-10 text-xs">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map(({ v, m }) => {
                  const P = privacyIcon[m.privacy]
                  const scheduled = m.publishAt && Date.parse(m.publishAt) > Date.now()
                  // Dislike soni API'da yopiq (2021) — ko'rsatkich: layklar / ko'rishlar
                  const likePct = v.views ? Math.min(100, (v.likes / v.views) * 100) : 0
                  return (
                    <TableRow key={v.id} data-state={sel.has(v.id) ? 'selected' : undefined} className="group">
                      <TableCell className="pl-4">
                        <Checkbox
                          aria-label={`${v.title} — tanlash`}
                          checked={sel.has(v.id)}
                          onCheckedChange={(c) => {
                            const n = new Set(sel)
                            if (c) n.add(v.id)
                            else n.delete(v.id)
                            setSel(n)
                          }}
                        />
                      </TableCell>
                      <TableCell className="py-2.5">
                        <div className="flex min-w-72 items-start gap-3">
                          <button type="button" className="relative shrink-0" onClick={() => navigate(videoHref(v))} tabIndex={-1} aria-hidden>
                            <span aria-hidden>
                              <VideoThumb video={{ ...v, thumb: m.thumb ?? v.thumb }} className="w-28" />
                            </span>
                            <span aria-hidden className="absolute right-1 bottom-1 rounded bg-black/80 px-1 tabular-nums text-[11px] text-white">{tc(v.duration)}</span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <Link to={videoHref(v)} className="line-clamp-1 max-w-80 font-medium hover:underline">
                              {m.title}
                            </Link>
                            <p className="line-clamp-1 max-w-80 text-xs text-muted-foreground group-hover:hidden">{m.description.split('\n')[0] || 'Tavsif qo‘shing'}</p>
                            <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                              {[
                                [Pencil, 'Tafsilotlar', ''],
                                [BarChart3, 'Analitika', '?tab=analytics'],
                                [MessageSquare, 'Izohlar', '?tab=comments'],
                              ].map(([I, l, t]) => {
                                const Icon = I as typeof Pencil
                                return (
                                  <Button key={l as string} asChild variant="ghost" size="icon" className="size-7" title={l as string}>
                                    <Link to={`${videoHref(v)}${t}`} aria-label={l as string}>
                                      <Icon className="size-3.5" />
                                    </Link>
                                  </Button>
                                )
                              })}
                              {v.ytId && (
                                <Button asChild variant="ghost" size="icon" className="size-7" title="YouTube’da ko‘rish">
                                  <a href={`https://youtu.be/${v.ytId}`} target="_blank" rel="noreferrer" aria-label="YouTube’da ko‘rish">
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                          <P className={cn('size-3.5', scheduled ? 'text-warning-ink' : privacyTone[m.privacy])} /> {scheduled ? 'Rejada' : privacyLabel[m.privacy]}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{m.madeForKids ? 'Bolalar uchun' : 'Yo‘q'}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <p>{dayMonth(new Date(scheduled ? m.publishAt! : v.publishedAt))}</p>
                        <p className="text-muted-foreground">{scheduled ? 'Rejalashtirilgan' : m.privacy === 'public' ? 'Chop etilgan' : 'Yuklangan'}</p>
                      </TableCell>
                      <TableCell className="tabular-nums">{compact(v.views)}</TableCell>
                      <TableCell className="tabular-nums">{compact(v.comments)}</TableCell>
                      <TableCell className="min-w-24">
                        {v.views ? (
                          <div className="space-y-1">
                            <span className="tabular-nums text-xs">{compact(v.likes)}</span>
                            <div className="h-0.5 w-16 bg-muted" title={`${likePct.toFixed(1)}% ko‘rishdan`}>
                              <div className="h-full bg-chart-1" style={{ width: `${Math.min(100, likePct * 10)}%` }} />
                            </div>
                            <span className="tabular-nums text-[11px] text-muted-foreground">{likePct.toFixed(1)}% ko‘rishdan</span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{money(v.revenue, currency, rate, { compact: true })}</TableCell>
                    </TableRow>
                  )
                })}
                {!pageRows.length && (
                  <TableRow>
                    <TableCell colSpan={9} className="h-40 text-center text-muted-foreground">
                      Kontent topilmadi
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="flex flex-wrap items-center justify-end gap-4 border-t px-4 py-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-2">
                Sahifada:
                <Select value={String(per)} onValueChange={(v) => (setPer(Number(v)), setPage(0))}>
                  <SelectTrigger size="sm" className="h-7 w-16" aria-label="Sahifadagi qatorlar">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PER.map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </span>
              <span className="tabular-nums">
                {rows.length ? page * per + 1 : 0}–{Math.min(rows.length, (page + 1) * per)} / {rows.length}
              </span>
              <Button variant="ghost" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Oldingi sahifa">
                ‹
              </Button>
              <Button variant="ghost" size="sm" disabled={(page + 1) * per >= rows.length} onClick={() => setPage((p) => p + 1)} aria-label="Keyingi sahifa">
                ›
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

function Playlists({ ch }: { ch: string }) {
  const { state } = useStore()
  const channels = state.channels.filter((c) => ch === 'all' || c.id === ch)
  return (
    <div className="space-y-4">
      {channels.map((c) => (
        <ChannelPlaylists key={c.id} channel={c} />
      ))}
    </div>
  )
}

function ChannelPlaylists({ channel }: { channel: Channel }) {
  const pls = usePlaylists(channel)
  const [t, setT] = useState('')
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-base">{channel.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {pls.loading && <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>}
        {pls.list.map((p) => (
          <div key={p.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <span className="font-medium">{p.title}</span>
            <span className="tabular-nums text-xs text-muted-foreground">
              {p.count} video · {privacyLabel[(p.privacy as Privacy) ?? 'public'] ?? p.privacy}
            </span>
          </div>
        ))}
        {!pls.loading && !pls.list.length && <p className="text-sm text-muted-foreground">Pleylist yo‘q</p>}
        <form
          className="flex gap-2 pt-1"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!t.trim()) return
            try {
              await pls.create(t.trim())
              setT('')
              toast.success('Pleylist yaratildi')
            } catch (err) {
              toast.error((err as Error).message)
            }
          }}
        >
          <Input value={t} onChange={(e) => setT(e.target.value)} placeholder="Yangi pleylist nomi" className="h-8 max-w-64" aria-label="Yangi pleylist nomi" />
          <Button size="sm" variant="outline" type="submit">
            <Plus /> Yaratish
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

// ======================= Izohlar =======================

type Row = { id: string; videoId: string; author: string; avatar?: string; text: string; at: string; likes: number; channel: Channel; video?: Video }

export function useComments(ch: string, videoId?: string) {
  const { state } = useStore()
  const lib = useLibrary(ch)
  const [remote, setRemote] = useState<Record<string, Comment[]>>({})
  const [loading, setLoading] = useState(false)
  const channels = state.channels.filter((c) => ch === 'all' || c.id === ch)
  const realKey = channels
    .filter((c) => c.real)
    .map((c) => c.id)
    .join(',')

  useEffect(() => {
    const real = channels.filter((c) => c.real && c.ytId)
    if (!real.length) return
    setLoading(true)
    const vid = videoId ? lib.videos.find((v) => v.id === videoId)?.ytId : undefined
    Promise.all(real.map((c) => listComments(c.ytId!, vid).then((l) => [c.id, l] as const).catch(() => [c.id, []] as const)))
      .then((r) => setRemote(Object.fromEntries(r)))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realKey, videoId])

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    for (const c of channels) {
      const vids = lib.videos.filter((v) => v.channelId === c.id && (!videoId || v.id === videoId))
      if (c.real) {
        for (const x of remote[c.id] ?? []) out.push({ ...x, channel: c, video: lib.videos.find((v) => v.ytId === x.videoId) })
      } else {
        for (const x of demoComments(videoId ? vids : vids.slice(0, 60), videoId ? 8 : 2)) out.push({ ...x, channel: c, video: vids.find((v) => v.id === x.videoId) })
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib.videos, remote, videoId, ch, state.channels])
  return { rows, loading }
}

export function CommentList({ rows, loading, showVideo = true }: { rows: Row[]; loading: boolean; showVideo?: boolean }) {
  const { state, dispatch } = useStore()
  const [filter, setFilter] = useState<'all' | 'open'>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const repliedIds = new Set(state.replies.map((r) => r.commentId))
  const list = rows.filter((r) => (filter === 'all' || !repliedIds.has(r.id)) && (!q || r.text.toLowerCase().includes(q.toLowerCase())))

  const send = async (r: Row) => {
    const t = text.trim()
    if (!t) return
    try {
      if (r.channel.real && r.channel.ytId) await replyComment(r.channel.ytId, r.id, t)
      dispatch({ type: 'addReply', reply: { id: uid(), commentId: r.id, text: t, at: new Date().toISOString() } })
      setText('')
      setOpen(null)
      toast.success('Javob yuborildi')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <TabsList>
            <TabsTrigger value="all" filter>
              Hammasi
            </TabsTrigger>
            <TabsTrigger value="open" filter>
              Javob berilmagan
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Izohlarda qidirish" className="h-8 w-56" aria-label="Izohlarda qidirish" />
        <span className="ml-auto tabular-nums text-xs text-muted-foreground">{list.length} ta</span>
      </div>
      <Card className="divide-y py-0">
        {loading && <p className="p-4 text-sm text-muted-foreground">Yuklanmoqda…</p>}
        {list.slice(0, 100).map((r) => {
          const mine = state.replies.filter((x) => x.commentId === r.id)
          return (
            <div key={r.id} className="flex gap-3 p-4">
              {r.avatar ? (
                <img src={r.avatar} alt="" className="size-8 shrink-0 rounded-full" />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{r.author[0]}</span>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs">
                  <span className="font-medium">{r.author}</span> <span className="text-muted-foreground">· {when(r.at)}</span>
                </p>
                <p className="text-sm">{r.text}</p>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <ThumbsUp className="size-3" /> {r.likes}
                  </span>
                  <button type="button" aria-expanded={open === r.id} className="-my-1 rounded-sm py-1 font-medium text-foreground underline-offset-4 hover:underline" onClick={() => (setOpen(open === r.id ? null : r.id), setText(''))}>
                    Javob berish
                  </button>
                  {repliedIds.has(r.id) && <span>· javob berilgan</span>}
                </div>
                {mine.map((m) => (
                  <p key={m.id} className="mt-1 border-l-2 border-primary pl-2 text-sm">
                    <span className="text-xs font-medium">{r.channel.name}:</span> {m.text}
                  </p>
                ))}
                {open === r.id && (
                  <form
                    className="flex gap-2 pt-1"
                    onSubmit={(e) => {
                      e.preventDefault()
                      send(r)
                    }}
                  >
                    <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Javob yozing…" className="h-8" aria-label="Javob matni" />
                    <Button size="sm" type="submit" disabled={!text.trim()}>
                      Javob
                    </Button>
                  </form>
                )}
              </div>
              {showVideo && r.video && (
                <Link to={videoHref(r.video)} className="hidden w-40 shrink-0 items-start gap-2 sm:flex" title={r.video.title}>
                  <VideoThumb video={r.video} className="w-16" />
                  <span className="line-clamp-2 text-xs text-muted-foreground">{r.video.title}</span>
                </Link>
              )}
            </div>
          )
        })}
        {!loading && !list.length && <p className="p-10 text-center text-sm text-muted-foreground">Izoh yo‘q</p>}
      </Card>
    </div>
  )
}

export function StudioComments() {
  const [ch, setCh] = useStudioChannel()
  const { rows, loading } = useComments(ch)
  return (
    <div className="space-y-5">
      <PageHeader title="Izohlar">
        <ChannelSelect value={ch} onChange={setCh} />
      </PageHeader>
      <CommentList rows={rows} loading={loading} />
    </div>
  )
}

// ======================= Subtitrlar =======================

export function StudioSubtitles() {
  const { state, dispatch } = useStore()
  const [ch, setCh] = useStudioChannel()
  const lib = useLibrary(ch)
  const [target, setTarget] = useState<Video | null>(null)
  const [lang, setLang] = useState('ru')
  const [busy, setBusy] = useState(false)
  const list = useMemo(() => [...lib.videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 60), [lib.videos])

  const upload = async (f?: File) => {
    if (!f || !target) return
    const c = state.channels.find((x) => x.id === target.channelId)
    const name = LANGUAGES.find(([k]) => k === lang)?.[1] ?? lang
    setBusy(true)
    try {
      if (c?.real && c.ytId && target.ytId) await uploadCaption(c.ytId, target.ytId, lang, name, f)
      const prev = metaFor(target, state.videoMeta[target.id]).captions
      dispatch({ type: 'patchVideo', id: target.id, meta: { captions: [...prev.filter((x) => x.lang !== lang), { lang, name }] } })
      toast.success(`${name} subtitr qo‘shildi`)
      setTarget(null)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Kanal subtitrlari">
        <ChannelSelect value={ch} onChange={setCh} />
      </PageHeader>
      <p className="text-sm text-muted-foreground">Ruscha va inglizcha subtitr — xorijiy auditoriya, demak daromad uchun eng tez yo‘l.</p>
      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {['Video', 'Tillar', 'Asl til', ''].map((h) => (
                <TableHead key={h} className="h-10 text-xs first:pl-4">
                  {h || <span className="sr-only">Amallar</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((v) => {
              const m = metaFor(v, state.videoMeta[v.id])
              return (
                <TableRow key={v.id}>
                  <TableCell className="py-2.5 pl-4">
                    <Link to={`${videoHref(v)}?tab=subtitles`} className="flex min-w-60 items-center gap-3">
                      <VideoThumb video={{ ...v, thumb: m.thumb ?? v.thumb }} className="w-20" />
                      <span className="line-clamp-2 max-w-80 text-sm font-medium">{m.title}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-xs">
                    {m.captions.length ? (
                      <span className="flex flex-wrap gap-1">
                        {m.captions.map((c) => (
                          <span key={c.lang} className="rounded-full border px-2 py-0.5 tabular-nums text-[11px]">
                            {c.lang}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{v.ytId ? 'YouTube’da' : 'Yo‘q'}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{LANGUAGES.find(([k]) => k === m.language)?.[1] ?? m.language}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setTarget(v)}>
                      <Captions /> Qo‘shish
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">Subtitr qo‘shish</DialogTitle>
          </DialogHeader>
          <p className="line-clamp-2 text-sm text-muted-foreground">{target?.title}</p>
          <Select value={lang} onValueChange={setLang}>
            <SelectTrigger className="w-full" aria-label="Til">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map(([k, l]) => (
                <SelectItem key={k} value={k}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className={cn('flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed p-6 text-sm', busy && 'pointer-events-none opacity-50')}>
            {busy ? 'Yuklanmoqda…' : '.srt yoki .vtt faylni tanlang'}
            <input type="file" accept=".srt,.vtt,.sbv" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </DialogContent>
      </Dialog>
    </div>
  )
}

