import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './auth.jsx'
import AppRoutes from './routes.jsx'
import './styles.css'

try { document.documentElement.dataset.theme = window.localStorage.getItem('sitesync-theme') || 'light' } catch { /* private mode */ }

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><AppRoutes /></AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
