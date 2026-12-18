import { useEffect } from 'react'

const WORKSPACE_CARD_SELECTOR = [
  '.rounded-2xl.bg-white',
  '.rounded-2xl.dark\\:bg-\\[\\#1a1a1a\\]',
  '.rounded-2xl.dark\\:bg-zinc-900\\/50',
  '.rounded-2xl.dark\\:bg-zinc-950',
  '.rounded-2xl.dark\\:bg-\\[\\#0e0b18\\]\\/80',
  '.rounded-2xl.dark\\:bg-\\[\\#0e0b18\\]\\/65',
  '.rounded-2xl.dark\\:bg-\\[\\#0e0b18\\]\\/40',
].join(', ')

export function useWorkspaceGlow(trigger) {
  useEffect(() => {
    const initCards = () => {
      const workspace = document.querySelector('.journal-workspace')
      if (!workspace) return
      workspace.querySelectorAll(WORKSPACE_CARD_SELECTOR).forEach((card) => {
        if (!card.hasAttribute('data-glow')) {
          card.setAttribute('data-glow', 'true')
          card.classList.add('glow-card', 'glow-card--full')
          card.style.setProperty('--hue-base', '320')
          card.style.setProperty('--spread', '30')
          card.style.setProperty('--saturation', '70')
          card.style.setProperty('--lightness', '65')
          card.style.setProperty('--radius', '16')
          card.style.setProperty('--border', '1.5')
          card.style.setProperty('--border-size', '1.5px')
          card.style.setProperty('--spotlight-size', '150px')
          card.style.setProperty('--border-spot-opacity', '0.9')
          card.style.setProperty('--hue', 'calc(var(--hue-base) + (var(--xp, 0.5) * var(--spread, 0)))')
        }
      })
    }

    initCards()

    const workspaceEl = document.querySelector('.journal-workspace')
    const observer = workspaceEl
      ? new MutationObserver(() => initCards())
      : null
    if (observer && workspaceEl) {
      observer.observe(workspaceEl, { childList: true, subtree: true })
    }

    const syncPointer = (e) => {
      const workspace = document.querySelector('.journal-workspace')
      if (!workspace) return
      initCards()
      workspace.querySelectorAll(WORKSPACE_CARD_SELECTOR).forEach((card) => {
        const rect = card.getBoundingClientRect()
        const x = e.clientX - rect.left
        const y = e.clientY - rect.top
        const xp = rect.width > 0 ? Math.min(Math.max(x / rect.width, 0), 1) : 0.5
        const yp = rect.height > 0 ? Math.min(Math.max(y / rect.height, 0), 1) : 0.5
        card.style.setProperty('--x', `${x.toFixed(2)}px`)
        card.style.setProperty('--y', `${y.toFixed(2)}px`)
        card.style.setProperty('--xp', xp.toFixed(3))
        card.style.setProperty('--yp', yp.toFixed(3))
      })
    }

    document.addEventListener('pointermove', syncPointer, { passive: true })
    return () => {
      observer?.disconnect()
      document.removeEventListener('pointermove', syncPointer)
    }
  }, [trigger])
}
