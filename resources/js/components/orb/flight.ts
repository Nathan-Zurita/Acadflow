/**
 * Partículas que saem de uma área da tela (o cartão concluído) e voam em
 * curva até um ponto (a esfera do projeto). `onArrive` roda quando a maior
 * parte já chegou, para a esfera reagir no momento certo.
 */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

interface Mote { sx: number; sy: number; cx: number; cy: number; delay: number; dur: number; r: number; c: string; px: number; py: number; done: boolean }

export function flyParticles(from: DOMRect, to: { x: number; y: number }, colors: string[], onArrive?: () => void) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onArrive?.(); return }

  const dpr = Math.min(devicePixelRatio, 2), W = innerWidth, H = innerHeight
  const cv = document.createElement('canvas')
  cv.setAttribute('aria-hidden', 'true')
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:70;pointer-events:none'
  document.body.appendChild(cv)
  const ctx = cv.getContext('2d')!
  cv.width = W * dpr; cv.height = H * dpr; ctx.scale(dpr, dpr)

  const palette = [...colors, '#ffffff', '#c4b5ff']
  const N = W < 700 ? 45 : 80
  const motes: Mote[] = Array.from({ length: N }, (_, i) => {
    const sx = from.left + Math.random() * from.width, sy = from.top + Math.random() * from.height
    const mx = (sx + to.x) / 2, my = (sy + to.y) / 2
    const dx = to.x - sx, dy = to.y - sy, len = Math.hypot(dx, dy) || 1
    // Curva: ponto de controle para o lado e um pouco para cima
    const bend = (Math.random() - 0.5) * len * 0.7
    return {
      sx, sy, cx: mx - (dy / len) * bend, cy: my + (dx / len) * bend - len * 0.15,
      delay: Math.random() * 260, dur: 650 + Math.random() * 450,
      r: 1.4 + Math.random() * 2, c: palette[i % palette.length], px: sx, py: sy, done: false,
    }
  })

  let arrived = 0, fired = false
  const t0 = performance.now()
  const draw = (now: number) => {
    const t = now - t0
    ctx.clearRect(0, 0, W, H)
    ctx.lineCap = 'round'
    let alive = 0
    for (const m of motes) {
      const k = Math.max(0, Math.min(1, (t - m.delay) / m.dur))
      if (k >= 1) {
        if (!m.done) { m.done = true; arrived++ }
        continue
      }
      alive++
      const e = easeInOut(k), u = 1 - e
      const x = u * u * m.sx + 2 * u * e * m.cx + e * e * to.x
      const y = u * u * m.sy + 2 * u * e * m.cy + e * e * to.y
      ctx.globalAlpha = k < 0.08 ? k / 0.08 : 1
      ctx.strokeStyle = m.c; ctx.lineWidth = m.r * 0.9
      ctx.beginPath(); ctx.moveTo(m.px, m.py); ctx.lineTo(x, y); ctx.stroke()
      ctx.fillStyle = m.c; ctx.shadowColor = m.c; ctx.shadowBlur = 10
      ctx.beginPath(); ctx.arc(x, y, m.r, 0, Math.PI * 2); ctx.fill()
      ctx.shadowBlur = 0
      m.px = x; m.py = y
    }
    ctx.globalAlpha = 1
    if (!fired && arrived >= N * 0.6) { fired = true; onArrive?.() }
    if (alive === 0 && t > 300) { cv.remove(); if (!fired) onArrive?.(); return }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
  // Garantia: o canvas nunca fica preso
  setTimeout(() => cv.remove(), 3000)
}
