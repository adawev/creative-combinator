import { useMemo, useState } from 'react'
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ExternalLink, MoreHorizontal, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PageHeader, StatusBadge, Thumb } from '@/components/bits'
import { compact, tc, visibilityLabel, when } from '@/lib/format'
import { useStore, type Job } from '@/lib/store'

type Filter = 'all' | 'active' | 'scheduled' | 'done' | 'failed'
const match: Record<Filter, (j: Job) => boolean> = {
  all: () => true,
  active: (j) => j.status === 'analyzing' || j.status === 'cutting' || j.status === 'uploading',
  scheduled: (j) => j.status === 'scheduled',
  done: (j) => j.status === 'done',
  failed: (j) => j.status === 'failed',
}

export function Queue() {
  const { state, dispatch } = useStore()
  const [f, setF] = useState<Filter>('all')
  const rows = useMemo(() => state.jobs.filter(match[f]), [state.jobs, f])
  const channel = (id: string) => state.channels.find((c) => c.id === id)?.name ?? '—'

  const columns = useMemo<ColumnDef<Job>[]>(
    () => [
      {
        header: 'Video',
        cell: ({ row: { original: j } }) => (
          <div className="flex min-w-60 items-center gap-3">
            <Thumb job={j} className="w-20" />
            <div className="min-w-0">
              <p className="max-w-72 truncate font-medium">{j.title}</p>
              <p className="tabular-nums text-xs text-muted-foreground">
                {j.kind === 'shorts' ? `${j.clips?.length ?? 0} ta shorts` : tc(j.duration)} · {visibilityLabel[j.visibility]}
              </p>
            </div>
          </div>
        ),
      },
      { header: 'Kanal', cell: ({ row }) => <span className="text-muted-foreground">{channel(row.original.channelId)}</span> },
      {
        header: 'Holat',
        cell: ({ row: { original: j } }) => (
          <div className="flex w-36 flex-col gap-1.5">
            <StatusBadge status={j.status} className="self-start" />
            {match.active(j) && <Progress value={j.progress} className="h-1" aria-label={`${Math.round(j.progress)}%`} />}
            {j.error && <span className="max-w-36 truncate text-xs text-destructive-ink" title={j.error}>{j.error}</span>}
          </div>
        ),
      },
      {
        header: 'Vaqt',
        cell: ({ row: { original: j } }) => <span className="tabular-nums text-xs whitespace-nowrap text-muted-foreground">{when(j.at ?? j.createdAt)}</span>,
      },
      {
        header: "Ko‘rish",
        cell: ({ row: { original: j } }) => <span className="tabular-nums text-xs">{j.views !== undefined ? compact(j.views) : '—'}</span>,
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Amallar</span>,
        cell: ({ row: { original: j } }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Amallar">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {j.ytId && (
                <DropdownMenuItem asChild>
                  <a href={`https://studio.youtube.com/video/${j.ytId}/edit`} target="_blank" rel="noreferrer">
                    <ExternalLink /> YouTube Studio
                  </a>
                </DropdownMenuItem>
              )}
              {j.status === 'scheduled' && !j.real && (
                <DropdownMenuItem
                  onClick={() => {
                    dispatch({ type: 'publishNow', id: j.id })
                    toast('Hozir joylanmoqda')
                  }}
                >
                  <Send /> Hozir joylash
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => dispatch({ type: 'removeJob', id: j.id })}>
                <Trash2 /> O‘chirish
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.channels],
  )

  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel(), getRowId: (r) => r.id, autoResetAll: false })
  const count = (k: Filter) => state.jobs.filter(match[k]).length

  return (
    <div className="space-y-6">
      <PageHeader title="Navbat" />

      <Tabs value={f} onValueChange={(v) => setF(v as Filter)}>
        <TabsList>
          {(
            [
              ['all', 'Hammasi'],
              ['active', 'Jarayonda'],
              ['scheduled', 'Rejada'],
              ['done', 'Joylandi'],
              ['failed', 'Xato'],
            ] as const
          )
            .filter(([k]) => k !== 'failed' || count('failed') > 0)
            .map(([k, l]) => (
            <TabsTrigger key={k} value={k} filter>
              {l} <span className="ml-1 tabular-nums text-xs text-muted-foreground">{count(k)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => (
                  <TableHead key={h.id} className="h-10 text-xs first:pl-4">
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((r) => (
              <TableRow key={r.id}>
                {r.getVisibleCells().map((c) => (
                  <TableCell key={c.id} className="py-3 first:pl-4">
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                  Bo‘sh
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}
