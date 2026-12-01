import { useEffect, useRef, useState } from 'react'
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/auth'
import { CHECKLIST_ORDER, useProgress, type ChecklistName } from './data'
import { useOverallProgress } from './progress'

/**
 * Perfil público de cada conta (coleção `profiles`), usado no ranking.
 * Guarda só números — as marcações continuam em `progress/{uid}`, que ninguém mais lê.
 */
export interface ProfileStats {
  /** % da platina (itens das checklists). */
  pct: number
  done: number
  total: number
  gs: number
  gsTotal: number
  /** Database: entradas marcadas como "pego" / "visto". */
  got: number
  seen: number
  dbTotal: number
  missions: number
  collections: number
  vehicles: number
  weapons: number
  achievements: number
  safes: number
}

export interface PublicProfile {
  uid: string
  name: string
  photo: string | null
  stats: ProfileStats
  updated_at: string
  joined_at?: string
}

/** Nome mostrado no ranking. Não usa o email, para não expor o endereço aos outros. */
export const displayName = (name: string | null | undefined) => name?.trim() || 'Jogador sem nome'

/**
 * Mantém o perfil público da conta logada em dia com o progresso.
 * Grava só quando algum número muda, com um pequeno atraso para juntar vários cliques.
 */
export function useSyncProfile() {
  const { user } = useAuth()
  const progress = useProgress()
  const p = useOverallProgress()
  const lastSent = useRef('')

  const name = user?.displayName ?? ''
  const photo = user?.photoURL ?? null

  useEffect(() => {
    // Sem email confirmado as regras recusam o perfil: a conta não entra no ranking.
    if (!user || !user.emailVerified || !p.ready || !progress.isSuccess) return
    const stats: ProfileStats = {
      pct: p.checklists.pct,
      done: p.checklists.done,
      total: p.checklists.total,
      gs: p.gamerscore.done,
      gsTotal: p.gamerscore.total,
      got: p.game.got,
      seen: p.game.seen,
      dbTotal: p.game.total,
      ...(Object.fromEntries(CHECKLIST_ORDER.map((l) => [l, p.lists[l].done])) as Record<ChecklistName, number>),
    }
    const key = JSON.stringify({ name, photo, stats })
    if (key === lastSent.current) return
    const timer = setTimeout(() => {
      lastSent.current = key
      const joined = user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : undefined
      setDoc(
        doc(db, 'profiles', user.uid),
        { name: name.slice(0, 60), photo, stats, updated_at: new Date().toISOString(), ...(joined && { joined_at: joined }) },
        { merge: true },
      ).catch(() => {
        lastSent.current = ''
      })
    }, 1500)
    return () => clearTimeout(timer)
  }, [user, user?.emailVerified, name, photo, p, progress.isSuccess])
}

/** Todos os perfis, ao vivo. */
export function useLeaderboard() {
  const [state, setState] = useState<{ profiles: PublicProfile[]; loading: boolean; error: boolean }>({
    profiles: [],
    loading: true,
    error: false,
  })
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'profiles'),
        (snap) =>
          setState({
            profiles: snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<PublicProfile, 'uid'>) })),
            loading: false,
            error: false,
          }),
        () => setState((s) => ({ ...s, loading: false, error: true })),
      ),
    [],
  )
  useSyncSummary(state.loading ? null : state.profiles)
  return state
}


/** Atualiza o resumo público (stats/ranking) quando os números mudam. */
function useSyncSummary(profiles: PublicProfile[] | null) {
  const { user } = useAuth()
  const lastSent = useRef('')
  useEffect(() => {
    if (!profiles || !user?.emailVerified) return
    const pcts = profiles.map((p) => p.stats?.pct ?? 0)
    const summary = {
      players: profiles.length,
      leaderPct: pcts.length ? Math.max(...pcts) : 0,
      avgPct: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
    }
    const key = JSON.stringify(summary)
    if (key === lastSent.current) return
    lastSent.current = key
    setDoc(doc(db, 'stats', 'ranking'), { ...summary, updated_at: new Date().toISOString() }).catch(() => {
      lastSent.current = ''
    })
  }, [profiles, user, user?.emailVerified])
}
