import { useRef, useState } from 'react'
import { Film, Scissors, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Segmented } from '@/components/ui/segmented'
import { cn } from '@/lib/utils'
import { go } from '@/lib/router'
import { uid, useStore, type Job, type JobKind, type Visibility } from '@/lib/store'

type When = 'now' | 'later'
type Every = '1' | '2' | '7'

const pad = (n: number) => String(n).padStart(2, '0')
function defaultStart() {
  const d = new Date(Date.now() + 24 * 3600_000)
  d.setHours(18, 0, 0, 0)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T18:00`
}

const stripExt = (name: string) => name.replace(/\.[^.]+$/, '')

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-medium text-neutral-600">{label}</span>
      {children}
    </div>
  )
}

const input = 'h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none focus:border-neutral-400'

export function NewJob({ initial }: { initial: JobKind }) {
  const { state, dispatch } = useStore()
  const [kind, setKind] = useState<JobKind>(initial)
  const [files, setFiles] = useState<File[]>([])
  const [link, setLink] = useState('')
  const [drag, setDrag] = useState(false)
  const [channelId, setChannelId] = useState(state.channels[0]?.id ?? '')
  const [count, setCount] = useState<'3' | '5' | '10'>('5')
  const [subs, setSubs] = useState(true)
  const [visibility, setVisibility] = useState<Visibility>('public')
  const [whenMode, setWhenMode] = useState<When>('now')
  const [start, setStart] = useState(defaultStart)
  const [every, setEvery] = useState<Every>('1')
  const fileRef = useRef<HTMLInputElement>(null)

  const multi = kind === 'upload'
  const addFiles = (list: FileList | null) => {
    if (!list) return
    const vids = Array.from(list).filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|mkv|webm)$/i.test(f.name))
    setFiles((prev) => (multi ? [...prev, ...vids] : vids.slice(0, 1)))
  }

  const sources = files.length ? files.map((f) => stripExt(f.name)) : kind === 'shorts' && link.trim() ? ['YouTube video'] : []
  const ready = sources.length > 0 && !!channelId

  const submit = () => {
    if (!ready) return
    const base = new Date(start).getTime()
    const jobs: Job[] = sources.map((title, i) => {
      const at = whenMode === 'later' ? new Date(base + i * Number(every) * 24 * 3600_000).toISOString() : undefined
      return {
        id: uid(),
        kind,
        title,
        channelId,
        visibility,
        shorts: kind === 'shorts' ? Number(count) : undefined,
        at,
        status: kind === 'shorts' ? 'cutting' : at ? 'scheduled' : 'uploading',
        progress: 0,
        createdAt: new Date().toISOString(),
      }
    })
    dispatch({ type: 'addJobs', jobs })
    go('/navbat')
  }

  if (state.channels.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Yangi</h1>
        <Card className="flex flex-col items-center gap-4 p-10">
          <p className="text-sm text-neutral-500">Avval YouTube kanalni ulang</p>
          <Button asChild>
            <a href="#/kanallar">Kanal ulash</a>
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Yangi</h1>

      <Segmented
        value={kind}
        onChange={(v) => {
          setKind(v)
          setFiles([])
        }}
        options={[
          { value: 'shorts', label: <><Scissors className="h-4 w-4" /> Shorts</> },
          { value: 'upload', label: <><Upload className="h-4 w-4" /> Joylash</> },
        ]}
      />

      <Card className="p-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            addFiles(e.dataTransfer.files)
          }}
          className={cn(
            'flex w-full flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-12 transition-colors',
            drag ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-300',
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100">
            <Upload className="h-5 w-5 text-neutral-600" />
          </div>
          <span className="text-sm font-medium">{multi ? 'Videolarni tashlang' : 'Videoni tashlang'}</span>
          <span className="text-xs text-neutral-400">MP4, MOV</span>
        </button>
        <input ref={fileRef} type="file" accept="video/*" multiple={multi} hidden onChange={(e) => addFiles(e.target.files)} />

        {kind === 'shorts' && files.length === 0 && (
          <div className="flex items-center gap-3 px-2 pb-2 pt-3">
            <span className="text-xs text-neutral-400">yoki</span>
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="YouTube havola" className={cn(input, 'flex-1')} />
          </div>
        )}

        {files.length > 0 && (
          <ul className="divide-y divide-neutral-100 px-2 pt-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                <Film className="h-4 w-4 text-neutral-400" />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-xs text-neutral-400">{(f.size / 1024 / 1024).toFixed(0)} MB</span>
                <button aria-label="Olib tashlash" onClick={() => setFiles(files.filter((_, k) => k !== i))} className="text-neutral-400 hover:text-neutral-700">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-5 p-5">
        <Field label="Kanal">
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className={input}>
            {state.channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        {kind === 'shorts' && (
          <>
            <Field label="Nechta shorts">
              <Segmented value={count} onChange={setCount} options={[{ value: '3', label: '3' }, { value: '5', label: '5' }, { value: '10', label: '10' }]} />
            </Field>
            <Field label="Subtitr">
              <Segmented value={subs ? 'on' : 'off'} onChange={(v) => setSubs(v === 'on')} options={[{ value: 'on', label: 'Bor' }, { value: 'off', label: "Yo'q" }]} />
            </Field>
          </>
        )}

        <Field label="Ko'rinish">
          <Segmented
            value={visibility}
            onChange={setVisibility}
            options={[
              { value: 'public', label: 'Ommaviy' },
              { value: 'unlisted', label: 'Havola' },
              { value: 'private', label: 'Shaxsiy' },
            ]}
          />
        </Field>

        <Field label="Qachon">
          <Segmented value={whenMode} onChange={setWhenMode} options={[{ value: 'now', label: 'Hozir' }, { value: 'later', label: 'Jadval' }]} />
        </Field>

        {whenMode === 'later' && (
          <>
            <Field label="Boshlanish">
              <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className={input} />
            </Field>
            {(multi ? files.length > 1 : false) && (
              <Field label="Oraliq">
                <Segmented
                  value={every}
                  onChange={setEvery}
                  options={[
                    { value: '1', label: 'Har kuni' },
                    { value: '2', label: '2 kunda' },
                    { value: '7', label: 'Haftada' },
                  ]}
                />
              </Field>
            )}
          </>
        )}
      </Card>

      <div className="flex justify-end">
        <Button size="lg" disabled={!ready} onClick={submit} className="w-full sm:w-auto">
          Boshlash{sources.length > 1 ? ` (${sources.length})` : ''}
        </Button>
      </div>
    </div>
  )
}
