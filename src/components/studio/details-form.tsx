import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ExternalLink, ImagePlus, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { badChars, byteLength, CATEGORIES, LANGUAGES, readAsDataUrl, tagsLength, type VideoMeta } from '@/lib/studio'
import { uid, useStore, type Channel } from '@/lib/store'
import { createPlaylist, listPlaylists, type Playlist } from '@/lib/youtube'
import { cn } from '@/lib/utils'

// ---------- Kichik umumiy bo'laklar ----------

export function Field({ label, hint, children, error, count, over }: { label: string; hint?: React.ReactNode; children: React.ReactNode; error?: string; count?: string; over?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label className="text-sm font-medium">{label}</Label>
        {count && <span className={cn('tabular-nums text-xs text-muted-foreground', (error || over) && 'text-destructive-ink')}>{count}</span>}
      </div>
      {children}
      {error ? <p className="text-xs text-destructive-ink">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function Radio<T extends string>({ value, onChange, options, name }: { value: T | null; onChange: (v: T) => void; options: [T, string, string?][]; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="space-y-1.5">
      {options.map(([v, l, d]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn('interactive flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left', value === v && 'border-primary bg-primary/5')}
        >
          <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', value === v && 'border-primary')}>
            {value === v && <span className="size-2 rounded-full bg-primary" />}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium">{l}</span>
            {d && <span className="block text-xs text-muted-foreground">{d}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}

const Area = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea
    {...p}
    className={cn(
      'w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive',
      p.className,
    )}
  />
)

// ---------- Pleylistlar ----------

export function usePlaylists(channel?: Channel) {
  const { state, dispatch } = useStore()
  const [remote, setRemote] = useState<Playlist[] | null>(null)
  useEffect(() => {
    setRemote(null)
    if (channel?.real && channel.ytId)
      listPlaylists(channel.ytId)
        .then(setRemote)
        .catch(() => setRemote([]))
  }, [channel?.id, channel?.real, channel?.ytId])
  const inMeta = (id: string) => Object.values(state.videoMeta).filter((m) => m.playlistIds?.includes(id)).length
  const demo = state.playlists.filter((p) => p.channelId === channel?.id).map((p) => ({ id: p.id, title: p.title, count: p.videoIds.length + inMeta(p.id), privacy: p.privacy }))
  const list = channel?.real ? (remote ?? []) : demo
  const create = async (title: string) => {
    if (!channel) return null
    if (channel.real && channel.ytId) {
      const p = await createPlaylist(channel.ytId, title)
      setRemote((r) => [...(r ?? []), p])
      return p
    }
    const p = { id: uid(), channelId: channel.id, title, privacy: 'public', videoIds: [] }
    dispatch({ type: 'addPlaylist', playlist: p })
    return { id: p.id, title, count: 0, privacy: 'public' }
  }
  return { list, create, loading: !!channel?.real && remote === null }
}

// ---------- Asosiy forma: YouTube Studio "Tafsilotlar" bosqichi ----------

export function DetailsForm({
  value,
  onChange,
  channel,
  frames = [],
  videoId,
}: {
  value: VideoMeta
  onChange: (m: VideoMeta) => void
  channel?: Channel
  frames?: string[]
  videoId?: string
}) {
  const set = <K extends keyof VideoMeta>(k: K, v: VideoMeta[K]) => onChange({ ...value, [k]: v })
  const [more, setMore] = useState(false)
  const [tag, setTag] = useState('')
  const [newPl, setNewPl] = useState('')
  const [loc, setLoc] = useState('ru')
  const file = useRef<HTMLInputElement>(null)
  const pls = usePlaylists(channel)

  const titleErr = !value.title.trim() ? 'Sarlavha majburiy' : badChars(value.title) ? '< va > belgilari mumkin emas' : value.title.length > 100 ? '100 belgidan oshmasin' : undefined
  const descBytes = byteLength(value.description)
  const tLen = tagsLength(value.tags)

  const addTags = (raw: string) => {
    const add = raw
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t && !value.tags.includes(t))
    if (add.length) set('tags', [...value.tags, ...add])
    setTag('')
  }

  const pickThumb = async (f?: File) => {
    if (!f) return
    if (!/^image\/(jpeg|png|gif|bmp)$/.test(f.type)) return toast.error('JPG, PNG, GIF yoki BMP')
    if (f.size > 2 * 1024 * 1024) return toast.error('Muqova 2 MB dan oshmasin')
    set('thumb', await readAsDataUrl(f))
  }

  const options = [...new Set([...(value.thumb ? [value.thumb] : []), ...frames])].slice(0, 4)

  return (
    <div className="space-y-6">
      <Field label="Sarlavha (majburiy)" count={`${value.title.length}/100`} error={titleErr}>
        <Area rows={2} value={value.title} aria-invalid={!!titleErr} onChange={(e) => set('title', e.target.value)} placeholder="Videongiz haqida qisqa sarlavha" />
      </Field>

      <Field label="Tavsif" count={`${descBytes}/5000`} error={descBytes > 5000 || badChars(value.description) ? '5000 baytgacha, < va > bo‘lmasin' : undefined} hint="00:00 bilan boshlangan vaqt belgilari — avtomatik bo‘limlar (chapters)">
        <Area rows={6} value={value.description} onChange={(e) => set('description', e.target.value)} placeholder="Tomoshabinlarga video haqida aytib bering" />
      </Field>

      <Field label="Muqova" hint="Ko‘zni tortadigan rasm tanlang yoki yuklang. 1280×720, 2 MB gacha.">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="flex aspect-video w-36 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground hover:text-foreground"
          >
            <ImagePlus className="size-4" /> Fayl yuklash
          </button>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/gif,image/bmp" className="hidden" onChange={(e) => pickThumb(e.target.files?.[0])} />
          {options.map((src, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={value.thumb === src}
              aria-label={`Muqova ${i + 1}`}
              onClick={() => set('thumb', src)}
              className={cn('relative aspect-video w-36 overflow-hidden rounded-md border-2 border-transparent', value.thumb === src && 'border-primary')}
            >
              <img src={src} alt="" className="size-full object-cover" />
            </button>
          ))}
          {!options.length && <div className="hatch flex aspect-video w-36 items-center justify-center rounded-md border text-xs text-muted-foreground">Kadrlar…</div>}
        </div>
      </Field>

      <Field label="Pleylistlar" hint="Videoni pleylistga qo‘shish tomoshabinga keyingi videoni topishga yordam beradi.">
        <div className="space-y-1.5 rounded-md border p-2">
          {pls.loading && <p className="p-1 text-xs text-muted-foreground">Yuklanmoqda…</p>}
          {pls.list.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50">
              <Checkbox
                checked={value.playlistIds.includes(p.id)}
                onCheckedChange={(c) => set('playlistIds', c ? [...value.playlistIds, p.id] : value.playlistIds.filter((x) => x !== p.id))}
              />
              <span className="flex-1 truncate">{p.title}</span>
              <span className="tabular-nums text-xs text-muted-foreground">{p.count}</span>
            </label>
          ))}
          <form
            className="flex gap-1.5 pt-1"
            onSubmit={async (e) => {
              e.preventDefault()
              const t = newPl.trim()
              if (!t) return
              try {
                const p = await pls.create(t)
                if (p) set('playlistIds', [...value.playlistIds, p.id])
                setNewPl('')
              } catch (err) {
                toast.error((err as Error).message)
              }
            }}
          >
            <Input value={newPl} onChange={(e) => setNewPl(e.target.value)} placeholder="Yangi pleylist" className="h-8" aria-label="Yangi pleylist nomi" />
            <Button type="submit" size="sm" variant="outline">
              <Plus /> Yaratish
            </Button>
          </form>
        </div>
      </Field>

      <Field label="Auditoriya" hint="Qonun bo‘yicha (COPPA va boshqalar) har bir video uchun belgilash majburiy.">
        <p className="text-sm text-muted-foreground">Bu video bolalar uchun mo‘ljallanganmi? (majburiy)</p>
        <Radio
          name="Auditoriya"
          value={value.madeForKids === null ? null : value.madeForKids ? 'yes' : 'no'}
          onChange={(v) => set('madeForKids', v === 'yes')}
          options={[
            ['yes', 'Ha, bolalar uchun'],
            ['no', "Yo‘q, bolalar uchun emas"],
          ]}
        />
        <p className="text-xs text-muted-foreground">
          Yosh cheklovi (18+) API orqali o‘rnatilmaydi —{' '}
          {videoId ? (
            <a className="underline" href={`https://studio.youtube.com/video/${videoId}/edit`} target="_blank" rel="noreferrer">
              YouTube Studio’da
            </a>
          ) : (
            'yuklangandan keyin YouTube Studio’da'
          )}{' '}
          belgilanadi.
        </p>
      </Field>

      <button type="button" onClick={() => setMore((m) => !m)} className="flex items-center gap-1 text-sm font-medium" aria-expanded={more}>
        {more ? "Kamroq ko‘rsatish" : "Ko‘proq ko‘rsatish"} <ChevronDown className={cn('size-4 transition', more && 'rotate-180')} />
      </button>

      {more && (
        <div className="space-y-6">
          <Field label="Pullik reklama" hint="Videoda homiylik, mahsulot joylashuvi yoki pullik integratsiya bo‘lsa — tomoshabinga oshkor qilinadi.">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={value.paidPromotion} onCheckedChange={(c) => set('paidPromotion', !!c)} /> Videoda pullik reklama bor
            </label>
          </Field>

          <Field label="O‘zgartirilgan kontent" hint="Real odam, joy yoki voqeani AI bilan realistik o‘zgartirgan/yaratgan bo‘lsangiz — “Ha”.">
            <Radio
              name="O‘zgartirilgan kontent"
              value={value.synthetic === null ? null : value.synthetic ? 'yes' : 'no'}
              onChange={(v) => set('synthetic', v === 'yes')}
              options={[
                ['yes', 'Ha'],
                ['no', "Yo‘q"],
              ]}
            />
          </Field>

          <Field label="Teglar" count={`${tLen}/500`} error={tLen > 500 ? '500 belgidan oshdi' : undefined} hint="Vergul bilan ajrating. Imlo xatolari ko‘p uchraydigan so‘zlar uchun foydali.">
            <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">
              {value.tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {t}
                  <button type="button" aria-label={`${t} tegini o‘chirish`} onClick={() => set('tags', value.tags.filter((x) => x !== t))}>
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                value={tag}
                onChange={(e) => (e.target.value.includes(',') ? addTags(e.target.value) : setTag(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addTags(tag)
                  } else if (e.key === 'Backspace' && !tag && value.tags.length) set('tags', value.tags.slice(0, -1))
                }}
                onBlur={() => tag && addTags(tag)}
                placeholder={value.tags.length ? '' : 'Teg qo‘shish'}
                aria-label="Teg qo‘shish"
                className="min-w-24 flex-1 bg-transparent text-sm outline-none"
              />
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Video tili">
              <Select value={value.language} onValueChange={(v) => set('language', v)}>
                <SelectTrigger aria-label="Video tili" className="w-full">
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
            </Field>
            <Field label="Kategoriya">
              <Select value={value.categoryId} onValueChange={(v) => set('categoryId', v)}>
                <SelectTrigger aria-label="Kategoriya" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Yozib olingan sana">
              <Input type="date" value={value.recordingDate ?? ''} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set('recordingDate', e.target.value || undefined)} className="tabular-nums text-xs" />
            </Field>
            <Field label="Litsenziya">
              <Select value={value.license} onValueChange={(v) => set('license', v as VideoMeta['license'])}>
                <SelectTrigger aria-label="Litsenziya" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="youtube">Standart YouTube litsenziyasi</SelectItem>
                  <SelectItem value="creativeCommon">Creative Commons — Attribution</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={value.embeddable} onCheckedChange={(c) => set('embeddable', !!c)} /> Boshqa saytlarga joylashtirishga ruxsat
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={value.publicStats} onCheckedChange={(c) => set('publicStats', !!c)} /> Video statistikasini ochiq ko‘rsatish
            </label>
          </div>

          <Field label="Tarjimalar" hint="Sarlavha va tavsif boshqa tilda — xorijiy auditoriya (daromad) uchun muhim.">
            <div className="space-y-3">
              {Object.entries(value.localizations).map(([lang, l]) => (
                <div key={lang} className="space-y-1.5 rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <span className="tabular-nums text-xs">{LANGUAGES.find(([k]) => k === lang)?.[1] ?? lang}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label="Tarjimani o‘chirish"
                      onClick={() => {
                        const { [lang]: _, ...rest } = value.localizations
                        set('localizations', rest)
                      }}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                  <Input value={l.title} maxLength={100} placeholder="Sarlavha" onChange={(e) => set('localizations', { ...value.localizations, [lang]: { ...l, title: e.target.value } })} />
                  <Area rows={2} value={l.description} placeholder="Tavsif" onChange={(e) => set('localizations', { ...value.localizations, [lang]: { ...l, description: e.target.value } })} />
                </div>
              ))}
              <div className="flex gap-1.5">
                <Select value={loc} onValueChange={setLoc}>
                  <SelectTrigger size="sm" className="w-36" aria-label="Tarjima tili">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.filter(([k]) => k !== value.language && !value.localizations[k]).map(([k, l]) => (
                      <SelectItem key={k} value={k}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!loc || loc === value.language || !!value.localizations[loc]}
                  onClick={() => set('localizations', { ...value.localizations, [loc]: { title: '', description: '' } })}
                >
                  <Plus /> Tarjima qo‘shish
                </Button>
              </div>
            </div>
          </Field>

          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <ExternalLink className="mt-0.5 size-3 shrink-0" />
            Izohlarni boshqarish sozlamalari, yakuniy ekran va kartochkalar YouTube API’da yo‘q — ular YouTube Studio’da sozlanadi.
          </p>
        </div>
      )}
    </div>
  )
}
