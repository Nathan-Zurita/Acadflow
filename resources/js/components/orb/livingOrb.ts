import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh,
  MeshBasicMaterial, NormalBlending, PerspectiveCamera, Points, PointsMaterial, Scene,
  SphereGeometry, TorusGeometry, Vector3, WebGLRenderer,
} from 'three'

/**
 * Esfera viva da página inicial: partículas que formam o plano (esfera), o
 * Kanban, o calendário ou a equipe, com quatro anéis e satélites em volta.
 *
 * Cada partícula tem um "rank" aleatório: as que ficam abaixo da fração
 * organizada vão para a forma atual, as demais flutuam espalhadas (o caos).
 * Arrastar gira, clicar solta uma onda e o mouse abre um buraco onde passa.
 */
export type OrbShape = 'sphere' | 'kanban' | 'calendar' | 'team'
export interface SatPoint { x: number; y: number; z: number; a: number }
interface OrbOptions {
  track?: HTMLElement
  /** Quantidade de partículas (padrão 4600; menos em telas do app). */
  count?: number
  /** Fração organizada após a entrada (0 = caos, 1 = forma completa). */
  fraction?: number
  shape?: OrbShape
  dark?: boolean
  /** Multiplica o tamanho das partículas (esferas pequenas precisam de pontos maiores). */
  pointScale?: number
  onFrame?: (sats: SatPoint[]) => void
  onInteract?: () => void
}

const RADIUS = 3.2
const SPIN: Record<OrbShape, boolean> = { sphere: true, team: true, kanban: false, calendar: false }
const PALETTE = ['#0ea5e9', '#6a3cff', '#ec3f8c', '#f59e0b']
const RINGS = [
  { r: 4.3, tiltX: 1.2, tiltY: 0.2, color: '#7b4dff', opacity: 0.4, sats: [{ speed: 0.2, ph: 0.4, color: '#7b4dff' }, { speed: 0.2, ph: 0.4 + Math.PI, color: '#16a34a' }] },
  { r: 3.85, tiltX: 1.9, tiltY: -0.45, color: '#ff5fa2', opacity: 0.32, sats: [{ speed: -0.26, ph: 2.2, color: '#ff5fa2' }] },
  { r: 4.05, tiltX: 0.55, tiltY: 0.95, color: '#3ec7ff', opacity: 0.32, sats: [{ speed: 0.17, ph: 4.1, color: '#ff8a3d' }] },
  { r: 3.6, tiltX: 2.55, tiltY: 0.35, color: '#ffb547', opacity: 0.3, sats: [{ speed: -0.4, ph: 1, color: '#ffb547', size: 0.08 }] },
]

type Rect = [x0: number, yTop: number, w: number, h: number, edge: number]

function buildShapes(n: number): Record<OrbShape, Float32Array> {
  const out = {
    sphere: new Float32Array(n * 3), kanban: new Float32Array(n * 3),
    calendar: new Float32Array(n * 3), team: new Float32Array(n * 3),
  }
  const rnd = Math.random
  // Ponto no contorno (chance "edge") ou dentro de um retângulo
  const inRect = (arr: Float32Array, k: number, [x0, yTop, w, h, edge]: Rect) => {
    if (rnd() < edge) {
      let d = rnd() * 2 * (w + h)
      let x: number, y: number
      if (d < w) { x = x0 + d; y = yTop }
      else if ((d -= w) < h) { x = x0 + w; y = yTop - d }
      else if ((d -= h) < w) { x = x0 + w - d; y = yTop - h }
      else { d -= w; x = x0; y = yTop - h + d }
      arr[k] = x; arr[k + 1] = y
    } else {
      arr[k] = x0 + rnd() * w; arr[k + 1] = yTop - rnd() * h
    }
    arr[k + 2] = (rnd() - 0.5) * 0.22
  }

  // Kanban: três colunas com cabeçalho e cartões
  const kanban: Rect[] = []
  ;[-2.55, 0, 2.55].forEach((cx, c) => {
    kanban.push([cx - 1.05, 2.85, 2.1, 0.16, 1])
    let y = 2.4
    for (let i = 0; i < [3, 2, 2][c]; i++) { kanban.push([cx - 1.05, y, 2.1, 1.0, 0.72]); y -= 1.28 }
  })
  // Calendário: grade 7×5 com alguns dias cheios (entregas e reuniões)
  const cal: Rect[] = []
  const cs = 0.8, step = cs + 0.16, cx0 = -(7 * step - 0.16) / 2, cy0 = (5 * step - 0.16) / 2 - 0.25
  cal.push([cx0, cy0 + 0.55, 7 * step - 0.16, 0.18, 1])
  const busy = new Set([3, 9, 12, 17, 24, 26, 30])
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) cal.push([cx0 + c * step, cy0 - r * step, cs, cs, busy.has(r * 7 + c) ? 0.2 : 0.85])
  }
  // Equipe: projeto no centro e quatro membros em volta
  const members = [0, 1, 2, 3].map(i => {
    const a = i * Math.PI / 2 + Math.PI / 4
    return [Math.cos(a) * 2.7, i % 2 ? 0.7 : -0.7, Math.sin(a) * 2.7]
  })

  for (let i = 0; i < n; i++) {
    const k = i * 3
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963, rr = RADIUS * (1 + (rnd() - 0.5) * 0.06)
    out.sphere[k] = Math.cos(th) * r * rr; out.sphere[k + 1] = y * rr; out.sphere[k + 2] = Math.sin(th) * r * rr
    inRect(out.kanban, k, kanban[i % kanban.length])
    inRect(out.calendar, k, cal[i % cal.length])
    const g = i % 6, u = rnd() * Math.PI * 2, v = Math.acos(2 * rnd() - 1)
    const [ox, oy, oz, rad] = g < 2 ? [0, 0, 0, 1.35] : [...members[g - 2], 0.72]
    out.team[k] = ox + Math.sin(v) * Math.cos(u) * rad
    out.team[k + 1] = oy + Math.cos(v) * rad
    out.team[k + 2] = oz + Math.sin(v) * Math.sin(u) * rad
  }
  return out
}

