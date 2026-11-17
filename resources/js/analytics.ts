import type { RouteLocationNormalized } from 'vue-router'

/**
 * Camada única de Analytics do AcadFlow.
 *
 * - GoatCounter continua anônimo e sem cookies.
 * - GA4 só é carregado quando o servidor publica um Measurement ID e a pessoa
 *   já aceitou cookies analíticos.
 * - Rotas são enviadas pelo padrão (/projects/:id), nunca com IDs, tokens ou
 *   query strings privadas.
 */
type AnalyticsValue = string | number | boolean
export type AnalyticsParams = Record<string, AnalyticsValue | undefined>
type GoatCounterVars = { path: string; title?: string; referrer?: string; event?: boolean }
type GoatCounterData = Record<string, unknown> & { q?: string }
type ConsentChoice = 'all' | 'essential' | null
type Gtag = (command: string, target: string | Date, params?: Record<string, unknown>) => void

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
    goatcounter?: {
      count?: (vars: GoatCounterVars) => void
      get_data?: (vars: GoatCounterVars) => GoatCounterData
    }
  }
}

export const ANALYTICS_CONSENT_KEY = 'acadflow:cookie-consent'
export const ANALYTICS_CONSENT_EVENT = 'acadflow:analytics-consent'
const CAMPAIGN_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref']

function campaignQuery(): string {
  const all = new URLSearchParams(location.search)
  const kept = new URLSearchParams()
  CAMPAIGN_PARAMS.forEach((key) => {
    const value = all.get(key)
    if (value) kept.set(key, value.slice(0, 100))
  })
  const query = kept.toString()
  return query ? `?${query}` : ''
}

function consentChoice(): ConsentChoice {
  try {
    const stored = JSON.parse(localStorage.getItem(ANALYTICS_CONSENT_KEY) ?? 'null')
    return stored?.choice === 'all' || stored?.choice === 'essential' ? stored.choice : null
  } catch {
    return null
  }
}

/* ── GoatCounter (existente, sem cookies) ─────────────────────── */
const goatEndpoint = document.querySelector<HTMLMetaElement>('meta[name="goatcounter"]')?.content
const goatQueue: GoatCounterVars[] = []
let goatReady = false
let firstView = true

function sendGoat(vars: GoatCounterVars) {
  try { window.goatcounter?.count?.(vars) } catch { /* bloqueadores não afetam o app */ }
}

if (goatEndpoint) {
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://gc.zgo.at/count.js'
  script.dataset.goatcounter = goatEndpoint
  script.dataset.goatcounterSettings = JSON.stringify({ no_onload: true })
  script.addEventListener('load', () => {
    const gc = window.goatcounter
    const original = gc?.get_data
    if (gc && original) gc.get_data = (vars) => ({ ...original(vars), q: campaignQuery() })
    goatReady = true
    goatQueue.splice(0).forEach(sendGoat)
  })
  document.head.appendChild(script)
}

function trackGoatEvent(name: string) {
  if (!goatEndpoint) return
  const vars: GoatCounterVars = { path: name, title: name, event: true }
  goatReady ? sendGoat(vars) : goatQueue.push(vars)
}

/* ── GA4 (opt-in) ─────────────────────────────────────────────── */
const gaMeasurementId = document.querySelector<HTMLMetaElement>('meta[name="ga-measurement-id"]')?.content
let gaLoaded = false
let pageViewSequence = 0
let lastSentPageView = 0
let latestPageView: { sequence: number; params: Record<string, unknown> } | null = null

function ensureGtag(): Gtag {
  window.dataLayer = window.dataLayer ?? []
  // A tag oficial espera o objeto `arguments` (array-like), não um Array.
  // Empilhar `...args` impede o runtime do Google de processar consent/config/event.
  window.gtag = window.gtag ?? function () { window.dataLayer?.push(arguments) } as Gtag
  return window.gtag
}

function loadGa() {
  if (!gaMeasurementId || gaLoaded || consentChoice() !== 'all') return
  gaLoaded = true
  const gtag = ensureGtag()
  gtag('consent', 'update', {
    analytics_storage: 'granted', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied',
  })
  gtag('js', new Date())
  gtag('config', gaMeasurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`
  document.head.appendChild(script)
}

function sendLatestPageView() {
  if (!latestPageView || latestPageView.sequence === lastSentPageView || consentChoice() !== 'all') return
  loadGa()
  ensureGtag()('event', 'page_view', latestPageView.params)
  lastSentPageView = latestPageView.sequence
}

if (gaMeasurementId) {
  ensureGtag()('consent', 'default', {
    analytics_storage: 'denied', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied', wait_for_update: 500,
  })
  loadGa()
  window.addEventListener(ANALYTICS_CONSENT_EVENT, (event) => {
    const choice = (event as CustomEvent<{ choice?: ConsentChoice }>).detail?.choice
    if (choice === 'all') {
      loadGa()
      sendLatestPageView()
    }
    if (choice === 'essential' && gaLoaded) {
      ensureGtag()('consent', 'update', { analytics_storage: 'denied' })
    }
  })
}

/** Registra uma ação concluída. Parâmetros devem ser categóricos e não pessoais. */
export function trackEvent(name: string, params: AnalyticsParams = {}) {
  trackGoatEvent(name)
  if (!gaMeasurementId || consentChoice() !== 'all') return
  loadGa()
  const safeParams = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined))
  ensureGtag()('event', name, safeParams)
}

/* ── Origem de cadastro e OAuth ───────────────────────────────── */
const ORIGIN_KEY = 'af-origem'
try {
  const query = new URLSearchParams(location.search)
  const source = query.get('utm_source')
  const place = query.get('utm_content')
  if (source && !localStorage.getItem(ORIGIN_KEY)) {
    localStorage.setItem(ORIGIN_KEY, `${source}${place ? `-${place}` : ''}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40))
  }
} catch { /* sem localStorage */ }

export function trackSignup(method: 'password' | 'google' = 'password') {
  let origin = ''
  try { origin = localStorage.getItem(ORIGIN_KEY) ?? '' } catch { /* sem origem */ }
  trackGoatEvent(origin ? `cadastro-${origin}` : 'cadastro')
  if (!gaMeasurementId || consentChoice() !== 'all') return
  trackEvent('sign_up', { method, campaign_source: origin || undefined })
}

try {
  const query = new URLSearchParams(location.search)
  const authEvent = document.querySelector<HTMLMetaElement>('meta[name="analytics-auth-event"]')?.content
  if (authEvent === 'sign_up') trackSignup('google')
  if (authEvent === 'login') trackEvent('login', { method: 'google' })
  if (query.has('bemvindo')) {
    query.delete('bemvindo')
    const rest = query.toString()
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash)
  }
} catch { /* URL inválida: segue sem evento */ }

/** Conta a rota final após guards/redirects, uma única vez por navegação. */
export function trackPageview(to: RouteLocationNormalized) {
  const record = to.matched[to.matched.length - 1]
  const routePattern = record?.path || '/'
  const title = String(to.name ?? routePattern)
  if (goatEndpoint) {
    const vars: GoatCounterVars = { path: routePattern, title }
    if (!firstView) vars.referrer = ''
    firstView = false
    goatReady ? sendGoat(vars) : goatQueue.push(vars)
  }
  latestPageView = { sequence: ++pageViewSequence, params: {
    page_title: title,
    page_path: routePattern,
    page_location: `${location.origin}${routePattern}${campaignQuery()}`,
  } }
  if (!gaMeasurementId || consentChoice() !== 'all') return
  sendLatestPageView()
}
