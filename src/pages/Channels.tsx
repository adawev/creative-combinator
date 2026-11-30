import { Plus } from 'lucide-react'
import { Youtube } from '@/components/YoutubeIcon'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { uid, useStore } from '@/lib/store'

export function Channels() {
  const { state, dispatch } = useStore()

  // Haqiqiy ulanish keyin Google OAuth orqali bo'ladi; hozir demo kanal qo'shiladi.
  const connect = () =>
    dispatch({ type: 'addChannel', channel: { id: uid(), name: `Kanal ${state.channels.length + 1}`, subs: '0' } })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Kanallar</h1>
        <Button size="sm" onClick={connect}>
          <Plus className="h-4 w-4" /> Kanal ulash
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {state.channels.map((c) => (
          <Card key={c.id} className="flex items-center gap-4 p-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-500">
              <Youtube className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{c.name}</p>
              <p className="text-xs text-neutral-500">{c.subs} obunachi</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: 'removeChannel', id: c.id })}>
              Uzish
            </Button>
          </Card>
        ))}
      </div>

      {state.channels.length === 0 && (
        <Card className="flex flex-col items-center gap-4 p-10">
          <Youtube className="h-8 w-8 text-red-500" />
          <Button onClick={connect}>YouTube kanalni ulash</Button>
        </Card>
      )}
    </div>
  )
}
