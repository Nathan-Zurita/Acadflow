import type { RouteLocationNormalized } from 'vue-router'

/**
 * Estatísticas de uso anônimas com GoatCounter (sem cookies, sem dados pessoais).
 *
 * Só liga quando o servidor publica a URL de contagem (GOATCOUNTER_URL → meta
 * "goatcounter" no app.blade.php); sem ela, nada é carregado nem enviado.
 * O caminho enviado é o PADRÃO da rota (/projects/:id/kanban), nunca o endereço
 * real: IDs de projeto, tokens de convite e query strings não saem do navegador.
 */

type GoatCounterVars = { path: string; title?: string; referrer?: string; event?: boolean }

declare global {
  interface Window {
    goatcounter?: { count?: (vars: GoatCounterVars) => void }
  }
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
