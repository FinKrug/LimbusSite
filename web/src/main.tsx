// Must be first: on a "Load this snapshot" tab (?snapshot=…) it swaps in an in-memory
// localStorage before any other module touches storage (lib/sandboxstart.ts).
import { sandboxId } from './lib/sandboxstart'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installDragScroll } from './lib/dragscroll'
import { installTapGuard } from './lib/tapguard'
import { SandboxBanner, SandboxMessage } from './components/Sandbox'

// Click and drag to scroll anything that scrolls on its own (lib/dragscroll.ts).
installDragScroll()
// A double click on "Got it" and similar buttons counts once (lib/tapguard.ts).
installTapGuard()

const root = createRoot(document.getElementById('root')!)

if (!sandboxId) {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
} else {
  // A player's feedback snapshot (t16): load it into this tab's own storage, then show the site.
  root.render(<SandboxMessage text="Loading the player's snapshot…" />)
  void import('./lib/sandbox').then(({ loadSandbox }) => loadSandbox(sandboxId!)).then((info) => {
    if ('error' in info) {
      root.render(<SandboxMessage text={info.error} error />)
      return
    }
    document.title = `Snapshot · ${document.title}`
    root.render(
      <StrictMode>
        <SandboxBanner info={info} />
        <App />
      </StrictMode>,
    )
  })
}
