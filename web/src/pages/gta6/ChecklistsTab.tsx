import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Copy, Flag, BookOpen, ListChecks, LocateFixed, MapPin, RotateCcw, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  CHECKLIST_META,
  CHECKLIST_ORDER,
  SECTION_LABEL,
  SOURCE_URL,
  groupBy,
  humanize,
  missionMarkerId,
  missionStart,
  norm,
  parsePins,
  pct,
  storyLine,
  useChecklists,
  useDatabase,
  useProgress,
  useResetProgress,
  useToggleWithUndo,
  type ChecklistItem,
  type ChecklistName,
  type Pin,
} from './data'
import { useGtaNav } from './nav'
import { MissionNameEditor } from './MissionNameEditor'
import { Chips, Empty, LoadingList, ProgressBar, SearchInput, Thumb } from './ui'

const NO_ITEMS: ChecklistItem[] = []

type Filter = 'todos' | 'pendentes' | 'feitos'

export default function ChecklistsTab() {
  const { params, setParam, go } = useGtaNav()
  const checklists = useChecklists()
  const db = useDatabase()
  // Página de cada item no MetaForge (guia), por slug — o database usa os mesmos slugs.
  const guideUrls = useMemo(() => {
    const out = new Map<string, string>()
    for (const entries of Object.values(db.data?.entries ?? {})) for (const e of entries) if (e.url) out.set(e.slug, e.url)
    return out
  }, [db.data])
  const { sets } = useProgress()
  const setProgress = useToggleWithUndo()
  const reset = useResetProgress()
  const [showComplete, setShowComplete] = useState(false)

  const list = (CHECKLIST_ORDER.includes(params.get('list') as ChecklistName)
    ? params.get('list')
    : 'missions') as ChecklistName
  const query = params.get('q') ?? ''
  const section = params.get('section') ?? 'all'
  const filter = (params.get('filter') as Filter) ?? 'todos'
  const focusGroup = params.get('group')

  const items = checklists.data?.[list] ?? NO_ITEMS
  const done = sets[list]
  const customPins = useMemo(() => parsePins(sets.pins), [sets.pins])
  const story = useMemo(() => (list === 'missions' ? storyLine(items) : NO_ITEMS), [list, items])
  const storyIndex = useMemo(() => new Map(story.map((m, i) => [m.slug, i])), [story])

  const sections = useMemo(() => [...new Set(items.map((i) => i.section).filter(Boolean))] as string[], [items])

  const groups = useMemo(() => {
    const q = norm(query)
    const filtered = items.filter((i) => {
      if (section !== 'all' && i.section !== section) return false
      if (filter === 'pendentes' && done.has(i.slug)) return false
      if (filter === 'feitos' && !done.has(i.slug)) return false
      if (q && !norm(`${i.name} ${i.nameEn ?? ''} ${i.group ?? ''} ${i.sub ?? ''} ${i.code ?? ''}`).includes(q)) return false
      return true
    })
    // Progresso do grupo considera o grupo inteiro, não só o que o filtro mostra.
    const all = groupBy(items, (i) => i.group ?? 'Outros')
    return [...groupBy(filtered, (i) => i.group ?? 'Outros')].map(([name, visible]) => {
      const groupItems = all.get(name) ?? visible
      const groupDone = groupItems.filter((i) => done.has(i.slug)).length
      return { name, visible, items: groupItems, done: groupDone, complete: groupDone === groupItems.length }
    })
  }, [items, query, section, filter, done])

  if (checklists.isLoading) return <LoadingList />

  const listDone = items.filter((i) => done.has(i.slug)).length
  // Busca ou filtro "Feitos": mostra tudo junto. Senão, grupos completos vão para o fim, recolhidos.
  const flat = !!query || filter === 'feitos'
  const active = flat ? groups : groups.filter((g) => !g.complete)
  const completeGroups = flat ? [] : groups.filter((g) => g.complete)
  // Grupo "onde você parou": o primeiro começado e não terminado; senão, o primeiro pendente.
  const current = (active.find((g) => g.done > 0 && !g.complete) ?? active.find((g) => !g.complete))?.name
  const openAll = !!query || groups.length <= 3

  function handleReset() {
    if (!confirm(`Desmarcar todos os ${listDone} itens de "${CHECKLIST_META[list].label}"?`)) return
    reset.mutate(list, { onSuccess: () => toast.success('Lista zerada') })
  }

  /** História é linear: estar na missão N significa ter feito as anteriores. */
  function markUpTo(item: ChecklistItem) {
    const idx = storyIndex.get(item.slug)
    if (idx == null) return
    setProgress(
      list,
      story.slice(0, idx + 1).map((m) => m.slug),
      true,
      `história até “${item.name}”`,
    )
  }

  function canMarkUpTo(item: ChecklistItem) {
    const idx = storyIndex.get(item.slug)
    return !!idx && story.slice(0, idx + 1).some((m) => !done.has(m.slug))
  }

  const renderGroup = (g: (typeof groups)[number]) => (
    <GroupCard
      key={g.name}
      list={list}
      name={g.name}
      visible={g.visible}
      total={g.items.length}
      doneCount={g.done}
      done={done}
      defaultOpen={openAll || focusGroup === g.name || g.name === current}
      customPins={customPins}
      guideUrls={guideUrls}
      onSet={(keys, value, label) => setProgress(list, keys, value, label)}
      onAll={(value) => setProgress(list, g.items.map((i) => i.slug), value, `grupo ${g.name}`)}
      onMap={(focus) => go('mapa', { focus })}
      onSetPin={(item) => go('mapa', { setpin: item.slug })}
      onMarkUpTo={markUpTo}
      canMarkUpTo={canMarkUpTo}
    />
  )

  return (
    <div className="space-y-3">
      <Chips
        value={list}
        onChange={(v) => go('progresso', { list: v })}
        options={CHECKLIST_ORDER.map((l) => ({ value: l, label: CHECKLIST_META[l].short }))}
      />

      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-medium">{CHECKLIST_META[list].label}</span>
            <span className="tabular-nums text-muted-foreground">
              {listDone}/{items.length} · {pct(listDone, items.length)}%
            </span>
          </div>
          <ProgressBar value={pct(listDone, items.length)} className="mt-1" />
          {list !== 'achievements' && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              {(() => {
                const onMap = items.filter((i) => i.pin || i.contactPin || i.areaPin).length
                // A checklist conta itens; o mapa conta locais — por isso os totais diferem.
                return onMap === items.length
                  ? 'Todos têm local no mapa'
                  : `${onMap} de ${items.length} com local no mapa${list === 'missions' ? ' (a maioria aproximado)' : ''}`
              })()}
            </p>
          )}
        </div>
        {listDone > 0 && (
          <Button variant="ghost" size="icon" aria-label="Zerar lista" onClick={handleReset}>
            <RotateCcw className="size-4" />
          </Button>
        )}
      </div>

      <SearchInput value={query} onChange={(v) => setParam('q', v)} placeholder="Buscar nome, grupo, código…" />

      <div className="flex flex-wrap gap-2">
        <Chips
          value={filter}
          onChange={(v) => setParam('filter', v === 'todos' ? null : v)}
          options={[
            { value: 'todos', label: 'Todos' },
            { value: 'pendentes', label: 'Pendentes' },
            { value: 'feitos', label: 'Feitos' },
          ]}
        />
      </div>
      {sections.length > 1 && (
        <Chips
          value={section}
          onChange={(v) => setParam('section', v === 'all' ? null : v)}
          options={[
            { value: 'all', label: 'Todas as seções' },
            ...sections.map((s) => ({ value: s, label: SECTION_LABEL[s] ?? humanize(s) })),
          ]}
        />
      )}

      {groups.length === 0 && <Empty>Nada encontrado.</Empty>}
      {groups.length > 0 && active.length === 0 && <Empty>Tudo feito por aqui! 🎉</Empty>}

      {active.map(renderGroup)}

      {completeGroups.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={showComplete}
            onClick={() => setShowComplete(!showComplete)}
            className="flex w-full items-center justify-center gap-1 py-2 text-xs text-muted-foreground"
          >
            <Check className="size-3.5 text-emerald-500" />
            {showComplete ? 'Esconder' : 'Mostrar'}{' '}
            {completeGroups.length === 1 ? '1 grupo completo' : `${completeGroups.length} grupos completos`}
            <ChevronDown className={cn('size-3.5 transition-transform', showComplete && 'rotate-180')} />
          </button>
          {showComplete && completeGroups.map(renderGroup)}
        </>
      )}
    </div>
  )
}

