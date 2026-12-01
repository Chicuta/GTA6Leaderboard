import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, ExternalLink, Star } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  SOURCE_URL,
  humanize,
  norm,
  useDatabase,
  useProgress,
  useToggleProgress,
  type DbEntry,
} from './data'
import { TAB_LABEL } from './labels'
import { useGtaNav } from './nav'
import { Chips, Empty, LoadingList, SearchInput, StatBar, Thumb } from './ui'


const FIELD_LABEL: Record<string, string> = {
  manufacturer: 'Fabricante',
  model: 'Modelo',
  era: 'Era',
  style: 'Estilo',
  rating_road: 'Nota asfalto',
  rating_off_road: 'Nota off-road',
  mod_shop_specialist: 'Oficina',
  register_price: 'Preço de registro',
  sell_price: 'Preço de venda',
  buy_price: 'Preço',
  price: 'Preço',
  weapon_class: 'Classe',
  weapon_group: 'Grupo',
  fire_mode: 'Disparo',
  caliber: 'Calibre',
  ammo_type: 'Munição',
  is_unique_variant: 'Variante única',
  pack_size: 'Pacote',
  compatible_weapons: 'Armas compatíveis',
  total_count: 'Total',
  required_for_100: 'Para 100%',
  related_achievement: 'Conquista',
  role: 'Papel',
  region: 'Região',
  location: 'Local',
  territory: 'Território',
  genre: 'Gênero',
  hosts: 'Apresentadores',
  type: 'Tipo',
  order: 'Ordem',
  recommended_weapon: 'Arma recomendada',
  stranger: 'Estranho',
  first_available_chapter: 'Disponível a partir de',
  counts_toward_strangers_and_freaks: 'Conta p/ Strangers & Freaks',
}
const STAT_LABEL: Record<string, string> = {
  speed: 'Velocidade',
  acceleration: 'Aceleração',
  asphalt_handling: 'Dirigibilidade',
  off_road_handling: 'Off-road',
  strength: 'Resistência',
  damage: 'Dano',
  accuracy: 'Precisão',
  handling: 'Manuseio',
  range: 'Alcance',
  magazine: 'Pente',
  fire_rate: 'Cadência',
}
const HIDDEN = new Set(['slug', 'name', 'icon', 'subcategory', 'description', 'url', 'stats', 'looks', 'gallery', 'banner'])
const PRICE_FIELDS = new Set(['register_price', 'sell_price', 'buy_price', 'price'])

/** Preço de lista do item (armas: compra; veículos: registro). */
function priceOf(e: Record<string, unknown>): number | null {
  const v = e.buy_price ?? e.register_price ?? e.price
  return typeof v === 'number' ? v : null
}

/** Veículos vão para a garagem e armas para o arsenal. */
function ownedList(e: DbEntry | null): 'garage' | 'arsenal' | null {
  const tab = e?._tab
  return tab === 'vehicles' ? 'garage' : tab === 'weapons' ? 'arsenal' : null
}

const favKey = (tab: string, slug: string) => `${tab}__${slug}`

