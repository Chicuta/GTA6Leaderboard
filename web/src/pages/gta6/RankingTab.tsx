import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, Crown, Medal, Users } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { CHECKLIST_META, CHECKLIST_ORDER, pct, type ChecklistName } from './data'
import { useOverallProgress } from './progress'
import { displayName, useLeaderboard, type PublicProfile } from './profiles'
import { Chips, Empty, LoadingList, ProgressBar } from './ui'

type SortKey = 'pct' | 'gs' | 'got' | ChecklistName

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'pct', label: 'Platina' },
  { value: 'gs', label: 'Gamerscore' },
  { value: 'got', label: 'Database' },
  ...CHECKLIST_ORDER.map((l) => ({ value: l as SortKey, label: CHECKLIST_META[l].short })),
]

const n = (v: number) => v.toLocaleString('pt-BR')

const RANK_STYLE = [
  'text-amber-400', // ouro
  'text-zinc-300', // prata
  'text-orange-400', // bronze
]

/** Ranking de todas as contas: primeira tela depois do login. */
export default function RankingTab() {
  const { user } = useAuth()
  const { profiles, loading, error } = useLeaderboard()
  const overall = useOverallProgress()
  const [sort, setSort] = useState<SortKey>('pct')

  // Totais por lista vêm dos dados do jogo publicados (iguais para todo mundo).
  const totals = overall.lists

  const ranked = useMemo(() => {
    const value = (p: PublicProfile) => p.stats?.[sort] ?? 0
    const sorted = [...profiles].sort(
      (a, b) =>
        value(b) - value(a) || (b.stats?.pct ?? 0) - (a.stats?.pct ?? 0) || (a.name ?? '').localeCompare(b.name ?? ''),
    )
    // Empate divide a posição (1, 2, 2, 4): a posição é a do primeiro com o mesmo valor.
    return sorted.map((p) => ({ profile: p, rank: sorted.findIndex((q) => value(q) === value(p)) + 1 }))
  }, [profiles, sort])

  if (loading) return <LoadingList />
  if (error) return <Empty>Não foi possível carregar o ranking. Tente de novo mais tarde.</Empty>
  if (ranked.length === 0) return <Empty>Ninguém no ranking ainda. Marque alguma coisa para aparecer aqui.</Empty>

  const me = ranked.find((r) => r.profile.uid === user?.uid)
  const metric = (p: PublicProfile) => formatMetric(sort, p, totals)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold lg:hidden">
            <Crown className="size-5 text-amber-500" /> Ranking de Leonida
          </h2>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3" /> {ranked.length} {ranked.length === 1 ? 'jogador' : 'jogadores'}
            {me && (
              <>
                {' '}
                · você está em <span className="font-medium text-foreground">{me.rank}º</span>
              </>
            )}
          </p>
        </div>
      </div>

      <Chips value={sort} onChange={setSort} options={SORTS} />

      <Podium top={ranked.slice(0, 3)} metric={metric} myUid={user?.uid} />

      {/* Celular: lista com detalhes ao tocar. */}
      <Card className="py-0 lg:hidden">
        <ul className="divide-y">
          {ranked.map(({ profile, rank }) => (
            <MobileRow
              key={profile.uid}
              profile={profile}
              rank={rank}
              metric={metric(profile)}
              sort={sort}
              totals={totals}
              mine={profile.uid === user?.uid}
            />
          ))}
        </ul>
      </Card>

      {/* PC: tabela com todas as estatísticas. */}
      <Card className="hidden overflow-hidden py-0 lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="w-12 px-3 py-2 text-left font-medium">#</th>
                <th className="px-3 py-2 text-left font-medium">Jogador</th>
                <Th active={sort === 'pct'} onClick={() => setSort('pct')} className="w-48">
                  Platina
                </Th>
                {CHECKLIST_ORDER.map((l) => (
                  <Th key={l} active={sort === l} onClick={() => setSort(l)}>
                    {CHECKLIST_META[l].short}
                  </Th>
                ))}
                <Th active={sort === 'gs'} onClick={() => setSort('gs')}>
                  G
                </Th>
                <Th active={sort === 'got'} onClick={() => setSort('got')}>
                  Database
                </Th>
                <th className="px-3 py-2 text-right font-medium">Ativo</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ranked.map(({ profile: p, rank }) => {
                const s = p.stats ?? ({} as PublicProfile['stats'])
                return (
                  <tr key={p.uid} className={cn('transition-colors hover:bg-muted/40', p.uid === user?.uid && 'bg-primary/5')}>
                    <td className="px-3 py-2">
                      <RankBadge rank={rank} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Avatar profile={p} className="size-8" />
                        <span className="truncate font-medium">{displayName(p.name)}</span>
                        {p.uid === user?.uid && <YouBadge />}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <ProgressBar value={s.pct ?? 0} className="h-2 flex-1" />
                        <span className="w-10 text-right font-semibold tabular-nums">{s.pct ?? 0}%</span>
                      </div>
                    </td>
                    {CHECKLIST_ORDER.map((l) => (
                      <td
                        key={l}
                        className={cn('px-3 py-2 text-right tabular-nums', sort === l && 'font-semibold')}
                        title={`${s[l] ?? 0} de ${totals[l]?.total ?? 0}`}
                      >
                        {n(s[l] ?? 0)}
                        <span className="text-xs text-muted-foreground">/{n(totals[l]?.total ?? 0)}</span>
                      </td>
                    ))}
                    <td className={cn('px-3 py-2 text-right tabular-nums', sort === 'gs' && 'font-semibold')}>{n(s.gs ?? 0)}</td>
                    <td className={cn('px-3 py-2 text-right tabular-nums', sort === 'got' && 'font-semibold')}>
                      {n(s.got ?? 0)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-xs text-muted-foreground">{ago(p.updated_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function Th({
  children,
  active,
  onClick,
  className,
}: {
  children: ReactNode
  active: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <th className={cn('px-3 py-2 text-right font-medium', className)}>
      <button
        type="button"
        onClick={onClick}
        className={cn('inline-flex items-center gap-0.5 hover:text-foreground', active && 'text-foreground')}
      >
        {children}
        {active && <ChevronDown className="size-3" />}
      </button>
    </th>
  )
}

function Podium({
  top,
  metric,
  myUid,
}: {
  top: { profile: PublicProfile; rank: number }[]
  metric: (p: PublicProfile) => string
  myUid?: string
}) {
  if (top.length === 0) return null
  // Ordem visual: 2º, 1º, 3º (o primeiro no meio, mais alto).
  const order = top.length >= 2 ? [top[1], top[0], top[2]].filter(Boolean) : top
  return (
    <div className={cn('grid items-end gap-2 sm:gap-4', order.length === 1 ? 'grid-cols-1' : order.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
      {order.map(({ profile, rank }) => {
        const first = rank === 1
        return (
          <div
            key={profile.uid}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-xl border bg-card p-3 text-center',
              first ? 'border-amber-500/40 bg-gradient-to-b from-amber-500/15 to-card pb-5 sm:pb-8' : 'pb-3',
              profile.uid === myUid && 'ring-2 ring-primary/40',
            )}
          >
            <RankBadge rank={rank} />
            <Avatar profile={profile} className={first ? 'size-14 sm:size-20' : 'size-11 sm:size-16'} />
            <span className="w-full truncate text-sm font-medium">{displayName(profile.name)}</span>
            <span className={cn('font-bold tabular-nums', first ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg')}>
              {metric(profile)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function MobileRow({
  profile: p,
  rank,
  metric,
  sort,
  totals,
  mine,
}: {
  profile: PublicProfile
  rank: number
  metric: string
  sort: SortKey
  totals: Record<ChecklistName, { done: number; total: number }>
  mine: boolean
}) {
  const [open, setOpen] = useState(false)
  const s = p.stats ?? ({} as PublicProfile['stats'])
  return (
    <li className={cn(mine && 'bg-primary/5')}>
      <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <RankBadge rank={rank} />
        <Avatar profile={p} className="size-9" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{displayName(p.name)}</span>
            {mine && <YouBadge />}
          </span>
          <ProgressBar value={s.pct ?? 0} className="mt-1" />
        </span>
        <span className="text-right">
          <span className="block text-sm font-semibold tabular-nums">{metric}</span>
          {sort !== 'pct' && <span className="block text-[10px] text-muted-foreground">{s.pct ?? 0}% platina</span>}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3 pl-14 text-xs">
          {CHECKLIST_ORDER.map((l) => {
            const total = totals[l]?.total ?? 0
            return (
              <div key={l} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2">
                <span className="text-muted-foreground">{CHECKLIST_META[l].short}</span>
                <ProgressBar value={pct(s[l] ?? 0, total)} />
                <span className="text-right tabular-nums">
                  {n(s[l] ?? 0)}/{n(total)}
                </span>
              </div>
            )
          })}
          <div className="flex justify-between border-t pt-2 text-muted-foreground">
            <span>
              {n(s.gs ?? 0)}/{n(s.gsTotal ?? 0)} G · {n(s.got ?? 0)} pegos no database
            </span>
            <span>{ago(p.updated_at)}</span>
          </div>
        </div>
      )}
    </li>
  )
}

function RankBadge({ rank }: { rank: number }) {
  if (rank <= 3)
    return (
      <span className={cn('flex w-6 shrink-0 items-center justify-center', RANK_STYLE[rank - 1])} aria-label={`${rank}º lugar`}>
        <Medal className="size-5" />
      </span>
    )
  return <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">{rank}</span>
}

function YouBadge() {
  return <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">você</span>
}

const AVATAR_COLORS = ['bg-violet-600', 'bg-pink-600', 'bg-orange-600', 'bg-emerald-600', 'bg-sky-600', 'bg-amber-600', 'bg-rose-600']

export function Avatar({ profile, className }: { profile: Pick<PublicProfile, 'uid' | 'name' | 'photo'>; className?: string }) {
  if (profile.photo)
    return <img src={profile.photo} alt="" referrerPolicy="no-referrer" className={cn('shrink-0 rounded-full object-cover', className)} />
  const hash = [...profile.uid].reduce((a, c) => a + c.charCodeAt(0), 0)
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        AVATAR_COLORS[hash % AVATAR_COLORS.length],
        className,
      )}
    >
      {displayName(profile.name).charAt(0).toUpperCase()}
    </span>
  )
}

function formatMetric(sort: SortKey, p: PublicProfile, totals: Record<ChecklistName, { total: number }>) {
  const s = p.stats ?? ({} as PublicProfile['stats'])
  if (sort === 'pct') return `${s.pct ?? 0}%`
  if (sort === 'gs') return `${n(s.gs ?? 0)} G`
  if (sort === 'got') return n(s.got ?? 0)
  return `${n(s[sort] ?? 0)}/${n(totals[sort]?.total ?? 0)}`
}

function ago(iso?: string) {
  if (!iso) return ''
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 2) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.round(h / 24)
  if (d < 30) return `há ${d} d`
  return new Date(iso).toLocaleDateString('pt-BR')
}
