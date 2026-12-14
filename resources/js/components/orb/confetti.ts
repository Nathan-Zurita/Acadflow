import { businessUiActive } from '@/composables/useBusinessUi'

// Confete leve em canvas, criado na primeira vez que é usado. No visual Business não aparece.
const COLORS = ['#7b4dff', '#ff5fa2', '#c6f432', '#3ec7ff', '#ffb547']
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface Bit { x: number; y: number; vx: number; vy: number; r: number; c: string; rot: number; life: number }
let cv: HTMLCanvasElement | null = null
let ctx: CanvasRenderingContext2D | null = null
let bits: Bit[] = []
let raf = 0

function size() {
  if (!cv || !ctx) return
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
}

function loop() {
  if (!ctx) return
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  for (const p of bits) {
    p.vy += 0.25; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += 0.2; p.life -= 0.012
    ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.rot)
    ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore()
  }
  bits = bits.filter(p => p.life > 0 && p.y < innerHeight + 40)
  raf = bits.length ? requestAnimationFrame(loop) : 0
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight)
}

export function confetti(x: number, y: number, amount = 70) {
  if (reduce() || businessUiActive()) return
  if (!cv) {
    cv = document.createElement('canvas')
    cv.setAttribute('aria-hidden', 'true')
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:80'
    document.body.appendChild(cv)
    ctx = cv.getContext('2d'); size(); addEventListener('resize', size)
  }
  for (let i = 0; i < amount; i++) {
    const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 7
    bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 5, r: 3 + Math.random() * 4, c: COLORS[i % COLORS.length], rot: Math.random() * 6, life: 1 })
  }
  if (!raf) loop()
}
