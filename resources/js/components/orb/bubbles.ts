import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial,
  PerspectiveCamera, PMREMGenerator, Points, PointsMaterial, Raycaster, Scene, SphereGeometry, SRGBColorSpace,
  Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Bolhas da votação: cada ideia é uma bolha 3D furta-cor que flutua, se
 * empurra com as outras e é puxada para o centro. O tamanho vem dos votos.
 * Clicar vota (a bolha incha), dá para agarrar e arremessar uma bolha, e uma
 * ideia removida estoura em partículas. Encerrada a votação, a vencedora vai
 * para o centro e as outras estouram.
 *
 * O texto de cada bolha é HTML por cima (onFrame entrega posição e raio em px).
 */
export interface BubbleItem { id: number; votes: number; mine: boolean; color: string }
export interface BubbleLabel { id: number; x: number; y: number; r: number; a: number }
interface BubbleOptions {
  onFrame?: (labels: BubbleLabel[]) => void
  onPick?: (id: number) => void
  onHover?: (id: number | null) => void
}

interface Bubble {
  id: number; mesh: Mesh; mat: MeshPhysicalMaterial
  p: Vector3; v: Vector3
  r: number; rv: number; rt: number
  seed: number; mine: boolean
  popping: number // 0 = viva; >0 = sumindo
}

const radiusFor = (votes: number) => 1.15 + Math.sqrt(votes) * 0.55

export class Bubbles {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(40, 1, 0.1, 100)
  private geo = new SphereGeometry(1, 56, 56)
  private bubbles = new Map<number, Bubble>()
  private bursts: { pts: Points; vel: Float32Array; life: number }[] = []
  private sprite = dotSprite()
  private ray = new Raycaster(); private ndc = new Vector2()
  private hw = 6; private hh = 5; private W = 1; private H = 1
  private hovered: number | null = null
  private drag: { id: number; x: number; y: number; moved: number; last: Vector3; t: number } | null = null
  private winner: number | null = null
  private t = 0; private raf = 0; private last = performance.now(); private visible = true
  private io: IntersectionObserver
  private off: (() => void)[] = []
  private v3 = new Vector3()

