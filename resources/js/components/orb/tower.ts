import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AmbientLight, CircleGeometry, Color, DirectionalLight, DynamicDrawUsage, Euler, HemisphereLight, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Raycaster,
  Scene, ShadowMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/**
 * Torre de entregas: cada tarefa concluída vira um bloco (estilo Jenga, 3 por
 * andar, andares cruzados). Na abertura os blocos caem e quicam até o lugar,
 * do mais antigo (base) ao mais novo; os que chegaram desde a última visita
 * caem por último, com destaque. Arrastar gira a torre, a rodinha aproxima,
 * passar o mouse mostra a tarefa. "Derrubar" espalha tudo com gravidade e
 * quique no chão; "Reconstruir" monta de novo, de baixo para cima.
 */
export interface TowerBlock { color: string; mine: boolean }
interface TowerOptions {
  dark?: boolean
  /** A partir deste índice, os blocos são novos (caem por último, com destaque). */
  newFrom?: number
  onHover?: (index: number | null, x: number, y: number) => void
  onSettled?: () => void
}

const L = 3, H = 0.62, W = 0.98, GAP = 1.02
const GRAVITY = -22

interface Body {
  // posição/rotação atuais
  p: Vector3; r: Euler
  // alvo (lugar na torre)
  tp: Vector3; tr: Euler
  // física da queda
  v: Vector3; w: Vector3
  // animações
  t0: number; dur: number; from: Vector3; fromR: Euler
}

const easeOutBounce = (x: number) => {
  const n = 7.5625, d = 2.75
  if (x < 1 / d) return n * x * x
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375
  return n * (x -= 2.625 / d) * x + 0.984375
}
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

