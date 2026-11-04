import type { RouteLocationNormalized } from 'vue-router'

/**
 * Estatísticas de uso anônimas com GoatCounter (sem cookies, sem dados pessoais).
 *
 * Só liga quando o servidor publica a URL de contagem (GOATCOUNTER_URL → meta
 * "goatcounter" no app.blade.php); sem ela, nada é carregado nem enviado.
 * O caminho enviado é o PADRÃO da rota (/projects/:id/kanban), nunca o endereço
 * real: IDs de projeto, tokens de convite e query strings não saem do navegador
 * (da query, só parâmetros de campanha como utm_source).
 */

type GoatCounterVars = { path: string; title?: string; referrer?: string; event?: boolean }
type GoatCounterData = Record<string, unknown> & { q?: string }

declare global {
  interface Window {
    goatcounter?: {
      count?: (vars: GoatCounterVars) => void
      get_data?: (vars: GoatCounterVars) => GoatCounterData
    }
  }
}

// O count.js envia location.search inteiro; só parâmetros de campanha podem sair
// (tokens de redefinição de senha, "redirect" e afins ficam no navegador).
const CAMPAIGN_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref']
function campaignQuery(): string {
  const all = new URLSearchParams(location.search)
  const kept = new URLSearchParams()
  CAMPAIGN_PARAMS.forEach((k) => { const v = all.get(k); if (v) kept.set(k, v) })
  const s = kept.toString()
  return s ? `?${s}` : ''
}

const endpoint = document.querySelector<HTMLMetaElement>('meta[name="goatcounter"]')?.content
const queue: GoatCounterVars[] = []
let ready = false
let firstView = true

if (endpoint) {
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://gc.zgo.at/count.js'
  script.dataset.goatcounter = endpoint
  // A contagem automática usaria o endereço real; contamos manualmente pelo router.
  script.dataset.goatcounterSettings = JSON.stringify({ no_onload: true })
  script.addEventListener('load', () => {
    const gc = window.goatcounter
    const original = gc?.get_data
    if (gc && original) {
      gc.get_data = (vars) => ({ ...original(vars), q: campaignQuery() })
    }
    ready = true
    queue.splice(0).forEach(send)
  })
  document.head.appendChild(script)
}

function send(vars: GoatCounterVars) {
  try {
    window.goatcounter?.count?.(vars)
  } catch {
    // Bloqueadores de anúncio podem quebrar o script; estatística nunca deve derrubar o app.
  }
}

/* ── De onde veio (cartazes com QR) ──────────────────────────────
 * O link do cartaz traz utm_source=cartaz&utm_content=<lugar>. Guardamos o
 * lugar no navegador (só esse texto, nada pessoal) para, se a pessoa criar a
 * conta depois, contar "cadastro-<lugar>" e saber qual cartaz funciona. */
const ORIGIN_KEY = 'af-origem'
try {
  const q = new URLSearchParams(location.search)
  const src = q.get('utm_source'), place = q.get('utm_content')
  if (src && !localStorage.getItem(ORIGIN_KEY)) {
    localStorage.setItem(ORIGIN_KEY, `${src}${place ? `-${place}` : ''}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40))
  }
} catch { /* navegador sem localStorage: só não rastreia */ }

export function trackEvent(name: string) {
  if (!endpoint) return
  const vars: GoatCounterVars = { path: name, title: name, event: true }
  ready ? send(vars) : queue.push(vars)
}

/** Conta nova criada: registra o evento com a origem (se veio de um cartaz). */
export function trackSignup() {
  let origin = ''
  try { origin = localStorage.getItem(ORIGIN_KEY) ?? '' } catch { /* sem origem */ }
  trackEvent(origin ? `cadastro-${origin}` : 'cadastro')
}

// Conta nova pelo Google volta com ?bemvindo=1 (ver GoogleAuthController)
try {
  const q = new URLSearchParams(location.search)
  if (q.get('bemvindo') === '1') {
    trackSignup()
    q.delete('bemvindo')
    const rest = q.toString()
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash)
  }
} catch { /* ignora */ }

export function trackPageview(to: RouteLocationNormalized) {
  if (!endpoint) return
  const record = to.matched[to.matched.length - 1]
  const vars: GoatCounterVars = {
    path: record?.path || '/',
    title: String(to.name ?? record?.path ?? ''),
  }
  // A origem (Google, WhatsApp…) só vale para a primeira página da visita.
  if (!firstView) vars.referrer = ''
  firstView = false
  ready ? send(vars) : queue.push(vars)
}