function particleSprite(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}

export class LivingOrb {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(45, 1, 0.1, 100)
  private geo = new BufferGeometry()
  private pmat: PointsMaterial
  private sprite = particleSprite()
  private rings = new Group()
  private ringMats: [MeshBasicMaterial, number][] = []
  private sats: { sat: Mesh; smat: MeshBasicMaterial; r: number; sp: number; ang: number }[] = []
  private disposables: { dispose(): void }[] = []
  private n: number
  private shapes: Record<OrbShape, Float32Array>
  private cha: Float32Array; private cur: Float32Array; private spd: Float32Array; private rank: Float32Array

  private shape: OrbShape = 'sphere'
  private frac = 0; private targetFrac = 1; private ringA = 0; private shapeDim = 1; private orbitK = 1; private orbitTarget = 1
  private mx = 0; private my = 0; private sx = 0; private sy = 0; private inside = false
  private hw = 1; private hh = 1; private W = 1; private H = 1; private t = 0
  private rotY = 0; private rotX = 0; private spinV = 0; private flatYaw = 0
  private drag: { x: number; y: number; moved: number } | null = null
  private visible = true; private last = performance.now(); private raf = 0
  private io: IntersectionObserver
  private v3 = new Vector3()
  private off: (() => void)[] = []
  // Reta final: agitação, batimento e cor quente (0 = calma, 1 = atrasado)
  private urgency = 0; private urgK = 0; private late = false
  private tint = new Color(1, 1, 1)
  // Anel da contagem regressiva: encolhe conforme o prazo acaba
  private countdown: { group: Group; arc: Mesh; mat: MeshBasicMaterial; head: Mesh; hmat: MeshBasicMaterial; gmat: MeshBasicMaterial; left: number; a: number } | null = null

