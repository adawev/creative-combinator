import { cn } from '@/lib/utils'

const tones = {
  gray: 'bg-neutral-100 text-neutral-600',
  blue: 'bg-blue-50 text-blue-700',
  amber: 'bg-amber-50 text-amber-700',
  green: 'bg-green-50 text-green-700',
} as const

export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: React.ReactNode }) => (
  <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
)
