import ChecklistsTab from './ChecklistsTab'
import EverythingTab from './EverythingTab'
import { ProgressSummary } from './ProgressSummary'
import { useGtaNav } from './nav'
import { Chips } from './ui'

type Mode = 'checklists' | 'jogo'

/** Aba Progresso: checklists oficiais + "tudo do jogo" (visto/pego), rumo à platina. */
export default function ProgressTab() {
  const { params, setParam } = useGtaNav()
  const mode: Mode = params.get('modo') === 'jogo' ? 'jogo' : 'checklists'

  return (
    <div className="space-y-3">
      <ProgressSummary />
      <Chips
        value={mode}
        onChange={(v) => setParam('modo', v === 'checklists' ? null : v)}
        options={[
          { value: 'checklists', label: 'Checklists' },
          { value: 'jogo', label: 'Tudo do jogo' },
        ]}
      />
      {mode === 'jogo' ? <EverythingTab /> : <ChecklistsTab />}
    </div>
  )
}
