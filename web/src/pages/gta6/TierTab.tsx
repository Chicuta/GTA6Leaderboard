import { useEffect, useMemo, useState } from 'react'
import { RotateCcw, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { img, useCompare, type CompareItem } from './data'
import { useGtaNav } from './nav'
import { Chips, Empty, LoadingList, StatBar, Thumb } from './ui'

type Kind = 'vehicles' | 'weapons'
const TIERS = ['S', 'A', 'B', 'C', 'D'] as const
type Tier = (typeof TIERS)[number]

/** Fatia de cada tier no ranking automático (soma 1): S = 10% melhores … D = 15% piores. */
const SHARE: Record<Tier, number> = { S: 0.1, A: 0.2, B: 0.3, C: 0.25, D: 0.15 }
const TIER_COLOR: Record<Tier, string> = {
  S: 'bg-rose-500',
  A: 'bg-orange-500',
  B: 'bg-amber-400',
  C: 'bg-lime-500',
  D: 'bg-sky-500',
}

/** Notas 0–10 que entram na média de cada tipo. */
const STATS: Record<Kind, { key: string; label: string }[]> = {
  vehicles: [
    { key: 'speed', label: 'Velocidade' },
    { key: 'acceleration', label: 'Aceleração' },
    { key: 'asphalt_handling', label: 'Dirigibilidade' },
    { key: 'off_road_handling', label: 'Off-road' },
    { key: 'strength', label: 'Resistência' },
  ],
  weapons: [
    { key: 'damage', label: 'Dano' },
    { key: 'accuracy', label: 'Precisão' },
    { key: 'handling', label: 'Manuseio' },
    { key: 'range', label: 'Alcance' },
    { key: 'magazine', label: 'Pente' },
  ],
}

type Overrides = Record<string, Tier>
const NO_ITEMS: CompareItem[] = []
const STORAGE = (kind: Kind) => `fin.gta6.tier.${kind}`

function loadOverrides(kind: Kind): Overrides {
  try {
    return JSON.parse(localStorage.getItem(STORAGE(kind)) ?? '{}') as Overrides
  } catch {
    return {}
  }
}

/** Ajustes viajam no link: "S.slug1.slug2~A.slug3" (slugs só têm letras, números e "-"). */
function encodeOverrides(o: Overrides) {
  return TIERS.map((t) => {
    const slugs = Object.keys(o).filter((s) => o[s] === t)
    return slugs.length ? [t, ...slugs].join('.') : ''
  })
    .filter(Boolean)
    .join('~')
}
function decodeOverrides(raw: string): Overrides {
  const out: Overrides = {}
  for (const part of raw.split('~')) {
    const [t, ...slugs] = part.split('.')
    if (TIERS.includes(t as Tier)) for (const s of slugs) if (s) out[s] = t as Tier
  }
  return out
}

const score = (item: CompareItem, kind: Kind) => {
  const vals = STATS[kind].map((s) => item.stats?.[s.key]).filter((v): v is number => typeof v === 'number')
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

/** Tier list S–D de veículos e armas: começa pela média das notas e pode ser ajustada e compartilhada. */
export default function TierTab() {
  const { params, setParam, go } = useGtaNav()
  const data = useCompare()
  const kind: Kind = params.get('kind') === 'weapons' ? 'weapons' : 'vehicles'
  const group = params.get('group') ?? 'all'
  const shared = params.get('t')
  // Ajustes dos dois tipos ficam separados (cada um na sua chave do localStorage).
  const [all, setAll] = useState<Record<Kind, Overrides>>(() => ({
    vehicles: loadOverrides('vehicles'),
    weapons: loadOverrides('weapons'),
  }))
  const mine = all[kind]
  const setMine = (update: Overrides | ((o: Overrides) => Overrides)) =>
    setAll((a) => ({ ...a, [kind]: typeof update === 'function' ? update(a[kind]) : update }))
  const [open, setOpen] = useState<CompareItem | null>(null)

  useEffect(() => {
    try {
      for (const k of ['vehicles', 'weapons'] as const) localStorage.setItem(STORAGE(k), JSON.stringify(all[k]))
    } catch {
      /* sem storage: ajustes valem só nesta visita */
    }
  }, [all])

  // Link compartilhado: mostra os ajustes de quem mandou, sem mexer nos seus até você salvar.
  const overrides = useMemo(() => (shared != null ? decodeOverrides(shared) : mine), [shared, mine])

  const items = data.data?.[kind] ?? NO_ITEMS
  const groups = useMemo(() => [...new Set(items.map((i) => i.group).filter(Boolean))].sort() as string[], [items])

  const tiers = useMemo(() => {
    const ranked = items
      .filter((i) => group === 'all' || i.group === group)
      .map((item) => ({ item, score: score(item, kind) }))
      .filter((r): r is { item: CompareItem; score: number } => r.score != null)
      .sort((a, b) => b.score - a.score)
    const out = new Map<Tier, { item: CompareItem; score: number; auto: Tier; edited: boolean }[]>(TIERS.map((t) => [t, []]))
    let start = 0
    TIERS.forEach((t, ti) => {
      const end = ti === TIERS.length - 1 ? ranked.length : start + Math.round(ranked.length * SHARE[t])
      for (const r of ranked.slice(start, end)) {
        const final = overrides[r.item.slug] ?? t
        out.get(final)!.push({ ...r, auto: t, edited: final !== t })
      }
      start = end
    })
    return out
  }, [items, group, kind, overrides])

  if (data.isLoading) return <LoadingList />

  const total = TIERS.reduce((a, t) => a + tiers.get(t)!.length, 0)
  const editedCount = Object.keys(overrides).length

  function setTier(slug: string, tier: Tier | null) {
    if (shared != null) {
      toast('Salve a tier list compartilhada como sua para editar.')
      return
    }
    setMine((m) => {
      const next = { ...m }
      if (tier) next[slug] = tier
      else delete next[slug]
      return next
    })
  }

  async function share() {
    const url = new URL(window.location.href)
    url.searchParams.set('t', encodeOverrides(mine))
    try {
      if (navigator.share) await navigator.share({ title: 'Minha tier list — GTA 6', url: url.toString() })
      else {
        await navigator.clipboard.writeText(url.toString())
        toast.success('Link copiado')
      }
    } catch {
      /* cancelado */
    }
  }

  return (
    <div className="space-y-3">
      <Chips
        value={kind}
        onChange={(v) => go('database', { sec: 'tier', kind: v === 'vehicles' ? null : v })}
        options={[
          { value: 'vehicles', label: 'Veículos' },
          { value: 'weapons', label: 'Armas' },
        ]}
      />

      {shared != null && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs">
          <span className="flex-1">Você está vendo uma tier list compartilhada.</span>
          <Button
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              setMine(decodeOverrides(shared))
              setParam('t', null)
              toast.success('Salva como sua')
            }}
          >
            Salvar como minha
          </Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setParam('t', null)}>
            Ver a minha
          </Button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Select value={group} onValueChange={(v) => setParam('group', v === 'all' ? null : v)}>
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as classes</SelectItem>
            {groups.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {shared == null && editedCount > 0 && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Voltar ao ranking automático"
            onClick={() => confirm(`Desfazer ${editedCount} ajuste(s)?`) && setMine({})}
          >
            <RotateCcw className="size-4" />
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={share} disabled={shared != null}>
          <Share2 className="size-4" /> Compartilhar
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Ordem inicial pela média das notas ({STATS[kind].map((s) => s.label.toLowerCase()).join(', ')}). Toque num item para
        mudar o tier{editedCount ? ` · ${editedCount} ajustado(s)` : ''}.
      </p>

      {total === 0 && <Empty>Sem notas para esta classe.</Empty>}

      <div className="overflow-hidden rounded-xl border">
        {TIERS.map((t) => {
          const list = tiers.get(t)!
          return (
            <div key={t} className="flex min-h-16 border-b last:border-b-0">
              <div className={cn('flex w-10 shrink-0 items-center justify-center text-lg font-bold text-white', TIER_COLOR[t])}>
                {t}
              </div>
              <div className="flex flex-1 flex-wrap content-start gap-1.5 p-1.5">
                {list.length === 0 && <span className="self-center px-1 text-xs text-muted-foreground">—</span>}
                {list.map(({ item, edited }) => (
                  <button
                    key={item.slug}
                    type="button"
                    title={item.name}
                    aria-label={`${item.name}, tier ${t}`}
                    onClick={() => setOpen(item)}
                    className={cn('relative rounded-md', edited && 'ring-2 ring-sky-500')}
                  >
                    <Thumb src={item.icon} alt={item.name} className="size-12" />
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="gap-3">
          {open && (
            <TierDetails
              item={open}
              kind={kind}
              current={TIERS.find((t) => tiers.get(t)!.some((r) => r.item.slug === open.slug)) ?? null}
              auto={TIERS.flatMap((t) => tiers.get(t)!).find((r) => r.item.slug === open.slug)?.auto ?? null}
              readOnly={shared != null}
              onPick={(tier) => {
                setTier(open.slug, tier)
                setOpen(null)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function TierDetails({
  item,
  kind,
  current,
  auto,
  readOnly,
  onPick,
}: {
  item: CompareItem
  kind: Kind
  current: Tier | null
  auto: Tier | null
  readOnly: boolean
  onPick: (tier: Tier | null) => void
}) {
  const url = img(item.icon)
  return (
    <>
      <DialogTitle className="pr-8">{item.name}</DialogTitle>
      <DialogDescription>
        {item.group}
        {auto ? ` · automático: ${auto}` : ''}
      </DialogDescription>
      {url && <img src={url} alt={item.name} className="max-h-48 w-full rounded-md bg-muted object-contain" />}
      <div className="space-y-1">
        {STATS[kind].map((s) => (
          <StatBar key={s.key} label={s.label} value={item.stats?.[s.key] as number | undefined} />
        ))}
      </div>
      {!readOnly && (
        <div className="space-y-2">
          <div className="grid grid-cols-5 gap-1.5">
            {TIERS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onPick(t === auto ? null : t)}
                className={cn(
                  'rounded-md py-2 text-sm font-bold text-white',
                  TIER_COLOR[t],
                  current === t ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background' : 'opacity-70',
                )}
              >
                {t}
              </button>
            ))}
          </div>
          {current !== auto && (
            <Button variant="ghost" size="sm" className="w-full" onClick={() => onPick(null)}>
              Voltar ao automático ({auto})
            </Button>
          )}
        </div>
      )}
    </>
  )
}
