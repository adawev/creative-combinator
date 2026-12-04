// Ijro soati: playhead vaqti va holat. Har kadrda butun muharrirni qayta chizmaslik uchun
// alohida store (useSyncExternalStore) — faqat playhead/taymkod kabi kichik komponentlar obuna bo'ladi.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export class Clock {
  t = 0
  playing = false
  rate = 1 // J/K/L shuttle: -4..4
  seekId = 0 // tashqi sakrash (foydalanuvchi) — Viewer videoni shu joyga qo'yadi
  private subs = new Set<() => void>()
  subscribe = (f: () => void) => {
    this.subs.add(f)
    return () => {
      this.subs.delete(f)
    }
  }
  private emit() {
    this.subs.forEach((f) => f())
  }
  tick(t: number) {
    if (Math.abs(t - this.t) < 1e-4) return
    this.t = t
    this.emit()
  }
  seek(t: number) {
    this.t = Math.max(0, t)
    this.seekId++
    this.emit()
  }
  setPlaying(p: boolean, rate = 1) {
    this.playing = p
    this.rate = p ? rate : 1
    this.emit()
  }
  toggle() {
    this.setPlaying(!this.playing)
  }
}

export const useClockTime = (c: Clock) => useSyncExternalStore(c.subscribe, () => c.t)
export const useClockPlaying = (c: Clock) => useSyncExternalStore(c.subscribe, () => c.playing)
export const useClockRate = (c: Clock) => useSyncExternalStore(c.subscribe, () => c.rate)

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}
