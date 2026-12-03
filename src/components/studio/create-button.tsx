import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { UploadWizard } from './upload-wizard'

export function CreateButton({ channelId, label = 'Video yuklash' }: { channelId?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Upload /> {label}
      </Button>
      <UploadWizard open={open} onOpenChange={setOpen} channelId={channelId && channelId !== 'all' ? channelId : undefined} />
    </>
  )
}
