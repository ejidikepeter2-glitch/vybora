import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './responsive.css'
import './responsive'

function showStartupError(reason: unknown) {
  const root = document.getElementById('root')
  if (!root) return
  const detail = reason instanceof Error ? reason.message : String(reason)
  root.innerHTML = ''
  const panel = document.createElement('main')
  panel.style.cssText = 'min-height:100vh;display:grid;align-content:center;gap:12px;padding:24px;font-family:Arial,sans-serif;color:#292344;background:#f4f5fb'
  const title = document.createElement('h1')
  title.textContent = 'VYBORA could not start'
  title.style.color = '#6654d9'
  const message = document.createElement('p')
  message.textContent = 'A browser startup error stopped the page from opening. Please take a screenshot of this message.'
  const diagnostic = document.createElement('pre')
  diagnostic.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#fff;border:1px solid #ddd;border-radius:8px;font-size:12px'
  diagnostic.textContent = detail
  panel.append(title, message, diagnostic)
  root.appendChild(panel)
}

window.addEventListener('error', event => showStartupError(event.error ?? event.message))
window.addEventListener('unhandledrejection', event => showStartupError(event.reason))

const root = document.getElementById('root')
if (!root) throw new Error('VYBORA root element is missing.')

try {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
} catch (error) {
  showStartupError(error)
}