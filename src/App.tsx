import { Home as HomeIcon, ListVideo, Plus } from 'lucide-react'
import { Youtube } from '@/components/YoutubeIcon'
import { cn } from '@/lib/utils'
import { useRoute } from '@/lib/router'
import { Home } from '@/pages/Home'
import { NewJob } from '@/pages/NewJob'
import { Queue } from '@/pages/Queue'
import { Channels } from '@/pages/Channels'

const nav = [
  { to: '/', label: 'Bosh sahifa', icon: HomeIcon },
  { to: '/yangi', label: 'Yangi', icon: Plus },
  { to: '/navbat', label: 'Navbat', icon: ListVideo },
  { to: '/kanallar', label: 'Kanallar', icon: Youtube },
]

function Logo() {
  return (
    <a href="#/" className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900">
        <span className="ml-0.5 h-0 w-0 border-y-[6px] border-l-[10px] border-y-transparent border-l-red-500" />
      </span>
      <span className="text-sm font-semibold leading-tight">Creative Combinator</span>
    </a>
  )
}

export function App() {
  const { path, query } = useRoute()

  const page =
    path === '/yangi' ? <NewJob key={query.get('tur') ?? ''} initial={query.get('tur') === 'joylash' ? 'upload' : 'shorts'} /> :
    path === '/navbat' ? <Queue /> :
    path === '/kanallar' ? <Channels /> :
    <Home />

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-neutral-200 bg-white p-4 md:flex">
        <div className="px-2 py-1">
          <Logo />
        </div>
        <nav className="mt-8 flex flex-col gap-1">
          {nav.map((n) => (
            <a
              key={n.to}
              href={`#${n.to}`}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                path === n.to ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900',
              )}
            >
              <n.icon className="h-4 w-4" />
              {n.label}
            </a>
          ))}
        </nav>
        <p className="mt-auto px-3 text-xs text-neutral-400">Jilo AI</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center border-b border-neutral-200 bg-white px-4 md:hidden">
          <Logo />
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-24 pt-6 md:px-8 md:pt-10">{page}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-neutral-200 bg-white md:hidden">
        {nav.map((n) => (
          <a
            key={n.to}
            href={`#${n.to}`}
            className={cn('flex flex-col items-center gap-1 py-2 text-[11px] font-medium', path === n.to ? 'text-neutral-900' : 'text-neutral-400')}
          >
            <n.icon className="h-5 w-5" />
            {n.label}
          </a>
        ))}
      </nav>
    </div>
  )
}
