import { useEffect, useState } from 'react'
import { Loader2, MailCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'

/**
 * Aviso para contas de email ainda não confirmadas: sem confirmar, a conta usa o app
 * mas as regras do Firestore não deixam ela entrar no ranking.
 */
export function VerifyEmailBanner() {
  const { user, sendVerification, refreshUser } = useAuth()
  const [busy, setBusy] = useState<null | 'send' | 'check'>(null)
  const pending = !!user && !user.emailVerified

  // Ao voltar para a aba (depois de clicar no link do email), confere sozinho.
  useEffect(() => {
    if (!pending) return
    const onFocus = () => {
      if (document.visibilityState === 'visible') refreshUser().catch(() => {})
    }
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('focus', onFocus)
    return () => {
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('focus', onFocus)
    }
  }, [pending, refreshUser])

  if (!pending) return null

  async function resend() {
    setBusy('send')
    try {
      await sendVerification()
      toast.success('Link enviado. Veja também o spam.')
    } catch {
      toast.error('Não foi possível enviar agora. Espere um pouco e tente de novo.')
    } finally {
      setBusy(null)
    }
  }

  async function check() {
    setBusy('check')
    try {
      const ok = await refreshUser()
      if (ok) toast.success('Email confirmado! Você já aparece no ranking.')
      else toast('Ainda não confirmado. Clique no link que mandamos pro seu email.')
    } catch {
      toast.error('Não foi possível conferir agora.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center">
      <MailCheck className="hidden size-5 shrink-0 text-amber-500 sm:block" />
      <p className="flex-1">
        <b>Confirme seu email para entrar no ranking.</b>{' '}
        <span className="text-muted-foreground">
          Mandamos um link para <span className="text-foreground">{user.email}</span>. Seu progresso já está sendo salvo.
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="outline" onClick={resend} disabled={busy !== null}>
          {busy === 'send' && <Loader2 className="size-3.5 animate-spin" />} Reenviar
        </Button>
        <Button size="sm" onClick={check} disabled={busy !== null}>
          {busy === 'check' && <Loader2 className="size-3.5 animate-spin" />} Já confirmei
        </Button>
      </div>
    </div>
  )
}
