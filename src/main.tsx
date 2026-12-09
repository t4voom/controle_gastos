import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { watchAuth } from '@/sync/auth'
import { App } from './App'
import './index.css'

// Service worker: deixa o app funcionando offline e se atualiza sozinho.
if ('serviceWorker' in navigator) {
  registerSW({ immediate: true })
}

// O Supabase precisa ler o link do e-mail (?code=…) antes das telas.
watchAuth()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
