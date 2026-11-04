import { onBeforeUnmount, ref } from 'vue'

/** Mesmo corte do `lg` do Tailwind: abaixo de 1024px é "celular" (ou tablet em pé). */
export const MOBILE_QUERY = '(max-width: 1023.98px)'

/** true enquanto a tela estiver abaixo de 1024px; acompanha quando a janela muda de tamanho. */
export function useIsMobile() {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(MOBILE_QUERY) : null
  const isMobile = ref(!!mq?.matches)
  const onChange = (e: MediaQueryListEvent) => { isMobile.value = e.matches }
  mq?.addEventListener?.('change', onChange)
  onBeforeUnmount(() => mq?.removeEventListener?.('change', onChange))
  return isMobile
}