export default function DatabaseTab() {
  const { params, setParam, go } = useGtaNav()
  const db = useDatabase()
  const { sets } = useProgress()
  const toggle = useToggleProgress()
  const [open, setOpen] = useState<DbEntry | null>(null)

  const cat = params.get('cat')
  const query = params.get('q') ?? ''
  const sub = params.get('sub') ?? 'all'
  const itemParam = params.get('item')

  // ?cat=<tab>&item=<slug> (vindo da busca geral): abre o item direto.
  useEffect(() => {
    if (!itemParam || !cat || !db.data) return
    const entry = db.data.entries[cat]?.find((e) => e.slug === itemParam)
    if (entry) setOpen({ ...entry, _tab: cat })
    setParam('item', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemParam, cat, db.data])

  const entries = useMemo(() => {
    if (!db.data) return []
    if (cat === 'favoritos') {
      return Object.entries(db.data.entries).flatMap(([tab, list]) =>
        list.filter((e) => sets.favorites.has(favKey(tab, e.slug))).map((e) => ({ ...e, _tab: tab })),
      )
    }
    if (cat) return (db.data.entries[cat] ?? []).map((e) => ({ ...e, _tab: cat }))
    // Sem categoria: a busca procura em tudo.
    if (!query) return []
    return Object.entries(db.data.entries).flatMap(([tab, list]) => list.map((e) => ({ ...e, _tab: tab })))
  }, [db.data, cat, query, sets.favorites])

  const subs = useMemo(() => [...new Set(entries.map((e) => e.subcategory).filter(Boolean))] as string[], [entries])

  const filtered = useMemo(() => {
    const q = norm(query)
    return entries
      .filter((e) => (sub === 'all' || e.subcategory === sub) && (!q || norm(`${e.name} ${e.subcategory ?? ''}`).includes(q)))
      .slice(0, 300)
  }, [entries, query, sub])

  if (db.isLoading || !db.data) return <LoadingList />

  const favCount = sets.favorites.size

  function toggleFav(tab: string, slug: string) {
    const key = favKey(tab, slug)
    const value = !sets.favorites.has(key)
    toggle.mutate(
      { list: 'favorites', keys: [key], done: value },
      { onSuccess: () => toast.success(value ? 'Adicionado aos favoritos' : 'Removido dos favoritos') },
    )
  }

  return (
    <div className="space-y-3">
      {cat && (
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => go('database')}>
          <ArrowLeft className="size-4" /> Categorias
        </Button>
      )}
      <SearchInput
        value={query}
        onChange={(v) => setParam('q', v)}
        placeholder={cat ? `Buscar em ${TAB_LABEL[cat] ?? cat}…` : 'Buscar em todo o database…'}
      />

      {!cat && !query && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <CategoryTile label="Favoritos" count={favCount} onClick={() => go('database', { cat: 'favoritos' })} star />
          {db.data.categories.map((c) => (
            <CategoryTile
              key={c.tab}
              label={TAB_LABEL[c.tab] ?? humanize(c.tab)}
              count={c.count}
              cover={c.cover}
              onClick={() => go('database', { cat: c.tab })}
            />
          ))}
        </div>
      )}

      {cat && subs.length > 1 && (
        <Chips
          value={sub}
          onChange={(v) => setParam('sub', v === 'all' ? null : v)}
          options={[{ value: 'all', label: 'Todos' }, ...subs.map((s) => ({ value: s, label: s }))]}
        />
      )}

      {(cat || query) && (
        <>
          {filtered.length === 0 && <Empty>{cat === 'favoritos' ? 'Toque na ★ de um item para favoritar.' : 'Nada encontrado.'}</Empty>}
          <ul className="divide-y rounded-xl border xl:grid xl:grid-cols-2 xl:gap-x-4 xl:divide-y-0 xl:[&>li]:border-b">
            {filtered.map((e) => (
              <li key={`${e._tab}-${e.slug}`}>
                <button type="button" onClick={() => setOpen(e)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
                  <Thumb src={e.icon} className="size-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{e.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {!cat || cat === 'favoritos' ? `${TAB_LABEL[e._tab] ?? e._tab} · ` : ''}
                      {e.subcategory}
                      {priceOf(e) != null ? ` · $${priceOf(e)!.toLocaleString('pt-BR')}` : ''}
                    </span>
                  </span>
                  {sets.favorites.has(favKey(e._tab, e.slug)) && <Star className="size-4 fill-amber-400 text-amber-400" />}
                </button>
              </li>
            ))}
          </ul>
          {filtered.length === 300 && <p className="text-center text-xs text-muted-foreground">Mostrando 300. Refine a busca.</p>}
        </>
      )}

      <EntrySheet
        entry={open}
        onClose={() => setOpen(null)}
        isFav={open ? sets.favorites.has(favKey(open._tab as string, open.slug)) : false}
        onFav={() => open && toggleFav(open._tab as string, open.slug)}
        owned={ownedList(open) ? sets[ownedList(open)!].has(open!.slug) : null}
        onOwned={() => {
          const list = ownedList(open)
          if (!open || !list) return
          const value = !sets[list].has(open.slug)
          toggle.mutate(
            { list, keys: [open.slug], done: value },
            { onSuccess: () => toast.success(value ? 'Adicionado à ' + (list === 'garage' ? 'garagem' : 'arsenal') : 'Removido') },
          )
        }}
      />
    </div>
  )
}