  constructor(private host: HTMLElement, private opts: OrbOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'orb-canvas'; canvas.setAttribute('aria-hidden', 'true')
    host.prepend(canvas)
    const small = innerWidth < 700
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2))
    this.camera.position.z = 11.6

    const n = this.n = Math.round((opts.count ?? 4600) * (small ? 0.55 : 1))
    this.shapes = buildShapes(n)
    this.cha = new Float32Array(n * 3); this.cur = new Float32Array(n * 3)
    this.spd = new Float32Array(n); this.rank = new Float32Array(n)
    const col = new Float32Array(n * 3)
    const pal = PALETTE.map(c => new Color(c)), tmp = new Color()
    for (let i = 0; i < n; i++) {
      const k = i * 3, y = this.shapes.sphere[k + 1] / RADIUS
      this.cha[k] = Math.random() * 2 - 1; this.cha[k + 1] = Math.random() * 2 - 1; this.cha[k + 2] = Math.random() * 2 - 1
      const tt = Math.min(0.999, Math.max(0, (y + 1) / 2)) * (pal.length - 1), a = Math.floor(tt)
      tmp.copy(pal[a]).lerp(pal[a + 1], tt - a)
      col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b
      this.spd[i] = 0.025 + Math.random() * 0.045; this.rank[i] = Math.random()
    }
    this.geo.setAttribute('position', new BufferAttribute(this.cur, 3))
    this.geo.setAttribute('color', new BufferAttribute(col, 3))
    this.pmat = new PointsMaterial({ size: 0.1, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false })
    this.scene.add(new Points(this.geo, this.pmat), this.rings)
    this.disposables.push(this.geo, this.pmat, this.sprite)

    for (const rg of RINGS) {
      const mat = new MeshBasicMaterial({ color: rg.color, transparent: true, opacity: rg.opacity })
      const tg = new TorusGeometry(rg.r, 0.014, 6, 260)
      const m = new Mesh(tg, mat)
      m.rotation.x = rg.tiltX; m.rotation.y = rg.tiltY
      this.rings.add(m); this.ringMats.push([mat, rg.opacity]); this.disposables.push(mat, tg)
      for (const sd of rg.sats) {
        const smat = new MeshBasicMaterial({ color: sd.color, transparent: true })
        const sg = new SphereGeometry('size' in sd ? sd.size : 0.12, 20, 20)
        const sat = new Mesh(sg, smat)
        m.add(sat); this.sats.push({ sat, smat, r: rg.r, sp: sd.speed, ang: sd.ph }); this.disposables.push(smat, sg)
      }
    }

    this.targetFrac = opts.fraction ?? 1
    this.shape = opts.shape ?? 'sphere'
    this.bindPointer()
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting })
    this.io.observe(host)
    const onResize = () => this.resize()
    addEventListener('resize', onResize); this.off.push(() => removeEventListener('resize', onResize))
    this.setDark(!!opts.dark)
    this.resize(); this.frame(0, true)
    // Entrada: do caos para a esfera
    const intro = setTimeout(() => this.setFraction(this.targetFrac), this.reduce ? 0 : 700)
    this.off.push(() => clearTimeout(intro))
    if (!this.reduce) this.raf = requestAnimationFrame(this.loop)
  }

  get currentShape() { return this.shape }

  setFraction(f: number) { this.frac = this.targetFrac = f; if (this.reduce) this.frame(0, true) }
  setShape(s: OrbShape) { this.shape = s; if (this.reduce) this.frame(0, true) }
  setOrbit(on: boolean) { this.orbitTarget = on ? 1 : 0 }

  /** Quanto falta para a entrega mexe com a esfera: 0 = calma, 1 = atrasado. */
  setUrgency(u: number, late = false) {
    this.urgency = Math.max(0, Math.min(1, u)); this.late = late
    if (this.reduce) { this.urgK = this.urgency; this.frame(0, true) }
  }

  /**
   * Anel 3D da contagem: o arco é a parte do prazo que ainda resta, com um
   * cometa brilhando na ponta. `null` tira o anel.
   */
  setCountdown(left: number | null) {
    if (left === null) {
      if (this.countdown) { this.scene.remove(this.countdown.group); this.disposeCountdown() }
      return
    }
    const l = Math.max(0.004, Math.min(1, left))
    if (!this.countdown) {
      const group = new Group()
      group.rotation.x = 1.25; group.rotation.y = -0.25
      const mat = new MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0.9, depthWrite: false })
      const arc = new Mesh(new TorusGeometry(4.6, 0.045, 8, 220, Math.PI * 2 * l), mat)
      const hmat = new MeshBasicMaterial({ color: '#ffffff', transparent: true })
      const head = new Mesh(new SphereGeometry(0.13, 20, 20), hmat)
      group.add(arc, head)
      // Brilho do cometa: um sprite grande e suave em volta da ponta
      const gmat = new MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0, depthWrite: false })
      const glow = new Mesh(new SphereGeometry(0.34, 20, 20), gmat)
      head.add(glow)
      this.scene.add(group)
      this.countdown = { group, arc, mat, head, hmat, gmat, left: l, a: 0 }
    } else if (Math.abs(this.countdown.left - l) > 0.002) {
      this.countdown.arc.geometry.dispose()
      this.countdown.arc.geometry = new TorusGeometry(4.6, 0.045, 8, 220, Math.PI * 2 * l)
      this.countdown.left = l
    }
    const a = Math.PI * 2 * l
    this.countdown.head.position.set(Math.cos(a) * 4.6, Math.sin(a) * 4.6, 0)
    if (this.reduce) this.frame(0, true)
  }

  private disposeCountdown() {
    const c = this.countdown
    if (!c) return
    c.group.traverse(o => {
      const m = o as Mesh
      m.geometry?.dispose()
      ;(m.material as MeshBasicMaterial | undefined)?.dispose?.()
    })
    this.countdown = null
  }
  /** No escuro as partículas somam luz (brilham) em vez de pintar por cima. */
  setDark(d: boolean) {
    this.pmat.blending = d ? AdditiveBlending : NormalBlending
    this.pmat.size = (d ? 0.085 : 0.1) * (this.opts.pointScale ?? 1)
    this.pmat.needsUpdate = true
    if (this.reduce) this.frame(0, true)
  }
  pulse(px = 0, py = 0) {
    if (this.reduce) return
    const cur = this.cur
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, dx = cur[k] - px, dy = cur[k + 1] - py, d = Math.sqrt(dx * dx + dy * dy) + 1e-3, f = 2.4 * Math.exp(-d * 0.45)
      cur[k] += dx / d * f; cur[k + 1] += dy / d * f; cur[k + 2] += (Math.random() - 0.5) * f
    }
  }

  resize() {
    this.W = this.host.clientWidth; this.H = this.host.clientHeight
    if (!this.W || !this.H) return
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H; this.camera.updateProjectionMatrix()
    this.hh = Math.tan((this.camera.fov * Math.PI / 180) / 2) * this.camera.position.z
    this.hw = this.hh * this.camera.aspect
    if (this.reduce) this.frame(0, true)
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.off.forEach(f => f())
    this.disposeCountdown()
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private toLocal(e: PointerEvent): [number, number] {
    const r = this.host.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1]
  }

  private bindPointer() {
    const track = this.opts.track ?? this.host
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(ev, fn); this.off.push(() => el.removeEventListener(ev, fn))
    }
    on(track, 'pointermove', e => {
      [this.mx, this.my] = this.toLocal(e); this.inside = true
      const d = this.drag
      if (!d) return
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy)
      if (SPIN[this.shape]) { this.rotY += dx * 0.008; this.spinV = dx * 0.002 }
      else this.flatYaw = Math.max(-1.2, Math.min(1.2, this.flatYaw + dx * 0.006))
      this.rotX = Math.max(-0.8, Math.min(0.8, this.rotX + dy * 0.005))
      this.opts.onInteract?.()
    })
    on(track, 'pointerleave', () => { this.inside = false })
    on(this.host, 'pointerdown', e => {
      if (e.button !== 0) return
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 }
      try { this.host.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    on(this.host, 'pointerup', e => {
      const d = this.drag; this.drag = null
      if (d && d.moved < 6) { const [lx, ly] = this.toLocal(e); this.pulse(lx * this.hw, -ly * this.hh) }
    })
    on(this.host, 'pointercancel', () => { this.drag = null })
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    if (this.visible && this.host.offsetParent !== null) this.frame(dt)
    this.raf = requestAnimationFrame(this.loop)
  }

  private frame(dt: number, snap = false) {
    this.urgK += (this.urgency - this.urgK) * (snap || this.reduce ? 1 : 0.03)
    const urg = this.urgK
    this.t += dt; this.rotY += dt * (0.22 + urg * 0.9) + this.spinV; this.spinV *= 0.95
    if (!this.drag) { this.flatYaw *= 0.985; this.rotX *= 0.99 }
    this.sx += ((this.inside ? this.mx : 0) - this.sx) * 0.05
    this.sy += ((this.inside ? this.my : 0) - this.sy) * 0.05
    const spin = SPIN[this.shape], t = this.t
    const ay = spin ? this.rotY + this.sx * 0.9 : this.flatYaw + this.sx * 0.5 + Math.sin(t * 0.5) * 0.22
    const ax = spin ? 0.18 + this.rotX + this.sy * 0.45 : this.rotX * 0.6 + this.sy * 0.3 + Math.sin(t * 0.37) * 0.08
    const cY = Math.cos(ay), sY = Math.sin(ay), cX = Math.cos(ax), sX = Math.sin(ax)
    const base = this.shapes[this.shape], breath = this.shape === 'sphere'
    const { cha, cur, spd, rank, frac } = this
    const cw = this.hw * 0.92, ch = this.hh * 0.88, pmx = this.mx * this.hw, pmy = -this.my * this.hh
    const rad = 1.4, rad2 = rad * rad, still = snap || this.reduce, repel = this.inside && !this.drag
    // Batimento: um pulso curto e forte, mais rápido quanto mais perto da entrega
    const beat = urg > 0.05 && !still ? Math.pow(Math.max(0, Math.sin(t * (1.1 + urg * 1.6) * Math.PI * 2)), 16) * urg : 0
    const shake = still ? 0 : urg * urg * 0.12

    for (let i = 0; i < this.n; i++) {
      const k = i * 3
      let tx: number, ty: number, tz: number
      if (rank[i] < frac) {
        const b = (breath ? 1 + Math.sin(t * 1.4 + base[k + 1] * 1.3) * 0.03 : 1) * (1 + beat * 0.09)
        const x = base[k] * b, y = base[k + 1] * b, z = base[k + 2] * b
        const x1 = x * cY + z * sY, z1 = -x * sY + z * cY
        tx = x1; ty = y * cX - z1 * sX; tz = y * sX + z1 * cX
        if (shake) { tx += (Math.random() - 0.5) * shake; ty += (Math.random() - 0.5) * shake; tz += (Math.random() - 0.5) * shake }
      } else {
        tx = cha[k] * cw + Math.sin(t * 0.4 + i) * 0.25
        ty = cha[k + 1] * ch + Math.cos(t * 0.35 + i * 1.3) * 0.25
        tz = cha[k + 2] * 2.5
      }
      if (still) { cur[k] = tx; cur[k + 1] = ty; cur[k + 2] = tz; continue }
      const e = spd[i]
      cur[k] += (tx - cur[k]) * e; cur[k + 1] += (ty - cur[k + 1]) * e; cur[k + 2] += (tz - cur[k + 2]) * e
      if (repel) {
        const dx = cur[k] - pmx, dy = cur[k + 1] - pmy, d2 = dx * dx + dy * dy
        if (d2 < rad2 && cur[k + 2] > -0.5) {
          const d = Math.sqrt(d2) + 1e-4, f = (rad - d) / rad * 0.5
          cur[k] += dx / d * f; cur[k + 1] += dy / d * f
        }
      }
    }
    this.geo.attributes.position.needsUpdate = true

    const k2 = still ? 1 : 0.06
    this.ringA += (frac - this.ringA) * k2
    this.shapeDim += ((this.shape === 'sphere' ? 1 : 0.3) - this.shapeDim) * k2
    this.orbitK += (this.orbitTarget - this.orbitK) * (still ? 1 : 0.08)
    for (const [m, a] of this.ringMats) m.opacity = a * this.ringA * this.shapeDim
    this.rings.rotation.x = this.sy * 0.3 + this.rotX * 0.5
    this.rings.rotation.y = this.sx * 0.4 + this.rotY * 0.12
    this.rings.rotation.z += dt * urg * 0.8

    // Cor esquenta na reta final (e fica avermelhada quando atrasa)
    this.tint.setRGB(1, 1 - urg * (this.late ? 0.45 : 0.22), 1 - urg * (this.late ? 0.5 : 0.4))
    this.pmat.color.copy(this.tint)

    const cd = this.countdown
    if (cd) {
      cd.group.rotation.x = 1.25 + this.sy * 0.3
      cd.group.rotation.y = -0.25 + this.sx * 0.4
      cd.mat.color.setRGB(1, 0.71 - urg * 0.41, 0.28 + urg * 0.14)
      // Entra sozinho depois da abertura (não depende de o projeto ter tarefas)
      cd.a += ((t > 0.8 || still ? 1 : 0) - cd.a) * (still ? 1 : 0.04)
      cd.gmat.color.copy(cd.mat.color)
      cd.gmat.opacity = 0.28 * cd.a
      cd.mat.opacity = 0.9 * cd.a
      cd.hmat.opacity = cd.a
      cd.head.scale.setScalar(1 + Math.sin(t * (3 + urg * 6)) * 0.25 * (0.4 + urg))
    }
    for (const q of this.sats) {
      q.ang += dt * q.sp * this.orbitK
      q.sat.position.set(Math.cos(q.ang) * q.r, Math.sin(q.ang) * q.r, 0)
      q.smat.opacity = this.ringA
    }
    this.renderer.render(this.scene, this.camera)

    const onFrame = this.opts.onFrame
    if (onFrame) {
      const v3 = this.v3
      onFrame(this.sats.map(q => {
        q.sat.getWorldPosition(v3)
        const z = v3.z
        v3.project(this.camera)
        return { x: (v3.x + 1) / 2 * this.W, y: (1 - v3.y) / 2 * this.H, z, a: this.ringA }
      }))
    }
  }
}
