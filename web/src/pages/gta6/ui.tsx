import { useState, type ReactNode } from 'react'
import { ImageOff, Search, X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { img } from './data'

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className={cn('h-full rounded-full transition-all', value >= 100 ? 'bg-emerald-500' : 'bg-primary')}
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
  )
}

/**
 * Imagem do CDN com carregamento preguiçoso e placeholder se faltar.
 * Com `zoom`, um toque abre a imagem inteira (as originais são 1600×800) num diálogo.
 */
export function Thumb({
  src,
  alt = '',
  className,
  zoom = false,
  fallback: Fallback = ImageOff,
}: {
  src?: string | null
  alt?: string
  className?: string
  zoom?: boolean
  fallback?: LucideIcon
}) {
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const url = img(src)
  if (!url || failed) {
    return (
      <div className={cn('flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground', className)}>
        <Fallback className="size-4" />
      </div>
    )
  }
  const image = (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 rounded-md bg-muted object-cover', className)}
    />
  )
  if (!zoom) return image
  return (
    <>
      <button
        type="button"
        aria-label={alt ? `Ampliar imagem de ${alt}` : 'Ampliar imagem'}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        className="shrink-0 cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        {image}
      </button>
      <PhotoDialog url={url} alt={alt} open={open} onOpenChange={setOpen} />
    </>
  )
}

function PhotoDialog({
  url,
  alt,
  open,
  onOpenChange,
  children,
}: {
  url: string
  alt: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children?: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-2 p-2 sm:max-w-3xl">
        <DialogTitle className={cn('px-2 pt-1 pr-10 text-sm', !alt && 'sr-only')}>{alt || 'Imagem'}</DialogTitle>
        <img src={url} alt={alt} className="max-h-[80vh] w-full rounded-md bg-muted object-contain" />
        {children}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Linha "foto + textos" em que tocar em qualquer parte (foto ou nome) abre a foto grande.
 * Ocupa o espaço livre da linha (flex-1); botões de ação ficam fora, ao lado.
 */
export function PhotoItem({
  src,
  alt,
  thumbClassName = 'size-10',
  className,
  details,
  children,
}: {
  src?: string | null
  alt: string
  thumbClassName?: string
  className?: string
  /** Conteúdo extra embaixo da foto grande (ex.: onde encontrar). */
  details?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const url = img(src)
  const content = (
    <>
      <Thumb src={src} alt={alt} className={thumbClassName} />
      <div className="min-w-0 flex-1">{children}</div>
    </>
  )
  if (!url) return <div className={cn('flex min-w-0 flex-1 items-center gap-3', className)}>{content}</div>
  return (
    <>
      <button
        type="button"
        aria-label={`Ver foto de ${alt}`}
        onClick={() => setOpen(true)}
        className={cn(
          'flex min-w-0 flex-1 cursor-zoom-in items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring',
          className,
        )}
      >
        {content}
      </button>
      <PhotoDialog url={url} alt={alt} open={open} onOpenChange={setOpen}>
        {details}
      </PhotoDialog>
    </>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Buscar…',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8 pr-8" />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

/** Fileira de "chips" com rolagem horizontal. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: ReactNode }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'shrink-0 rounded-full border px-3 py-1 text-xs transition-colors',
            value === o.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function LoadingList() {
  return (
    <div className="space-y-2" aria-busy="true">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>
}

/** Estatística 0–10 como barra (stats do MetaForge). */
export function StatBar({ label, value, max = 10 }: { label: string; value: number | null | undefined; max?: number }) {
  return (
    <div className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2 text-xs">
      <span className="truncate text-muted-foreground">{label}</span>
      <ProgressBar value={value == null ? 0 : (value / max) * 100} />
      <span className="text-right tabular-nums">{value ?? '—'}</span>
    </div>
  )
}
