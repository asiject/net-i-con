import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './styles.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('App root was not found.')
}

const queryClient = new QueryClient()

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <main className="min-h-screen bg-stone-50 p-8 text-stone-900">
        <h1 className="text-2xl font-semibold">net-i-con</h1>
      </main>
    </QueryClientProvider>
  </StrictMode>,
)
