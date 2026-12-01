import { useMemo } from 'react'
import { CHECKLIST_ORDER, pct, useChecklists, useDatabase, useProgress, type ChecklistName } from './data'
import { seenKey } from './seen'

/**
 * Números de progresso — uma fonte só para o Painel e a aba Progresso.
 * - Checklists: itens das listas oficiais (missões, colecionáveis, conquistas…). É a métrica principal.
 * - Tudo do jogo: entradas do database marcadas como "pego" (contadas à parte, porque
 *   veículos/armas/missões aparecem nos dois lugares e somar contaria em dobro).
 */
export function useOverallProgress() {
  const checklists = useChecklists()
  const db = useDatabase()
  const { sets } = useProgress()

  return useMemo(() => {
    let clTotal = 0
    let clDone = 0
    const lists = {} as Record<ChecklistName, { done: number; total: number }>
    for (const name of CHECKLIST_ORDER) {
      const items = checklists.data?.[name] ?? []
      const done = items.filter((i) => sets[name].has(i.slug)).length
      lists[name] = { done, total: items.length }
      clTotal += items.length
      clDone += done
    }
    const ach = checklists.data?.achievements ?? []
    const gsTotal = ach.reduce((a, b) => a + (b.gamerscore ?? 0), 0)
    const gsDone = ach.filter((a) => sets.achievements.has(a.slug)).reduce((a, b) => a + (b.gamerscore ?? 0), 0)

    let dbTotal = 0
    let seen = 0
    let got = 0
    for (const [tab, entries] of Object.entries(db.data?.entries ?? {})) {
      for (const e of entries) {
        dbTotal++
        const k = seenKey(tab, e.slug)
        if (sets.got.has(k)) got++
        if (sets.seen.has(k) || sets.got.has(k)) seen++
      }
    }
    return {
      ready: !!checklists.data,
      lists,
      checklists: { done: clDone, total: clTotal, pct: pct(clDone, clTotal) },
      game: { got, seen, total: dbTotal, pct: pct(got, dbTotal) },
      gamerscore: { done: gsDone, total: gsTotal },
    }
  }, [checklists.data, db.data, sets])
}
