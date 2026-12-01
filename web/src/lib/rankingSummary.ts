import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'

/** Resumo público do ranking (stats/ranking): só números, sem nomes. */
export interface RankingSummary {
  players: number
  leaderPct: number
  avgPct: number
  updated_at: string
}

/** Resumo do ranking para a tela de login (não precisa estar logado). */
export function useRankingSummary() {
  const [summary, setSummary] = useState<RankingSummary | null>(null)
  useEffect(() => {
    let alive = true
    getDoc(doc(db, 'stats', 'ranking'))
      .then((snap) => alive && snap.exists() && setSummary(snap.data() as RankingSummary))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return summary
}
