import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { CircleCheck, Map, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { loginErrorMessage, useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'

type Mode = 'entrar' | 'criar' | 'esqueci'

export default function Login() {
  const { user, loading, loginWithGoogle, loginWithEmail, signUpWithEmail, resetPassword } = useAuth()
  const [mode, setMode] = useState<Mode>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  if (!loading && user) return <Navigate to="/" replace />

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (err) {
      setError(loginErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setNotice('')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (mode === 'criar') return run(() => signUpWithEmail(name, email, password))
    if (mode === 'esqueci')
      return run(async () => {
        await resetPassword(email)
        setNotice('Se existir uma conta com esse email, enviamos um link para criar uma senha nova. Veja também o spam.')
      })
    return run(() => loginWithEmail(email, password))
  }

  const disabled = busy || loading

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-violet-950 via-fuchsia-950 to-orange-950 p-4">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-white/10 bg-background/95 p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-12 rounded-xl" />
          <div>
            <h1 className="text-2xl font-bold leading-tight">Leonida</h1>
            <p className="text-sm text-muted-foreground">Seu progresso no GTA 6</p>
          </div>
        </div>
        <ul className="space-y-2 text-sm">
          <li className="flex gap-2">
            <Map className="size-4 shrink-0 text-violet-500" /> Mapa com tudo que dá pra achar em Leonida
          </li>
          <li className="flex gap-2">
            <CircleCheck className="size-4 shrink-0 text-pink-500" /> Marque o que já viu e pegou
          </li>
          <li className="flex gap-2">
            <Trophy className="size-4 shrink-0 text-orange-500" /> Acompanhe o caminho até a platina
          </li>
        </ul>

        <Button className="w-full" size="lg" onClick={() => run(loginWithGoogle)} disabled={disabled}>
          <GoogleIcon /> Entrar com Google
        </Button>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> ou com email <span className="h-px flex-1 bg-border" />
        </div>

        {mode !== 'esqueci' && (
          <div className="grid grid-cols-2 rounded-lg bg-muted p-1 text-sm" role="tablist">
            {(['entrar', 'criar'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={cn(
                  'rounded-md py-1.5 font-medium transition-colors',
                  mode === m ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {m === 'entrar' ? 'Entrar' : 'Criar conta'}
              </button>
            ))}
          </div>
        )}

        <form className="space-y-3" onSubmit={submit}>
          {mode === 'esqueci' && (
            <p className="text-sm text-muted-foreground">
              Digite o email da sua conta. Vamos mandar um link para você criar uma senha nova.
            </p>
          )}
          {mode === 'criar' && (
            <div className="space-y-1.5">
              <Label htmlFor="name">Nome</Label>
              <Input
                id="name"
                autoComplete="nickname"
                required
                maxLength={40}
                placeholder="Como quer ser chamado"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10"
            />
          </div>
          {mode !== 'esqueci' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Senha</Label>
                {mode === 'entrar' && (
                  <button
                    type="button"
                    onClick={() => switchMode('esqueci')}
                    className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Esqueci a senha
                  </button>
                )}
              </div>
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'criar' ? 6 : undefined}
                placeholder={mode === 'criar' ? 'Pelo menos 6 caracteres' : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10"
              />
            </div>
          )}
          <Button type="submit" variant="outline" size="lg" className="w-full" disabled={disabled}>
            {mode === 'criar' ? 'Criar conta' : mode === 'esqueci' ? 'Enviar link' : 'Entrar com email'}
          </Button>
          {mode === 'esqueci' && (
            <button
              type="button"
              onClick={() => switchMode('entrar')}
              className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
            >
              Voltar para entrar
            </button>
          )}
        </form>

        {error && <p className="text-center text-sm text-destructive">{error}</p>}
        {notice && <p className="text-center text-sm text-emerald-500">{notice}</p>}
        <p className="text-center text-xs text-muted-foreground">
          Cada conta tem o próprio progresso. Seu nome e seus números aparecem no ranking.
        </p>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  )
}
