import { HashRouter, Route, Routes, useLocation, Link } from 'react-router'
import { Plus } from 'lucide-react'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { AppSidebar } from '@/components/app-sidebar'
import { Home } from '@/pages/home'
import { Shorts } from '@/pages/shorts'
import { Upload } from '@/pages/upload'
import { Queue } from '@/pages/queue'
import { Schedule } from '@/pages/schedule'
import { Channels } from '@/pages/channels'

const titles: Record<string, string> = {
  '/': 'Bosh sahifa',
  '/shorts': 'Shorts',
  '/joylash': 'Joylash',
  '/navbat': 'Navbat',
  '/jadval': 'Jadval',
  '/kanallar': 'Kanallar',
}

function Topbar() {
  const { pathname } = useLocation()
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/85 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <span className="text-sm text-muted-foreground">{titles[pathname] ?? ''}</span>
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

export function App() {
  return (
    <HashRouter>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <Topbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/shorts" element={<Shorts />} />
              <Route path="/joylash" element={<Upload />} />
              <Route path="/navbat" element={<Queue />} />
              <Route path="/jadval" element={<Schedule />} />
              <Route path="/kanallar" element={<Channels />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </HashRouter>
  )
}
