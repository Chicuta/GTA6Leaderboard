import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, Check, Circle, Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { humanize, img, norm, pct, useDatabase, type DbEntry } from './data'
import { TAB_LABEL } from './labels'
import { useGtaNav } from './nav'
import { seenKey, useSeenState, type SeenState } from './seen'
import { useVehicleSpots } from './spots'
import { SpotDetails } from './SpotDetails'
import { Chips, Empty, LoadingList, PhotoItem, ProgressBar, SearchInput } from './ui'

/** Ordem das categorias: o que dá para "pegar" primeiro, referência no fim. */
const ORDER = [
  'wildlife',
  'vehicles',
  'weapons',
  'weapon-modifications',
  'activities',
  'challenges',
  'strangers',
  'robberies',
  'missions',
  'collections',
  'characters',
  'places',
  'regions',
  'stores',
  'gangs',
  'contacts',
  'equipment',
  'ammo',
  'radio',
  'brands',
  'gameplay',
]

type Filter = 'todos' | 'faltando' | 'vistos' | 'pegos'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'faltando', label: 'Faltando' },
  { value: 'vistos', label: 'Só vistos' },
  { value: 'pegos', label: 'Pegos' },
]

const NEXT: Record<SeenState, SeenState> = { none: 'seen', seen: 'got', got: 'none' }

