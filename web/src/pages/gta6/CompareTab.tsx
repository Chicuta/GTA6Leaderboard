import { useMemo } from 'react'
import { Plus, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { humanize, norm, useCompare, type CompareItem } from './data'
import { useGtaNav } from './nav'
import { Chips, LoadingList, ProgressBar, SearchInput, Thumb } from './ui'

const NO_ITEMS: CompareItem[] = []
const MAX_COMPARE = 4

type Kind = 'vehicles' | 'weapons'

/** Métricas ordenáveis. `lower` = quanto menor, melhor (ex.: 0-60 em segundos). */
const METRICS: Record<Kind, { key: string; label: string; from: 'stats' | 'specs'; unit?: string; lower?: boolean }[]> = {
  vehicles: [
    { key: 'top_speed_kmh', label: 'Velocidade máx.', from: 'specs', unit: 'km/h' },
    { key: 'accel_0_60_s', label: '0–60 mph', from: 'specs', unit: 's', lower: true },
    { key: 'quarter_mile_s', label: '1/4 de milha', from: 'specs', unit: 's', lower: true },
    { key: 'braking_60_0_m', label: 'Frenagem 60–0', from: 'specs', unit: 'm', lower: true },
    { key: 'cornering_speed_kmh', label: 'Vel. em curva', from: 'specs', unit: 'km/h' },
    { key: 'mass_kg', label: 'Massa', from: 'specs', unit: 'kg' },
    { key: 'fuel_tank_l', label: 'Tanque', from: 'specs', unit: 'L' },
    { key: 'gears', label: 'Marchas', from: 'specs' },
    { key: 'speed', label: 'Nota velocidade', from: 'stats' },
    { key: 'acceleration', label: 'Nota aceleração', from: 'stats' },
    { key: 'asphalt_handling', label: 'Nota dirigibilidade', from: 'stats' },
    { key: 'off_road_handling', label: 'Nota off-road', from: 'stats' },
    { key: 'strength', label: 'Nota resistência', from: 'stats' },
  ],
  weapons: [
    { key: 'damage_per_shot', label: 'Dano por tiro', from: 'specs' },
    { key: 'range_m', label: 'Alcance', from: 'specs', unit: 'm' },
    { key: 'projectile_speed_ms', label: 'Vel. do projétil', from: 'specs', unit: 'm/s' },
    { key: 'headshot_multiplier', label: 'Multiplicador headshot', from: 'specs', unit: '×' },
    { key: 'penetration', label: 'Penetração', from: 'specs' },
    { key: 'light_armor_multiplier', label: 'Mult. colete leve', from: 'specs', unit: '×' },
    { key: 'explosion_radius_m', label: 'Raio de explosão', from: 'specs', unit: 'm' },
    { key: 'damage', label: 'Nota dano', from: 'stats' },
    { key: 'accuracy', label: 'Nota precisão', from: 'stats' },
    { key: 'handling', label: 'Nota manuseio', from: 'stats' },
    { key: 'range', label: 'Nota alcance', from: 'stats' },
    { key: 'magazine', label: 'Pente', from: 'stats' },
  ],
}

const valueOf = (item: CompareItem, m: { key: string; from: 'stats' | 'specs' }) => {
  const v = (item[m.from] as Record<string, unknown> | undefined)?.[m.key]
  return typeof v === 'number' ? v : null
}

export default function CompareTab() {
  const { params, setParam, go } = useGtaNav()
  const data = useCompare()
  const kind = (params.get('kind') === 'weapons' ? 'weapons' : 'vehicles') as Kind
  const metrics = METRICS[kind]
  const metricKey = params.get('metric') ?? metrics[0].key
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0]
  const group = params.get('group') ?? 'all'
  const query = params.get('q') ?? ''
  // Selecionados ficam na URL (?cmp=slug,slug): o link compartilhado abre a mesma comparação.
  const picked = (params.get('cmp') ?? '').split(',').filter(Boolean)

  const items = data.data?.[kind] ?? NO_ITEMS
  const groups = useMemo(() => [...new Set(items.map((i) => i.group).filter(Boolean))].sort() as string[], [items])

  const ranking = useMemo(() => {
    const q = norm(query)
    const list = items
      .filter((i) => (group === 'all' || i.group === group) && (!q || norm(`${i.name} ${i.manufacturer ?? ''}`).includes(q)))
      .map((i) => ({ item: i, value: valueOf(i, metric) }))
      .filter((r) => r.value != null) as { item: CompareItem; value: number }[]
    list.sort((a, b) => (metric.lower ? a.value - b.value : b.value - a.value))
    return list
  }, [items, group, query, metric])

  if (data.isLoading) return <LoadingList />

  const max = Math.max(...ranking.map((r) => r.value), 0)
  const min = Math.min(...ranking.map((r) => r.value), 0)
  const selected = picked.map((slug) => items.find((i) => i.slug === slug)).filter(Boolean) as CompareItem[]

  function togglePick(slug: string) {
    const next = picked.includes(slug) ? picked.filter((s) => s !== slug) : [...picked, slug].slice(-MAX_COMPARE)
    setParam('cmp', next.join(','))
  }

  async function share() {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: 'Comparação GTA 6', url })
      else {
        await navigator.clipboard.writeText(url)
        toast.success('Link copiado')
      }
    } catch {
      /* compartilhamento cancelado */
    }
  }

  return (
    <div className="space-y-3">
      <Chips
        value={kind}
        onChange={(v) => go('database', { sec: 'comparar', kind: v === 'vehicles' ? null : v })}
        options={[
          { value: 'vehicles', label: `Veículos (${data.data?.vehicles.length ?? 0})` },
          { value: 'weapons', label: `Armas (${data.data?.weapons.length ?? 0})` },
        ]}
      />

      {selected.length > 0 && <ComparePanel kind={kind} items={selected} onRemove={togglePick} onShare={share} />}

      <div className="grid grid-cols-2 gap-2">
        <Select value={metric.key} onValueChange={(v) => setParam('metric', v)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {metrics.map((m) => (
              <SelectItem key={m.key} value={m.key}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={group} onValueChange={(v) => setParam('group', v === 'all' ? null : v)}>
          <SelectTrigger className="w-full">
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
      </div>
      <SearchInput value={query} onChange={(v) => setParam('q', v)} placeholder="Buscar modelo ou fabricante…" />

      <p className="text-xs text-muted-foreground">
        Ranking por {metric.label.toLowerCase()} {metric.lower ? '(menor é melhor)' : ''} · toque no + para comparar até 4
      </p>

      <ol className="divide-y rounded-xl border">
        {ranking.slice(0, 100).map(({ item, value }, idx) => {
          // Para "menor é melhor", a barra cheia é o menor valor.
          const width = metric.lower
            ? max === min
              ? 100
              : ((max - value) / (max - min)) * 90 + 10
            : max
              ? (value / max) * 100
              : 0
          const isPicked = picked.includes(item.slug)
          return (
            <li key={item.slug} className="flex items-center gap-3 px-3 py-2">
              <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">{idx + 1}</span>
              <Thumb src={item.icon} alt={item.name} zoom className="size-10" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm">{item.name}</span>
                  <span className="shrink-0 text-xs font-medium tabular-nums">
                    {value.toLocaleString('pt-BR')}
                    {metric.unit ? ` ${metric.unit}` : ''}
                  </span>
                </div>
                <p className="truncate text-[11px] text-muted-foreground">{item.group}</p>
                <ProgressBar value={width} className="mt-1 h-1" />
              </div>
              <Button
                variant={isPicked ? 'default' : 'ghost'}
                size="icon"
                className="size-8"
                aria-label={isPicked ? 'Remover da comparação' : 'Comparar'}
                onClick={() => togglePick(item.slug)}
              >
                {isPicked ? <X className="size-4" /> : <Plus className="size-4" />}
              </Button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function ComparePanel({
  kind,
  items,
  onRemove,
  onShare,
}: {
  kind: Kind
  items: CompareItem[]
  onRemove: (slug: string) => void
  onShare: () => void
}) {
  const metrics = METRICS[kind]
  return (
    <Card className="py-3">
      <CardContent className="space-y-3 px-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Comparando {items.length}/{MAX_COMPARE} · verde = melhor
          </p>
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={onShare}>
            <Share2 className="size-3.5" /> Compartilhar
          </Button>
        </div>
        <div
          className="grid gap-x-2 gap-y-1"
          style={{ gridTemplateColumns: `${items.length > 3 ? '5rem' : '6.5rem'} repeat(${items.length}, minmax(0, 1fr))` }}
        >
          <span />
          {items.map((i) => (
            <div key={i.slug} className="relative text-center">
              <Thumb src={i.icon} className="mx-auto aspect-square w-full max-w-20" />
              <p className="mt-1 line-clamp-2 text-[11px] font-medium leading-tight">{i.name}</p>
              <button
                type="button"
                aria-label={`Remover ${i.name}`}
                onClick={() => onRemove(i.slug)}
                className="absolute -right-1 -top-1 rounded-full bg-background p-0.5 shadow"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
          {metrics.map((m) => {
            const values = items.map((i) => valueOf(i, m))
            const nums = values.filter((v): v is number => v != null)
            const best = nums.length > 1 ? (m.lower ? Math.min(...nums) : Math.max(...nums)) : null
            return (
              <Row key={m.key} label={m.label}>
                {values.map((v, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      'text-center text-xs tabular-nums',
                      v != null && v === best && 'font-semibold text-emerald-600 dark:text-emerald-400',
                    )}
                  >
                    {v == null ? '—' : v.toLocaleString('pt-BR')}
                  </span>
                ))}
              </Row>
            )
          })}
          {kind === 'vehicles' && (
            <Row label="Tração">
              {items.map((i) => (
                <span key={i.slug} className="text-center text-[11px]">
                  {String(i.specs?.drivetrain ?? '—').replace(' drive', '')}
                </span>
              ))}
            </Row>
          )}
          {kind === 'weapons' && (
            <Row label="Acessórios">
              {items.map((i) => (
                <span key={i.slug} className="text-center text-xs">
                  {i.attachments ?? 0}
                </span>
              ))}
            </Row>
          )}
          <Row label="Fabricante">
            {items.map((i) => (
              <span key={i.slug} className="truncate text-center text-[11px]">
                {i.manufacturer ? humanize(i.manufacturer) : '—'}
              </span>
            ))}
          </Row>
        </div>
      </CardContent>
    </Card>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="truncate border-t pt-1 text-[11px] text-muted-foreground">{label}</span>
      {Array.isArray(children)
        ? children.map((c, i) => (
            <div key={i} className="border-t pt-1 text-center">
              {c}
            </div>
          ))
        : children}
    </>
  )
}
