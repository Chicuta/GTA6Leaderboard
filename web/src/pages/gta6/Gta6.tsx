import { lazy, Suspense } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { useGtaMeta } from './data'
import { DATABASE_SECTIONS, GTA6_TABS, useGtaNav, type Gta6Tab } from './nav'
import RankingTab from './RankingTab'
import OverviewTab from './OverviewTab'
import ProgressTab from './ProgressTab'
import DatabaseTab from './DatabaseTab'
import CompareTab from './CompareTab'
import CodesTab from './CodesTab'
import TierTab from './TierTab'
import GarageTab from './GarageTab'
import { GlobalSearch } from './GlobalSearch'
import { Chips } from './ui'
import { AccountMenu } from './AccountMenu'
import { useSyncProfile } from './profiles'
import { VerifyEmailBanner } from './VerifyEmailBanner'

// O Leaflet só é baixado quando a aba do mapa é aberta.
const MapTab = lazy(() => import('./MapTab'))

/**
 * Módulo GTA 6 — ranking, mapa, checklists de progresso e database do jogo.
 * Celular: abas no topo. PC (lg+): menu lateral fixo e conteúdo largo.
 */
export default function Gta6() {
  const { tab, section, go } = useGtaNav()
  const meta = useGtaMeta()
  useSyncProfile()

  const dataDate = meta.data ? new Date(meta.data.extractedAt).toLocaleDateString('pt-BR') : '…'
  const current = GTA6_TABS.find((t) => t.value === tab)!

  return (
    <div className="lg:flex lg:min-h-dvh">
      {/* Menu lateral (PC) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r bg-card/40 p-4 lg:flex">
        <div className="flex items-center gap-3 px-2">
          <img src="/favicon.svg" alt="" className="size-10 rounded-xl" />
          <div>
            <p className="text-lg font-bold leading-tight">Leonida</p>
            <p className="text-xs text-muted-foreground">GTA 6 · dados de {dataDate}</p>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Seções">
          {GTA6_TABS.map((t) => {
            const Icon = t.icon
            const active = t.value === tab
            return (
              <div key={t.value}>
                <button
                  type="button"
                  onClick={() => go(t.value)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon className="size-4" /> {t.label}
                </button>
                {t.value === 'database' && active && (
                  <div className="ml-5 mt-1 flex flex-col gap-0.5 border-l pl-3">
                    {DATABASE_SECTIONS.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => go('database', { sec: s.value === 'explorar' ? null : s.value })}
                        className={cn(
                          'rounded-md px-2 py-1 text-left text-sm transition-colors',
                          section === s.value ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
        <p className="mt-auto px-2 text-xs text-muted-foreground">
          Seu progresso aparece no ranking com seu nome e foto.
        </p>
      </aside>

      <div className="min-w-0 flex-1 lg:px-8 lg:py-6">
        <div className="mx-auto max-w-6xl space-y-4">
          <header className="flex items-center gap-2">
            <div className="flex-1">
              <h1 className="text-2xl font-bold leading-tight lg:hidden">GTA 6</h1>
              <p className="text-xs text-muted-foreground lg:hidden">Leonida · dados de {dataDate}</p>
              <h1 className="hidden items-center gap-2 text-2xl font-bold leading-tight lg:flex">
                <current.icon className="size-6 text-primary" /> {current.label}
              </h1>
            </div>
            {!meta.isError && <GlobalSearch />}
            <AccountMenu />
          </header>

          <VerifyEmailBanner />

          <Tabs value={tab} onValueChange={(value) => go(value as Gta6Tab)}>
            {/* Celular: 6 abas com ícone, todas visíveis sem rolagem. */}
            <TabsList className="grid w-full grid-cols-6 group-data-horizontal/tabs:h-auto lg:hidden">
              {GTA6_TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value} className="flex-col gap-0.5 px-0 py-1.5 text-[10px] sm:text-xs">
                  <t.icon className="size-4" />
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {meta.isError ? (
              <p className="mt-6 text-center text-sm text-destructive">
                Os dados do jogo não foram publicados. Rode <code>npm run build:web</code> em gta6/gta6-extractor.
              </p>
            ) : (
              <>
                <TabsContent value="ranking" className="mt-4 lg:mt-2">
                  <RankingTab />
                </TabsContent>
                <TabsContent value="painel" className="mt-4 lg:mt-2">
                  <OverviewTab />
                </TabsContent>
                <TabsContent value="mapa" className="mt-4 lg:mt-2">
                  <Suspense fallback={<Skeleton className="h-[60dvh] w-full" />}>
                    <MapTab />
                  </Suspense>
                </TabsContent>
                <TabsContent value="progresso" className="mt-4 lg:mt-2">
                  <ProgressTab />
                </TabsContent>
                <TabsContent value="database" className="mt-4 space-y-3 lg:mt-2">
                  <div className="lg:hidden">
                    <Chips
                      value={section}
                      onChange={(v) => go('database', { sec: v === 'explorar' ? null : v })}
                      options={DATABASE_SECTIONS.map((s) => ({ value: s.value, label: s.label }))}
                    />
                  </div>
                  {section === 'comparar' ? (
                    <CompareTab />
                  ) : section === 'tier' ? (
                    <TierTab />
                  ) : section === 'codigos' ? (
                    <CodesTab />
                  ) : (
                    <DatabaseTab />
                  )}
                </TabsContent>
                <TabsContent value="garagem" className="mt-4 lg:mt-2">
                  <GarageTab />
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
      </div>
    </div>
  )
}
