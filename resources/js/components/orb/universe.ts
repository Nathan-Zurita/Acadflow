import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, LineBasicMaterial,
  LineLoop, Mesh, MeshBasicMaterial, NormalBlending, PerspectiveCamera, Plane, Points, PointsMaterial,
  Raycaster, Scene, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three'

/**
 * "Universo do semestre": cada projeto é um planeta orbitando o semestre (o
 * sol de partículas no centro). Tamanho = nº de tarefas, anel claro =
 * progresso, cor = risco, luas = entregas próximas. Arrastar gira o sistema
 * (ou move, no modo "mover", com o botão direito, Shift ou dois dedos), a
 * rodinha dá zoom na direção do mouse, passar o mouse destaca o planeta e
 * clicar faz a câmera voar até ele.
 */
export type UniverseMode = 'rotate' | 'move'
export interface UniverseProject {
  id: number
  name: string
  progress: number
  tasks: number
  risk: string
  moons: number
}
export interface UniverseLabel { id: number; x: number; y: number; z: number; hot: boolean; alpha: number }
interface UniverseOptions {
  dark?: boolean
  onFrame?: (labels: UniverseLabel[], sun: { x: number; y: number }) => void
  onHover?: (id: number | null) => void
  onSelect?: (id: number) => void
}

// Limites do zoom (menor = mais perto)
const ZOOM_MIN = 0.3
const ZOOM_MAX = 1.9

const RISK_COLORS: Record<string, [string, string]> = {
  low: ['#6a3cff', '#3ec7ff'],
  medium: ['#f59e0b', '#ff8a3d'],
  high: ['#ef4444', '#ff5fa2'],
  done: ['#16a34a', '#4ade80'],
}
const SUN_PALETTE = ['#0ea5e9', '#6a3cff', '#ec3f8c', '#f59e0b']

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

interface Planet {
  id: number
  group: Group
  body: Group
  pick: Mesh
  radius: number
  orbit: number
  angle: number
  speed: number
  moons: { mesh: Mesh; r: number; sp: number; ang: number }[]
  mats: { m: PointsMaterial | MeshBasicMaterial | LineBasicMaterial; base: number }[]
  scale: number
  fade: number
  colors: string[]
}

