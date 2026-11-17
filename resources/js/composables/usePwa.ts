import { computed, ref } from 'vue'
import { trackEvent } from '@/analytics'

/**
 * AcadFlow como app no celular: registra o service worker e guarda o convite
 * de instalação do navegador (Android/Chrome) para um botão "Instalar".
 * No iPhone não existe esse convite: mostramos o passo a passo.
 */
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const deferred = ref<InstallPrompt | null>(null)
const installed = ref(false)

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window as any).MSStream

export function setupPwa() {
  if (typeof window === 'undefined') return
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred.value = e as InstallPrompt
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    deferred.value = null
  })
}

export function usePwa() {
  const standalone = isStandalone()
  const canInstall = computed(() => !standalone && !installed.value && !!deferred.value)
  const showIosHelp = computed(() => !standalone && isIos())

  async function install() {
    const p = deferred.value
    if (!p) return false
    await p.prompt()
    const { outcome } = await p.userChoice
    deferred.value = null
    if (outcome === 'accepted') trackEvent('feature_used', { feature_name: 'pwa_install', action: 'install' })
    return outcome === 'accepted'
  }

  return { canInstall, showIosHelp, standalone, install }
}