function CategoryTile({
  label,
  count,
  cover,
  onClick,
  star,
}: {
  label: string
  count: number
  cover?: string | null
  onClick: () => void
  star?: boolean
}) {
  return (
    <button type="button" onClick={onClick} className="relative h-24 overflow-hidden rounded-xl border text-left">
      {cover ? (
        <Thumb src={cover} className="absolute inset-0 size-full rounded-none" />
      ) : (
        <div className={cn('absolute inset-0', star ? 'bg-gradient-to-br from-amber-400 to-pink-500' : 'bg-muted')} />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
      <div className="absolute inset-x-3 bottom-2 text-white">
        <p className="text-sm font-semibold leading-tight">
          {star && <Star className="mr-1 inline size-3.5 fill-white" />}
          {label}
        </p>
        <p className="text-xs opacity-80">{count}</p>
      </div>
    </button>
  )
}

function EntrySheet({
  entry,
  onClose,
  isFav,
  onFav,
  owned,
  onOwned,
}: {
  entry: DbEntry | null
  onClose: () => void
  isFav: boolean
  onFav: () => void
  owned: boolean | null
  onOwned: () => void
}) {
  const fields = entry ? Object.entries(entry).filter(([k, v]) => !HIDDEN.has(k) && !k.startsWith('_') && v !== '' && v != null) : []
  const stats = entry?.stats as Record<string, number | null> | undefined
  const looks = (entry?.looks as { slug: string; name: string; icon?: string }[] | undefined) ?? []
  const gallery = (entry?.gallery as string[] | undefined) ?? []
  // PC: abre pela lateral; celular: por baixo.
  const desktop = useIsDesktop()

  return (
    <Sheet open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side={desktop ? 'right' : 'bottom'}
        className="max-h-[90dvh] gap-0 overflow-y-auto lg:max-h-none lg:w-[28rem] lg:max-w-[28rem]"
      >
        {entry && (
          <>
            <SheetHeader className="pr-10">
              <SheetTitle>{entry.name}</SheetTitle>
              <SheetDescription>{entry.subcategory}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6">
              <Thumb src={(entry.banner as string) ?? gallery[0] ?? entry.icon} alt={entry.name} zoom className="aspect-video w-full object-contain" />
              {entry.description && <p className="text-sm text-muted-foreground">{entry.description}</p>}

              <div className="flex gap-2">
                <Button variant={isFav ? 'default' : 'outline'} size="sm" onClick={onFav}>
                  <Star className={cn('size-4', isFav && 'fill-current')} /> {isFav ? 'Favorito' : 'Favoritar'}
                </Button>
                {owned != null && (
                  <Button variant={owned ? 'default' : 'outline'} size="sm" onClick={onOwned}>
                    <Check className="size-4" /> {owned ? 'Tenho' : 'Não tenho'}
                  </Button>
                )}
                {entry.url && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={SOURCE_URL(entry.url)} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-4" /> Ver mais
                    </a>
                  </Button>
                )}
              </div>

              {stats && (
                <div className="space-y-1.5">
                  {Object.entries(stats).map(([k, v]) => (
                    <StatBar key={k} label={STAT_LABEL[k] ?? humanize(k)} value={v} max={k === 'magazine' ? 100 : 10} />
                  ))}
                </div>
              )}

              {fields.length > 0 && (
                <dl className="divide-y rounded-lg border text-sm">
                  {fields.map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-3 py-2">
                      <dt className="w-36 shrink-0 text-muted-foreground">{FIELD_LABEL[k] ?? humanize(k)}</dt>
                      <dd className="min-w-0 flex-1 break-words">{formatValue(k, v)}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {looks.length > 1 && (
                <div>
                  <p className="mb-2 text-sm font-medium">Variações ({looks.length})</p>
                  <div className="grid grid-cols-3 gap-2">
                    {looks.map((l) => (
                      <div key={l.slug} className="text-center">
                        <Thumb src={l.icon} alt={l.name} zoom className="aspect-square w-full" />
                        <p className="mt-1 line-clamp-2 text-[11px]">{l.name}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {gallery.length > 1 && (
                <div className="grid grid-cols-2 gap-2">
                  {gallery.slice(1).map((g) => (
                    <Thumb key={g} src={g} alt={entry.name} zoom className="aspect-video w-full" />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function formatValue(key: string, v: unknown): string {
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não'
  if (typeof v === 'number') return PRICE_FIELDS.has(key) ? `$${v.toLocaleString('pt-BR')}` : v.toLocaleString('pt-BR')
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? ((x as { name?: string }).name ?? JSON.stringify(x)) : String(x))).join(', ')
  if (v && typeof v === 'object') return Object.entries(v).map(([a, b]) => `${humanize(a)}: ${b}`).join(' · ')
  return String(v)
}
