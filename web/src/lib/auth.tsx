import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import { useQueryClient } from '@tanstack/react-query'
import { auth } from '@/lib/firebase'

interface AuthContextValue {
  user: User | null
  /** true enquanto o Firebase restaura a sessão. */
  loading: boolean
  loginWithGoogle: () => Promise<void>
  loginWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  /** Muda o nome mostrado no ranking. */
  updateName: (name: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// eslint-disable-next-line react/only-export-components
export function loginErrorMessage(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return ''
      case 'auth/user-disabled':
        return 'Esta conta está desativada.'
      case 'auth/network-request-failed':
        return 'Sem conexão. Verifique sua internet.'
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email ou senha incorretos.'
      case 'auth/invalid-email':
        return 'Esse email não parece válido.'
      case 'auth/missing-password':
        return 'Digite a senha.'
      case 'auth/weak-password':
      case 'auth/password-does-not-meet-requirements':
        return 'A senha precisa ter pelo menos 6 caracteres.'
      case 'auth/email-already-in-use':
        return 'Já existe uma conta com esse email. Use "Entrar" ou "Esqueci a senha".'
      case 'auth/too-many-requests':
        return 'Muitas tentativas. Espere um pouco e tente de novo.'
      case 'auth/unauthorized-domain':
        return 'Este endereço não está autorizado no Firebase (Authentication → Settings → Authorized domains).'
    }
  }
  return 'Não foi possível entrar. Tente de novo.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  // Muda quando o perfil (nome) é atualizado: o objeto User é o mesmo, então força a tela a redesenhar.
  const [, setProfileVersion] = useState(0)
  const queryClient = useQueryClient()

  useEffect(() => {
    // Conclui um login por redirecionamento (usado quando o popup é bloqueado).
    getRedirectResult(auth).catch(() => {})
    return onAuthStateChanged(auth, (u) => {
      // Ao trocar de conta ou sair, descarta o progresso da conta anterior.
      queryClient.removeQueries({ queryKey: ['gta6', 'progress'] })
      setUser(u)
      setLoading(false)
    })
  }, [queryClient])

  async function loginWithGoogle() {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    // App instalado no iPhone não abre popup: vai direto pelo redirecionamento.
    const standalone = window.matchMedia('(display-mode: standalone)').matches
    if (standalone) return signInWithRedirect(auth, provider)
    try {
      await signInWithPopup(auth, provider)
    } catch (err) {
      if (err instanceof FirebaseError && err.code === 'auth/popup-blocked') return signInWithRedirect(auth, provider)
      throw err
    }
  }

  async function loginWithEmail(email: string, password: string) {
    await signInWithEmailAndPassword(auth, email.trim(), password)
  }

  async function signUpWithEmail(name: string, email: string, password: string) {
    const { user: created } = await createUserWithEmailAndPassword(auth, email.trim(), password)
    const displayName = name.trim()
    if (displayName) {
      await updateProfile(created, { displayName })
      setProfileVersion((v) => v + 1)
    }
  }

  async function updateName(name: string) {
    if (!auth.currentUser) return
    await updateProfile(auth.currentUser, { displayName: name.trim().slice(0, 40) })
    setProfileVersion((v) => v + 1)
  }

  async function resetPassword(email: string) {
    auth.languageCode = 'pt-BR'
    await sendPasswordResetEmail(auth, email.trim())
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, loginWithGoogle, loginWithEmail, signUpWithEmail, resetPassword, updateName, logout: () => signOut(auth) }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
