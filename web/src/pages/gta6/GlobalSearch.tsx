import { useMemo, useState, type ReactNode } from 'react'
import { BookOpen, Check, ListChecks, MapPin, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import {
  CHECKLIST_META,
  CHECKLIST_ORDER,
  norm,
  useChecklists,
  useDatabase,
  useMarkerLinks,
  useMarkers,
  useProgress,
} from './data'
import { TAB_LABEL, subcategoryLabel } from './labels'
import { useGtaNav, type Gta6Tab } from './nav'
import { SearchInput, Thumb } from './ui'

const PER_SECTION = 6

interface Hit {
  key: string
  name: string
  sub: string
  icon?: string
  done?: boolean
  go: [Gta6Tab, Record<string, string>]
}

/**
 * Busca única do módulo: checklists, database e pontos do mapa num lugar só.
 * O database e os marcadores (≈2 MB) só são baixados quando a busca é aberta.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size="icon" aria-label="Buscar no GTA 6" onClick={() => setOpen(true)}>
        <Search className="size-5" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 grid-rows-[auto_auto_1fr] overflow-hidden sm:max-w-lg">
          <DialogTitle>Buscar no GTA 6</DialogTitle>
          {open && <SearchBody onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function SearchBody({ onDone }: { onDone: () => void }) {
  const [query, setQuery] = useState('')
  const { go } = useGtaNav()
  const checklists = useChecklists()
  const db = useDatabase()
  const markers = useMarkers()
  const { sets } = useProgress()
  const links = useMarkerLinks(checklists.data)

  const q = norm(query.trim())

  const sections = useMemo(() => {
    if (q.length < 2) return null
    const checklistHits: Hit[] = []
    if (checklists.data) {
      for (const list of CHECKLIST_ORDER) {
        for (const i of checklists.data[list]) {
          if (!norm(`${i.name} ${i.nameEn ?? ''} ${i.group ?? ''} ${i.code ?? ''}`).includes(q)) continue
          checklistHits.push({
            key: `${list}-${i.slug}`,
            name: i.name,
            sub: `${CHECKLIST_META[list].label}${i.group ? ` · ${i.group}` : ''}`,
            icon: list === 'safes' ? undefined : i.icon,
            done: sets[list].has(i.slug),
            go: ['progresso', { list, q: i.name }],
          })
        }
      }
    }
    const dbHits: Hit[] = []
    if (db.data) {
      for (const [tab, entries] of Object.entries(db.data.entries)) {
        for (const e of entries) {
          if (!norm(e.name).includes(q)) continue
          dbHits.push({
            key: `${tab}-${e.slug}`,
            name: e.name,
            sub: `${TAB_LABEL[tab] ?? tab}${e.subcategory ? ` · ${e.subcategory}` : ''}`,
            icon: e.icon,
            go: ['database', { cat: tab, item: e.slug }],
          })
        }
      }
    }
    const mapHits: Hit[] = []
    if (markers.data) {
      const { categories } = markers.data
      for (const m of markers.data.markers) {
        if (!m[4] || !norm(m[4]).includes(q)) continue
        mapHits.push({
          key: m[0],
          name: m[4],
          sub: subcategoryLabel(categories[m[3]].subcategory),
          done: links.has(m[0]) ? sets[links.get(m[0])!.list].has(links.get(m[0])!.item.slug) : sets.markers.has(m[0]),
          go: ['mapa', { focus: m[0] }],
        })
      }
    }
    // Começa-com primeiro: "gear" acha "Gear Up" antes de "Landgear".
    const rank = (h: Hit) => (norm(h.name).startsWith(q) ? 0 : 1)
    const sort = (hits: Hit[]) => hits.sort((a, b) => rank(a) - rank(b))
    return { checklistHits: sort(checklistHits), dbHits: sort(dbHits), mapHits: sort(mapHits) }
  }, [q, checklists.data, db.data, markers.data, sets, links])

  function pick(hit: Hit) {
    go(...hit.go)
    onDone()
  }

  const loading = checklists.isLoading || db.isLoading || markers.isLoading
  const empty =
    sections && !sections.checklistHits.length && !sections.dbHits.length && !sections.mapHits.length

  return (
    <>
      <SearchInput value={query} onChange={setQuery} placeholder="Missão, arma, carro, carta, loja…" />
      <div className="-mx-2 min-h-0 overflow-y-auto px-2">
        {!sections && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Digite pelo menos 2 letras. Procura nas checklists, no database e nos pontos do mapa.
          </p>
        )}
        {sections && (
          <div className="space-y-3 pb-1">
            <Section title="Checklists" icon={<ListChecks className="size-3.5" />} hits={sections.checklistHits} onPick={pick} />
            <Section title="Database" icon={<BookOpen className="size-3.5" />} hits={sections.dbHits} onPick={pick} />
            <Section title="Mapa" icon={<MapPin className="size-3.5" />} hits={sections.mapHits} onPick={pick} />
            {loading && <p className="text-center text-xs text-muted-foreground">Carregando dados…</p>}
            {empty && !loading && <p className="py-6 text-center text-sm text-muted-foreground">Nada encontrado.</p>}
          </div>
        )}
      </div>
    </>
  )
}

function Section({
  title,
  icon,
  hits,
  onPick,
}: {
  title: string
  icon: ReactNode
  hits: Hit[]
  onPick: (hit: Hit) => void
}) {
  const [all, setAll] = useState(false)
  if (hits.length === 0) return null
  const shown = all ? hits.slice(0, 50) : hits.slice(0, PER_SECTION)
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon} {title} <span className="tabular-nums">({hits.length})</span>
      </p>
      <ul className="divide-y rounded-lg border">
        {shown.map((h) => (
          <li key={h.key}>
            <button type="button" onClick={() => onPick(h)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
              {h.icon !== undefined || title !== 'Mapa' ? <Thumb src={h.icon} className="size-9" /> : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{h.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{h.sub}</span>
              </span>
              {h.done && <Check className="size-4 shrink-0 text-emerald-500" aria-label="Feito" />}
            </button>
          </li>
        ))}
      </ul>
      {hits.length > PER_SECTION && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 text-xs text-primary">
          {all ? 'Mostrar menos' : `Ver mais ${Math.min(hits.length, 50) - PER_SECTION}`}
        </button>
      )}
    </div>
  )
}
