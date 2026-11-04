import { readonly, ref } from 'vue'

/**
 * Celular (e tablet em pé): abaixo de 1024px o app usa o layout de celular
 * (barra de baixo, telas Hoje/Avisos/Você, projeto em abas). Reage ao girar
 * a tela ou redimensionar.
 */
const QUERY = '(max-width: 1023px)'
const mobile = ref(typeof window !== 'undefined' && window.matchMedia(QUERY).matches)

if (typeof window !== 'undefined') {
  window.matchMedia(QUERY).addEventListener('change', e => { mobile.value = e.matches })
}

export function useIsMobile() {
  return readonly(mobile)
}
