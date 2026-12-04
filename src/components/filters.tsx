import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

export function ChannelSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { state } = useStore()
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn('w-44', className)} aria-label="Kanal">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Barcha kanallar</SelectItem>
        {state.channels.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export const RANGES = [
  ['7', '7 kun'],
  ['28', '28 kun'],
  ['90', '90 kun'],
  ['365', '1 yil'],
] as const

export function RangeToggle({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && onChange(v)} aria-label="Davr">
      {RANGES.map(([k, l]) => (
        <ToggleGroupItem key={k} value={k}>
          {l}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function CurrencyToggle() {
  const { state, dispatch } = useStore()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={state.settings.currency}
      onValueChange={(v) => v && dispatch({ type: 'settings', patch: { currency: v as 'USD' | 'UZS' } })}
      aria-label="Valyuta"
    >
      <ToggleGroupItem value="USD">$</ToggleGroupItem>
      <ToggleGroupItem value="UZS">so‘m</ToggleGroupItem>
    </ToggleGroup>
  )
}

export function Kpi({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 p-5', className)}>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 truncate font-heading text-2xl font-semibold tabular md:text-3xl">{value}</p>
      {sub && <p className="mt-1 truncate tabular-nums text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

export function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev) return <span>—</span>
  const d = ((now - prev) / prev) * 100
  return (
    <span className={d >= 0 ? 'text-success-ink' : 'text-destructive-ink'} title="Avvalgi davrga nisbatan">
      {d >= 0 ? '↑' : '↓'} {Math.abs(d).toFixed(1)}%<span className="sr-only"> avvalgi davrga nisbatan</span>
    </span>
  )
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