export class Tower {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(38, 1, 0.1, 300)
  private mesh: InstancedMesh
  private geo = new RoundedBoxGeometry(L, H, W, 3, 0.08)
  private mat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 })
  private floorMat = new ShadowMaterial({ opacity: 0.28 })
  private floor: Mesh
  private bodies: Body[] = []
  private colors: Color[] = []
  private dummy = new Object3D()
  private q = new Quaternion()
  private ray = new Raycaster(); private ndc = new Vector2()
  private mode: 'intro' | 'idle' | 'fall' | 'rebuild' = 'intro'
  private modeT = 0
  private hovered = -1
  private yaw = 0.7; private pitch = 0.32; private dist = 14; private zoom = 1; private zoomT = 1
  private autoSpin = true
  private drag: { x: number; y: number; moved: number } | null = null
  private raf = 0; private last = performance.now(); private visible = true
  private io: IntersectionObserver
  private off: (() => void)[] = []
  private height: number

  constructor(private host: HTMLElement, blocks: TowerBlock[], private opts: TowerOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'tower-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFSoftShadowMap

    const n = Math.max(1, blocks.length)
    const layers = Math.ceil(n / 3)
    this.height = layers * H

    // Luz: céu + sol com sombra
    this.scene.add(new AmbientLight('#ffffff', 0.35))
    this.scene.add(new HemisphereLight('#c9b8ff', '#2a1a40', 0.9))
    const sun = new DirectionalLight('#ffffff', 2.2)
    sun.position.set(8, 14 + this.height, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    const s = Math.max(8, this.height * 0.7 + 6)
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 80 + this.height * 2 })
    this.scene.add(sun)

    this.floor = new Mesh(new CircleGeometry(30, 64), this.floorMat)
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.scene.add(this.floor)

    this.mesh = new InstancedMesh(this.geo, this.mat, n)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.castShadow = true; this.mesh.receiveShadow = true
    // Os blocos se movem (queda, derrubada): a caixa calculada uma vez ficaria velha e a torre sumiria
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)

    const newFrom = opts.newFrom ?? n
    blocks.forEach((b, i) => {
      const layer = Math.floor(i / 3), slot = (i % 3) - 1, odd = layer % 2 === 1
      const tp = new Vector3(odd ? slot * GAP : 0, H / 2 + layer * H, odd ? 0 : slot * GAP)
      const tr = new Euler(0, odd ? Math.PI / 2 : 0, 0)
      // Começa lá em cima, levemente torto; cai na ordem (os novos por último, mais devagar)
      const isNew = i >= newFrom
      const start = tp.clone().add(new Vector3((Math.random() - 0.5) * 0.6, 7 + Math.random() * 2, (Math.random() - 0.5) * 0.6))
      const stagger = Math.min(0.045, 2.2 / n)
      const t0 = isNew ? 0.35 + newFrom * stagger + (i - newFrom) * 0.45 : i * stagger
      this.bodies.push({
        p: start.clone(), r: new Euler((Math.random() - 0.5) * 0.6, tr.y + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6),
        tp, tr, v: new Vector3(), w: new Vector3(), t0, dur: isNew ? 1.1 : 0.75, from: start, fromR: new Euler(),
      })
      const c = new Color(b.color)
      // Os blocos de outras pessoas ficam mais apagados; os seus, na cor cheia
      if (!b.mine) c.lerp(new Color('#6b6880'), 0.45)
      this.colors.push(c)
      this.mesh.setColorAt(i, c)
    })
    for (const b of this.bodies) b.fromR.copy(b.r)
    if (!blocks.length) this.mesh.count = 0

    this.bindPointer(canvas)
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting })
    this.io.observe(host)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    if (this.reduce) { this.bodies.forEach(b => { b.p.copy(b.tp); b.r.copy(b.tr) }); this.mode = 'idle' }
    this.writeMatrices()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Derruba a torre: os blocos voam para fora e caem quicando no chão. */
  knock() {
    if (this.mode === 'fall' || !this.bodies.length) return
    this.mode = 'fall'; this.modeT = 0
    const top = this.height
    for (const b of this.bodies) {
      const h = b.p.y / Math.max(1, top)
      const ang = Math.atan2(b.p.z, b.p.x) + (Math.random() - 0.5) * 1.2
      const push = 1.2 + h * 3.5 + Math.random() * 1.2
      b.v.set(Math.cos(ang) * push, 1.5 + Math.random() * 2 + h * 1.5, Math.sin(ang) * push)
      b.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8)
    }
  }

  /** Monta a torre de novo, de baixo para cima. */
  rebuild() {
    if (this.mode === 'rebuild') return
    this.mode = 'rebuild'; this.modeT = 0
    const n = this.bodies.length, stagger = Math.min(0.03, 1.6 / Math.max(1, n))
    this.bodies.forEach((b, i) => {
      b.from = b.p.clone(); b.fromR = b.r.clone()
      b.t0 = i * stagger; b.dur = 0.9
    })
  }

  setDark(d: boolean) { this.floorMat.opacity = d ? 0.32 : 0.16 }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.off.forEach(f => f())
    this.geo.dispose(); this.mat.dispose(); this.floorMat.dispose(); this.floor.geometry.dispose()
    this.mesh.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private resize() {
    const Wd = this.host.clientWidth, Ht = this.host.clientHeight
    if (!Wd || !Ht) return
    this.renderer.setSize(Wd, Ht, false)
    this.camera.aspect = Wd / Ht
    this.camera.updateProjectionMatrix()
    // Distância que enquadra a torre inteira (alta ou baixa)
    const vfov = (this.camera.fov * Math.PI) / 180
    const needH = Math.max(this.height + 1.5, 5) / (2 * Math.tan(vfov / 2))
    const needW = 6.5 / (2 * Math.tan(vfov / 2) * this.camera.aspect)
    this.dist = Math.max(needH, needW) + 3
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    on('pointerdown', e => {
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 }
      this.autoSpin = false
      try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    on('pointermove', e => {
      const r = canvas.getBoundingClientRect()
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      const d = this.drag
      if (d) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y
        d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy)
        this.yaw -= dx * 0.008
        this.pitch = Math.max(0.05, Math.min(1.2, this.pitch + dy * 0.005))
        return
      }
      this.pick(e.clientX - r.left, e.clientY - r.top)
    })
    on('pointerup', () => { this.drag = null })
    on('pointercancel', () => { this.drag = null })
    on('pointerleave', () => { this.setHover(-1, 0, 0) })
    // Rodinha: aproxima/afasta; no limite, a página rola normalmente
    const onWheel = (e: WheelEvent) => {
      const next = Math.max(0.45, Math.min(1.6, this.zoomT * Math.exp(e.deltaY * 0.0012)))
      if (Math.abs(next - this.zoomT) < 1e-4) return
      e.preventDefault(); this.zoomT = next
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    this.off.push(() => canvas.removeEventListener('wheel', onWheel))
  }

  private pick(x: number, y: number) {
    if (this.mode === 'fall') { this.setHover(-1, 0, 0); return }
    this.ray.setFromCamera(this.ndc, this.camera)
    // A caixa dos blocos muda (queda, derrubada): recalcula antes de procurar o bloco
    this.mesh.computeBoundingSphere()
    const hit = this.ray.intersectObject(this.mesh, false)[0]
    this.setHover(hit?.instanceId ?? -1, x, y)
  }

  private setHover(i: number, x: number, y: number) {
    if (i !== this.hovered) {
      if (this.hovered >= 0) this.mesh.setColorAt(this.hovered, this.colors[this.hovered])
      if (i >= 0) this.mesh.setColorAt(i, this.colors[i].clone().lerp(new Color('#ffffff'), 0.35))
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
      this.hovered = i
      this.host.style.cursor = i >= 0 ? 'pointer' : ''
    }
    this.opts.onHover?.(i >= 0 ? i : null, x, y)
  }

  private writeMatrices() {
    this.bodies.forEach((b, i) => {
      this.dummy.position.copy(b.p)
      this.dummy.quaternion.copy(this.q.setFromEuler(b.r))
      // Bloco em destaque cresce um pouquinho
      this.dummy.scale.setScalar(i === this.hovered ? 1.04 : 1)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }

  private step(dt: number) {
    this.modeT += dt
    const t = this.modeT
    let settled = true

    if (this.mode === 'intro' || this.mode === 'rebuild') {
      for (const b of this.bodies) {
        const k = Math.max(0, Math.min(1, (t - b.t0) / b.dur))
        if (k < 1) settled = false
        if (this.mode === 'intro') {
          // Queda com quique: só a altura quica; o giro se endireita junto
          const e = easeOutBounce(k)
          b.p.set(b.from.x + (b.tp.x - b.from.x) * Math.min(1, k * 1.6), b.from.y + (b.tp.y - b.from.y) * e, b.from.z + (b.tp.z - b.from.z) * Math.min(1, k * 1.6))
          const er = Math.min(1, k * 1.4)
          b.r.set(b.fromR.x * (1 - er), b.fromR.y + (b.tr.y - b.fromR.y) * er, b.fromR.z * (1 - er))
        } else {
          const e = easeInOut(k), arc = Math.sin(Math.PI * k) * 1.5
          b.p.lerpVectors(b.from, b.tp, e); b.p.y += arc
          b.r.set(b.fromR.x + (b.tr.x - b.fromR.x) * e, b.fromR.y + (b.tr.y - b.fromR.y) * e, b.fromR.z + (b.tr.z - b.fromR.z) * e)
        }
      }
      if (settled) { this.mode = 'idle'; this.opts.onSettled?.() }
    } else if (this.mode === 'fall') {
      const floorY = H / 2
      for (const b of this.bodies) {
        b.v.y += GRAVITY * dt
        b.p.addScaledVector(b.v, dt)
        b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt
        if (b.p.y < floorY) {
          b.p.y = floorY
          if (b.v.y < 0) b.v.y *= -0.32
          b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.5)
          // Deita no chão de lado (comprido na horizontal), nunca em pé
          b.r.x += (Math.round(b.r.x / Math.PI) * Math.PI - b.r.x) * 0.25
          b.r.z += (Math.round(b.r.z / Math.PI) * Math.PI - b.r.z) * 0.25
        }
        // Parede invisível: os blocos não saem da cena
        const rr = Math.hypot(b.p.x, b.p.z), lim = 6.5
        if (rr > lim) {
          b.p.x *= lim / rr; b.p.z *= lim / rr
          const nx = b.p.x / lim, nz = b.p.z / lim, dot = b.v.x * nx + b.v.z * nz
          if (dot > 0) { b.v.x -= 1.6 * dot * nx; b.v.z -= 1.6 * dot * nz }
        }
      }
    }
  }

  private loop = (now: number) => {
    const dt = Math.min(0.04, (now - this.last) / 1000); this.last = now
    if (this.visible) {
      if (!this.reduce) this.step(dt)
      if (this.autoSpin && !this.drag) this.yaw += dt * 0.18
      this.zoom += (this.zoomT - this.zoom) * 0.12
      const d = this.dist * this.zoom
      const ty = Math.max(0.9, this.height * 0.5)
      this.camera.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * d, ty + Math.sin(this.pitch) * d, Math.cos(this.yaw) * Math.cos(this.pitch) * d)
      this.camera.lookAt(0, ty, 0)
      this.writeMatrices()
      this.renderer.render(this.scene, this.camera)
    }
    this.raf = requestAnimationFrame(this.loop)
  }
}

