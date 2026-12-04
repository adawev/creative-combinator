// Har bir YouTuber o'z Claude akkauntini ulaydi: Anthropic Console API kaliti → serverda shifrlangan.
// Sozlamalar, AI montaj va muharrirda bir xil komponent.

import { useEffect, useState } from 'react'
import { Bot, Check, Copy, Crown, ExternalLink, KeyRound, Link2, Loader2, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { backend, claudeStatus, connectClaude, connectorStatus, createConnector, disconnectClaude, revokeConnector, setClaudeModel, type ClaudeStatus, type Connector } from '@/lib/montage'
import { cn } from '@/lib/utils'

const MODELS: Record<string, string> = { '': 'Standart', sonnet: 'Sonnet (tez, arzon)', opus: 'Opus (eng kuchli)', haiku: 'Haiku (eng arzon)' }
const CONSOLE = 'https://console.anthropic.com/'

// Holatni bir joyda saqlash (bir nechta komponent bir vaqtda ko'rsatadi)
let cache: ClaudeStatus | null = null
const subs = new Set<(s: ClaudeStatus | null) => void>()
const publish = (s: ClaudeStatus | null) => {
  cache = s
  subs.forEach((f) => f(s))
}
export const refreshClaude = () =>
  claudeStatus()
    .then((s) => (publish(s), s))
    .catch(() => null)

export function useClaude() {
  const [s, setS] = useState<ClaudeStatus | null>(cache)
  useEffect(() => {
    subs.add(setS)
    if (backend) refreshClaude() // har ochilganda yangilanadi (sarf, holat)
    return () => {
      subs.delete(setS)
    }
  }, [])
  return s
}

function ApiKeyConnect({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const st = useClaude()
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const acc = st?.account

  if (!backend) return <p className="text-sm text-muted-foreground">Demo rejim: Claude’ni ulash uchun platforma serveri (backend) kerak.</p>
  if (!st) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Tekshirilmoqda…</p>

  const connect = async () => {
    setBusy(true)
    setErr(null)
    try {
      await connectClaude(key.trim(), model)
      setKey('')
      await refreshClaude()
      toast.success('Claude akkauntingiz ulandi')
      onDone?.()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (acc?.connected)
    return (
      <div className="space-y-3" data-testid="claude-connected">
        <div className="flex items-start gap-3 rounded-lg border border-success/40 bg-success/10 p-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success/20 text-success-ink">
            <Check className="size-4" />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium">Claude ulangan</p>
            <p className="tabular-nums text-xs text-muted-foreground">
              {acc.hint} · {acc.jobs ?? 0} ta ish · ${(acc.spent ?? 0).toFixed(2)} sarflandi
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="cc-model">
            Model
          </label>
          <select
            id="cc-model"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={acc.model ?? ''}
            onChange={async (e) => {
              await setClaudeModel(e.target.value)
              refreshClaude()
            }}
          >
            {Object.entries(MODELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={async () => {
              await disconnectClaude()
              await refreshClaude()
              toast('Claude uzildi')
            }}
          >
            <LogOut /> Uzish
          </Button>
        </div>
        {!st.installed && <p className="text-xs text-warning-ink">Platforma serverida Claude CLI hali o‘rnatilmagan — administratorga xabar bering.</p>}
      </div>
    )

  return (
    <div className="space-y-3" data-testid="claude-connect">
      {!compact && (
        <ol className="space-y-1.5 text-sm text-muted-foreground">
          <li>
            1.{' '}
            <a href={CONSOLE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">
              console.anthropic.com <ExternalLink className="size-3" />
            </a>{' '}
            da hisob oching va balansni to‘ldiring (Billing).
          </li>
          <li>2. API Keys → Create Key → kalitni nusxalang.</li>
          <li>3. Shu yerga qo‘yib, «Ulash»ni bosing.</li>
        </ol>
      )}
      <div className={cn('flex flex-col gap-2', !compact && 'sm:flex-row')}>
        <div className="relative flex-1">
          <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-api03-…" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && key && connect()} className="pl-8 font-mono" aria-label="Anthropic API kalit" />
        </div>
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
          {Object.entries(MODELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button onClick={connect} disabled={!key.trim() || busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Bot />} Ulash
        </Button>
      </div>
      {err && <p className="text-sm text-destructive-ink">{err}</p>}
      <p className={cn('flex gap-1.5 text-xs text-muted-foreground', compact && 'text-xs')}>
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        Kalit tekshiriladi va serverda shifrlangan holda saqlanadi; faqat sizning montajlaringiz uchun ishlatiladi, xarajat sizning Anthropic hisobingizdan (har bir token uchun).
      </p>
    </div>
  )
}

// ---------- Obuna (Pro/Max): konnektor ----------

let ccache: Connector | null = null
const csubs = new Set<(s: Connector | null) => void>()
export const refreshConnector = () =>
  connectorStatus()
    .then((s) => {
      ccache = s
      csubs.forEach((f) => f(s))
      return s
    })
    .catch(() => null)

export function useConnector() {
  const [s, setS] = useState<Connector | null>(ccache)
  useEffect(() => {
    csubs.add(setS)
    if (backend) refreshConnector()
    return () => {
      csubs.delete(setS)
    }
  }, [])
  return s
}

function CopyRow({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex gap-1.5">
        <code className={cn('min-w-0 flex-1 truncate rounded-md border bg-muted/50 px-2 py-1.5 text-xs', !mono && 'font-sans')} title={value}>
          {value}
        </code>
        <Button
          size="sm"
          variant="outline"
          aria-label={`${label} — nusxalash`}
          onClick={() => {
            navigator.clipboard?.writeText(value)
            toast.success('Nusxalandi')
          }}
        >
          <Copy />
        </Button>
      </div>
    </div>
  )
}

export function SubscriptionConnect({ compact }: { compact?: boolean }) {
  const st = useConnector()
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!backend) return <p className="text-sm text-muted-foreground">Demo rejim: ulash uchun platforma serveri (backend) kerak.</p>
  if (!st) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Tekshirilmoqda…</p>
  const make = async () => {
    if (st.active && !confirm('Yangi havola yaratilsa, eskisi ishlamay qoladi (Claude’dagi konnektorni yangilash kerak bo‘ladi). Davom etasizmi?')) return
    setBusy(true)
    try {
      const r = await createConnector()
      setUrl(r.url ?? null)
      refreshConnector()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const used = st.lastUsed ? new Date(st.lastUsed * 1000).toLocaleString('uz-UZ', { dateStyle: 'short', timeStyle: 'short' }) : null
  return (
    <div className="space-y-3" data-testid="subscription-connect">
      {st.active && (
        <div className={cn('flex items-start gap-3 rounded-lg border p-3', used ? 'border-success/40 bg-success/10' : 'border-warning/40 bg-warning/10')}>
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', used ? 'bg-success/20 text-success-ink' : 'bg-warning/20 text-warning-ink')}>
            {used ? <Check className="size-4" /> : <Link2 className="size-4" />}
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium">{used ? 'Claude’ingiz ulangan' : 'Havola tayyor — Claude’ga qo‘shing'}</p>
            <p className="text-xs text-muted-foreground">{used ? `Oxirgi murojaat: ${used} · ${st.calls ?? 0} ta amal` : 'Claude hali bu havola orqali murojaat qilmadi'}</p>
          </div>
        </div>
      )}
      {!compact && !url && (
        <p className="text-sm text-muted-foreground">
          Claude Pro yoki Max obunangiz bilan ishlaydi — API uchun alohida to‘lov yo‘q. Platformani o‘z Claude’ingizga konnektor sifatida qo‘shasiz, keyin Claude’ga «videomni montaj qil» deysiz: u kadrlarni ko‘radi, rejani yuboradi, render shu yerda bo‘ladi.
        </p>
      )}
      {url ? (
        <div className="space-y-3 rounded-lg border p-3">
          <CopyRow label="Sizning shaxsiy havolangiz (hech kimga bermang)" value={url} />
          <ol className="space-y-1.5 text-sm">
            <li>
              <b>claude.ai yoki Claude Desktop:</b> Customize → Connectors → <i>Add custom connector</i> → nom: <i>Creative Combinator</i>, URL: yuqoridagi havola → Add.
            </li>
            <li>
              <b>Claude Code (terminal):</b>
            </li>
          </ol>
          <CopyRow label="Terminalda bir marta" value={`claude mcp add --transport http creative-combinator ${url}`} />
          <p className="text-xs text-muted-foreground">So‘ng Claude’ga yozing: «Creative Combinator’dagi oxirgi videomni montaj qil». Havola faqat hozir ko‘rsatiladi — saqlab qo‘ying.</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={make} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : st.active ? <RefreshCw /> : <Link2 />} {st.active ? 'Yangi havola' : 'Ulanish havolasini olish'}
          </Button>
          {st.active && (
            <Button
              variant="outline"
              onClick={async () => {
                await revokeConnector()
                refreshConnector()
                toast('Havola bekor qilindi')
              }}
            >
              <LogOut /> Uzish
            </Button>
          )}
        </div>
      )}
      <p className="flex gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        Platforma Claude parolingiz yoki tokeningizni ko‘rmaydi: Claude Anthropic’ning o‘z ilovasida, sizning obunangiz bilan ishlaydi; platforma faqat materiallarni beradi va renderni qiladi.
      </p>
    </div>
  )
}

export function ClaudeConnect({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const [tab, setTab] = useState<'sub' | 'key'>('sub')
  const st = useClaude()
  useEffect(() => {
    if (st?.account.connected) setTab('key')
  }, [st?.account.connected])
  if (!backend) return <p className="text-sm text-muted-foreground">Demo rejimda Claude ulanmaydi — platforma serveri kerak.</p>
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Ulash usuli" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(
          [
            ['sub', compact ? 'Obuna' : 'Obuna (Pro / Max)', Crown],
            ['key', 'API kalit', KeyRound],
          ] as const
        ).map(([k, l, I]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm whitespace-nowrap text-muted-foreground', tab === k && 'bg-background text-foreground shadow-sm')}>
            <I className="size-3.5" /> {l}
          </button>
        ))}
      </div>
      {tab === 'sub' ? <SubscriptionConnect compact={compact} /> : <ApiKeyConnect compact={compact} onDone={onDone} />}
    </div>
  )
}

export function ClaudeConnectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Claude akkauntingizni ulang</DialogTitle>
          <DialogDescription>Montajni sizning Claude’ingiz qiladi — Pro/Max obunangiz yoki API kalitingiz bilan.</DialogDescription>
        </DialogHeader>
        <ClaudeConnect onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
