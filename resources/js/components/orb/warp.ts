/**
 * Transição imersiva em tela cheia: partículas explodem a partir de um ponto
 * (o planeta clicado) e atravessam a tela inteira como um salto no espaço,
 * enquanto um círculo escuro cresce até cobrir tudo. Coberta a tela, roda
 * `navigate` (ex.: abrir o projeto); quando a página nova está pronta, o
 * escuro se desfaz devagar e revela o conteúdo. O canvas fica no <body>, então
 * sobrevive à troca de rota.
 */
interface WarpOptions {
  x: number
  y: number
  colors?: string[]
  navigate: () => Promise<unknown> | unknown
}

interface Streak { a: number; d: number; v: number; w: number; c: string; life: number }

const easeIn = (t: number) => t * t * t
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

export async function warpTransition({ x, y, colors = ['#7b4dff', '#ff5fa2'], navigate }: WarpOptions): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { await navigate(); return }

  const dpr = Math.min(devicePixelRatio, 2)
  const cv = document.createElement('canvas')
  cv.setAttribute('aria-hidden', 'true')
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9999;pointer-events:none'
  document.body.appendChild(cv)
  const ctx = cv.getContext('2d')!
  const W = innerWidth, H = innerHeight
  cv.width = W * dpr; cv.height = H * dpr; ctx.scale(dpr, dpr)

  // Escuro do fim: noite arroxeada (no tema claro, um pouco mais suave)
  const dark = document.documentElement.dataset.theme === 'light' ? '27, 21, 48' : '11, 10, 20'
  const palette = [...colors, '#ffffff', '#c4b5ff', '#ff9ec9', '#9ee7ff']
  const maxR = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) * 1.05
  const N = W < 700 ? 380 : 820
  const streaks: Streak[] = Array.from({ length: N }, (_, i) => ({
    a: Math.random() * Math.PI * 2,
    d: Math.random() * 30,
    v: 0.6 + Math.random() * 2.4,
    w: 0.6 + Math.random() * 1.8,
    c: palette[i % palette.length],
    life: 1,
  }))

  const COVER = 1050 // ms até a tela ficar toda escura
  const t0 = performance.now()
  let phase: 'in' | 'hold' | 'out' = 'in'
  let outStart = 0
  let raf = 0

  const draw = (now: number) => {
    const t = now - t0
    ctx.clearRect(0, 0, W, H)

    // Véu escuro: um círculo que cresce do planeta até cobrir a tela
    let veil = 1
    if (phase === 'in') {
      const k = Math.min(1, t / COVER)
      const r = maxR * easeIn(k)
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r))
      g.addColorStop(0, `rgba(${dark}, ${0.25 + 0.75 * k})`)
      g.addColorStop(Math.max(0.01, 1 - 0.35 * (1 - k)), `rgba(${dark}, ${0.92 * k})`)
      g.addColorStop(1, `rgba(${dark}, 0)`)
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
      if (k >= 1) phase = 'hold'
    }
    if (phase !== 'in') {
      veil = phase === 'out' ? 1 - easeOut(Math.min(1, (now - outStart) / 750)) : 1
      ctx.fillStyle = `rgba(${dark}, ${veil})`; ctx.fillRect(0, 0, W, H)
    }

    // Brilho no ponto de partida (o "flash" do salto)
    const flash = Math.max(0, 1 - t / 500)
    if (flash > 0) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, 180)
      g.addColorStop(0, `rgba(255,255,255,${0.75 * flash})`); g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g; ctx.fillRect(x - 180, y - 180, 360, 360)
    }

    // Rastros: aceleram para fora e passam das bordas da tela
    ctx.lineCap = 'round'
    const accel = 1 + t / 160
    for (const s of streaks) {
      const prev = s.d
      s.d += s.v * accel * 2.2
      if (phase === 'out') s.life = Math.max(0, s.life - 0.03)
      const ca = Math.cos(s.a), sa = Math.sin(s.a)
      const tail = Math.max(prev - 24 * accel * 0.3, 0)
      ctx.strokeStyle = s.c
      ctx.globalAlpha = Math.min(1, s.d / 80) * s.life * (phase === 'out' ? veil : 1)
      ctx.lineWidth = s.w * (1 + s.d / 500)
      ctx.beginPath()
      ctx.moveTo(x + ca * tail, y + sa * tail)
      ctx.lineTo(x + ca * s.d, y + sa * s.d)
      ctx.stroke()
      // Quem sai da tela renasce no centro enquanto a tela está escura
      if (s.d > maxR && phase !== 'out') { s.d = Math.random() * 20; s.v = 0.6 + Math.random() * 2.4 }
    }
    ctx.globalAlpha = 1

    if (phase === 'out' && veil <= 0.001) { cv.remove(); return }
    raf = requestAnimationFrame(draw)
  }
  raf = requestAnimationFrame(draw)

  // Espera cobrir a tela, troca a página por trás e então revela
  await new Promise(r => setTimeout(r, COVER))
  try { await navigate() } catch { /* mesmo se a navegação falhar, o véu some */ }
  await new Promise(r => setTimeout(r, 280)) // dá tempo da página nova pintar
  phase = 'out'; outStart = performance.now()
  // Garantia: nunca deixar o canvas preso na tela
  setTimeout(() => { cancelAnimationFrame(raf); cv.remove() }, 2500)
}
