import { useMemo, useState } from 'react'
import { ArrowUpRight, MapPin, Minus, Plus, TrendingUp, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { norm, useCompare, useDatabase, useProgress, useToggleProgress, type CompareItem, type DbEntry } from './data'
import { useGtaNav } from './nav'
import { useVehicleSpots } from './spots'
import { SpotDetails } from './SpotDetails'
import { Chips, Empty, LoadingList, PhotoItem, SearchInput } from './ui'

type Kind = 'garage' | 'arsenal'

interface Metric {
  key: string
  label: string
  unit?: string
  lower?: boolean
  get: (c: CompareItem) => number | null
}

const num = (v: unknown) => (typeof v === 'number' ? v : null)

const METRICS: Record<Kind, Metric[]> = {
  garage: [
    { key: 'top', label: 'Velocidade máx.', unit: 'km/h', get: (c) => num(c.specs?.top_speed_kmh) },
    { key: 'accel', label: '0–60 mph', unit: 's', lower: true, get: (c) => num(c.specs?.accel_0_60_s) },
    { key: 'corner', label: 'Vel. em curva', unit: 'km/h', get: (c) => num(c.specs?.cornering_speed_kmh) },
    { key: 'offroad', label: 'Nota off-road', get: (c) => num(c.stats?.off_road_handling) },
  ],
  arsenal: [
    { key: 'dmg', label: 'Dano por tiro', get: (c) => num(c.specs?.damage_per_shot) },
    { key: 'range', label: 'Alcance', unit: 'm', get: (c) => num(c.specs?.range_m) },
    { key: 'acc', label: 'Nota precisão', get: (c) => num(c.stats?.accuracy) },
  ],
}

const money = (v: number) => `$${v.toLocaleString('pt-BR')}`
const better = (m: Metric, a: number, b: number) => (m.lower ? a < b : a > b)

interface Row {
  slug: string
  name: string
  icon?: string
  group: string
  value: number | null
  price: number | null
  sell: number | null
}

/** Garagem (veículos) e arsenal (armas) que você tem, com valor e sugestões de upgrade. */
export default function GarageTab() {
  const { params, setParam, go } = useGtaNav()
  const db = useDatabase()
  const compare = useCompare()
  const { sets } = useProgress()
  const toggle = useToggleProgress()
  const [query, setQuery] = useState('')
  const spots = useVehicleSpots()

  const kind: Kind = params.get('kind') === 'arsenal' ? 'arsenal' : 'garage'
  const metrics = METRICS[kind]
  const metric = metrics.find((m) => m.key === params.get('metric')) ?? metrics[0]
  const owned = sets[kind]

  const rows = useMemo<Row[]>(() => {
    if (!db.data || !compare.data) return []
    const entries: DbEntry[] = db.data.entries[kind === 'garage' ? 'vehicles' : 'weapons'] ?? []
    const specs = new Map((kind === 'garage' ? compare.data.vehicles : compare.data.weapons).map((c) => [c.slug, c]))
    return entries.map((e) => {
      const c = specs.get(e.slug)
      return {
        slug: e.slug,
        name: e.name,
        icon: e.icon,
        group: e.subcategory ?? 'Outros',
        value: c ? metric.get(c) : null,
        price: num(kind === 'garage' ? e.register_price : e.buy_price),
        sell: num(e.sell_price),
      }
    })
  }, [db.data, compare.data, kind, metric])

  const analysis = useMemo(() => {
    const mine = rows.filter((r) => owned.has(r.slug))
    const others = rows.filter((r) => !owned.has(r.slug) && r.value != null)
    const price = mine.reduce((a, r) => a + (r.price ?? 0), 0)
    const sell = mine.reduce((a, r) => a + (r.sell ?? 0), 0)
    const ranked = (list: Row[]) =>
      list.filter((r) => r.value != null).sort((a, b) => (metric.lower ? a.value! - b.value! : b.value! - a.value!))
    const best = ranked(mine)[0] ?? null

    // Upgrades: em cada classe que você tem, o melhor que você ainda não tem e que supera o seu.
    const upgrades: { cls: string; yours: Row; candidate: Row; gain: number }[] = []
    const byClass = new Map<string, Row>()
    for (const r of ranked(mine)) if (!byClass.has(r.group)) byClass.set(r.group, r)
    for (const [cls, yours] of byClass) {
      const candidate = ranked(others.filter((o) => o.group === cls))[0]
      if (candidate && better(metric, candidate.value!, yours.value!)) {
        const gain = Math.abs(candidate.value! - yours.value!) / Math.max(Math.abs(yours.value!), 1e-9)
        upgrades.push({ cls, yours, candidate, gain })
      }
    }
    upgrades.sort((a, b) => b.gain - a.gain)

    const topMissing = ranked(others).slice(0, 3)
    return { mine: ranked(mine).concat(mine.filter((r) => r.value == null)), price, sell, best, upgrades: upgrades.slice(0, 6), topMissing }
  }, [rows, owned, metric])

  const results = useMemo(() => {
    const q = norm(query)
    if (!q) return []
    return rows.filter((r) => !owned.has(r.slug) && norm(`${r.name} ${r.group}`).includes(q)).slice(0, 20)
  }, [rows, query, owned])

  if (db.isLoading || compare.isLoading) return <LoadingList />

  const fmt = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('pt-BR')}${metric.unit ? ` ${metric.unit}` : ''}`)

  const spotOf = (slug: string) => (kind === 'garage' ? spots.get(slug) : undefined)
  const spotLine = (slug: string) => {
    const spot = spotOf(slug)
    return spot?.area ? (
      <span className="flex items-center gap-1 truncate text-xs text-sky-600 dark:text-sky-400">
        <MapPin className="size-3 shrink-0" /> {spot.area}
      </span>
    ) : null
  }
  const spotDetails = (slug: string) =>
    kind === 'garage' ? <SpotDetails spot={spotOf(slug)} onMap={(focus) => go('mapa', { focus })} /> : undefined

  function setOwned(slug: string, value: boolean, name: string) {
    toggle.mutate(
      { list: kind, keys: [slug], done: value },
      {
        onSuccess: () => toast.success(value ? `${name} adicionado` : `${name} removido`),
        onError: () => toast.error('Não foi possível salvar.'),
      },
    )
  }

  return (
    <div className="space-y-3">
      <Chips
        value={kind}
        onChange={(v) => go('garagem', { kind: v === 'garage' ? null : v })}
        options={[
          { value: 'garage', label: `Garagem (${sets.garage.size})` },
          { value: 'arsenal', label: `Arsenal (${sets.arsenal.size})` },
        ]}
      />

      <div className="grid grid-cols-2 gap-3">
        <Card className="py-3">
          <CardContent className="px-3">
            <p className="text-xs text-muted-foreground">{kind === 'garage' ? 'Veículos' : 'Armas'}</p>
            <p className="text-lg font-semibold tabular-nums">
              {analysis.mine.length}
              <span className="text-sm font-normal text-muted-foreground">/{rows.length}</span>
            </p>
          </CardContent>
        </Card>
        <Card className="py-3">
          <CardContent className="px-3">
            <p className="text-xs text-muted-foreground">{kind === 'garage' ? 'Valor de venda' : 'Investido'}</p>
            <p className="text-lg font-semibold tabular-nums">{money(kind === 'garage' ? analysis.sell : analysis.price)}</p>
            {kind === 'garage' && analysis.price > 0 && (
              <p className="text-[11px] text-muted-foreground">registro: {money(analysis.price)}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Select value={metric.key} onValueChange={(v) => setParam('metric', v)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {metrics.map((m) => (
            <SelectItem key={m.key} value={m.key}>
              Comparar por {m.label.toLowerCase()}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={kind === 'garage' ? 'Adicionar veículo que você tem…' : 'Adicionar arma que você tem…'}
      />
      {query && (
        <ul className="divide-y rounded-xl border xl:grid xl:grid-cols-2 xl:gap-x-4 xl:divide-y-0 xl:[&>li]:border-b">
          {results.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Nada encontrado.</li>}
          {results.map((r) => (
            <li key={r.slug} className="flex items-center gap-3 px-3 py-2">
              <PhotoItem src={r.icon} alt={r.name} details={spotDetails(r.slug)}>
                <span className="block truncate text-sm">{r.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {r.group} · {fmt(r.value)}
                </span>
                {spotLine(r.slug)}
              </PhotoItem>
              <Button size="icon" variant="outline" className="size-8" aria-label="Adicionar" onClick={() => setOwned(r.slug, true, r.name)}>
                <Plus className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {analysis.best && (
        <Card className="py-3">
          <CardContent className="flex items-center gap-3 px-3">
            <PhotoItem src={analysis.best.icon} alt={analysis.best.name} details={spotDetails(analysis.best.slug)} thumbClassName="size-14">
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Trophy className="size-3 text-amber-500" /> Seu melhor em {metric.label.toLowerCase()}
              </p>
              <p className="truncate font-medium">{analysis.best.name}</p>
              <p className="text-xs text-muted-foreground">
                {analysis.best.group} · {fmt(analysis.best.value)}
              </p>
            </PhotoItem>
          </CardContent>
        </Card>
      )}

      {analysis.upgrades.length > 0 && (
        <Card className="gap-2 py-3">
          <CardHeader className="px-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <TrendingUp className="size-4" /> Upgrades por classe
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y px-3">
            {analysis.upgrades.map((u) => (
              <div key={u.cls} className="flex items-center gap-3 py-2">
                <PhotoItem src={u.candidate.icon} alt={u.candidate.name} details={spotDetails(u.candidate.slug)}>
                  <p className="truncate text-sm">{u.candidate.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.cls} · {fmt(u.candidate.value)} vs {fmt(u.yours.value)} do {u.yours.name}
                  </p>
                  {spotLine(u.candidate.slug)}
                </PhotoItem>
                <span className="flex shrink-0 items-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <ArrowUpRight className="size-3.5" />
                  {Math.round(u.gain * 100)}%
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {analysis.topMissing.length > 0 && (
        <Card className="gap-2 py-3">
          <CardHeader className="px-3">
            <CardTitle className="text-sm">Os melhores que você ainda não tem</CardTitle>
          </CardHeader>
          <CardContent className="divide-y px-3">
            {analysis.topMissing.map((r, i) => (
              <div key={r.slug} className="flex items-center gap-3 py-2">
                <span className="w-4 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <PhotoItem src={r.icon} alt={r.name} details={spotDetails(r.slug)}>
                  <p className="truncate text-sm">{r.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.group} · {fmt(r.value)}
                    {r.price != null ? ` · ${money(r.price)}` : ''}
                  </p>
                  {spotLine(r.slug)}
                </PhotoItem>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div>
        <p className="mb-2 text-sm font-medium">{kind === 'garage' ? 'Sua garagem' : 'Seu arsenal'}</p>
        {analysis.mine.length === 0 ? (
          <Empty>Busque acima e toque no + para adicionar o que você já tem no jogo.</Empty>
        ) : (
          <ul className="divide-y rounded-xl border">
            {analysis.mine.map((r) => (
              <li key={r.slug} className="flex items-center gap-3 px-3 py-2">
                <PhotoItem src={r.icon} alt={r.name} details={spotDetails(r.slug)}>
                  <span className="block truncate text-sm">{r.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {r.group} · {fmt(r.value)}
                    {kind === 'garage' && r.sell != null ? ` · vende por ${money(r.sell)}` : ''}
                  </span>
                </PhotoItem>
                <Button size="icon" variant="ghost" className="size-8" aria-label="Remover" onClick={() => setOwned(r.slug, false, r.name)}>
                  <Minus className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
