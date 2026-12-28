// The few signs the interface needs, drawn in the thickness of the text around them.

import type { ReactNode } from 'react'

const icon = (paths: ReactNode, filled = false) => () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {paths}
  </svg>
)

export const Clip = icon(<path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />)
export const Send = icon(<path d="M12 19V5m-6 6 6-6 6 6" />)
export const Pause = icon(<path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z" />, true)
export const Play = icon(<path d="M8 4.8v14.4L19.5 12z" />, true)
export const Sun = icon(
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" />
  </>,
)
export const Moon = icon(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />)
export const Funnel = icon(<path d="M4 6h16M7.5 12h9M10.5 18h3" />)
export const Cross = icon(<path d="m7 7 10 10M17 7 7 17" />)
