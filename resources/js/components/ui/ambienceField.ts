/**
 * Campo de pontos do fundo do app. Os pontos derivam devagar; perto do mouse
 * eles se afastam um pouco e se ligam por linhas finas (uma constelação que
 * só aparece onde você está olhando). Um clique solta uma onda que empurra os
 * pontos em volta. Pausa com a aba escondida e fica parado com movimento reduzido.
 */
export interface AmbienceField {
  setColor(rgb: string, dark: boolean): void
  destroy(): void
}

interface Dot { x: number; y: number; vx: number; vy: number; ox: number; oy: number; r: number }

const LINK = 130        // distância máxima entre pontos ligados
const REACH = 210       // raio de influência do mouse
const PUSH = 26         // quanto os pontos fogem do mouse

export function startAmbienceField(canvas: HTMLCanvasElement, onPointer?: (x: number, y: number) => void): AmbienceField {
  const ctx = canvas.getContext('2d')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  let W = 0, H = 0, dpr = 1
  let dots: Dot[] = []
  let rgb = '139 92 246', dark = true
  const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, on: false }
  const waves: { x: number; y: number; t: number }[] = []
  let raf = 0, last = performance.now()

  function seed() {
    const r = canvas.getBoundingClientRect()
    W = r.width; H = r.height
    dpr = Math.min(1.5, devicePixelRatio || 1)
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const n = Math.min(110, Math.round((W * H) / 16000))
    dots = Array.from({ length: n }, () => {
      const a = Math.random() * Math.PI * 2, s = 0.06 + Math.random() * 0.12
      return { x: Math.random() * W, y: Math.random() * H, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ox: 0, oy: 0, r: 0.7 + Math.random() * 1.3 }
    })
  }

  function draw(dt: number) {
    ctx.clearRect(0, 0, W, H)
    // O ponto de influência persegue o mouse com atraso, para tudo parecer líquido
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 0.012)
    mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 0.012)
    const now = performance.now()
    for (let i = waves.length - 1; i >= 0; i--) if (now - waves[i].t > 1400) waves.splice(i, 1)

    const base = dark ? 0.22 : 0.3
    for (const d of dots) {
      if (!reduce) {
        d.x += d.vx * dt * 0.06; d.y += d.vy * dt * 0.06
        if (d.x < -20) d.x = W + 20; else if (d.x > W + 20) d.x = -20
        if (d.y < -20) d.y = H + 20; else if (d.y > H + 20) d.y = -20
      }
      // Deslocamento extra (mouse + ondas), que volta ao zero sozinho
      let tx = 0, ty = 0
      if (mouse.on) {
        const dx = d.x - mouse.x, dy = d.y - mouse.y, dist = Math.hypot(dx, dy)
        if (dist < REACH && dist > 0.1) { const f = (1 - dist / REACH) ** 2 * PUSH; tx += dx / dist * f; ty += dy / dist * f }
      }
      for (const w of waves) {
        const age = (now - w.t) / 1400, front = age * 520
        const dx = d.x - w.x, dy = d.y - w.y, dist = Math.hypot(dx, dy)
        const band = 1 - Math.min(1, Math.abs(dist - front) / 70)
        if (band > 0 && dist > 0.1) { const f = band * (1 - age) * 34; tx += dx / dist * f; ty += dy / dist * f }
      }
      d.ox += (tx - d.ox) * Math.min(1, dt * 0.01)
      d.oy += (ty - d.oy) * Math.min(1, dt * 0.01)
    }

    // Linhas: só entre pontos perto do mouse
    if (mouse.on) {
      ctx.lineWidth = 0.8
      const near = dots.filter(d => Math.hypot(d.x - mouse.x, d.y - mouse.y) < REACH * 1.25)
      for (let i = 0; i < near.length; i++) {
        const a = near[i], ax = a.x + a.ox, ay = a.y + a.oy
        for (let j = i + 1; j < near.length; j++) {
          const b = near[j], bx = b.x + b.ox, by = b.y + b.oy
          const dist = Math.hypot(ax - bx, ay - by)
          if (dist > LINK) continue
          const fade = 1 - Math.hypot((ax + bx) / 2 - mouse.x, (ay + by) / 2 - mouse.y) / (REACH * 1.25)
          if (fade <= 0) continue
          ctx.strokeStyle = `rgb(${rgb} / ${((1 - dist / LINK) * fade * (dark ? 0.5 : 0.45)).toFixed(3)})`
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
        }
      }
    }

    for (const d of dots) {
      const x = d.x + d.ox, y = d.y + d.oy
      const glow = mouse.on ? Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / REACH) : 0
      ctx.fillStyle = `rgb(${rgb} / ${(base + glow * 0.6).toFixed(3)})`
      ctx.beginPath(); ctx.arc(x, y, d.r + glow * 1.1, 0, Math.PI * 2); ctx.fill()
    }
  }

  function loop(t: number) {
    const dt = Math.min(48, t - last); last = t
    draw(dt)
    raf = requestAnimationFrame(loop)
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    const r = canvas.getBoundingClientRect()
    mouse.tx = e.clientX - r.left; mouse.ty = e.clientY - r.top
    if (!mouse.on) { mouse.x = mouse.tx; mouse.y = mouse.ty; mouse.on = true }
    onPointer?.(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5)
  }
  function onLeave() { mouse.on = false }
  function onDown(e: PointerEvent) {
    if (reduce) return
    const r = canvas.getBoundingClientRect()
    waves.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() })
  }
  function onVis() {
    cancelAnimationFrame(raf)
    if (!document.hidden && !reduce) { last = performance.now(); raf = requestAnimationFrame(loop) }
  }

  seed()
  const ro = new ResizeObserver(() => { seed(); if (reduce) draw(16) })
  ro.observe(canvas)
  addEventListener('pointermove', onMove, { passive: true })
  addEventListener('pointerdown', onDown, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)
  document.addEventListener('visibilitychange', onVis)
  if (reduce) draw(16); else raf = requestAnimationFrame(loop)

  return {
    setColor(c, d) { rgb = c; dark = d; if (reduce) draw(16) },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect()
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerdown', onDown)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVis)
    },
  }
}
