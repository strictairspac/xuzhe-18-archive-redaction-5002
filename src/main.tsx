import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { LibraryRoot } from './library'
import Shell from './Shell'
import { applyTheme } from './core/theme'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/600.css'
import '@fontsource/ibm-plex-mono/600.css'
import './styles/base.css'
import './styles/layout.css'
import './styles/results.css'
import './styles/print.css'

applyTheme()
createRoot(document.getElementById('app')!).render(
  <LibraryRoot><BrowserRouter><Shell /></BrowserRouter></LibraryRoot>
)
