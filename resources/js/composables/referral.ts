/**
 * Código de "Indique e ganhe" que chegou no link (?ref=...). Fica guardado
 * por 30 dias, para valer mesmo se a pessoa navegar antes de criar a conta.
 */
const KEY = 'acadflow.ref'
const DAYS = 30

export function rememberReferral(code: unknown) {
  if (typeof code !== 'string' || !/^[A-Za-z0-9]{4,16}$/.test(code)) return
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })) } catch { /* sem armazenamento: vale só nesta tela */ }
}

export function currentReferral(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved?.code && Date.now() - saved.at < DAYS * 86_400_000) return saved.code
  } catch { /* ignora */ }
  return null
}

/** Link do "Entrar com Google" levando o destino e o código de convite. */
export function googleAuthHref(redirect?: unknown): string {
  const q = new URLSearchParams()
  if (typeof redirect === 'string' && redirect) q.set('redirect', redirect)
  const ref = currentReferral()
  if (ref) q.set('ref', ref)
  const s = q.toString()
  return '/api/auth/google/redirect' + (s ? `?${s}` : '')
}
