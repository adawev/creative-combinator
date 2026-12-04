import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useStore, type Visibility } from '@/lib/store'
import { toLocalInput } from '@/lib/format'

export type Publish = {
  channelId: string
  visibility: Visibility
  when: 'now' | 'later'
  start: string
  every: '1' | '2' | '7'
  subtitles: boolean
}

export function defaultPublish(channelId = ''): Publish {
  const d = new Date(Date.now() + 864e5)
  d.setHours(18, 0, 0, 0)
  return { channelId, visibility: 'public', when: 'now', start: toLocalInput(d), every: '1', subtitles: true }
}

// Jadval vaqti o'tib ketgan bo'lsa — YouTube publishAt'ni rad etadi.
export const startInPast = (p: Publish) => p.when === 'later' && new Date(p.start).getTime() < Date.now() + 5 * 60_000

// Har n-chi ish uchun joylash vaqti.
export const slotAt = (p: Publish, i: number) =>
  p.when === 'later' ? new Date(new Date(p.start).getTime() + i * Number(p.every) * 864e5).toISOString() : undefined

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label className="text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

export function PublishSettings({ value, onChange, count, subtitles }: { value: Publish; onChange: (p: Publish) => void; count: number; subtitles?: boolean }) {
  const { state } = useStore()
  const set = <K extends keyof Publish>(k: K, v: Publish[K]) => onChange({ ...value, [k]: v })

  return (
    <div className="space-y-4">
      <Row label="Kanal">
        <Select value={value.channelId} onValueChange={(v) => set('channelId', v)}>
          <SelectTrigger className="w-44" aria-label="Kanal">
            <SelectValue placeholder="Tanlang" />
          </SelectTrigger>
          <SelectContent>
            {state.channels.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      {subtitles && (
        <Row label="Subtitr">
          <Switch checked={value.subtitles} onCheckedChange={(v) => set('subtitles', v)} aria-label="Subtitr" />
        </Row>
      )}

      <Row label="Ko‘rinish">
        <ToggleGroup type="single" variant="outline" size="sm" aria-label="Ko‘rinish" value={value.visibility} onValueChange={(v) => v && set('visibility', v as Visibility)}>
          <ToggleGroupItem value="public">Ommaviy</ToggleGroupItem>
          <ToggleGroupItem value="unlisted">Havola</ToggleGroupItem>
          <ToggleGroupItem value="private">Shaxsiy</ToggleGroupItem>
        </ToggleGroup>
      </Row>

      <Row label="Qachon">
        <ToggleGroup type="single" variant="outline" size="sm" aria-label="Qachon" value={value.when} onValueChange={(v) => v && set('when', v as Publish['when'])}>
          <ToggleGroupItem value="now">Hozir</ToggleGroupItem>
          <ToggleGroupItem value="later">Jadval</ToggleGroupItem>
        </ToggleGroup>
      </Row>

      {value.when === 'later' && (
        <>
          <Row label="Boshlanish">
            <Input
              type="datetime-local"
              value={value.start}
              min={toLocalInput(new Date())}
              onChange={(e) => set('start', e.target.value)}
              aria-invalid={startInPast(value)}
              aria-label="Boshlanish vaqti"
              className="w-52 tabular-nums text-xs"
            />
          </Row>
          {startInPast(value) && <p className="text-right text-xs text-destructive-ink">Vaqt kamida 5 daqiqa keyin bo‘lsin</p>}
          {count > 1 && (
            <Row label="Oraliq">
              <ToggleGroup type="single" variant="outline" size="sm" aria-label="Oraliq" value={value.every} onValueChange={(v) => v && set('every', v as Publish['every'])}>
                <ToggleGroupItem value="1">Har kuni</ToggleGroupItem>
                <ToggleGroupItem value="2">2 kunda</ToggleGroupItem>
                <ToggleGroupItem value="7">Haftada</ToggleGroupItem>
              </ToggleGroup>
            </Row>
          )}
        </>
      )}
    </div>
  )
}
