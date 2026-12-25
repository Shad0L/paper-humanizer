import { createRoot } from 'react-dom/client'
import { App } from './components/App'
import { init } from './store'
import './index.css'
createRoot(document.getElementById('root')!).render(<App />)
void init()
