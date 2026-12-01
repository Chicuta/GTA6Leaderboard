import { useSearchParams } from 'react-router-dom'
import { Crown, Gauge, Library, ListChecks, Map, Warehouse, type LucideIcon } from 'lucide-react'

export const GTA6_TABS = [
  { value: 'ranking', label: 'Ranking', icon: Crown },
  { value: 'painel', label: 'Painel', icon: Gauge },
  { value: 'mapa', label: 'Mapa', icon: Map },
  { value: 'progresso', label: 'Progresso', icon: ListChecks },
  { value: 'database', label: 'Database', icon: Library },
  { value: 'garagem', label: 'Garagem', icon: Warehouse },
] as const satisfies readonly { value: string; label: string; icon: LucideIcon }[]
export type Gta6Tab = (typeof GTA6_TABS)[number]['value']

/** Seções dentro da aba Database (Comparar e Códigos eram abas próprias). */
export const DATABASE_SECTIONS = [
  { value: 'explorar', label: 'Explorar' },
  { value: 'comparar', label: 'Comparar' },
  { value: 'tier', label: 'Tier list' },
  { value: 'codigos', label: 'Códigos' },
] as const
export type DatabaseSection = (typeof DATABASE_SECTIONS)[number]['value']

/**
 * Navegação entre abas guardada na URL (?tab=…&list=…&focus=…), para o botão
 * voltar do celular funcionar e para uma aba poder abrir outra já filtrada.
 */
export function useGtaNav() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  // Links antigos (?tab=comparar / ?tab=codigos) caem na seção certa do Database.
  const legacySection = raw === 'comparar' || raw === 'codigos' ? (raw as DatabaseSection) : null
  // A aba Progresso se chamava "checklists": links antigos continuam funcionando.
  const tab: Gta6Tab = legacySection
    ? 'database'
    : raw === 'checklists'
      ? 'progresso'
      : GTA6_TABS.some((t) => t.value === raw)
        ? (raw as Gta6Tab)
        : 'ranking'
  const sec = params.get('sec') as DatabaseSection | null
  const section: DatabaseSection = DATABASE_SECTIONS.some((s) => s.value === sec)
    ? sec!
    : (legacySection ?? 'explorar')

  function go(next: Gta6Tab, extra: Record<string, string | null | undefined> = {}) {
    const p = new URLSearchParams()
    p.set('tab', next)
    for (const [k, v] of Object.entries(extra)) if (v != null) p.set(k, v)
    setParams(p, { replace: next === tab })
  }

  /** Muda só um parâmetro da aba atual (filtros), sem criar histórico. */
  function setParam(key: string, value: string | null) {
    const p = new URLSearchParams(params)
    if (value == null || value === '') p.delete(key)
    else p.set(key, value)
    setParams(p, { replace: true })
  }

  return { tab, section, params, go, setParam }
}