export class Universe {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.1, 300)
  private sys = new Group()
  private sprite = glowTexture()
  private disposables: { dispose(): void }[] = []
  private planets: Planet[] = []
  private planetGroup = new Group()
  private sunGeo = new BufferGeometry()
  private sunMat: PointsMaterial
  private sunGlow: Sprite
  private starsMat: PointsMaterial
  private sunN: number
  private sunSph: Float32Array; private sunCha: Float32Array; private sunCur: Float32Array; private sunRank: Float32Array
  private overall = 0
  private dark: boolean

  private t = 0; private timeScale = 1; private spin = 0; private spinV = 0; private tilt = 0
  private zoom = 1; private zoomTarget = 1
  private mx = 0; private my = 0; private sx = 0; private sy = 0; private inside = false
  private W = 1; private H = 1; private offsetX = 0; private maxOrbit = 0; private sysScale = 1
  private drag: { x: number; y: number; moved: number; pan: boolean } | null = null
  // Deslocamento da vista (arrastar para mover), em unidades do mundo
  private pan = new Vector3(); private panTarget = new Vector3()
  private mode: UniverseMode = 'rotate'
  private pointers = new Map<number, { x: number; y: number }>()
  private pinch: { d: number; zoom: number; mx: number; my: number } | null = null
  private ground = new Plane(new Vector3(0, 1, 0), 0); private base = new Vector3()
  private hover: Planet | null = null
  private flying: { from: Vector3; to: Vector3; lookFrom: Vector3; lookTo: Vector3; t0: number; dur: number; done: () => void; planet: Planet } | null = null
  private look = new Vector3()
  private ray = new Raycaster(); private ndc = new Vector2(); private v3 = new Vector3()
  private visible = true; private last = performance.now(); private raf = 0
  private io: IntersectionObserver
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, projects: UniverseProject[], overall: number, private opts: UniverseOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'orb-canvas'; canvas.setAttribute('aria-hidden', 'true')
    host.prepend(canvas)
    const small = innerWidth < 700
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2))
    this.dark = !!opts.dark
    this.scene.add(this.sys)
    this.sys.add(this.planetGroup)

    // Estrelas ao fundo
    const sN = small ? 700 : 1400, sp = new Float32Array(sN * 3)
    for (let i = 0; i < sN; i++) {
      const r = 40 + Math.random() * 50, u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1)
      sp[i * 3] = r * Math.sin(v) * Math.cos(u); sp[i * 3 + 1] = r * Math.cos(v); sp[i * 3 + 2] = r * Math.sin(v) * Math.sin(u)
    }
    const sGeo = new BufferGeometry(); sGeo.setAttribute('position', new BufferAttribute(sp, 3))
    this.starsMat = new PointsMaterial({ size: 0.28, map: this.sprite, transparent: true, depthWrite: false, color: '#ffffff' })
    this.scene.add(new Points(sGeo, this.starsMat))
    this.disposables.push(sGeo, this.starsMat, this.sprite)

    // Sol: o semestre. Partículas organizadas na proporção do progresso geral
    const n = this.sunN = small ? 1100 : 1800
    this.sunSph = new Float32Array(n * 3); this.sunCha = new Float32Array(n * 3); this.sunCur = new Float32Array(n * 3); this.sunRank = new Float32Array(n)
    const col = new Float32Array(n * 3), pal = SUN_PALETTE.map(c => new Color(c)), tmp = new Color()
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963, R = 1.55, k = i * 3
      this.sunSph[k] = Math.cos(th) * r * R; this.sunSph[k + 1] = y * R; this.sunSph[k + 2] = Math.sin(th) * r * R
      const cr = 1.8 + Math.random() * 2.2, u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1)
      this.sunCha[k] = cr * Math.sin(v) * Math.cos(u); this.sunCha[k + 1] = cr * Math.cos(v) * 0.6; this.sunCha[k + 2] = cr * Math.sin(v) * Math.sin(u)
      const tt = Math.min(0.999, (y + 1) / 2) * (pal.length - 1), a = Math.floor(tt)
      tmp.copy(pal[a]).lerp(pal[a + 1], tt - a); col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b
      this.sunRank[i] = Math.random()
    }
    this.sunCur.set(this.sunCha)
    this.sunGeo.setAttribute('position', new BufferAttribute(this.sunCur, 3))
    this.sunGeo.setAttribute('color', new BufferAttribute(col, 3))
    this.sunMat = new PointsMaterial({ size: 0.12, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false })
    this.sys.add(new Points(this.sunGeo, this.sunMat))
    const glowMat = new SpriteMaterial({ map: this.sprite, color: '#7b4dff', transparent: true, depthWrite: false, opacity: 0.55 })
    this.sunGlow = new Sprite(glowMat); this.sunGlow.scale.set(7, 7, 1)
    this.sys.add(this.sunGlow)
    this.disposables.push(this.sunGeo, this.sunMat, glowMat)

    this.camera.position.set(0, 7.2, 15.5)
    this.setProjects(projects, overall)
    this.applyTheme()
    this.bindPointer()
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting })
    this.io.observe(host)
    const onResize = () => this.resize()
    addEventListener('resize', onResize); this.off.push(() => removeEventListener('resize', onResize))
    this.resize()
    this.frame(0, true)
    if (!this.reduce) this.raf = requestAnimationFrame(this.loop)
  }

  /** Recria os planetas (ex.: quando os dados do painel chegam ou mudam). */
  setProjects(projects: UniverseProject[], overall: number) {
    this.overall = overall
    for (const p of this.planets) {
      this.planetGroup.remove(p.group)
      p.group.traverse(o => {
        const m = o as Mesh
        m.geometry?.dispose()
        const mat = m.material as { dispose?: () => void } | undefined
        mat?.dispose?.()
      })
    }
    this.planets = []
    const list = projects.slice(0, 8)
    const gap = list.length > 5 ? 1.15 : 1.5
    list.forEach((p, i) => this.planets.push(this.makePlanet(p, 3.3 + i * gap, i)))
    this.maxOrbit = list.length ? 3.3 + (list.length - 1) * gap : 2
    this.resize()
    this.applyTheme()
    if (this.reduce) this.frame(0, true)
  }

  setDark(d: boolean) { this.dark = d; this.applyTheme(); if (this.reduce) this.frame(0, true) }

  /** Posição do planeta na tela (em px, relativa ao universo). */
  planetScreen(id: number): { x: number; y: number } | null {
    const p = this.planets.find(q => q.id === id)
    if (!p) return null
    const v = (p.group.children[1] as Group).getWorldPosition(new Vector3()).project(this.camera)
    return { x: (v.x + 1) / 2 * this.W, y: (1 - v.y) / 2 * this.H }
  }

  /** Cores do planeta (para a explosão de partículas usar as mesmas). */
  planetColors(id: number): string[] {
    const p = this.planets.find(q => q.id === id)
    return p ? p.colors : ['#7b4dff', '#ff5fa2']
  }

  /** Câmera voa até o planeta; resolve quando chega. */
  flyTo(id: number): Promise<void> {
    const planet = this.planets.find(p => p.id === id)
    if (!planet || this.reduce) return Promise.resolve()
    return new Promise(resolve => {
      const target = planet.group.getWorldPosition(new Vector3())
      const dir = this.camera.position.clone().sub(target).normalize()
      const to = target.clone().add(dir.multiplyScalar(planet.radius * 3.2)).add(new Vector3(0, planet.radius * 0.6, 0))
      this.flying = { from: this.camera.position.clone(), to, lookFrom: this.look.clone(), lookTo: target, t0: performance.now(), dur: 1100, done: resolve, planet }
    })
  }

  /** Girar (padrão) ou mover a vista ao arrastar com o botão esquerdo / um dedo. */
  setMode(m: UniverseMode) {
    this.mode = m
    this.host.style.touchAction = m === 'move' ? 'none' : ''
  }

  /** Zoom pelos botões (+ / −), em direção ao centro da vista. */
  zoomBy(f: number) {
    this.zoomTarget = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoomTarget * f))
    if (this.reduce) { this.zoom = this.zoomTarget; this.frame(0, true) }
  }

  /** Volta para a vista inicial: sem deslocamento, sem zoom, sem inclinação. */
  recenter() {
    this.panTarget.set(0, 0, 0); this.zoomTarget = 1; this.tilt = 0
    if (this.reduce) { this.pan.set(0, 0, 0); this.zoom = 1; this.frame(0, true) }
  }

  /** Move a vista acompanhando o arraste (dx/dy em px na tela). */
  private panBy(dx: number, dy: number) {
    const D = this.camera.position.distanceTo(this.look)
    const k = (2 * D * Math.tan((this.camera.fov * Math.PI) / 360)) / this.H
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
    const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
    this.panTarget.addScaledVector(right, -dx * k).addScaledVector(up, dy * k)
    this.clampPan()
    if (this.reduce) { this.pan.copy(this.panTarget); this.frame(0, true) }
  }

  /** Não deixa o sistema sumir de vista de vez. */
  private clampPan() {
    const lim = (this.maxOrbit + 3) * this.sysScale
    if (this.panTarget.length() > lim) this.panTarget.setLength(lim)
  }

  /** Ponto do plano das órbitas embaixo do mouse (para o zoom ir até ele). */
  private groundAt(x: number, y: number): Vector3 | null {
    this.ndc.set(x, -y)
    this.ray.setFromCamera(this.ndc, this.camera)
    return this.ray.ray.intersectPlane(this.ground, new Vector3())
  }

  resize() {
    this.W = this.host.clientWidth; this.H = this.host.clientHeight
    if (!this.W || !this.H) return
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H; this.camera.updateProjectionMatrix()
    // Tela larga: o sistema vai para a direita, deixando espaço para o texto
    this.offsetX = this.camera.aspect > 1.6 ? Math.min(7.5, this.maxOrbit * 0.85 + 1) : 0
    // Tela estreita (celular): o sistema encolhe para as órbitas caberem
    this.sysScale = this.camera.aspect < 1.2 ? Math.max(0.45, Math.min(1, (this.camera.aspect * 7.5) / (this.maxOrbit + 1.2))) : 1
    if (this.reduce) this.frame(0, true)
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.off.forEach(f => f())
    this.setProjects([], 0)
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private makePlanet(p: UniverseProject, orbit: number, index: number): Planet {
    const group = new Group(), body = new Group(), mats: Planet['mats'] = []
    const radius = 0.42 + Math.min(1, p.tasks / 20) * 0.5
    const [c1, c2] = RISK_COLORS[p.progress >= 100 ? 'done' : p.risk] ?? RISK_COLORS.low
    const a = new Color(c1), b = new Color(c2), tmp = new Color()

    // Corpo: partículas na superfície + núcleo translúcido
    const n = Math.min(700, 260 + p.tasks * 14), pos = new Float32Array(n * 3), col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963, k = i * 3
      pos[k] = Math.cos(th) * r * radius; pos[k + 1] = y * radius; pos[k + 2] = Math.sin(th) * r * radius
      tmp.copy(a).lerp(b, (y + 1) / 2); col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('color', new BufferAttribute(col, 3))
    const pm = new PointsMaterial({ size: 0.095, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false })
    body.add(new Points(geo, pm)); mats.push({ m: pm, base: 1 })
    const core = new MeshBasicMaterial({ color: a, transparent: true, opacity: 0.28, depthWrite: false })
    body.add(new Mesh(new SphereGeometry(radius * 0.92, 24, 24), core)); mats.push({ m: core, base: 0.28 })
    group.add(body)

    // Anel: trilho apagado + arco claro do tamanho do progresso
    const ringR = radius * 1.65, tilt = Math.PI / 2 - 0.4
    const trackMat = new MeshBasicMaterial({ color: b, transparent: true, opacity: 0.18, depthWrite: false })
    const track = new Mesh(new TorusGeometry(ringR, 0.012, 6, 120), trackMat); track.rotation.x = tilt
    group.add(track); mats.push({ m: trackMat, base: 0.18 })
    const prog = Math.max(0.02, Math.min(1, p.progress / 100))
    const arcMat = new MeshBasicMaterial({ color: b, transparent: true, opacity: 0.95, depthWrite: false })
    const arc = new Mesh(new TorusGeometry(ringR, 0.035, 8, 160, Math.PI * 2 * prog), arcMat); arc.rotation.x = tilt
    group.add(arc); mats.push({ m: arcMat, base: 0.95 })

    // Luas: entregas próximas desse projeto
    const moons: Planet['moons'] = []
    for (let i = 0; i < Math.min(3, p.moons); i++) {
      const mm = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })
      const moon = new Mesh(new SphereGeometry(0.07, 12, 12), mm)
      group.add(moon); mats.push({ m: mm, base: 0.9 })
      moons.push({ mesh: moon, r: radius * 2.2 + i * 0.22, sp: 0.9 - i * 0.2, ang: i * 2.1 })
    }

    // Esfera invisível maior: facilita acertar o planeta com o mouse
    const pick = new Mesh(new SphereGeometry(radius * 1.6, 12, 12), new MeshBasicMaterial({ visible: false }))
    pick.userData.id = p.id
    group.add(pick)

    // Trilho da órbita
    const seg = 160, op = new Float32Array(seg * 3)
    for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2; op[i * 3] = Math.cos(t) * orbit; op[i * 3 + 2] = Math.sin(t) * orbit }
    const og = new BufferGeometry(); og.setAttribute('position', new BufferAttribute(op, 3))
    const om = new LineBasicMaterial({ color: '#9b8cff', transparent: true, opacity: 0.16 })
    const orbitLine = new LineLoop(og, om)
    const holder = new Group(); holder.add(orbitLine, group)
    this.planetGroup.add(holder)
    mats.push({ m: om, base: 0.16 })

    return {
      id: p.id, group: holder, body, pick, radius, orbit,
      angle: index * 2.4 + 0.6, speed: 0.16 / Math.sqrt(orbit), moons, mats, scale: 1, fade: 1, colors: [c1, c2],
    }
  }

  private applyTheme() {
    const d = this.dark
    const blend = d ? AdditiveBlending : NormalBlending
    this.sunMat.blending = blend; this.sunMat.needsUpdate = true
    this.starsMat.color.set(d ? '#ffffff' : '#7b4dff')
    this.starsMat.opacity = d ? 0.85 : 0.35
    ;(this.sunGlow.material as SpriteMaterial).opacity = d ? 0.55 : 0.3
    for (const p of this.planets) for (const { m } of p.mats) {
      if (m instanceof PointsMaterial) { m.blending = blend; m.needsUpdate = true }
    }
  }

  private bindPointer() {
    const el = this.host
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(ev, fn); this.off.push(() => el.removeEventListener(ev, fn))
    }
    const local = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      this.mx = ((e.clientX - r.left) / r.width) * 2 - 1; this.my = ((e.clientY - r.top) / r.height) * 2 - 1
    }
    const pinchState = () => {
      const [a, b] = [...this.pointers.values()]
      return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
    }
    on('pointermove', e => {
      local(e); this.inside = true
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // Dois dedos: pinça dá zoom e o meio dos dedos move a vista
      if (this.pinch && this.pointers.size >= 2) {
        const s = pinchState(), p = this.pinch
        this.zoomTarget = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, p.zoom * (p.d / Math.max(1, s.d))))
        this.panBy(s.mx - p.mx, s.my - p.my)
        p.mx = s.mx; p.my = s.my
        return
      }
      const d = this.drag
      if (!d) return
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy)
      if (d.pan) { this.panBy(dx, dy); return }
      this.spin += dx * 0.006; this.spinV = dx * 0.0015
      this.tilt = Math.max(-0.35, Math.min(0.5, this.tilt + dy * 0.003))
    })
    on('pointerleave', () => { this.inside = false; this.setHover(null) })
    on('pointerdown', e => {
      if (e.button > 2) return
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.pointers.size === 2) {
        // Começou a pinça: o arraste de um dedo vira pinça (e não conta como clique)
        this.drag = null
        this.pinch = { ...pinchState(), zoom: this.zoomTarget }
      } else {
        const pan = this.mode === 'move' || e.button !== 0 || e.shiftKey
        this.drag = { x: e.clientX, y: e.clientY, moved: e.button === 0 ? 0 : 99, pan }
        if (pan) this.host.classList.add('uv-panning')
      }
      try { el.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    const release = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId)
      if (this.pointers.size < 2) this.pinch = null
      this.host.classList.remove('uv-panning')
    }
    on('pointerup', e => {
      release(e)
      const d = this.drag; this.drag = null
      if (!d || d.moved > 6 || this.flying) return
      local(e)
      const hit = this.pickAt(this.mx, this.my)
      if (hit) this.opts.onSelect?.(hit.id)
    })
    on('pointercancel', e => { release(e); this.drag = null })
    // Botão direito arrasta a vista: sem o menu do navegador por cima
    on('contextmenu', e => e.preventDefault())
    // Duplo clique no espaço vazio: volta para a vista inicial
    on('dblclick', e => { local(e); if (!this.pickAt(this.mx, this.my)) this.recenter() })
    // Rodinha do mouse: zoom suave na direção do mouse. No limite, a página volta a rolar
    const onWheel = (e: WheelEvent) => {
      if (this.flying || e.ctrlKey) return
      const prev = this.zoomTarget
      const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, prev * Math.exp(e.deltaY * 0.0012)))
      if (Math.abs(next - prev) < 1e-4) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const at = this.groundAt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1)
      if (at) {
        // O ponto embaixo do mouse fica parado na tela enquanto o resto aproxima
        this.panTarget.addScaledVector(at.sub(this.look), 1 - next / prev)
        this.clampPan()
      }
      this.zoomTarget = next
      if (this.reduce) { this.zoom = next; this.pan.copy(this.panTarget); this.frame(0, true) }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    this.off.push(() => el.removeEventListener('wheel', onWheel))
  }

  private pickAt(x: number, y: number): Planet | null {
    this.ndc.set(x, -y)
    this.ray.setFromCamera(this.ndc, this.camera)
    const hits = this.ray.intersectObjects(this.planets.map(p => p.pick), false)
    const id = hits[0]?.object.userData.id
    return this.planets.find(p => p.id === id) ?? null
  }

  private setHover(p: Planet | null) {
    if (this.hover === p) return
    this.hover = p
    this.host.style.cursor = p ? 'pointer' : ''
    this.opts.onHover?.(p?.id ?? null)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    if (this.visible && this.host.offsetParent !== null) this.frame(dt)
    this.raf = requestAnimationFrame(this.loop)
  }

  private frame(dt: number, snap = false) {
    const still = snap || this.reduce
    if (!this.flying && this.inside && !this.drag) this.setHover(this.pickAt(this.mx, this.my))
    this.timeScale += ((this.hover || this.flying ? 0.15 : 1) - this.timeScale) * (still ? 1 : 0.08)
    const tdt = dt * this.timeScale
    this.t += tdt
    this.spin += tdt * 0.05 + this.spinV; this.spinV *= 0.94
    if (!this.drag) this.tilt *= 0.985
    this.sx += ((this.inside ? this.mx : 0) - this.sx) * 0.04; this.sy += ((this.inside ? this.my : 0) - this.sy) * 0.04

    this.sys.position.x = this.offsetX
    this.sys.scale.setScalar(this.sysScale)
    this.sys.rotation.y = this.spin + this.sx * 0.25
    this.sys.rotation.x = this.tilt + this.sy * 0.08

    // Sol: respira e se organiza na proporção do progresso geral
    const frac = 0.3 + 0.7 * this.overall, cur = this.sunCur
    for (let i = 0; i < this.sunN; i++) {
      const k = i * 3, src = this.sunRank[i] < frac ? this.sunSph : this.sunCha
      const b = 1 + Math.sin(this.t * 1.6 + src[k + 1] * 1.4) * 0.03
      const tx = src[k] * b, ty = src[k + 1] * b, tz = src[k + 2] * b
      if (still) { cur[k] = tx; cur[k + 1] = ty; cur[k + 2] = tz } else {
        cur[k] += (tx - cur[k]) * 0.04; cur[k + 1] += (ty - cur[k + 1]) * 0.04; cur[k + 2] += (tz - cur[k + 2]) * 0.04
      }
    }
    this.sunGeo.attributes.position.needsUpdate = true
    this.sunGlow.scale.setScalar(5.2 + Math.sin(this.t * 1.2) * 0.35)

    // Planetas: órbita, giro, destaque no hover e sumiço dos outros no voo
    for (const p of this.planets) {
      p.angle += tdt * p.speed
      const g = p.group.children[1] as Group
      g.position.set(Math.cos(p.angle) * p.orbit, 0, Math.sin(p.angle) * p.orbit)
      p.body.rotation.y += tdt * 0.4
      const targetScale = this.flying?.planet === p ? 1.6 : this.hover === p ? 1.18 : 1
      const targetFade = this.flying && this.flying.planet !== p ? 0 : 1
      p.scale += (targetScale - p.scale) * (still ? 1 : 0.1)
      p.fade += (targetFade - p.fade) * (still ? 1 : 0.08)
      g.scale.setScalar(p.scale)
      for (const { m, base } of p.mats) m.opacity = base * p.fade
      for (const mo of p.moons) {
        mo.ang += tdt * mo.sp
        mo.mesh.position.set(Math.cos(mo.ang) * mo.r, Math.sin(mo.ang * 0.7) * 0.25, Math.sin(mo.ang) * mo.r)
      }
    }

    // Câmera: voo até o planeta ou leve paralaxe com o mouse
    if (this.flying) {
      const f = this.flying, k = Math.min(1, (performance.now() - f.t0) / f.dur), e = easeInOut(k)
      this.camera.position.lerpVectors(f.from, f.to, e)
      this.look.lerpVectors(f.lookFrom, f.lookTo, e)
      if (k >= 1) { const done = f.done; this.flying = null; done() }
    } else {
      this.zoom += (this.zoomTarget - this.zoom) * (still ? 1 : 0.12)
      this.pan.lerp(this.panTarget, still ? 1 : 0.18)
      const b = this.base.set(this.offsetX * 0.3, 0, 0)
      // Câmera a uma distância proporcional ao zoom, olhando o sistema; o
      // deslocamento (mover) leva câmera e alvo juntos
      this.camera.position.set(
        b.x + (this.sx * 0.8 - b.x) * this.zoom,
        (7.2 - this.sy * 0.6) * this.zoom,
        15.5 * this.zoom,
      ).add(this.pan)
      this.look.copy(b).add(this.pan)
    }
    this.camera.lookAt(this.look)
    this.renderer.render(this.scene, this.camera)

    const onFrame = this.opts.onFrame
    if (onFrame) {
      const v3 = this.v3
      const labels = this.planets.map(p => {
        const g = p.group.children[1] as Group
        g.getWorldPosition(v3); v3.y += p.radius * p.scale * 1.15
        const z = v3.z; v3.project(this.camera)
        return { id: p.id, x: (v3.x + 1) / 2 * this.W, y: (1 - v3.y) / 2 * this.H, z, hot: this.hover === p, alpha: p.fade }
      })
      this.sys.getWorldPosition(v3); v3.y -= 2.1; v3.project(this.camera)
      onFrame(labels, { x: (v3.x + 1) / 2 * this.W, y: (1 - v3.y) / 2 * this.H })
    }
  }
}
