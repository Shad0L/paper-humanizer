import { createRoot } from 'react-dom/client'
import { App } from './components/App'
import { initTheme } from './core/theme'
import { init } from './store'
import './index.css'
initTheme()
createRoot(document.getElementById('root')!).render(<App />)
void init()
