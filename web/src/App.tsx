import { Fragment, lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from '@/components/ui/sonner'
import { Skeleton } from '@/components/ui/skeleton'
import PwaReloadPrompt from '@/components/PwaReloadPrompt'
import { AuthProvider, useAuth } from '@/lib/auth'
import Login from '@/pages/Login'

const Gta6 = lazy(() => import('@/pages/gta6/Gta6'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function Private({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace />
  // Trocar de conta remonta a tela: nada do progresso da conta anterior fica na memória.
  return <Fragment key={user.uid}>{children}</Fragment>
}

function Loading() {
  return (
    <div className="mx-auto max-w-lg space-y-3 p-4">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/"
              element={
                <Private>
                  {/* Celular: coluna estreita. PC (lg+): tela inteira, o Gta6 monta o menu lateral. */}
                  <main className="mx-auto max-w-lg px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] md:max-w-3xl lg:max-w-none lg:p-0">
                    <Suspense fallback={<Loading />}>
                      <Gta6 />
                    </Suspense>
                  </main>
                </Private>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="top-center" />
        <PwaReloadPrompt />
      </AuthProvider>
    </QueryClientProvider>
  )
}
