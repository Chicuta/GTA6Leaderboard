import { useSyncExternalStore } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'
import SUGGESTED from './missionNames.pt-BR.json'

/**
 * Nomes das missões em português (coleção `mission_names/{slug}`), preenchidos pelos
 * jogadores. Um único listener ao vivo é compartilhado por todas as telas.
 */
export interface MissionName {
  pt: string
  by: string
  by_name: string
  at: string
}

type Names = ReadonlyMap<string, MissionName>

const EMPTY: Names = new Map()
let current: Names = EMPTY
let unsubscribe: Unsubscribe | null = null
const listeners = new Set<() => void>()

function start() {
  unsubscribe = onSnapshot(
    collection(db, 'mission_names'),
    (snap) => {
      const next = new Map<string, MissionName>()
      snap.forEach((d) => {
        const v = d.data() as MissionName
        if (typeof v.pt === 'string' && v.pt.trim()) next.set(d.id, v)
      })
      current = next
      listeners.forEach((l) => l())
    },
    () => {}, // sem permissão (deslogado) ou offline: segue com o que tiver
  )
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!unsubscribe) start()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      unsubscribe?.()
      unsubscribe = null
      current = EMPTY
    }
  }
}

/** slug da missão → nome em português editado por algum jogador. */
export const useMissionNames = () => useSyncExternalStore(subscribe, () => current, () => EMPTY)

/** Tradução sugerida (feita a partir do nome em inglês; pode não ser a oficial do jogo). */
export const suggestedPtName = (slug: string): string | undefined => (SUGGESTED as Record<string, string>)[slug]

/** Nome em português que o app mostra: edição de um jogador > tradução sugerida. */
export const missionPtName = (slug: string, edited: Names) => edited.get(slug)?.pt ?? suggestedPtName(slug)

/** Grava o nome em português de uma missão; vazio apaga a edição (volta pra tradução sugerida). */
export async function saveMissionName(slug: string, pt: string) {
  const user = auth.currentUser
  if (!user) throw new Error('Sem login')
  const ref = doc(db, 'mission_names', slug)
  const name = pt.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!name) return deleteDoc(ref)
  await setDoc(ref, {
    pt: name,
    by: user.uid,
    by_name: (user.displayName ?? '').trim().slice(0, 60),
    at: new Date().toISOString(),
  })
}
