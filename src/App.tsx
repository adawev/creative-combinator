import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, Link } from 'react-router'
import { Plus } from 'lucide-react'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AppSidebar } from '@/components/app-sidebar'

// Sahifalar alohida bo'laklarda yuklanadi — birinchi ochilish tezroq.
const Home = lazy(() => import('@/pages/home').then((m) => ({ default: m.Home })))
const Shorts = lazy(() => import('@/pages/shorts').then((m) => ({ default: m.Shorts })))
const Upload = lazy(() => import('@/pages/upload').then((m) => ({ default: m.Upload })))
const Queue = lazy(() => import('@/pages/queue').then((m) => ({ default: m.Queue })))
const Schedule = lazy(() => import('@/pages/schedule').then((m) => ({ default: m.Schedule })))
const Channels = lazy(() => import('@/pages/channels').then((m) => ({ default: m.Channels })))
const Analytics = lazy(() => import('@/pages/analytics').then((m) => ({ default: m.Analytics })))
const Revenue = lazy(() => import('@/pages/revenue').then((m) => ({ default: m.Revenue })))
const Wall = lazy(() => import('@/pages/wall').then((m) => ({ default: m.Wall })))
const StudioDashboard = lazy(() => import('@/pages/studio').then((m) => ({ default: m.StudioDashboard })))
const StudioContent = lazy(() => import('@/pages/studio').then((m) => ({ default: m.StudioContent })))
const StudioComments = lazy(() => import('@/pages/studio').then((m) => ({ default: m.StudioComments })))
const StudioSubtitles = lazy(() => import('@/pages/studio').then((m) => ({ default: m.StudioSubtitles })))
const StudioVideo = lazy(() => import('@/pages/studio-video').then((m) => ({ default: m.StudioVideo })))
const Settings = lazy(() => import('@/pages/settings').then((m) => ({ default: m.Settings })))

export const titles: Record<string, string> = {
  '/': 'Bosh sahifa',
  '/shorts': 'Shorts',
  '/joylash': 'Joylash',
  '/navbat': 'Navbat',
  '/jadval': 'Jadval',
  '/kanallar': 'Kanallar',
  '/studio': 'Studio · Panel',
  '/studio/kontent': 'Studio · Kontent',
  '/studio/statistika': 'Studio · Statistika',
  '/studio/izohlar': 'Studio · Izohlar',
  '/studio/subtitrlar': 'Studio · Subtitrlar',
  '/studio/daromad': 'Studio · Daromad',
  '/devor': 'Video devor',
  '/sozlamalar': 'Sozlamalar',
}

function Topbar() {
  const { pathname } = useLocation()
  useEffect(() => {
    const t = titles[pathname] ?? (pathname.startsWith('/studio/video') ? 'Studio · Video' : '')
    document.title = t ? `${t} · Creative Combinator` : 'Creative Combinator'
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/85 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" aria-label="Menyu" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <span className="text-sm text-muted-foreground">{titles[pathname] ?? (pathname.startsWith('/studio/video') ? 'Studio · Video' : '')}</span>
      {pathname !== '/shorts' && (
        <Button asChild size="sm" className="ml-auto">
          <Link to="/shorts">
            <Plus /> Yangi shorts
          </Link>
        </Button>
      )}
    </header>
  )
}

function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

// Sahifada kutilmagan xato bo'lsa — oq ekran o'rniga tiklash tugmasi (yangi deploydan keyin eski bo'lak yuklanmasa ham).
class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-center" role="alert">
        <h1 className="text-2xl font-semibold">Xatolik yuz berdi</h1>
        <p className="max-w-md font-mono text-xs text-muted-foreground">{this.state.error.message}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Qayta yuklash
        </Button>
      </div>
    )
  }
}

function Page({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <Boundary resetKey={pathname}>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </Boundary>
  )
}

function NotFound() {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center gap-4 text-center">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-3xl font-semibold">Sahifa topilmadi</h1>
      <Button asChild variant="outline">
        <Link to="/">Bosh sahifa</Link>
      </Button>
    </div>
  )
}

export function App() {
  return (
    <HashRouter>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <Topbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10">
            <Page>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/shorts" element={<Shorts />} />
                <Route path="/joylash" element={<Upload />} />
                <Route path="/navbat" element={<Queue />} />
                <Route path="/jadval" element={<Schedule />} />
                <Route path="/kanallar" element={<Channels />} />
                <Route path="/studio" element={<StudioDashboard />} />
                <Route path="/studio/kontent" element={<StudioContent />} />
                <Route path="/studio/statistika" element={<Analytics />} />
                <Route path="/studio/izohlar" element={<StudioComments />} />
                <Route path="/studio/subtitrlar" element={<StudioSubtitles />} />
                <Route path="/studio/daromad" element={<Revenue />} />
                <Route path="/studio/video/:id" element={<StudioVideo />} />
                <Route path="/statistika" element={<Navigate to="/studio/statistika" replace />} />
                <Route path="/daromad" element={<Navigate to="/studio/daromad" replace />} />
                <Route path="/devor" element={<Wall />} />
                <Route path="/sozlamalar" element={<Settings />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Page>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </HashRouter>
  )
}
