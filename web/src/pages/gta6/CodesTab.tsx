import { useMemo } from 'react'
import { Check, Copy, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { groupBy, norm, pct, useChecklists, useExtras, useProgress, useToggleWithUndo } from './data'
import { useGtaNav } from './nav'
import { Chips, Empty, LoadingList, ProgressBar, SearchInput, Thumb } from './ui'

const ARROWS: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→' }

type View = 'cheats' | 'cofres' | 'edicoes'

export default function CodesTab() {
  const { params, setParam } = useGtaNav()
  const extras = useExtras()
  const checklists = useChecklists()
  const view = (['cheats', 'cofres', 'edicoes'].includes(params.get('view') ?? '') ? params.get('view') : 'cheats') as View
  const query = params.get('q') ?? ''
  const onlyLocked = params.get('cf') === 'faltam'
  const { sets } = useProgress()
  const setProgress = useToggleWithUndo()
  const unlocked = sets.cheats

  const cheats = useMemo(() => {
    const q = norm(query)
    const list = (extras.data?.cheats ?? []).filter(
      (c) =>
        (!onlyLocked || !unlocked.has(c.slug)) &&
        (!q || norm(`${c.name} ${c.description ?? ''} ${c.group ?? ''} ${c.unlock ?? ''}`).includes(q)),
    )
    return [...groupBy(list, (c) => c.group ?? 'Outros')]
  }, [extras.data, query, onlyLocked, unlocked])
  const cheatTotal = extras.data?.cheats.length ?? 0
  const cheatDone = (extras.data?.cheats ?? []).filter((c) => unlocked.has(c.slug)).length

  const safes = useMemo(() => {
    const q = norm(query)
    const list = (checklists.data?.safes ?? []).filter((s) => !q || norm(`${s.name} ${s.group ?? ''} ${s.code ?? ''}`).includes(q))
    return [...groupBy(list, (s) => s.group ?? 'Outros')].sort((a, b) => a[0].localeCompare(b[0]))
  }, [checklists.data, query])

  if (extras.isLoading || checklists.isLoading) return <LoadingList />

  const copy = (text: string, label = text) => {
    navigator.clipboard?.writeText(text)
    toast.success(`${label} copiado`)
  }

  return (
    <div className="space-y-3">
      <Chips
        value={view}
        onChange={(v) => setParam('view', v === 'cheats' ? null : v)}
        options={[
          { value: 'cheats', label: `Cheats (${cheatDone}/${cheatTotal})` },
          { value: 'cofres', label: `Cofres (${checklists.data?.safes.length ?? 0})` },
          { value: 'edicoes', label: 'Edições' },
        ]}
      />
      {view !== 'edicoes' && (
        <SearchInput
          value={query}
          onChange={(v) => setParam('q', v)}
          placeholder={view === 'cheats' ? 'Buscar cheat…' : 'Buscar bairro, local ou código…'}
        />
      )}

      {view === 'cheats' && (
        <>
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">Desbloqueados</span>
              <span className="tabular-nums text-muted-foreground">
                {cheatDone}/{cheatTotal} · {pct(cheatDone, cheatTotal)}%
              </span>
            </div>
            <ProgressBar value={pct(cheatDone, cheatTotal)} className="mt-1" />
          </div>
          <Chips
            value={onlyLocked ? 'faltam' : 'todos'}
            onChange={(v) => setParam('cf', v === 'todos' ? null : v)}
            options={[
              { value: 'todos', label: 'Todos' },
              { value: 'faltam', label: `Não desbloqueados (${cheatTotal - cheatDone})` },
            ]}
          />
          {cheats.length === 0 && <Empty>{onlyLocked ? 'Todos desbloqueados! 🎉' : 'Nenhum cheat encontrado.'}</Empty>}
          {cheats.map(([group, list]) => (
            <Card key={group} className="gap-2 py-3">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">{group}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y px-4">
                {list.map((c) => (
                  <div key={c.slug} className="space-y-1.5 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={unlocked.has(c.slug)}
                        aria-label={unlocked.has(c.slug) ? `Marcar ${c.name} como bloqueado` : `Marcar ${c.name} como desbloqueado`}
                        onClick={() => setProgress('cheats', [c.slug], !unlocked.has(c.slug), c.name)}
                        className={cn(
                          'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors',
                          unlocked.has(c.slug) ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-input',
                        )}
                      >
                        {unlocked.has(c.slug) && <Check className="size-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn('text-sm font-medium', unlocked.has(c.slug) && 'text-muted-foreground')}>{c.name}</p>
                        {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                      </div>
                      {c.code && (
                        <button type="button" aria-label="Copiar sequência" onClick={() => copy(c.code!, 'Sequência')}>
                          <Copy className="size-4 text-muted-foreground" />
                        </button>
                      )}
                    </div>
                    {c.code && (
                      <div className="flex flex-wrap gap-1">
                        {c.code.split(/,\s*/).map((step, i) => {
                          const arrow = ARROWS[step.trim().toLowerCase()]
                          return (
                            <kbd
                              key={i}
                              className="flex h-7 min-w-7 items-center justify-center rounded-md border bg-muted px-1.5 font-mono text-sm"
                            >
                              {arrow ?? step}
                            </kbd>
                          )
                        })}
                      </div>
                    )}
                    {c.unlock && !unlocked.has(c.slug) && (
                      <p className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                        <Lock className="size-3" /> {c.unlock}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </>
      )}

      {view === 'cofres' && (
        <>
          <p className="text-xs text-muted-foreground">
            * código relatado pela comunidade — pode variar entre jogos. Marque os cofres abertos em Checklists → Cofres.
          </p>
          {safes.length === 0 && <Empty>Nenhum cofre encontrado.</Empty>}
          {safes.map(([area, list]) => (
            <Card key={area} className="gap-1 py-3">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">{area}</CardTitle>
              </CardHeader>
              <CardContent className="divide-y px-4">
                {list.map((s) => (
                  <div key={s.slug} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{s.name}</p>
                      {s.description && <p className="line-clamp-2 text-[11px] text-muted-foreground">{s.description}</p>}
                    </div>
                    {s.code && (
                      <button
                        type="button"
                        onClick={() => copy(s.code!, `Código ${s.code}`)}
                        className="rounded-md bg-muted px-2 py-1 font-mono text-sm font-semibold tabular-nums"
                      >
                        {s.code}
                        {s.reported && <span className="text-amber-500">*</span>}
                      </button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </>
      )}

      {view === 'edicoes' &&
        extras.data?.editions.map((e) => (
          <Card key={e.slug} className="py-3">
            <CardContent className="flex gap-3 px-4">
              <Thumb src={e.icon} className="size-14" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">{e.name}</p>
                  {e.price_usd != null && <span className="text-sm tabular-nums">US$ {e.price_usd.toFixed(2)}</span>}
                </div>
                {e.description && <p className="text-xs text-muted-foreground">{e.description}</p>}
                {e.includes && e.includes.length > 0 && (
                  <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                    {e.includes.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
    </div>
  )
}
