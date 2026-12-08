import { useEffect, useState } from 'react'

/** The window's inner width, kept up to date as it is resized. */
export function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = (): void => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

/** Below this window width the Workspace is cramped: the list of interviews
 * folds itself away, and the right panel takes at most RIGHT_PANEL_SHARE. */
export const NARROW_WINDOW = 1100
export const RIGHT_PANEL_SHARE = 0.4
export const RIGHT_PANEL_FLOOR = 220
