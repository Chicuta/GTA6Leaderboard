import { useState, type FormEvent } from 'react'
import { Languages, Loader2, Pencil, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/lib/auth'
import type { ChecklistItem } from './data'
import { saveMissionName, suggestedPtName, useMissionNames } from './missionNames'

/**
 * Dentro de uma missão aberta: mostra de onde vem o nome em português (tradução sugerida
 * ou edição de um jogador) e deixa corrigir pelo nome que aparece no jogo.
 * Qualquer conta com email confirmado pode editar (regras do Firestore).
 */
export function MissionNameEditor({ item }: { item: ChecklistItem }) {
  const { user } = useAuth()
  const names = useMissionNames()
  const edited = names.get(item.slug)
  const suggested = suggestedPtName(item.slug)
  const original = item.nameEn ?? item.name
  const current = edited?.pt ?? suggested ?? ''
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const canEdit = !!user?.emailVerified

  async function save(pt: string, message: string) {
    setBusy(true)
    try {
      await saveMissionName(item.slug, pt)
      toast.success(message)
      setEditing(false)
    } catch {
      toast.error('Não foi possível salvar. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const pt = value.trim()
    // Igual à sugestão (ou vazio): não precisa guardar edição, usa a tradução sugerida.
    if (!pt || pt === suggested) return save('', 'Voltou para a tradução sugerida')
    return save(pt, 'Nome salvo para todos os jogadores')
  }

  if (editing)
    return (
      <form onSubmit={submit} className="space-y-1.5 rounded-lg border bg-background p-2">
        <label htmlFor={`pt-${item.slug}`} className="flex items-center gap-1 font-medium text-foreground">
          <Languages className="size-3.5" /> Nome como aparece no jogo em português
        </label>
        <Input
          id={`pt-${item.slug}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={80}
          autoFocus
          className="h-8 text-sm"
        />
        <p>
          Original: <span className="text-foreground">{original}</span>
          {suggested && (
            <>
              {' '}
              · sugestão: <span className="text-foreground">{suggested}</span>
            </>
          )}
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
      <span>
        {edited ? (
          <>
            Nome editado por <span className="text-foreground">{edited.by_name || 'um jogador'}</span>
          </>
        ) : (
          'Tradução sugerida, pode ser diferente da do jogo'
        )}{' '}
        · em inglês: {original}
      </span>
      {canEdit ? (
        <>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={() => {
              setValue(current)
              setEditing(true)
            }}
          >
            <Pencil className="size-3" /> Editar
          </Button>
          {edited && suggested && (
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs text-muted-foreground"
              disabled={busy}
              onClick={() => save('', 'Voltou para a tradução sugerida')}
            >
              <RotateCcw className="size-3" /> Usar sugestão
            </Button>
          )}
        </>
      ) : (
        user && <span className="italic">Confirme seu email para editar.</span>
      )}
    </div>
  )
}
