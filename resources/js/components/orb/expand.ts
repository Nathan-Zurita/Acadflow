/**
 * O cartão vira a página: um painel nasce em cima do cartão clicado, cresce até
 * ocupar a área do conteúdo enquanto a rota troca por baixo, e depois encaixa
 * no topo do projeto aberto (`.proj-hero`) e se dissolve. Com movimento
 * reduzido (ou sem Web Animations), só navega.
 */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

function box(r: { left: number; top: number; width: number; height: number }) {
  return { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }
}

function waitFor(selector: string, timeout: number): Promise<HTMLElement | null> {
  return new Promise(resolve => {
    const t0 = performance.now()
    const look = () => {
      const el = document.querySelector<HTMLElement>(selector)
      if (el) return resolve(el)
      if (performance.now() - t0 > timeout) return resolve(null)
      requestAnimationFrame(look)
    }
    look()
  })
}

export async function expandInto(card: HTMLElement, navigate: () => Promise<unknown>, title = ''): Promise<void> {
  const main = document.querySelector('main')
  if (!main || !card.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { await navigate(); return }

  const from = card.getBoundingClientRect()
  const m = main.getBoundingClientRect()
  const pad = innerWidth < 640 ? 16 : 24
  const to = { left: m.left + pad, top: m.top + pad, width: m.width - pad * 2, height: Math.min(m.height - pad * 2, 420) }

  const panel = document.createElement('div')
  panel.className = 'xp-panel'
  panel.setAttribute('aria-hidden', 'true')
  panel.innerHTML = '<span class="xp-blob"></span><span class="xp-shine"></span><span class="xp-title"></span>'
  panel.querySelector('.xp-title')!.textContent = title
  Object.assign(panel.style, box(from))
  document.body.appendChild(panel)

  const grow = panel.animate(
    [{ ...box(from), borderRadius: '12px' }, { ...box(to), borderRadius: '24px' }],
    { duration: 560, easing: EASE, fill: 'forwards' },
  )
  try {
    // A rota troca enquanto o painel cresce: a página antiga some por baixo dele
    await Promise.all([grow.finished, navigate()])
    const hero = await waitFor('.proj-hero', 1200)
    const end = hero?.getBoundingClientRect()
    await panel.animate(
      [
        { ...box(to), borderRadius: '24px', opacity: 1 },
        end
          ? { ...box(end), borderRadius: '24px', opacity: 0 }
          : { ...box(to), borderRadius: '24px', opacity: 0, scale: '1.03' },
      ],
      { duration: 520, easing: EASE, fill: 'forwards' },
    ).finished
  } finally {
    panel.remove()
  }
}
