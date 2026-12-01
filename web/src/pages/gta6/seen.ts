import { toast } from 'sonner'
import { useProgress, useToggleProgress } from './data'

export type SeenState = 'none' | 'seen' | 'got'

/** Chave nas listas "seen"/"got": "<aba do database>__<slug>". */
export const seenKey = (tab: string, slug: string) => `${tab}__${slug}`

/** Visto / pego de um item, com gravação otimista nas duas listas. */
export function useSeenState() {
  const { sets } = useProgress()
  const toggle = useToggleProgress()

  const stateOf = (key: string): SeenState => (sets.got.has(key) ? 'got' : sets.seen.has(key) ? 'seen' : 'none')

  function setState(keys: string[], next: SeenState) {
    const onError = () => toast.error('Não foi possível salvar. Tente de novo.')
    const wantSeen = next !== 'none'
    const wantGot = next === 'got'
    const seenChange = keys.filter((k) => sets.seen.has(k) !== wantSeen)
    const gotChange = keys.filter((k) => sets.got.has(k) !== wantGot)
    if (seenChange.length) toggle.mutate({ list: 'seen', keys: seenChange, done: wantSeen }, { onError })
    if (gotChange.length) toggle.mutate({ list: 'got', keys: gotChange, done: wantGot }, { onError })
  }

  return { sets, stateOf, setState }
}