  constructor(private host: HTMLElement, private opts: BubbleOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'bubbles-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.camera.position.set(0, 0, 14)

    // Reflexos: um "estúdio" virtual dá o brilho de bolha de sabão
    const pmrem = new PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    this.bindPointer(canvas)
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting })
    this.io.observe(host)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Atualiza as ideias: as novas nascem pequenas, as que saíram estouram. */
  set(items: BubbleItem[], winnerId: number | null = null) {
    const seen = new Set<number>()
    items.forEach((it, i) => {
      seen.add(it.id)
      let b = this.bubbles.get(it.id)
      if (!b) {
        const mat = new MeshPhysicalMaterial({
          color: it.color, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05,
          iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 620],
          transparent: true, opacity: 0.9, envMapIntensity: 1.4, emissive: it.color, emissiveIntensity: 0.12,
        })
        const mesh = new Mesh(this.geo, mat)
        // Nasce perto da borda e é puxada para o meio
        const ang = (i / Math.max(1, items.length)) * Math.PI * 2 + Math.random()
        const p = new Vector3(Math.cos(ang) * this.hw * 0.8, Math.sin(ang) * this.hh * 0.8, (Math.random() - 0.5) * 1.5)
        b = { id: it.id, mesh, mat, p, v: new Vector3(), r: 0.01, rv: 0, rt: radiusFor(it.votes), seed: Math.random() * 100, mine: it.mine, popping: 0 }
        this.scene.add(mesh)
        this.bubbles.set(it.id, b)
      }
      const rt = radiusFor(it.votes)
      if (rt > b.rt + 0.01) b.rv += 3 // ganhou voto: incha com um pulo
      b.rt = rt
      b.mine = it.mine
      b.mat.color.set(it.color)
      b.mat.emissive.set(it.color)
      b.mat.emissiveIntensity = it.mine ? 0.45 : 0.12
    })
    for (const [id, b] of this.bubbles) if (!seen.has(id) && !b.popping) this.pop(b)

    if (winnerId !== this.winner) {
      this.winner = winnerId
      if (winnerId !== null) for (const [id, b] of this.bubbles) if (id !== winnerId && !b.popping) this.pop(b)
    }
  }

  /** Pulinho numa bolha (voto meu, de outra pessoa ao vivo…). */
  pulse(id: number) { const b = this.bubbles.get(id); if (b) b.rv += 4 }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.off.forEach(f => f())
    for (const b of this.bubbles.values()) b.mat.dispose()
    for (const s of this.bursts) { s.pts.geometry.dispose(); (s.pts.material as PointsMaterial).dispose() }
    this.geo.dispose(); this.sprite.dispose()
    this.scene.environment?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private pop(b: Bubble) {
    b.popping = 0.001
    // Estouro: partículas na cor da bolha saindo do contorno
    const n = 90, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1)
      const dx = Math.sin(v) * Math.cos(u), dy = Math.cos(v), dz = Math.sin(v) * Math.sin(u)
      pos[i * 3] = b.p.x + dx * b.r; pos[i * 3 + 1] = b.p.y + dy * b.r; pos[i * 3 + 2] = b.p.z + dz * b.r
      const s = 3 + Math.random() * 4
      vel[i * 3] = dx * s; vel[i * 3 + 1] = dy * s; vel[i * 3 + 2] = dz * s
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3))
    const m = new PointsMaterial({ size: 0.16, map: this.sprite, color: b.mat.color.clone(), transparent: true, depthWrite: false, blending: AdditiveBlending })
    const pts = new Points(g, m)
    this.scene.add(pts)
    this.bursts.push({ pts, vel, life: 1 })
  }

  private resize() {
    this.W = this.host.clientWidth; this.H = this.host.clientHeight
    if (!this.W || !this.H) return
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H
    this.camera.updateProjectionMatrix()
    this.hh = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z
    this.hw = this.hh * this.camera.aspect
  }

  private worldAt(e: PointerEvent): Vector3 {
    const r = this.renderer.domElement.getBoundingClientRect()
    return new Vector3((((e.clientX - r.left) / r.width) * 2 - 1) * this.hw, (-((e.clientY - r.top) / r.height) * 2 + 1) * this.hh, 0)
  }

  private pickAt(e: PointerEvent): Bubble | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
    const alive = [...this.bubbles.values()].filter(b => !b.popping)
    const hit = this.ray.intersectObjects(alive.map(b => b.mesh), false)[0]
    return hit ? alive.find(b => b.mesh === hit.object) ?? null : null
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    on('pointerdown', e => {
      const b = this.pickAt(e)
      if (!b) return
      this.drag = { id: b.id, x: e.clientX, y: e.clientY, moved: 0, last: this.worldAt(e), t: performance.now() }
      try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    on('pointermove', e => {
      const d = this.drag
      if (d) {
        d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y)
        d.x = e.clientX; d.y = e.clientY
        const b = this.bubbles.get(d.id), w = this.worldAt(e), now = performance.now()
        if (b && d.moved > 6) {
          // Arrastando: a bolha segue o dedo; a velocidade vira arremesso ao soltar
          const dt = Math.max(0.008, (now - d.t) / 1000)
          b.v.set((w.x - d.last.x) / dt, (w.y - d.last.y) / dt, 0).clampLength(0, 30)
          b.p.x = w.x; b.p.y = w.y
        }
        d.last = w; d.t = now
        return
      }
      const b = this.pickAt(e)
      const id = b?.id ?? null
      if (id !== this.hovered) { this.hovered = id; this.opts.onHover?.(id); canvas.style.cursor = id !== null ? 'pointer' : '' }
    })
    const up = () => {
      const d = this.drag
      this.drag = null
      if (d && d.moved <= 6) this.opts.onPick?.(d.id)
    }
    on('pointerup', up)
    on('pointercancel', () => { this.drag = null })
    on('pointerleave', () => { if (this.hovered !== null) { this.hovered = null; this.opts.onHover?.(null) } })
  }

  private step(dt: number) {
    const list = [...this.bubbles.values()]
    const alive = list.filter(b => !b.popping)
    for (const b of alive) {
      const winner = this.winner === b.id
      const dragging = this.drag?.id === b.id && this.drag.moved > 6
      // Molas do tamanho (com o pulo de quando ganha voto)
      const rt = (winner ? b.rt * 1.6 + 0.6 : b.rt) * (this.hovered === b.id ? 1.07 : 1)
      b.rv += (rt - b.r) * 60 * dt; b.rv *= Math.pow(0.0015, dt); b.r += b.rv * dt
      if (dragging) continue
      // Puxão para o centro + ondulação + empurrões entre bolhas
      const k = winner ? 6 : 0.9
      b.v.x += (-b.p.x * k + Math.sin(this.t * 0.7 + b.seed) * 0.5) * dt
      b.v.y += (-b.p.y * k * 1.2 + Math.cos(this.t * 0.6 + b.seed * 1.3) * 0.5) * dt
      b.v.z += (-b.p.z * 2) * dt
    }
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], c = alive[j]
        const dx = c.p.x - a.p.x, dy = c.p.y - a.p.y, d = Math.hypot(dx, dy) || 0.001
        const min = a.r + c.r + 0.18
        if (d < min) {
          const push = (min - d) * 9 * dt, nx = dx / d, ny = dy / d
          a.v.x -= nx * push * 10; a.v.y -= ny * push * 10
          c.v.x += nx * push * 10; c.v.y += ny * push * 10
        }
      }
    }
    for (const b of alive) {
      if (this.drag?.id === b.id && this.drag.moved > 6) continue
      b.v.multiplyScalar(Math.pow(0.12, dt))
      b.p.addScaledVector(b.v, dt)
      // Bordas: quica de volta
      const mx = this.hw - b.r * 0.9, my = this.hh - b.r * 0.9
      if (Math.abs(b.p.x) > mx) { b.p.x = Math.sign(b.p.x) * mx; b.v.x *= -0.6 }
      if (Math.abs(b.p.y) > my) { b.p.y = Math.sign(b.p.y) * my; b.v.y *= -0.6 }
    }
    // Estourando: some rapidinho
    for (const b of list.filter(x => x.popping)) {
      b.popping += dt * 5
      b.r = Math.max(0.001, b.r * (1 - b.popping * 0.5))
      b.mat.opacity = Math.max(0, 0.9 - b.popping)
      if (b.popping >= 1) { this.scene.remove(b.mesh); b.mat.dispose(); this.bubbles.delete(b.id) }
    }
    for (const s of this.bursts) {
      s.life -= dt * 1.3
      const pos = s.pts.geometry.attributes.position as BufferAttribute
      for (let i = 0; i < s.vel.length; i += 3) {
        pos.array[i] += s.vel[i] * dt; pos.array[i + 1] += s.vel[i + 1] * dt - dt * 1.5; pos.array[i + 2] += s.vel[i + 2] * dt
        s.vel[i] *= 0.96; s.vel[i + 1] *= 0.96; s.vel[i + 2] *= 0.96
      }
      pos.needsUpdate = true
      ;(s.pts.material as PointsMaterial).opacity = Math.max(0, s.life)
    }
    for (const s of this.bursts.filter(x => x.life <= 0)) {
      this.scene.remove(s.pts); s.pts.geometry.dispose(); (s.pts.material as PointsMaterial).dispose()
    }
    this.bursts = this.bursts.filter(x => x.life > 0)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.033, (now - this.last) / 1000); this.last = now
    if (this.visible) {
      this.t += dt
      if (!this.reduce) this.step(dt)
      else for (const b of this.bubbles.values()) b.r = b.rt
      for (const b of this.bubbles.values()) {
        b.mesh.position.copy(b.p)
        // Leve "respiração" fora de forma, como bolha de sabão
        const wob = this.reduce ? 0 : Math.sin(this.t * 2.2 + b.seed) * 0.025
        b.mesh.scale.set(b.r * (1 + wob), b.r * (1 - wob), b.r)
        b.mesh.rotation.y = this.t * 0.25 + b.seed
      }
      this.renderer.render(this.scene, this.camera)
      const onFrame = this.opts.onFrame
      if (onFrame) {
        const out: BubbleLabel[] = []
        for (const b of this.bubbles.values()) {
          this.v3.copy(b.p).project(this.camera)
          const px = (b.r / this.hh) * (this.H / 2) * (14 / (14 - b.p.z))
          out.push({ id: b.id, x: (this.v3.x + 1) / 2 * this.W, y: (1 - this.v3.y) / 2 * this.H, r: px, a: b.popping ? 0 : 1 })
        }
        onFrame(out)
      }
    }
    this.raf = requestAnimationFrame(this.loop)
  }
}

function dotSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}

// Cor de cada ideia (pela ordem)
export const BUBBLE_COLORS = ['#7b4dff', '#ff5fa2', '#3ec7ff', '#ffb547', '#22c55e', '#a78bfa', '#f97316', '#14b8a6', '#ec4899', '#6366f1']
export const bubbleColor = (i: number) => BUBBLE_COLORS[i % BUBBLE_COLORS.length]
