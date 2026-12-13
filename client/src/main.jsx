import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import EmailConfirmation from './components/EmailConfirmation.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {window.location.pathname === '/confirm-email' ? <EmailConfirmation /> : <App />}
  </StrictMode>,
)
