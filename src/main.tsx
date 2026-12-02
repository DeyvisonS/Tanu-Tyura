import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { prepareServiceWorker } from './lib/serviceWorkerBootstrap'

const startApplication = () => {
  if ("serviceWorker" in navigator) {
    void prepareServiceWorker({
      baseUrl: import.meta.env.BASE_URL,
      isDevelopment: import.meta.env.DEV,
    })
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

void startApplication()
