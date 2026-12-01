import { Trophy } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { useOverallProgress } from './progress'
import { ProgressBar } from './ui'

const n = (v: number) => v.toLocaleString('pt-BR')

/** Card de progresso igual no Painel e na aba Progresso. */
export function ProgressSummary() {
  const p = useOverallProgress()
  if (!p.ready) return null

  return (
    <Card className="py-3">
      <CardContent className="space-y-3 px-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Trophy className="size-3 text-amber-500" /> Rumo à platina · checklists
            </p>
            <p className="text-3xl font-bold tabular-nums">{p.checklists.pct}%</p>
          </div>
          <p className="text-right text-xs text-muted-foreground">
            {n(p.checklists.done)} de {n(p.checklists.total)} itens das checklists
            <br />
            {n(p.gamerscore.done)}/{n(p.gamerscore.total)} G em conquistas
          </p>
        </div>
        <ProgressBar value={p.checklists.pct} className="h-2" />
        <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
          <span>Tudo do jogo (database)</span>
          <span className="tabular-nums">
            <span className="font-medium text-foreground">{p.game.pct}%</span> pego · {n(p.game.got)} de {n(p.game.total)} ·{' '}
            {n(p.game.seen)} vistos
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
