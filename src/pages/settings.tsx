import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { Download, RefreshCw, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/bits'
import { CurrencyToggle } from '@/components/filters'
import { fetchCbuRate } from '@/lib/money'
import { API_URL, CLIENT_ID, mode, SCOPES } from '@/lib/youtube'
import { ClaudeConnect, useClaude } from '@/components/claude-connect'
import { getSnapshots, setSnapshot, useStore } from '@/lib/store'

const modeLabel = { demo: 'Demo (soxta ma’lumot)', google: 'Google — brauzerdan to‘g‘ridan', backend: 'Python backend' }

export function Settings() {
  const { state, dispatch } = useStore()
  const [rate, setRate] = useState(String(state.settings.rate))
  const [busy, setBusy] = useState(false)

  const pullRate = async () => {
    setBusy(true)
    const r = await fetchCbuRate()
    setBusy(false)
    if (!r) return toast.error('MB kursini olib bo‘lmadi — qo‘lda kiriting')
    setRate(String(r))
    dispatch({ type: 'settings', patch: { rate: r, rateAt: new Date().toISOString() } })
    toast.success(`1 $ = ${r.toLocaleString('ru-RU')} so‘m`)
  }

  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ state, snapshots: getSnapshots() }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `creative-combinator-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Sozlamalar" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>YouTube ulanishi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row k="Rejim" v={modeLabel[mode]} />
            {mode === 'demo' && <p className="text-xs text-muted-foreground">Haqiqiy kanal ulash uchun administrator serverni sozlashi kerak.</p>}
            <details className="group rounded-md border px-3 py-2 text-xs">
              <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">Texnik ma’lumot</summary>
              <div className="mt-2 space-y-1.5">
                <Row k="Google Client ID" v={CLIENT_ID ? `${CLIENT_ID.slice(0, 12)}…` : 'yo‘q'} />
                <Row k="Backend" v={API_URL || 'yo‘q'} />
                <p className="pt-1 text-muted-foreground">Ruxsatlar (OAuth scope)</p>
                {SCOPES.map((s) => (
                  <p key={s} className="truncate font-mono">
                    {s.replace('https://www.googleapis.com/auth/', '')}
                  </p>
                ))}
                {mode === 'demo' && (
                  <p className="pt-1 text-muted-foreground">
                    <span className="font-mono">.env</span>: <span className="font-mono">VITE_GOOGLE_CLIENT_ID</span> yoki <span className="font-mono">VITE_API_URL</span> (README).
                  </p>
                )}
              </div>
            </details>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Valyuta</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <Label className="text-muted-foreground">Ko‘rsatish</Label>
              <CurrencyToggle />
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const r = Number(rate)
                if (!r || r <= 0) return toast.error('Kurs noto‘g‘ri')
                dispatch({ type: 'settings', patch: { rate: r, rateAt: new Date().toISOString() } })
                toast.success('Saqlandi')
              }}
            >
              <div className="grid flex-1 gap-1.5">
                <Label htmlFor="rate">1 $ = so‘m</Label>
                <Input id="rate" type="number" min="1" step="any" value={rate} onChange={(e) => setRate(e.target.value)} className="tabular-nums" />
              </div>
              <Button type="submit" variant="outline">
                Saqlash
              </Button>
              <Button type="button" variant="outline" onClick={pullRate} disabled={busy} aria-label="MB — Markaziy bank kursini olish">
                <RefreshCw className={busy ? 'animate-spin' : ''} /> MB
              </Button>
            </form>
            <p className="tabular-nums text-xs text-muted-foreground">{state.settings.rateAt ? `Yangilangan: ${new Date(state.settings.rateAt).toLocaleString('ru-RU')}` : 'Standart kurs'}</p>
          </CardContent>
        </Card>

        <ClaudeCard />

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Ma’lumotlar</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportAll}>
              <Download /> JSON eksport
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                Object.keys(getSnapshots()).forEach((id) => setSnapshot(id, null))
                dispatch({ type: 'reset' })
                toast('Demo tiklandi')
              }}
            >
              <RotateCcw /> Demo’ni tiklash
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted-foreground">{k}</span>
      <span className="truncate font-medium tabular-nums">{v}</span>
    </div>
  )
}

function ClaudeCard() {
  const st = useClaude()
  const ok = (v: boolean) => <span className={v ? 'text-success-ink' : 'text-warning-ink'}>{v ? '✓ bor' : '— yo‘q'}</span>
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Claude — AI montajchi</CardTitle>
      </CardHeader>
      <CardContent className={cn('grid gap-6 text-sm', mode === 'backend' && 'md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
        <div className="space-y-2">
          <p className="font-medium">Sizning Claude akkauntingiz</p>
          <ClaudeConnect />
        </div>
        {mode === 'backend' && (
        <div className="space-y-2">
          <p className="font-medium">Platforma serveri</p>
          {!st ? (
            <p className="text-muted-foreground">Tekshirilmoqda…</p>
          ) : (
            <>
              <Row k="Claude CLI" v={st.installed ? st.version ?? 'bor' : 'o‘rnatilmagan'} />
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">ffmpeg</span>
                <span className="tabular-nums text-xs">{ok(st.ffmpeg)}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Nutqni matnga (faster-whisper)</span>
                <span className="tabular-nums text-xs">{ok(st.whisper)}</span>
              </div>
              <Row k="DaVinci Resolve MCP" v={st.resolve.length ? st.resolve.join(', ') : 'sozlanmagan'} />
              <p className="pt-1 text-xs text-muted-foreground">Claude CLI serverga bir marta o‘rnatiladi (administrator). Har bir foydalanuvchi esa o‘z akkauntini chapda ulaydi.</p>
            </>
          )}
        </div>
        )}
      </CardContent>
    </Card>
  )
}
