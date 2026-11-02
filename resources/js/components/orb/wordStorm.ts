/**
 * "Redemoinho de palavras": as palavras do enunciado saem da caixa de texto,
 * giram em espiral até a esfera e viram partículas que ficam orbitando
 * enquanto a IA trabalha. `stop()` faz as partículas implodirem na esfera.
 */
const COLORS = ['#c4b5ff', '#7b4dff', '#ff5fa2', '#3ec7ff', '#ffb547', '#4ade80']
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

interface Flake {
  el: HTMLSpanElement
  sx: number; sy: number      // ponto de partida (dentro da caixa de texto)
  a0: number; spin: number    // ângulo inicial e voltas da espiral
  orbit: number; speed: number
  delay: number; dur: number
  dot: boolean
}

export function startWordStorm(from: DOMRect, target: () => { x: number; y: number }, text: string) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const words = text.split(/\s+/).filter(w => w.length > 2).slice(0, innerWidth < 700 ? 36 : 70)
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:fixed;inset:0;z-index:80;pointer-events:none;overflow:hidden'
  document.body.appendChild(layer)

  const flakes: Flake[] = words.map((w, i) => {
    const el = document.createElement('span')
    el.textContent = w
    const c = COLORS[i % COLORS.length]
    el.style.cssText = `position:absolute;left:0;top:0;font:600 13px/1 "Geist",system-ui,sans-serif;white-space:nowrap;color:${c};text-shadow:0 0 12px ${c};will-change:transform,opacity`
    layer.appendChild(el)
    return {
      el,
      sx: from.left + 12 + Math.random() * Math.max(10, from.width - 80),
      sy: from.top + 12 + Math.random() * Math.max(10, from.height - 24),
      a0: Math.random() * Math.PI * 2, spin: 1.2 + Math.random() * 1.4,
      orbit: 26 + Math.random() * 54, speed: 1.4 + Math.random() * 1.6,
      delay: i * (reduce ? 0 : 22), dur: reduce ? 1 : 1000 + Math.random() * 500,
      dot: false,
    }
  })

  let stopping = 0, raf = 0
  const t0 = performance.now()
  let finish: (() => void) | null = null

  const frame = (now: number) => {
    const t = now - t0, c = target()
    const implode = stopping ? Math.min(1, (now - stopping) / 380) : 0
    for (const f of flakes) {
      const k = Math.max(0, Math.min(1, (t - f.delay) / f.dur))
      const e = easeInOut(k)
      // Destino: uma órbita em volta do centro da esfera
      const ang = f.a0 + f.spin * Math.PI * 2 * e + (k >= 1 ? (t - f.delay - f.dur) / 1000 * f.speed : 0)
      const r = f.orbit * (1 - implode)
      const ox = c.x + Math.cos(ang) * r, oy = c.y + Math.sin(ang) * r * 0.55
      // Espiral: sai do texto e vai se enrolando até a órbita
      const x = f.sx + (ox - f.sx) * e
      const y = f.sy + (oy - f.sy) * e
      if (!f.dot && k > 0.72) {
        // A palavra vira partícula
        f.dot = true
        const col = f.el.style.color
        f.el.textContent = ''
        f.el.style.cssText += `;width:6px;height:6px;border-radius:999px;background:${col};box-shadow:0 0 10px ${col}`
      }
      const scale = f.dot ? 1 - implode : 1 - e * 0.35
      f.el.style.opacity = String((k <= 0 ? 0.9 : 1) * (1 - implode * 0.9))
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${Math.max(0.01, scale)})`
    }
    if (implode >= 1) { layer.remove(); finish?.(); return }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    /** As partículas implodem na esfera; resolve quando somem. */
    stop(): Promise<void> {
      if (stopping) return Promise.resolve()
      stopping = performance.now()
      return new Promise(res => {
        finish = res
        setTimeout(() => { cancelAnimationFrame(raf); layer.remove(); res() }, 900) // garantia
      })
    },
  }
}
