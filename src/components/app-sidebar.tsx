import { NavLink, useLocation } from 'react-router'
import { BarChart3, CalendarDays, Captions, Wand2, ChevronsUpDown, Clapperboard, Gauge, Grid3x3, LayoutGrid, ListVideo, MessageSquare, Moon, RotateCcw, Scissors, Settings, SlidersHorizontal, Sun, Upload, Tv, Wallet, FileCog } from 'lucide-react'
import { useTheme } from 'next-themes'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { setSnapshot, getSnapshots, useStore } from '@/lib/store'
import { mode } from '@/lib/youtube'

export function Mark({ className = 'size-8' }: { className?: string }) {
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground ${className}`}>
      <svg viewBox="0 0 24 24" className="size-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M14 6.5A6 6 0 1 0 14 17.5" strokeLinecap="round" />
        <path d="M21 6.5A6 6 0 1 0 21 17.5" strokeLinecap="round" opacity=".45" />
      </svg>
    </div>
  )
}

const create = [
  { to: '/montaj', label: 'AI montaj', icon: Wand2 },
  { to: '/montaj/editor/demo', label: 'Muharrir', icon: SlidersHorizontal },
  { to: '/shorts', label: 'Shorts', icon: Scissors },
  { to: '/joylash', label: 'Joylash', icon: Upload },
]
const manage = [
  { to: '/', label: 'Bosh sahifa', icon: LayoutGrid },
  { to: '/navbat', label: 'Navbat', icon: ListVideo, badge: 'active' as const },
  { to: '/jadval', label: 'Jadval', icon: CalendarDays },
  { to: '/kanallar', label: 'Kanallar', icon: Tv },
]
// YouTube Studio'dagi bo'limlar bilan mos keladiganlari — bitta "Studio" guruhida.
const studio = [
  { to: '/studio', label: 'Panel', icon: Gauge },
  { to: '/studio/kontent', label: 'Kontent', icon: Clapperboard, match: '/studio/video' },
  { to: '/studio/statistika', label: 'Statistika', icon: BarChart3 },
  { to: '/studio/izohlar', label: 'Izohlar', icon: MessageSquare },
  { to: '/studio/subtitrlar', label: 'Subtitrlar', icon: Captions },
  { to: '/studio/daromad', label: 'Daromad', icon: Wallet },
  { to: '/studio/andozalar', label: 'Andozalar', icon: FileCog },
]
const insight = [{ to: '/devor', label: 'Video devor', icon: Grid3x3 }]

export function AppSidebar() {
  const { pathname } = useLocation()
  const { state, dispatch } = useStore()
  const { theme, setTheme } = useTheme()
  const { setOpenMobile } = useSidebar()
  const active = state.jobs.filter((j) => j.status === 'analyzing' || j.status === 'cutting' || j.status === 'uploading').length

  const item = (n: { to: string; label: string; icon: typeof Scissors; badge?: 'active'; match?: string }) => (
    <SidebarMenuItem key={n.to}>
      <SidebarMenuButton asChild isActive={pathname === n.to || (!!n.match && pathname.startsWith(n.match))} tooltip={n.label}>
        <NavLink to={n.to} onClick={() => setOpenMobile(false)}>
          <n.icon />
          <span>{n.label}</span>
        </NavLink>
      </SidebarMenuButton>
      {n.badge && active > 0 && <SidebarMenuBadge className="tabular-nums">{active}</SidebarMenuBadge>}
    </SidebarMenuItem>
  )

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <NavLink to="/">
                <Mark />
                <div className="grid leading-tight">
                  <span className="font-heading text-sm font-semibold">Creative Combinator</span>
                  <span className="text-xs text-muted-foreground">YouTube avtopilot</span>
                </div>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Yaratish</SidebarGroupLabel>
          <SidebarMenu>{create.map(item)}</SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Boshqaruv</SidebarGroupLabel>
          <SidebarMenu>{manage.map(item)}</SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Studio</SidebarGroupLabel>
          <SidebarMenu>{studio.map(item)}</SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Tahlil</SidebarGroupLabel>
          <SidebarMenu>{insight.map(item)}</SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg">
                  <div className="flex size-8 items-center justify-center rounded-full border tabular-nums text-xs">CC</div>
                  <div className="grid flex-1 leading-tight">
                    <span className="text-sm font-medium">Creative jamoa</span>
                    <span className="text-xs text-muted-foreground">Jilo AI · {mode === 'demo' ? 'demo' : 'YouTube'}</span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Ko‘rinish</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                  {theme === 'dark' ? <Sun /> : <Moon />}
                  {theme === 'dark' ? "Yorug' rejim" : "Qorong‘i rejim"}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <NavLink to="/sozlamalar" onClick={() => setOpenMobile(false)}>
                    <Settings />
                    Sozlamalar
                  </NavLink>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    Object.keys(getSnapshots()).forEach((id) => setSnapshot(id, null))
                    dispatch({ type: 'reset' })
                  }}
                >
                  <RotateCcw />
                  Demo’ni tiklash
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
