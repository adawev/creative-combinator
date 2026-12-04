// Studio → Yuklash andozalari: YouTube Studio'dagi "Upload defaults" analogi.
// YouTube'ning o'z andozalari API orqali yuklashga ta'sir qilmaydi, shuning uchun platforma ularni o'zi qo'llaydi.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Check, FileCog, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/bits'
import { Field, usePlaylists } from '@/components/studio/details-form'
import { CATEGORIES, LANGUAGES, TEMPLATE_VARS, defaultsKey, emptyDefaults, fillTemplate, type Privacy, type UploadDefaults } from '@/lib/studio'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

const PRIVACY: [Privacy, string][] = [
  ['private', 'Shaxsiy'],
  ['unlisted', 'Havola orqali'],
  ['public', 'Ommaviy'],
]

export function UploadDefaultsPage() {
  const { state, dispatch } = useStore()
  const [chId, setChId] = useState(state.channels[0]?.id ?? '')
  const channel = state.channels.find((c) => c.id === chId)
  const key = channel ? defaultsKey(channel) : ''
  const saved = state.uploadDefaults[key]
  const [d, setD] = useState<UploadDefaults>(saved ?? emptyDefaults())
  const [tagText, setTagText] = useState((saved?.tags ?? []).join(', '))
  const pls = usePlaylists(channel)

  useEffect(() => {
    const s = state.uploadDefaults[key]
    setD(s ?? emptyDefaults())
    setTagText((s?.tags ?? []).join(', '))
    // faqat kanal almashganda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const set = <K extends keyof UploadDefaults>(k: K, v: UploadDefaults[K]) => setD((x) => ({ ...x, [k]: v }))
  // Teglar matn maydonida turadi — saqlanadigan shaklga keltirib solishtiramiz
  const current = useMemo<UploadDefaults>(() => ({ ...d, tags: [...new Set(tagText.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 30) }), [d, tagText])
  const dirty = JSON.stringify(current) !== JSON.stringify(saved ?? emptyDefaults())
  // Namuna — yuklashda aynan nima qo'yilishini ko'rsatadi (sarlavha 100 belgida kesiladi)
  const preview = useMemo(() => {
    const ctx = { fayl: 'Toshkent vlog', kanal: channel?.name ?? 'Kanal', raqam: 12 }
    const full = d.titleTemplate ? fillTemplate(d.titleTemplate, ctx) : ctx.fayl
    const title = full.slice(0, 100)
    return { title, titleLength: full.length, description: d.description ? fillTemplate(d.description, { ...ctx, sarlavha: title }) : '' }
  }, [d.titleTemplate, d.description, channel?.name])

  // Saqlanmagan o'zgarishlar yo'qolmasin: kanal almashganda yoki sahifadan chiqilganda "Saqlash" taklif qilinadi
  const latest = useRef({ dirty, current, key, name: channel?.name ?? '' })
  latest.current = { dirty, current, key, name: channel?.name ?? '' }
  const offerSave = () => {
    const l = latest.current
    if (!l.dirty || !l.key) return
    toast(`${l.name}: andoza o‘zgarishlari saqlanmadi`, { action: { label: 'Saqlash', onClick: () => dispatch({ type: 'setUploadDefaults', channelId: l.key, defaults: l.current }) } })
  }
  useEffect(() => offerSave, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return
    const on = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', on)
    return () => window.removeEventListener('beforeunload', on)
  }, [dirty])

  if (!channel)
    return (
      <div className="space-y-6">
        <PageHeader title="Yuklash andozalari" />
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            <FileCog className="size-5" />
          </span>
          <div>
            <p className="font-medium">Andoza kanalga biriktiriladi</p>
            <p className="mt-1 text-sm text-muted-foreground">Kanal ulang — sarlavha, tavsif va sozlamalar har bir yangi videoga o‘zi qo‘yiladi.</p>
          </div>
          <Button asChild>
            <Link to="/kanallar">Kanal ulash</Link>
          </Button>
        </div>
      </div>
    )

  const save = () => {
    dispatch({ type: 'setUploadDefaults', channelId: key, defaults: current })
    setTagText(current.tags.join(', '))
    toast.success('Andoza saqlandi', { description: `${channel.name} — keyingi yuklashlarga qo‘llanadi` })
  }
  const remove = () => {
    if (!saved) return
    const prev = saved
    dispatch({ type: 'setUploadDefaults', channelId: key, defaults: null })
    setD(emptyDefaults())
    setTagText('')
    toast(`${channel.name}: andoza o‘chirildi`, {
      action: {
        label: 'Qaytarish',
        onClick: () => {
          dispatch({ type: 'setUploadDefaults', channelId: key, defaults: prev })
          if (latest.current.key !== key) return // boshqa kanal ochiq — forma o'sha kanalniki
          setD(prev)
          setTagText(prev.tags.join(', '))
        },
      },
    })
  }
  const titleOver = !!d.titleTemplate && preview.titleLength > 100

  return (
    <div className="space-y-6">
      <PageHeader title="Yuklash andozalari">
        <Select
          value={chId}
          onValueChange={(v) => {
            offerSave()
            setChId(v)
          }}
        >
          <SelectTrigger className="w-48" aria-label="Kanal">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {state.channels.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Har bir yangi videoga avtomatik qo‘yiladi — Joylash, Shorts, AI montaj va Studio’dagi yuklashda. Yuklash paytida istalgan maydonni o‘zgartirsa bo‘ladi.
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Asosiy ma’lumot</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <Field
                label="Sarlavha andozasi"
                hint={
                  <>
                    {titleOver && <span className="block text-destructive-ink">YouTube sarlavhasi 100 belgigacha — ortig‘i kesiladi</span>}
                    <VarChips onPick={(v) => set('titleTemplate', `${d.titleTemplate}${d.titleTemplate && !/\s$/.test(d.titleTemplate) ? ' ' : ''}${v}`)} />
                  </>
                }
                count={d.titleTemplate ? `${preview.titleLength}/100` : undefined}
                over={titleOver}
              >
                <Input value={d.titleTemplate} onChange={(e) => set('titleTemplate', e.target.value)} placeholder="Bo‘sh — fayl nomi ishlatiladi. Masalan: {fayl} | {kanal}" aria-label="Sarlavha andozasi" spellCheck={false} autoComplete="off" />
              </Field>
              <Field
                label="Tavsif"
                hint={
                  <>
                    Har bir video tavsifining oxiriga qo‘shiladi: ijtimoiy tarmoqlar, havolalar, obuna chaqiruvi.
                    <VarChips vars={DESC_VARS} onPick={(v) => set('description', `${d.description}${d.description && !/\s$/.test(d.description) ? ' ' : ''}${v}`.slice(0, 5000))} />
                  </>
                }
                count={`${d.description.length}/5000`}
              >
                <textarea
                  value={d.description}
                  onChange={(e) => set('description', e.target.value.slice(0, 5000))}
                  rows={6}
                  placeholder={'Obuna bo‘ling: https://youtube.com/@kanal\nTelegram: https://t.me/kanal\n\n#vlog #uzbekistan'}
                  className="w-full resize-y rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  aria-label="Tavsif andozasi"
                />
              </Field>
              <Field label="Teglar" hint="Vergul bilan ajrating">
                <Input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="vlog, toshkent, sayohat" aria-label="Teglar" spellCheck={false} autoComplete="off" />
              </Field>
              <Field label="Ko‘rinish">
                <Seg label="Ko‘rinish" value={d.privacy} onChange={(v) => set('privacy', v)} options={PRIVACY} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Qo‘shimcha sozlamalar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Kategoriya">
                  <Select value={d.categoryId} onValueChange={(v) => set('categoryId', v)}>
                    <SelectTrigger className="w-full" aria-label="Kategoriya">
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
                <Field label="Video tili">
                  <Select value={d.language} onValueChange={(v) => set('language', v)}>
                    <SelectTrigger className="w-full" aria-label="Video tili">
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
              </div>
              <Field label="Bolalar uchun mo‘ljallangan video" hint={d.madeForKids ? 'Bunday videolarda yakuniy ekran, kartochkalar va izohlar o‘chadi' : undefined}>
                <Seg
                  label="Bolalar uchun mo‘ljallangan video"
                  value={d.madeForKids === null ? 'ask' : d.madeForKids ? 'yes' : 'no'}
                  onChange={(v) => set('madeForKids', v === 'ask' ? null : v === 'yes')}
                  options={[
                    ['no', 'Yo‘q'],
                    ['yes', 'Ha'],
                    ['ask', 'Har safar so‘ralsin'],
                  ]}
                />
              </Field>
              <Field label="AI bilan yaratilgan kontent" hint="Haqiqiy ko‘rinadigan, lekin AI bilan yaratilgan yoki o‘zgartirilgan sahnalar">
                <Seg
                  label="AI bilan yaratilgan kontent"
                  value={d.synthetic === null ? 'ask' : d.synthetic ? 'yes' : 'no'}
                  onChange={(v) => set('synthetic', v === 'ask' ? null : v === 'yes')}
                  options={[
                    ['no', 'Yo‘q'],
                    ['yes', 'Ha'],
                    ['ask', 'Har safar so‘ralsin'],
                  ]}
                />
              </Field>
              <div className="space-y-3">
                <Toggle id="paid" label="Pullik reklama yoki homiylik bor" on={d.paidPromotion} set={(b) => set('paidPromotion', b)} />
                <Toggle id="embed" label="Boshqa saytlarga joylashtirishga ruxsat" on={d.embeddable} set={(b) => set('embeddable', b)} />
                <Toggle id="stats" label="Ko‘rishlar sonini ko‘rsatish" on={d.publicStats} set={(b) => set('publicStats', b)} />
                <Toggle id="cc" label="Creative Commons litsenziyasi" on={d.license === 'creativeCommon'} set={(b) => set('license', b ? 'creativeCommon' : 'youtube')} />
              </div>
              {pls.list.length > 0 && (
                <Field label="Pleylistlarga avtomatik qo‘shish">
                  <div className="flex flex-wrap gap-2">
                    {pls.list.map((p) => {
                      const on = d.playlistIds.includes(p.id)
                      return (
                        <button key={p.id} type="button" aria-pressed={on} onClick={() => set('playlistIds', on ? d.playlistIds.filter((x) => x !== p.id) : [...d.playlistIds, p.id])} className={cn('interactive flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm', on && 'border-primary bg-primary/5')}>
                          {on && <Check className="size-3.5 text-primary" />}
                          {p.title}
                        </button>
                      )
                    })}
                  </div>
                </Field>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle>Namuna</CardTitle>
              <CardDescription>“Toshkent vlog.mp4” yuklansa shunday bo‘ladi</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="font-medium break-words">{preview.title}</p>
              {preview.description ? <p className="line-clamp-[8] text-muted-foreground whitespace-pre-line">{preview.description}</p> : <p className="text-muted-foreground">Tavsif andozasi yo‘q</p>}
            </CardContent>
          </Card>
          {/* Kompyuterda: Saqlash + o'chirish; telefonda Saqlash pastdagi yopishqoq panelda, bu yerda faqat o'chirish */}
          <div className={cn('gap-2', saved ? 'flex' : 'hidden lg:flex')}>
            <Button className="hidden flex-1 lg:inline-flex" onClick={save} disabled={!dirty} data-testid="defaults-save">
              {!dirty && saved ? 'Saqlangan' : 'Saqlash'}
            </Button>
            {saved && (
              <Button variant="outline" className="max-lg:flex-1" aria-label="Andozani o‘chirish" title="Andozani o‘chirish" onClick={remove}>
                <Trash2 />
                <span className="lg:hidden">Andozani o‘chirish</span>
              </Button>
            )}
          </div>
          <Card size="sm">
            <CardContent className="space-y-1.5 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Yakuniy ekran va kartochkalar</p>
              <p>YouTube API ularni qo‘shishga ruxsat bermaydi. Yuklangach, «YouTube Studio’da» tugmasi videoning muharririni ochadi — u yerda oldingi videodagi yakuniy ekranni import qilasiz.</p>
            </CardContent>
          </Card>
        </div>
      </div>
      {dirty && (
        <div className="sticky bottom-0 z-10 -mx-4 flex gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8 lg:hidden">
          <Button className="flex-1" onClick={save}>
            Saqlash
          </Button>
        </div>
      )}
    </div>
  )
}

function Seg<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  // Radio guruhi: Tab bilan tanlangan variantga, strelkalar bilan qo'shnisiga o'tiladi
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = options.findIndex(([v]) => v === value)
    const next = options[(i + step + options.length) % options.length][0]
    onChange(next)
    e.currentTarget.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKey} className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          data-value={v}
          aria-checked={value === v}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === v && 'bg-background font-medium text-foreground shadow-sm',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

const DESC_VARS: [string, string][] = [
  ['{sarlavha}', 'video sarlavhasi'],
  ['{kanal}', 'kanal nomi'],
  ['{sana}', 'bugungi sana'],
]

function VarChips({ onPick, vars = TEMPLATE_VARS }: { onPick: (v: string) => void; vars?: [string, string][] }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {vars.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onPick(v)} title={`Qo‘shish: ${l}`} aria-label={`${v} — ${l}`} className="rounded border bg-muted/50 px-2 py-1 font-mono text-xs leading-4 transition-colors hover:border-primary/50 hover:text-foreground">
          {v}
        </button>
      ))}
    </span>
  )
}

function Toggle({ id, label, on, set }: { id: string; label: string; on: boolean; set: (b: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Switch id={id} checked={on} onCheckedChange={set} />
    </div>
  )
}
