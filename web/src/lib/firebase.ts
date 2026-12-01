import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

/**
 * Projeto Firebase próprio do app (separado do Fin). Os valores vêm do .env.local
 * (veja .env.example). Sem configuração, roda contra os emuladores locais.
 */
const env = import.meta.env
const useEmulator = env.VITE_USE_EMULATOR === 'true' || !env.VITE_FIREBASE_API_KEY

export const firebaseApp = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-gta6.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-gta6',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
})

export const auth = getAuth(firebaseApp)

// Cache local: o app abre e marca coisas sem internet; sincroniza quando voltar.
export const db = initializeFirestore(firebaseApp, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
