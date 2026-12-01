import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { CircleCheck, Crown, Eye, EyeOff, Loader2, Map, ShieldCheck, Trophy, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { loginErrorField, loginErrorMessage, useAuth } from '@/lib/auth'
import { useRankingSummary, type RankingSummary } from '@/lib/rankingSummary'
import { cn } from '@/lib/utils'

type Mode = 'entrar' | 'criar' | 'esqueci'
type Field = 'name' | 'email' | 'password'
type Busy = null | 'google' | 'email'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const FEATURES = [
  { icon: Map, color: 'text-violet-400', mobile: 'text-violet-500', title: 'Mapa de Leonida', text: 'Tudo que dá pra achar, com filtro por categoria.' },
  { icon: CircleCheck, color: 'text-pink-400', mobile: 'text-pink-500', title: 'Checklists', text: 'Marque o que já viu e pegou, no PC ou no celular.' },
  { icon: Trophy, color: 'text-orange-400', mobile: 'text-orange-500', title: 'Rumo à platina', text: 'Missões, coleção, conquistas e cofres num lugar só.' },
]

export default function Login() {
  const { user, loading, loginWithGoogle, loginWithEmail, signUpWithEmail, resetPassword } = useAuth()
  const summary = useRankingSummary()
  const [mode, setMode] = useState<Mode>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({})
  const [notice, setNotice] = useState('')

  if (!loading && user) return <Navigate to="/" replace />

  function clearMessages() {
    setError('')
    setFieldErrors({})
    setNotice('')
  }

  async function run(kind: Exclude<Busy, null>, action: () => Promise<void>) {
    setBusy(kind)
    clearMessages()
    try {
      await action()
    } catch (err) {
      const message = loginErrorMessage(err)
      const field = loginErrorField(err)
      if (field) setFieldErrors({ [field]: message })
      else setError(message)
    } finally {
      setBusy(null)
    }
  }

  function clearField(field: Field) {
    if (fieldErrors[field]) setFieldErrors((errs) => ({ ...errs, [field]: undefined }))
  }

  function switchMode(next: Mode) {
    setMode(next)
    clearMessages()
  }

  /** Confere os campos antes de chamar o Firebase, com a mensagem embaixo de cada um. */
  function validate(): boolean {
    const errs: Partial<Record<Field, string>> = {}
    if (mode === 'criar' && !name.trim()) errs.name = 'Digite como quer aparecer no ranking.'
    if (!email.trim()) errs.email = 'Digite seu email.'
    else if (!EMAIL_RE.test(email.trim())) errs.email = 'Esse email não parece válido.'
    if (mode !== 'esqueci') {
      if (!password) errs.password = 'Digite a senha.'
      else if (mode === 'criar' && password.length < 6) errs.password = 'A senha precisa ter pelo menos 6 caracteres.'
    }
    setFieldErrors(errs)
    setError('')
    return Object.keys(errs).length === 0
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!validate()) return
    if (mode === 'criar') return run('email', () => signUpWithEmail(name, email, password))
    if (mode === 'esqueci')
      return run('email', async () => {
        await resetPassword(email)
        setNotice('Se existir uma conta com esse email, enviamos um link para criar uma senha nova. Veja também o spam.')
      })
    return run('email', () => loginWithEmail(email, password))
  }

  const disabled = busy !== null || loading
  const title = mode === 'criar' ? 'Criar sua conta' : mode === 'esqueci' ? 'Recuperar senha' : 'Entrar no Leonida'

  return (
    <div className="min-h-dvh bg-gradient-to-b from-violet-950 via-fuchsia-950 to-orange-950 lg:grid lg:grid-cols-[1.15fr_1fr] lg:bg-gradient-to-br">
      {/* PC: apresentação à esquerda */}
      <aside className="hidden flex-col justify-between p-12 text-white lg:flex xl:p-16">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-11 rounded-xl" />
          <span className="text-xl font-bold">Leonida</span>
        </div>

        <div className="max-w-xl space-y-8">
          <div className="space-y-3">
            <h1 className="text-5xl font-bold leading-tight tracking-tight">Rumo à platina em Leonida</h1>
            <p className="text-lg text-white/70">
              Acompanhe seu progresso no GTA 6 e veja quem está mais perto dos 100%.
            </p>
          </div>
          <ul className="grid gap-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                <f.icon className={cn('mt-0.5 size-5 shrink-0', f.color)} />
                <div>
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-sm text-white/65">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
          {summary && summary.players > 0 && <RankingTeaser summary={summary} />}
        </div>

        <p className="text-xs text-white/40">Projeto de fãs, sem ligação com a Rockstar Games.</p>
      </aside>

      {/* Formulário (celular: tela inteira; PC: coluna direita) */}
      <main className="flex min-h-dvh items-center justify-center p-4 lg:p-10">
        <div className="w-full max-w-sm space-y-5 rounded-2xl border border-white/10 bg-background/95 p-6 shadow-xl lg:max-w-md lg:p-8">
          {/* Celular: cabeçalho e destaques dentro do cartão */}
          <div className="space-y-4 lg:hidden">
            <div className="flex items-center gap-3">
              <img src="/favicon.svg" alt="" className="size-12 rounded-xl" />
              <div>
                <h1 className="text-2xl font-bold leading-tight">Leonida</h1>
                <p className="text-sm text-muted-foreground">Seu progresso no GTA 6</p>
              </div>
            </div>
            <ul className="space-y-2 text-sm">
              {FEATURES.map((f) => (
                <li key={f.title} className="flex gap-2">
                  <f.icon className={cn('size-4 shrink-0', f.mobile)} /> {f.text}
                </li>
              ))}
            </ul>
            {summary && summary.players > 0 && (
              <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                <Crown className="size-4 shrink-0" />
                {summary.players} {summary.players === 1 ? 'jogador' : 'jogadores'} no ranking · líder com {summary.leaderPct}%
              </p>
            )}
          </div>

          <div className="hidden lg:block">
            <h2 className="text-2xl font-bold">{title}</h2>
            <p className="text-sm text-muted-foreground">
              {mode === 'criar' ? 'Leva menos de um minuto.' : mode === 'esqueci' ? 'Mandamos um link pro seu email.' : 'Bem-vindo de volta.'}
            </p>
          </div>

          {mode !== 'esqueci' && (
            <>
              <Button
                type="button"
                size="lg"
                variant="outline"
                className="w-full border-zinc-300 bg-white text-zinc-900 shadow-sm hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-300 dark:bg-white dark:hover:bg-zinc-100"
                onClick={() => run('google', loginWithGoogle)}
                disabled={disabled}
              >
                {busy === 'google' ? <Loader2 className="size-4 animate-spin" /> : <GoogleIcon />}
                {busy === 'google' ? 'Abrindo o Google…' : 'Entrar com Google'}
              </Button>

              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" /> ou com email <span className="h-px flex-1 bg-border" />
              </div>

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
            </>
          )}

          <form className="space-y-3" onSubmit={submit} noValidate>
            {mode === 'esqueci' && (
              <p className="text-sm text-muted-foreground">
                Digite o email da sua conta. Vamos mandar um link para você criar uma senha nova.
              </p>
            )}
            {mode === 'criar' && (
              <Field id="name" label="Nome no ranking" error={fieldErrors.name}>
                <Input
                  id="name"
                  autoComplete="nickname"
                  placeholder="Como quer aparecer pros outros"
                  maxLength={40}
                  value={name}
                  onChange={(e) => (setName(e.target.value), clearField('name'))}
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                  className="h-10"
                />
              </Field>
            )}
            <Field id="email" label="Email" error={fieldErrors.email}>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => (setEmail(e.target.value), clearField('email'))}
                aria-invalid={!!fieldErrors.email}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                className="h-10"
              />
            </Field>
            {mode !== 'esqueci' && (
              <Field
                id="password"
                label="Senha"
                error={fieldErrors.password}
                action={
                  mode === 'entrar' && (
                    <button
                      type="button"
                      onClick={() => switchMode('esqueci')}
                      className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      Esqueci a senha
                    </button>
                  )
                }
              >
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'criar' ? 'Pelo menos 6 caracteres' : undefined}
                    value={password}
                    onChange={(e) => (setPassword(e.target.value), clearField('password'))}
                    aria-invalid={!!fieldErrors.password}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                    className="h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </Field>
            )}

            {mode === 'criar' && (
              <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <Users className="mt-0.5 size-4 shrink-0" />
                <p>
                  Seu <b>nome</b>, sua <b>foto</b> e seus <b>números de progresso</b> aparecem no ranking para os outros
                  jogadores. O que você marcou item por item continua só seu. Vamos mandar um link para{' '}
                  <b>confirmar seu email</b>: sem confirmar, você usa o app, mas não entra no ranking.
                </p>
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={disabled}>
              {busy === 'email' && <Loader2 className="size-4 animate-spin" />}
              {busy === 'email'
                ? mode === 'criar'
                  ? 'Criando conta…'
                  : mode === 'esqueci'
                    ? 'Enviando…'
                    : 'Entrando…'
                : mode === 'criar'
                  ? 'Criar conta'
                  : mode === 'esqueci'
                    ? 'Enviar link'
                    : 'Entrar com email'}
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

          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-center text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-center text-sm text-emerald-600 dark:text-emerald-400">
              {notice}
            </p>
          )}
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" /> Cada conta tem o próprio progresso.
          </p>
        </div>
      </main>
    </div>
  )
}

function Field({
  id,
  label,
  error,
  action,
  children,
}: {
  id: string
  label: string
  error?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function RankingTeaser({ summary }: { summary: RankingSummary }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4">
      <Crown className="size-8 shrink-0 text-amber-400" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="font-semibold">
          {summary.players} {summary.players === 1 ? 'jogador' : 'jogadores'} no ranking
        </p>
        <p className="text-sm text-white/70">
          Líder com <b className="text-white">{summary.leaderPct}%</b> da platina · média de {summary.avgPct}%
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-amber-400" style={{ width: `${summary.leaderPct}%` }} />
        </div>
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
