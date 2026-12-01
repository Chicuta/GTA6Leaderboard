import { useEffect } from 'react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'

// PWA instalado fica aberto por dias e raramente faz um reload "duro", então o
// navegador sozinho quase nunca re-verifica o service worker. Aqui forçamos a
// checagem periodicamente e sempre que o app volta ao primeiro plano.
const UPDATE_CHECK_INTERVAL = 60_000

/**
 * Cuida do ciclo de atualização do PWA: registra o SW, procura versões novas de
 * tempos em tempos e, quando há uma, mostra um aviso para o usuário atualizar.
 * Não renderiza nada visível por conta própria.
 */
export default function PwaReloadPrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return

      const check = () => {
        if (navigator.onLine) void registration.update()
      }

      check()
      window.setInterval(check, UPDATE_CHECK_INTERVAL)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })

  useEffect(() => {
    if (!needRefresh) return

    const id = toast('Nova versão disponível', {
      description: 'Toque para atualizar o Leonida.',
      duration: Infinity,
      action: {
        label: 'Atualizar',
        // updateServiceWorker(true) manda SKIP_WAITING ao SW em espera e
        // recarrega a página quando ele assume o controle.
        onClick: () => void updateServiceWorker(true),
      },
    })

    return () => {
      toast.dismiss(id)
    }
  }, [needRefresh, updateServiceWorker])

  return null
}
