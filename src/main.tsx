import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { watchCrashes } from './api/problems'
import CrashGuard from './ui/CrashGuard'
import { keepAppOffline } from './api/offlineApp'
import { watchInstall } from './api/installApp'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './index.css'

keepAppOffline()
watchInstall()
watchCrashes()
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrashGuard><App /></CrashGuard>
  </React.StrictMode>,
)