function GroupCard({
  list,
  name,
  visible,
  total,
  doneCount,
  done,
  defaultOpen,
  customPins,
  guideUrls,
  onSet,
  onAll,
  onMap,
  onSetPin,
  onMarkUpTo,
  canMarkUpTo,
}: {
  list: ChecklistName
  name: string
  visible: ChecklistItem[]
  total: number
  doneCount: number
  done: Set<string>
  defaultOpen: boolean
  customPins: Map<string, Pin>
  guideUrls: Map<string, string>
  onSet: (keys: string[], value: boolean, label?: string) => void
  onAll: (value: boolean) => void
  onMap: (focus: string) => void
  onSetPin: (item: ChecklistItem) => void
  onMarkUpTo: (item: ChecklistItem) => void
  canMarkUpTo: (item: ChecklistItem) => boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  // Abre sozinho quando vira o grupo atual (ex.: terminou o anterior), mas continua podendo fechar.
  useEffect(() => {
    if (defaultOpen) setOpen(true)
  }, [defaultOpen])
  const complete = doneCount === total

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className={cn('truncate text-sm font-medium', complete && 'text-emerald-600 dark:text-emerald-400')}>
              {complete && <Check className="mr-1 inline size-3.5" />}
              {name}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {doneCount}/{total}
            </span>
          </div>
          <ProgressBar value={pct(doneCount, total)} className="mt-1.5" />
        </div>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="border-t">
          <div className="flex justify-end px-2 py-1">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onAll(!complete)}>
              {complete ? 'Desmarcar grupo' : 'Marcar grupo inteiro'}
            </Button>
          </div>
          <ul className="divide-y xl:grid xl:grid-cols-2 xl:divide-y-0 xl:[&>li]:border-b">
            {visible.map((item) => (
              <ItemRow
                key={item.slug}
                list={list}
                item={item}
                checked={done.has(item.slug)}
                customPin={customPins.get(item.slug)}
                guideUrl={list === 'achievements' ? undefined : guideUrls.get(item.slug)}
                onToggle={() => onSet([item.slug], !done.has(item.slug), item.name)}
                onMap={onMap}
                onSetPin={() => onSetPin(item)}
                onMarkUpTo={canMarkUpTo(item) ? () => onMarkUpTo(item) : undefined}
              />
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function ItemRow({
  list,
  item,
  checked,
  customPin,
  guideUrl,
  onToggle,
  onMap,
  onSetPin,
  onMarkUpTo,
}: {
  list: ChecklistName
  item: ChecklistItem
  checked: boolean
  customPin?: Pin
  guideUrl?: string
  onToggle: () => void
  onMap: (focus: string) => void
  onSetPin: () => void
  onMarkUpTo?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  // Local: exato (fonte) > definido por você > ponto do contato que dá a missão (aproximado).
  const start = list === 'missions' && !item.pin ? missionStart(item, customPin) : null
  const focus = item.pin ? (item.pin[2] ?? `${item.pin[0]},${item.pin[1]}`) : start ? missionMarkerId(item.slug) : null
  const approx = !!start?.approx
  const canSetPin = list === 'missions' && !item.pin

  return (
    <li className="px-3 py-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={checked ? `Desmarcar ${item.name}` : `Marcar ${item.name}`}
          onClick={onToggle}
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors',
            checked ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-input',
          )}
        >
          {checked && <Check className="size-4" />}
        </button>
        {list !== 'safes' && (
          <Thumb src={item.icon} alt={item.name} zoom fallback={list === 'missions' ? Flag : undefined} className="size-10" />
        )}
        <button
          type="button"
          aria-expanded={expanded}
          className="min-w-0 flex-1 text-left"
          onClick={() => setExpanded(!expanded)}
        >
          <span className={cn('block truncate text-sm', checked && 'text-muted-foreground line-through')}>
            {item.name}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {list === 'achievements'
              ? `${item.trophy ?? ''} · ${item.gamerscore ?? 0} G${item.secret ? ' · secreta' : ''}`
              : list === 'safes'
                ? `${item.kind === 'safe' ? 'Cofre' : humanize(item.kind ?? '')} · ${humanize(item.place ?? '')}`
                : list === 'missions'
                  ? [item.nameEn, missionSynopsis(item)].filter(Boolean).join(' · ')
                  : (item.sub ?? item.edition ?? '')}
          </span>
        </button>
        {list === 'safes' && item.code && <SafeCode code={item.code} reported={item.reported} />}
        {list === 'achievements' && item.trophy === 'Platinum' && <Trophy className="size-4 text-amber-500" />}
        {focus && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={approx ? 'Ver local aproximado no mapa' : 'Ver no mapa'}
            onClick={() => onMap(focus)}
          >
            <MapPin className={cn('size-4', customPin && 'text-sky-500')} />
          </Button>
        )}
      </div>
      {expanded && (
        <div className="mt-2 space-y-2 pl-9 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2 py-0.5 font-medium',
                checked ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-muted',
              )}
            >
              {checked ? 'Feito' : 'Pendente'}
            </span>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onToggle}>
              {checked ? 'Desmarcar' : 'Marcar como feito'}
            </Button>
            {onMarkUpTo && (
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onMarkUpTo}>
                <ListChecks className="size-3.5" /> Marcar até aqui
              </Button>
            )}
            {focus && (
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => onMap(focus)}>
                <MapPin className="size-3.5" /> Ver no mapa
              </Button>
            )}
            {canSetPin && (
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onSetPin}>
                <LocateFixed className="size-3.5" /> {customPin ? 'Mudar local' : 'Definir local no mapa'}
              </Button>
            )}
          </div>
          {list === 'missions' && <MissionNameEditor item={item} />}
          {onMarkUpTo && <p>“Marcar até aqui” marca esta e todas as missões da história antes dela.</p>}
          {start && <p>{start.label}.</p>}
          {!focus && list === 'missions' && (
            <p>A fonte (MetaForge) não informa o local desta missão. Use “Definir local no mapa” para guardar o seu.</p>
          )}
          {item.description && <p>{item.description}</p>}
          {(item.guides?.length || guideUrl) && (
            <div className="flex flex-wrap gap-2">
              {guideUrl && <GuideLink href={SOURCE_URL(guideUrl)}>Guia deste item no MetaForge</GuideLink>}
              {item.guides?.map((g, i) =>
                typeof g === 'string' ? (
                  <p key={i} className="rounded bg-muted px-2 py-1">
                    {g}
                  </p>
                ) : (
                  <GuideLink key={i} href={SOURCE_URL(g.url)}>
                    {g.title}
                  </GuideLink>
                ),
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

function SafeCode({ code, reported }: { code: string; reported?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(code)
        toast.success(`Código ${code} copiado`)
      }}
      className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 font-mono text-sm font-semibold tabular-nums"
      title={reported ? 'Código relatado pela comunidade (pode variar)' : undefined}
    >
      {code}
      {reported && <span className="text-amber-500">*</span>}
      <Copy className="size-3 text-muted-foreground" />
    </button>
  )
}

/** Linha curta da missão: a sinopse da fonte; sem ela, o que se sabe (tipo, contato, capítulo). */
function missionSynopsis(item: ChecklistItem) {
  if (item.description) return item.description
  const chapter = item.sub?.match(/chapter (\d+)/i)?.[1]
  const from = chapter ? ` · a partir do cap. ${chapter}` : ''
  if (item.section === 'side') return `Secundária de ${item.group ?? 'contato'}${from}`
  if (item.group === 'Objectives') return `Objetivo da história${from}`
  return item.sub ?? ''
}

function GuideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-foreground hover:bg-muted"
    >
      <BookOpen className="size-3.5" /> {children}
    </a>
  )
}
