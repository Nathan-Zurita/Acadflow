import { ref } from 'vue'

/**
 * Atalhos globais de teclado (frente #7) + estado dos overlays globais
 * (Busca Global, ajuda de atalhos, nova tarefa rápida e menu lateral).
 * Estado em nível de módulo = singleton compartilhado por todos os
 * componentes que importarem o composable.
 *
 *   Ctrl/⌘ + K  → abre/fecha a Busca Global
 *   /           → abre a Busca Global (fora de campos de texto)
 *   N           → computador: nova tarefa rápida · celular: abre a Busca Global
 *   [           → computador: recolhe/abre o menu lateral
 *   ?           → abre/fecha a ajuda de atalhos
 *   Esc         → fecha os overlays abertos
 */
const SIDEBAR_KEY = 'acadflow-sidebar-collapsed'

const paletteOpen = ref(false)
const helpOpen = ref(false)
const quickTaskOpen = ref(false)
/** Título já digitado ao abrir a nova tarefa (ex.: vindo da Busca Global). */
const quickTaskDraft = ref('')
const sidebarCollapsed = ref(readCollapsed())
let installed = false

function readCollapsed(): boolean {
  try { return localStorage.getItem(SIDEBAR_KEY) === '1' } catch { return false }
}

function setSidebarCollapsed(v: boolean) {
  sidebarCollapsed.value = v
  try { localStorage.setItem(SIDEBAR_KEY, v ? '1' : '0') } catch { /* navegação privada */ }
}
function toggleSidebar() { setSidebarCollapsed(!sidebarCollapsed.value) }

function openQuickTask(title = '') {
  paletteOpen.value = false
  helpOpen.value = false
  quickTaskDraft.value = typeof title === 'string' ? title : ''
  quickTaskOpen.value = true
}
function closeQuickTask() { quickTaskOpen.value = false }

/** Computador = tela de 1024px ou mais (o mesmo ponto do `lg:` do Tailwind). */
function isDesktop(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
}

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function onKeydown(e: KeyboardEvent) {
  // Fechar overlays com Esc (mesmo com foco no input da busca).
  if (e.key === 'Escape') {
    if (paletteOpen.value) { paletteOpen.value = false; e.preventDefault() }
    if (helpOpen.value) { helpOpen.value = false; e.preventDefault() }
    if (quickTaskOpen.value) { quickTaskOpen.value = false; e.preventDefault() }
    return
  }

  // Ctrl/⌘ + K funciona mesmo digitando.
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    helpOpen.value = false
    quickTaskOpen.value = false
    paletteOpen.value = !paletteOpen.value
    return
  }

  // Os atalhos de tecla única não disparam dentro de campos de texto.
  if (isTyping() || e.ctrlKey || e.metaKey || e.altKey) return

  if (e.key === '/') {
    e.preventDefault()
    paletteOpen.value = true
  } else if (e.key === '?') {
    e.preventDefault()
    helpOpen.value = !helpOpen.value
  } else if (e.key === 'n' || e.key === 'N') {
    e.preventDefault()
    if (isDesktop()) openQuickTask()
    else paletteOpen.value = true
  } else if (e.key === '[' && isDesktop()) {
    e.preventDefault()
    toggleSidebar()
  }
}

export function useShortcuts() {
  function install() {
    if (installed) return
    installed = true
    window.addEventListener('keydown', onKeydown)
  }
  function uninstall() {
    if (!installed) return
    installed = false
    window.removeEventListener('keydown', onKeydown)
  }

  return {
    paletteOpen,
    helpOpen,
    quickTaskOpen,
    quickTaskDraft,
    sidebarCollapsed,
    install,
    uninstall,
    openPalette: () => { paletteOpen.value = true },
    closePalette: () => { paletteOpen.value = false },
    openHelp: () => { helpOpen.value = true },
    closeHelp: () => { helpOpen.value = false },
    openQuickTask,
    closeQuickTask,
    toggleSidebar,
    setSidebarCollapsed,
  }
}
