import { cn } from '@/lib/utils'

type Opt<T extends string> = { value: T; label: React.ReactNode }

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Opt<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-neutral-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            value === o.value ? 'bg-white shadow-sm' : 'text-neutral-500 hover:text-neutral-900',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
