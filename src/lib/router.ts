import { useEffect, useState } from 'react'

// Hash router: GitHub Pages'da server sozlamasiz ishlaydi.
export type Route = { path: string; query: URLSearchParams }

const read = (): Route => {
  const [path, q = ''] = (location.hash.slice(1) || '/').split('?')
  return { path: path || '/', query: new URLSearchParams(q) }
}

export function useRoute() {
  const [r, setR] = useState(read)
  useEffect(() => {
    const on = () => {
      setR(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return r
}

export const go = (to: string) => {
  location.hash = to
}
