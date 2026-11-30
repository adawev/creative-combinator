import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Segmented } from '@/components/ui/segmented'
import { JobRow } from '@/components/JobRow'
import { useStore, type Job } from '@/lib/store'

type Filter = 'all' | 'active' | 'scheduled' | 'done'

const match: Record<Filter, (j: Job) => boolean> = {
  all: () => true,
  active: (j) => j.status === 'cutting' || j.status === 'uploading',
  scheduled: (j) => j.status === 'scheduled',
  done: (j) => j.status === 'done',
}

export function Queue() {
  const { state } = useStore()
  const [f, setF] = useState<Filter>('all')
  const list = state.jobs.filter(match[f])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Navbat</h1>
        <Button asChild size="sm">
          <a href="#/yangi">
            <Plus className="h-4 w-4" /> Yangi
          </a>
        </Button>
      </div>

      <div className="overflow-x-auto">
        <Segmented
          value={f}
          onChange={setF}
          options={[
            { value: 'all', label: 'Hammasi' },
            { value: 'active', label: 'Jarayonda' },
            { value: 'scheduled', label: 'Rejada' },
            { value: 'done', label: 'Joylandi' },
          ]}
        />
      </div>

      <Card className="divide-y divide-neutral-100">
        {list.map((j) => (
          <JobRow key={j.id} job={j} removable />
        ))}
        {list.length === 0 && <p className="p-8 text-center text-sm text-neutral-400">Bo'sh</p>}
      </Card>
    </div>
  )
}
