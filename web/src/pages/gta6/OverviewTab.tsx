import { useMemo } from 'react'
import { ChevronRight, ExternalLink, MapPin, Newspaper, Sparkles, Target } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  CHECKLIST_META,
  CHECKLIST_ORDER,
  groupBy,
  pct,
  useChecklists,
  useExtras,
  useGtaFeed,
  useProgress,
  type ChecklistItem,
  type ChecklistName,
} from './data'
import { useGtaNav } from './nav'
import { ProgressSummary } from './ProgressSummary'
import { LoadingList, ProgressBar, Thumb } from './ui'

/** Painel: progresso geral, próximos alvos e novidades. */
export default function OverviewTab() {
  const checklists = useChecklists()
  const extras = useExtras()
  const feed = useGtaFeed()
  // Feed ao vivo (function agendada) quando existir; senão, o que veio na extração.
  const news = feed.data?.news.length ? feed.data.news : extras.data?.news
  const latestPatch = feed.data?.latest_patch ?? extras.data?.latestPatch ?? null
  const { sets, isLoading: progressLoading } = useProgress()
  const { go } = useGtaNav()

  const stats = useMemo(() => {
    if (!checklists.data) return null
    const perList = CHECKLIST_ORDER.map((list) => {
      const items = checklists.data[list]
      const done = items.filter((i) => sets[list].has(i.slug)).length
      return { list, done, total: items.length }
    })
    const done = perList.reduce((a, b) => a + b.done, 0)
    const total = perList.reduce((a, b) => a + b.total, 0)

    // Grupos começados e quase completos: o que dá pra fechar mais rápido.
    const groups: { list: ChecklistName; group: string; done: number; total: number; next: ChecklistItem[] }[] = []
    for (const list of CHECKLIST_ORDER) {
      if (list === 'safes') continue
      for (const [group, items] of groupBy(checklists.data[list], (i) => i.group ?? 'Outros')) {
        const pending = items.filter((i) => !sets[list].has(i.slug))
        const groupDone = items.length - pending.length
        if (groupDone > 0 && pending.length > 0) {
          groups.push({ list, group, done: groupDone, total: items.length, next: pending.slice(0, 3) })
        }
      }
    }
    groups.sort((a, b) => a.total - a.done - (b.total - b.done) || b.done / b.total - a.done / a.total)

    // Conquistas: pontos já feitos x total.
    const ach = checklists.data.achievements
    const gsTotal = ach.reduce((a, b) => a + (b.gamerscore ?? 0), 0)
    const gsDone = ach.filter((a) => sets.achievements.has(a.slug)).reduce((a, b) => a + (b.gamerscore ?? 0), 0)

    // Próxima missão da história (pela ordem da lista).
    const nextMission = checklists.data.missions.find((m) => m.section === 'story' && !sets.missions.has(m.slug))

    // Algo com pin no mapa para caçar agora: arma lendária pendente.
    const hunt = checklists.data.weapons.filter((w) => w.pin && !sets.weapons.has(w.slug))
    const pick = hunt.length ? hunt[new Date().getDate() % hunt.length] : null

    return { perList, done, total, groups: groups.slice(0, 5), gsTotal, gsDone, nextMission, pick }
  }, [checklists.data, sets])

  if (checklists.isLoading || progressLoading || !stats) return <LoadingList />

  return (
    <div className="space-y-4">
      <ProgressSummary />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.perList.map(({ list, done, total }) => (
          <button
            key={list}
            type="button"
            onClick={() => go('progresso', { list })}
            className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/50"
          >
            <p className="text-xs text-muted-foreground">{CHECKLIST_META[list].label}</p>
            <p className="text-lg font-semibold tabular-nums">
              {done}
              <span className="text-sm font-normal text-muted-foreground">/{total}</span>
            </p>
            <ProgressBar value={pct(done, total)} className="mt-1" />
          </button>
        ))}
      </div>

      {(stats.nextMission || stats.pick) && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4" /> Sugestões
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.nextMission && (
              <button
                type="button"
                className="flex w-full items-center gap-3 text-left"
                onClick={() => go('progresso', { list: 'missions', q: stats.nextMission!.name })}
              >
                <Thumb src={stats.nextMission.icon} className="size-12" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted-foreground">Próxima missão · {stats.nextMission.group}</span>
                  <span className="block truncate font-medium">{stats.nextMission.name}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            )}
            {stats.pick && (
              <button
                type="button"
                className="flex w-full items-center gap-3 text-left"
                onClick={() => go('mapa', { focus: stats.pick!.pin![2] ?? `${stats.pick!.pin![0]},${stats.pick!.pin![1]}` })}
              >
                <Thumb src={stats.pick.icon} className="size-12" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted-foreground">Arma lendária do dia · {stats.pick.group}</span>
                  <span className="block truncate font-medium">{stats.pick.name}</span>
                </span>
                <MapPin className="size-4 text-muted-foreground" />
              </button>
            )}
          </CardContent>
        </Card>
      )}

      {stats.groups.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="size-4" /> Quase lá
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.groups.map((g) => (
              <button
                key={`${g.list}-${g.group}`}
                type="button"
                className="block w-full text-left"
                onClick={() => go('progresso', { list: g.list, group: g.group })}
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="truncate">
                    {g.group} <span className="text-xs text-muted-foreground">· {CHECKLIST_META[g.list].short}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    faltam {g.total - g.done}
                  </span>
                </div>
                <ProgressBar value={pct(g.done, g.total)} className="mt-1" />
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      {news && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Newspaper className="size-4" /> Novidades
            </CardTitle>
            <FeedStatus />
          </CardHeader>
          {/* PC: notícias em 2 colunas; o patch ocupa a largura toda. */}
          <CardContent className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-3 lg:space-y-0">
            {latestPatch && (
              <details className="rounded-lg border p-3 lg:col-span-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {latestPatch.title}
                  <span className="block text-xs font-normal text-muted-foreground">
                    Patch · {new Date(latestPatch.date).toLocaleDateString('pt-BR')}
                  </span>
                </summary>
                <PatchHtml html={latestPatch.html} />
              </details>
            )}
            {news.slice(0, 6).map((n) => (
              <a
                key={n.slug}
                href={n.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3"
              >
                <Thumb src={n.image} className="h-12 w-20" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm">{n.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(n.date + 'T12:00').toLocaleDateString('pt-BR')}
                  </span>
                </span>
                <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
              </a>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/** Quando o vigia de patches conferiu pela última vez (some enquanto não houver vigia). */
function FeedStatus() {
  const feed = useGtaFeed()
  const f = feed.data
  if (!f) return null
  const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

  return (
    <p className="text-[11px] text-muted-foreground">
      Avisos de patch: última checagem em {when(f.checked_at)}
      {f.last_error && (
        <span className="block text-amber-600 dark:text-amber-400">Última tentativa falhou: {f.last_error}</span>
      )}
    </p>
  )
}

/** Notas de patch vêm em HTML do suporte da Rockstar: exibimos só o texto, sem tags ativas. */
function PatchHtml({ html }: { html: string }) {
  const blocks = useMemo(() => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return [...doc.body.querySelectorAll('p, li, h1, h2, h3, h4')]
      .map((el) => ({ tag: el.tagName, text: el.textContent?.trim() ?? '' }))
      .filter((b) => b.text)
  }, [html])
  return (
    <div className="mt-2 max-h-80 space-y-1.5 overflow-y-auto text-xs text-muted-foreground">
      {blocks.map((b, i) =>
        b.tag === 'LI' ? (
          <p key={i} className="pl-3 before:mr-1 before:content-['•']">
            {b.text}
          </p>
        ) : (
          <p key={i} className={b.tag.startsWith('H') ? 'pt-1 font-semibold text-foreground' : ''}>
            {b.text}
          </p>
        ),
      )}
    </div>
  )
}
