import { useState, type FormEvent } from 'react'
import { Languages, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/lib/auth'
import type { ChecklistItem } from './data'
import { saveMissionName, useMissionNames } from './missionNames'

/**
 * Dentro de uma missão aberta: mostra/edita o nome que ela tem no jogo em português.
 * Qualquer conta com email confirmado pode preencher ou corrigir (regras do Firestore).
 */
export function MissionNameEditor({ item }: { item: ChecklistItem }) {
  const { user } = useAuth()
  const names = useMissionNames()
  const entry = names.get(item.slug)
  const original = item.nameEn ?? item.name
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const canEdit = !!user?.emailVerified

  function open() {
    setValue(entry?.pt ?? '')
    setEditing(true)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await saveMissionName(item.slug, value)
      toast.success(value.trim() ? 'Nome em português salvo para todos' : 'Nome em português removido')
      setEditing(false)
    } catch {
      toast.error('Não foi possível salvar. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  if (editing)
    return (
      <form onSubmit={submit} className="space-y-1.5 rounded-lg border bg-background p-2">
        <label htmlFor={`pt-${item.slug}`} className="flex items-center gap-1 font-medium text-foreground">
          <Languages className="size-3.5" /> Nome no jogo em português
        </label>
        <Input
          id={`pt-${item.slug}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Como aparece no jogo em pt-BR"
          maxLength={80}
          autoFocus
          className="h-8 text-sm"
        />
        <p>
          Original: <span className="text-foreground">{original}</span>. Deixe vazio para remover.
        </p>
        <div className="flex gap-2">
          <Button type="submit" size="sm" className="h-7 text-xs" disabled={busy}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Salvar para todos
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    )

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Languages className="size-3.5 shrink-0" />
      {entry ? (
        <span>
          Em português: <span className="font-medium text-foreground">{entry.pt}</span> · em inglês: {original}
          {entry.by_name && <> · por {entry.by_name}</>}
        </span>
      ) : (
        <span>Sem nome em português ainda.</span>
      )}
      {canEdit ? (
        <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={open}>
          <Pencil className="size-3" /> {entry ? 'Corrigir' : 'Adicionar nome em português'}
        </Button>
      ) : (
        user && <span className="italic">Confirme seu email para sugerir.</span>
      )}
    </div>
  )
}
