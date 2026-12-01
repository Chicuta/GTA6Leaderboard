import { useSyncExternalStore } from 'react'

/** true quando a media query bate (ex.: '(min-width: 1024px)'). Atualiza ao redimensionar. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Tela de PC (breakpoint lg do Tailwind). */
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)')
