import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VaultApp } from './views/vault-app'
import './styles.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('App root was not found.')
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <VaultApp />
    </QueryClientProvider>
  </StrictMode>,
)