/** Progresso de "tudo do jogo": cada coisa do database pode ser marcada como vista e depois pega. */
export default function EverythingTab() {
  const { params, setParam } = useGtaNav()
  const db = useDatabase()
  const { sets, stateOf, setState } = useSeenState()
  const [query, setQuery] = useState('')

  const cat = params.get('cat')
  const sub = params.get('sub') ?? 'todas'
  const filter = (FILTERS.some((f) => f.value === params.get('f')) ? params.get('f') : 'todos') as Filter

  const tabs = useMemo(() => {
    if (!db.data) return []
    const all = Object.keys(db.data.entries).filter((t) => db.data.entries[t]?.length)
    return all.sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99))
  }, [db.data])

  const stats = useMemo(() => {
    const out = new Map<string, { total: number; seen: number; got: number }>()
    for (const t of tabs) {
      const entries = db.data!.entries[t]
      let seen = 0
      let got = 0
      for (const e of entries) {
        const k = seenKey(t, e.slug)
        if (sets.got.has(k)) got++
        if (sets.seen.has(k) || sets.got.has(k)) seen++
      }
      out.set(t, { total: entries.length, seen, got })
    }
    return out
  }, [tabs, db.data, sets])

  if (db.isLoading) return <LoadingList />
  if (!db.data) return <Empty>Não foi possível carregar os dados do jogo.</Empty>

  if (!cat || !db.data.entries[cat]) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Toque num item para marcar: <Eye className="inline size-3.5 text-sky-500" /> visto →{' '}
          <Check className="inline size-3.5 text-emerald-500" /> pego/feito → limpar.
        </p>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
          {tabs.map((t) => {
            const s = stats.get(t)!
            const cover = db.data!.categories.find((c) => c.tab === t)?.cover
            return (
              <button
                key={t}
                type="button"
                onClick={() => setParam('cat', t)}
                className="overflow-hidden rounded-xl border bg-card text-left"
              >
                {cover && <img src={img(cover)} alt="" loading="lazy" className="h-16 w-full bg-muted object-cover" />}
                <div className="space-y-1 p-2">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="truncate text-sm font-medium">{TAB_LABEL[t] ?? humanize(t)}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {s.got}/{s.total}
                    </span>
                  </div>
                  <ProgressBar value={pct(s.got, s.total)} />
                  <p className="text-[11px] text-muted-foreground">
                    {pct(s.got, s.total)}% pego · {s.seen} visto{s.seen === 1 ? '' : 's'}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <CategoryList
      tab={cat}
      entries={db.data.entries[cat]}
      stats={stats.get(cat)!}
      sub={sub}
      filter={filter}
      query={query}
      onQuery={setQuery}
      onBack={() => {
        setQuery('')
        setParam('cat', null)
      }}
      onSub={(v) => setParam('sub', v === 'todas' ? null : v)}
      onFilter={(v) => setParam('f', v === 'todos' ? null : v)}
      stateOf={stateOf}
      setState={setState}
    />
  )
}

function CategoryList({
  tab,
  entries,
  stats,
  sub,
  filter,
  query,
  onQuery,
  onBack,
  onSub,
  onFilter,
  stateOf,
  setState,
}: {
  tab: string
  entries: DbEntry[]
  stats: { total: number; seen: number; got: number }
  sub: string
  filter: Filter
  query: string
  onQuery: (v: string) => void
  onBack: () => void
  onSub: (v: string) => void
  onFilter: (v: Filter) => void
  stateOf: (key: string) => SeenState
  setState: (keys: string[], next: SeenState) => void
}) {
  const { go } = useGtaNav()
  const spots = useVehicleSpots()
  const subs = useMemo(() => [...new Set(entries.map((e) => e.subcategory ?? 'Outros'))].sort(), [entries])

  const groups = useMemo(() => {
    const q = norm(query)
    const visible = entries.filter((e) => {
      if (sub !== 'todas' && (e.subcategory ?? 'Outros') !== sub) return false
      if (q && !norm(`${e.name} ${e.subcategory ?? ''}`).includes(q)) return false
      const st = stateOf(seenKey(tab, e.slug))
      if (filter === 'faltando') return st !== 'got'
      if (filter === 'vistos') return st === 'seen'
      if (filter === 'pegos') return st === 'got'
      return true
    })
    const map = new Map<string, DbEntry[]>()
    for (const e of visible) {
      const g = e.subcategory ?? 'Outros'
      map.set(g, [...(map.get(g) ?? []), e])
    }
    return [...map].sort((a, b) => a[0].localeCompare(b[0]))
  }, [entries, sub, query, filter, tab, stateOf])

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Voltar às categorias" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{TAB_LABEL[tab] ?? humanize(tab)}</p>
          <ProgressBar value={pct(stats.got, stats.total)} className="mt-1" />
        </div>
        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {stats.got}/{stats.total} pegos
          <span className="block">{stats.seen} vistos</span>
        </span>
      </div>

      <SearchInput value={query} onChange={onQuery} placeholder={`Buscar em ${TAB_LABEL[tab] ?? tab}…`} />
      <Chips value={filter} onChange={onFilter} options={FILTERS} />
      {subs.length > 1 && (
        <Chips value={sub} onChange={onSub} options={[{ value: 'todas', label: 'Todas' }, ...subs.map((s) => ({ value: s, label: s }))]} />
      )}

      {groups.length === 0 && <Empty>{filter === 'faltando' ? 'Tudo pego por aqui! 🎉' : 'Nada encontrado.'}</Empty>}

      {groups.map(([name, items]) => {
        const keys = items.map((e) => seenKey(tab, e.slug))
        const allGot = keys.every((k) => stateOf(k) === 'got')
        return (
          <Card key={name} className="gap-0 overflow-hidden py-0">
            <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
              <span className="truncate text-sm font-medium">{name}</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 text-xs"
                onClick={() => {
                  if (!allGot && !confirm(`Marcar ${items.length} itens de "${name}" como pegos?`)) return
                  setState(keys, allGot ? 'none' : 'got')
                }}
              >
                {allGot ? 'Limpar grupo' : 'Pegar todos'}
              </Button>
            </div>
            <ul className="divide-y xl:grid xl:grid-cols-2 xl:gap-x-4 xl:divide-y-0 xl:[&>li]:border-b">
              {items.map((e) => {
                const key = seenKey(tab, e.slug)
                return (
                  <EntryRow
                    key={e.slug}
                    entry={e}
                    state={stateOf(key)}
                    onState={(next) => setState([key], next)}
                    details={
                      <EntryDetails
                        entry={e}
                        state={stateOf(key)}
                        onState={(next) => setState([key], next)}
                        spot={
                          tab === 'vehicles' ? (
                            <SpotDetails spot={spots.get(e.slug)} onMap={(focus) => go('mapa', { focus })} />
                          ) : null
                        }
                      />
                    }
                  />
                )
              })}
            </ul>
          </Card>
        )
      })}
    </div>
  )
}

const STATE_UI: Record<SeenState, { icon: typeof Eye; label: string; className: string }> = {
  none: { icon: Circle, label: 'Não visto', className: 'border-input text-muted-foreground/50' },
  seen: { icon: Eye, label: 'Visto', className: 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  got: { icon: Check, label: 'Pego', className: 'border-emerald-500 bg-emerald-500 text-white' },
}

function EntryRow({
  entry,
  state,
  onState,
  details,
}: {
  entry: DbEntry
  state: SeenState
  onState: (next: SeenState) => void
  details: ReactNode
}) {
  const ui = STATE_UI[state]
  const Icon = ui.icon
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <PhotoItem src={entry.icon} alt={entry.name} details={details}>
        <span className={cn('block truncate text-sm', state === 'got' && 'text-muted-foreground')}>{entry.name}</span>
        {entry.description && (
          <span className="block truncate text-xs text-muted-foreground">{entry.description}</span>
        )}
      </PhotoItem>
      <button
        type="button"
        aria-label={`${entry.name}: ${ui.label}. Tocar para mudar.`}
        onClick={() => onState(NEXT[state])}
        className={cn('flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors', ui.className)}
      >
        <Icon className="size-4" />
      </button>
    </li>
  )
}

function EntryDetails({
  entry,
  state,
  onState,
  spot,
}: {
  entry: DbEntry
  state: SeenState
  onState: (next: SeenState) => void
  spot: ReactNode
}) {
  return (
    <div className="space-y-2 px-2 pb-1">
      {entry.subcategory && <p className="text-xs text-muted-foreground">{entry.subcategory}</p>}
      {entry.description && <p className="text-sm">{entry.description}</p>}
      {spot}
      <div className="grid grid-cols-3 gap-2">
        {(['none', 'seen', 'got'] as const).map((s) => {
          const Icon = STATE_UI[s].icon
          return (
            <Button
              key={s}
              size="sm"
              variant={state === s ? 'default' : 'outline'}
              onClick={() => onState(s)}
              className="gap-1"
            >
              <Icon className="size-4" /> {STATE_UI[s].label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}
