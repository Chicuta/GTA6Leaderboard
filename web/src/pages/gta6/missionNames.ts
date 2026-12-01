import { useSyncExternalStore } from 'react'
import { collection, deleteDoc, doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'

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

/** slug da missão → nome em português (só as que alguém já preencheu). */
export const useMissionNames = () => useSyncExternalStore(subscribe, () => current, () => EMPTY)

/** Grava (ou apaga, se vazio) o nome em português de uma missão. */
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
