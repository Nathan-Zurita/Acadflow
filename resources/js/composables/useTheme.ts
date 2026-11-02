import { computed, ref } from 'vue'

/**
 * Tema claro (Aurora) ou noturno. A escolha fica salva no navegador e é
 * aplicada em <html data-theme> antes do Vue montar (script em app.blade.php),
 * para a página não piscar no tema errado.
 */
export type Theme = 'light' | 'dark'
const KEY = 'acadflow-theme'

function initial(): Theme {
  const current = document.documentElement.dataset.theme
  if (current === 'light' || current === 'dark') return current
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const theme = ref<Theme>(initial())

function apply(next: Theme) {
  theme.value = next
  document.documentElement.dataset.theme = next
  try { localStorage.setItem(KEY, next) } catch { /* navegação privada */ }
}

export function useTheme() {
  const isDark = computed(() => theme.value === 'dark')

  /** Troca o tema; com suporte do navegador, abre num círculo a partir de `from`. */
  function toggle(from?: HTMLElement | null) {
    const next: Theme = isDark.value ? 'light' : 'dark'
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
    if (!doc.startViewTransition || reduce || !from) { apply(next); return }
    const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    doc.startViewTransition(() => apply(next)).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
      )
    }).catch(() => { /* transição interrompida: o tema já foi aplicado */ })
  }

  return { theme, isDark, toggle, setTheme: apply }
}
