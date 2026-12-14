import { onBeforeUnmount, onMounted } from 'vue'

/**
 * Efeitos de cartão para o app inteiro, com um único ouvinte delegado:
 * - todo `.card` ganha um brilho suave que segue o mouse (--gx/--gy);
 * - quem tem `data-tilt` também inclina em 3D na direção do cursor.
 * Só com mouse; em toque e com movimento reduzido, nada acontece.
 * `disabled` desliga os efeitos na hora (visual Business).
 */
const MAX_TILT = 7 // graus, num cartão de ~320 px; cartões maiores inclinam menos

export function useCardFx(disabled: () => boolean = () => false) {
  let current: HTMLElement | null = null
  let raf = 0
  let pending: PointerEvent | null = null
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

  function release(el: HTMLElement) {
    el.classList.remove('fx-on')
    el.style.removeProperty('--tilt-axis'); el.style.removeProperty('--tilt-a')
  }

  function apply() {
    raf = 0
    const e = pending
    if (!e) return
    if (disabled()) { if (current) { release(current); current = null } return }
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tilt], .card') ?? null
    if (el !== current) { if (current) release(current); current = el }
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`)
    el.classList.add('fx-on')
    if (el.hasAttribute('data-tilt') && !reduce) {
      const max = Math.min(MAX_TILT, MAX_TILT * 320 / Math.max(r.width, r.height))
      // Inclinação em X e Y vira um eixo + ângulo (a propriedade `rotate` não
      // briga com as animações de entrada, que usam `transform`)
      const rx = (0.5 - y) * max * 2, ry = (x - 0.5) * max * 2, a = Math.hypot(rx, ry)
      if (a > 0.01) {
        el.style.setProperty('--tilt-axis', `${(rx / a).toFixed(3)} ${(ry / a).toFixed(3)} 0`)
        el.style.setProperty('--tilt-a', `${a.toFixed(2)}deg`)
      }
    }
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    pending = e
    if (!raf) raf = requestAnimationFrame(apply)
  }
  function onOut(e: PointerEvent) {
    // Saiu da janela: solta o cartão
    if (!e.relatedTarget && current) { release(current); current = null }
  }

  onMounted(() => {
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerout', onOut, { passive: true })
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(raf)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerout', onOut)
    if (current) release(current)
  })
}
