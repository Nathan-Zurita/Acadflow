import { ref, type Ref } from 'vue'

/**
 * Painel que sobe de baixo (celular): arrastar para baixo fecha, de qualquer
 * ponto dele, desde que o conteúdo esteja no topo. Um toque normal continua
 * sendo toque; depois de arrastar, o clique é engolido para não abrir nada.
 */
export function useSheetDrag(sheet: Ref<HTMLElement | null>, close: () => void, threshold = 90) {
  const dragY = ref(0)
  let dragged = false

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const y0 = e.clientY
    const x0 = e.clientX
    let active = false
    dragged = false

    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - y0
      if (!active) {
        // Só vira arraste se for para baixo, mais vertical que horizontal, e com o painel no topo
        if (dy < 8 || Math.abs(ev.clientX - x0) > dy || (sheet.value?.scrollTop ?? 0) > 0) return
        active = true
        dragged = true
      }
      dragY.value = Math.max(0, dy)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (dragY.value > threshold) { navigator.vibrate?.(8); close() }
      dragY.value = 0
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // Depois de arrastar, o dedo solto em cima de um link não abre a tela
  function onClickCapture(e: MouseEvent) {
    if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false }
  }

  const sheetStyle = () => (dragY.value ? { transform: `translateY(${dragY.value}px)`, transition: 'none' } : undefined)

  return { dragY, onPointerDown, onClickCapture, sheetStyle }
}
