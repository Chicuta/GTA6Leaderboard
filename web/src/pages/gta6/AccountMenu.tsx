import { useRef, useState, type FormEvent } from 'react'
import { Download, LogOut, Monitor, Moon, Pencil, Sun, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/lib/auth'
import { getTheme, setTheme, type Theme } from '@/lib/theme'
import { importProgress, useProgress } from './data'

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Tema do aparelho', icon: Monitor },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
]

/** Foto da conta: tema, backup do progresso (exportar/importar) e sair. */
export function AccountMenu() {
  const { user, logout } = useAuth()
  const progress = useProgress()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [renaming, setRenaming] = useState(false)
  if (!user) return null
  const initial = (user.displayName ?? user.email ?? '?').charAt(0).toUpperCase()

  function exportBackup() {
    if (!progress.data) return
    const blob = new Blob([JSON.stringify(progress.data)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `progresso-gta6-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function importBackup(file: File) {
    try {
      const json = JSON.parse(await file.text()) as { lists?: Record<string, string[]> }
      if (!json.lists || typeof json.lists !== 'object') throw new Error('formato')
      const total = await importProgress(json.lists)
      await queryClient.invalidateQueries({ queryKey: ['gta6', 'progress'] })
      toast.success(`${total} marcações importadas`)
    } catch {
      toast.error('Arquivo inválido. Use um backup exportado pelo app (ou pelo Fin).')
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="shrink-0 rounded-full" aria-label="Minha conta">
          {user.photoURL ? (
            <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="size-9 rounded-full" />
          ) : (
            <span className="flex size-9 items-center justify-center rounded-full bg-violet-600 font-semibold text-white">
              {initial}
            </span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate font-medium">{user.displayName ?? 'Minha conta'}</span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            <Pencil className="size-4" /> Alterar nome do ranking
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {THEMES.map((t) => (
            <DropdownMenuItem key={t.value} onSelect={() => setTheme(t.value)}>
              <t.icon className="size-4" /> {t.label}
              {getTheme() === t.value && <span className="ml-auto text-xs text-muted-foreground">atual</span>}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={exportBackup} disabled={!progress.data}>
            <Download className="size-4" /> Exportar progresso
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Importar progresso
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => logout()}>
            <LogOut className="size-4" /> Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) importBackup(file)
          e.target.value = ''
        }}
      />
      <RenameDialog open={renaming} onOpenChange={setRenaming} current={user.displayName ?? ''} />
    </>
  )
}

function RenameDialog({
  open,
  onOpenChange,
  current,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string
}) {
  const { updateName } = useAuth()
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await updateName(name)
      toast.success('Nome atualizado')
      onOpenChange(false)
    } catch {
      toast.error('Não foi possível mudar o nome. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setName(current)
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Nome no ranking</DialogTitle>
            <DialogDescription>É assim que os outros jogadores veem você.</DialogDescription>
          </DialogHeader>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus className="h-10" />
          <DialogFooter>
            <Button type="submit" disabled={busy || !name.trim()}>
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
