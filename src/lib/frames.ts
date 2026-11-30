// Mahalliy video fayldan berilgan soniyalardagi kadrlarni olib, kichik rasm (data URL) qaytaradi.
export async function grabFrames(file: File, times: number[], width = 240): Promise<{ duration: number; frames: string[] }> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.src = url
  try {
    await new Promise<void>((res, rej) => {
      video.onloadedmetadata = () => res()
      video.onerror = () => rej(new Error('video ochilmadi'))
    })
    const duration = video.duration
    const vw = video.videoWidth || 16
    const vh = video.videoHeight || 9
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.round((width * vh) / vw)
    const ctx = canvas.getContext('2d')!
    const frames: string[] = []
    for (const t of times) {
      await new Promise<void>((res) => {
        const done = () => {
          video.removeEventListener('seeked', done)
          res()
        }
        video.addEventListener('seeked', done)
        video.currentTime = Math.min(Math.max(0, t), Math.max(0, duration - 0.1))
        setTimeout(done, 1500)
      })
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.7))
    }
    return { duration, frames }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function videoDuration(file: File): Promise<number> {
  const { duration } = await grabFrames(file, [])
  return duration
}
