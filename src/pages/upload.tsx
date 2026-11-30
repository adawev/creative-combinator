import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useDropzone } from 'react-dropzone'
import { toast } from 'sonner'
import { Plus, Upload as UploadIcon, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { PageHeader } from '@/components/bits'
import { PublishSettings, defaultPublish, slotAt, type Publish } from '@/components/publish-settings'
import { uid, useStore } from '@/lib/store'
import { grabFrames } from '@/lib/frames'
import { tc, when } from '@/lib/format'
import { cn } from '@/lib/utils'

type Item = { id: string; title: string; size: number; duration?: number; thumb?: string; file: File }

export function Upload() {
  const { state, dispatch } = useStore()
  const navigate = useNavigate()
  const [items, setItems] = useState<Item[]>([])
  const [pub, setPub] = useState<Publish>(() => defaultPublish(state.channels[0]?.id))

  const add = (files: File[]) => {
    const fresh = files.map((f) => ({ id: uid(), title: f.name.replace(/\.[^.]+$/, ''), size: f.size, file: f }))
    setItems((s) => [...s, ...fresh])
    fresh.forEach(async (it) => {
      try {
        const meta = await grabFrames(it.file, [])
        const { frames } = await grabFrames(it.file, [Math.min(3, meta.duration / 2)], 200)
        setItems((s) => s.map((x) => (x.id === it.id ? { ...x, duration: meta.duration, thumb: frames[0] } : x)))
      } catch {
        /* kadr olinmasa — oddiy belgi qoladi */
      }
    })
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({ accept: { 'video/*': [] }, noClick: true, onDrop: add })

  useEffect(() => {
    if (!pub.channelId && state.channels[0]) setPub((p) => ({ ...p, channelId: state.channels[0].id }))
  }, [state.channels, pub.channelId])

  const submit = () => {
    if (!items.length || !pub.channelId) return
    dispatch({
      type: 'addJobs',
      jobs: items.map((it, i) => {
        const at = slotAt(pub, i)
        return {
          id: uid(),
          kind: 'upload' as const,
          title: it.title || 'Nomsiz video',
          channelId: pub.channelId,
          status: at ? ('scheduled' as const) : ('uploading' as const),
          progress: 0,
          visibility: pub.visibility,
          duration: it.duration ?? 0,
          thumb: it.thumb,
          at,
          createdAt: new Date().toISOString(),
        }
      }),
    })
    toast.success(pub.when === 'later' ? `${items.length} ta video jadvalga qo'shildi` : `${items.length} ta video joylanmoqda`)
    navigate(pub.when === 'later' ? '/jadval' : '/navbat')
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Videolarni joylash" />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div
          {...getRootProps()}
          className={cn('rounded-xl border-2 border-dashed transition-colors', isDragActive ? 'border-foreground bg-muted' : 'border-border', items.length && 'border-solid')}
        >
          <input {...getInputProps()} />
          {items.length === 0 ? (
            <div className="flex min-h-80 flex-col items-center justify-center gap-5 p-8 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-foreground text-background">
                <UploadIcon className="size-6" />
              </div>
              <div>
                <p className="font-heading text-2xl font-semibold">Videolarni tashlang</p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">bir nechtasini birdan</p>
              </div>
              <Button onClick={open}>Fayl tanlash</Button>
            </div>
          ) : (
            <div>
              <ul className="divide-y">
                {items.map((it, i) => {
                  const at = slotAt(pub, i)
                  return (
                    <li key={it.id} className="flex items-center gap-3 p-3">
                      <span className="w-5 text-center font-mono text-xs text-muted-foreground">{i + 1}</span>
                      <div className="grain relative aspect-video w-24 shrink-0 overflow-hidden rounded-md border bg-muted">
                        {it.thumb && <img src={it.thumb} alt="" className="absolute inset-0 size-full object-cover grayscale" />}
                        {it.duration !== undefined && (
                          <span className="absolute right-1 bottom-1 rounded-sm bg-black/75 px-1 font-mono text-[10px] text-white">{tc(it.duration)}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Input
                          value={it.title}
                          onChange={(e) => setItems((s) => s.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x)))}
                          className="h-8 border-transparent px-2 shadow-none hover:border-input focus-visible:border-input"
                        />
                        <p className="px-2 font-mono text-[11px] text-muted-foreground">
                          {(it.size / 1024 / 1024).toFixed(0)} MB · {at ? when(at) : 'hozir'}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon" aria-label="Olib tashlash" onClick={() => setItems((s) => s.filter((x) => x.id !== it.id))}>
                        <X />
                      </Button>
                    </li>
                  )
                })}
              </ul>
              <div className="border-t p-3">
                <Button variant="ghost" size="sm" onClick={open}>
                  <Plus /> Yana qo'shish
                </Button>
              </div>
            </div>
          )}
        </div>

        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="flex items-baseline justify-between">
              <span>Joylash</span>
              <span className="font-mono text-sm font-normal text-muted-foreground tabular">{items.length} ta</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <PublishSettings value={pub} onChange={setPub} count={items.length} />
            <Separator />
            <Button className="w-full" size="lg" disabled={!items.length || !pub.channelId} onClick={submit}>
              {pub.when === 'later' ? 'Jadvalga qo‘shish' : 'YouTube’ga joylash'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
