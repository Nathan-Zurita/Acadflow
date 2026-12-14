import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, Group, Mesh,
  MeshBasicMaterial, PerspectiveCamera, Points, PointsMaterial, Scene, SRGBColorSpace, TorusGeometry, TubeGeometry,
  Vector3, WebGLRenderer,
} from 'three'

/**
 * Linha do tempo 3D: uma estrada que serpenteia no espaço, com um portal em
 * cada dia que tem entrega. A distância na estrada é o tempo (DAY unidades por
 * dia), então portais próximos = entregas próximas. A rodinha (ou os botões)
 * leva a câmera pela estrada; ao atravessar um portal ele brilha e solta
 * faíscas. Os rótulos dos portais são HTML por cima (onFrame).
 */
export interface TimelineStop { day: number; color: string; big: boolean }
export interface StopLabel { index: number; x: number; y: number; scale: number; visible: boolean }
interface TimelineOptions {
  /** Primeiro e último dia da estrada (relativos a hoje). */
  fromDay: number
  toDay: number
  onFrame?: (labels: StopLabel[], day: number) => void
  onPass?: (index: number) => void
}

const DAY = 10         // unidades de estrada por dia (o portal de ontem fica atrás da câmera)
const EYE = 1.6        // altura da câmera sobre a estrada
const AHEAD = 9        // quanto à frente a câmera olha

interface Portal { index: number; day: number; group: Group; ring: Mesh; mat: MeshBasicMaterial; halo: Mesh; hmat: MeshBasicMaterial; flash: number; big: boolean }

export class Timeline {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(62, 1, 0.1, 400)
  private curve: CatmullRomCurve3
  private length: number
  private portals: Portal[] = []
  private disposables: { dispose(): void }[] = []
  private sparks: { pts: Points; vel: Float32Array; life: number }[] = []
  private sprite = dotSprite()
  private dist = 0; private distT = 0; private speed = 0
  private lastPassed = -1
  private W = 1; private H = 1
  private raf = 0; private last = performance.now(); private visible = true
  private io: IntersectionObserver
  private off: (() => void)[] = []
  private v3 = new Vector3(); private v4 = new Vector3()

  constructor(private host: HTMLElement, stops: TimelineStop[], private opts: TimelineOptions) {
    const canvas = document.createElement('canvas')
    canvas.className = 'timeline-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace

    // Estrada: curvas suaves para os lados e para cima/baixo, sempre seguindo em frente (-Z)
    const days = Math.max(10, opts.toDay - opts.fromDay)
    const total = days * DAY + 40
    const pts: Vector3[] = []
    for (let z = 0; z <= total; z += 18) {
      const k = z / 18
      pts.push(new Vector3(Math.sin(k * 0.55) * 7 + Math.sin(k * 0.21) * 4, Math.sin(k * 0.37) * 2.2, -z))
    }
    this.curve = new CatmullRomCurve3(pts)
    this.curve.arcLengthDivisions = Math.max(400, pts.length * 20)
    this.length = this.curve.getLength()

    // Trilhos de luz dos dois lados + faixa do meio
    const segs = Math.min(4000, Math.round(this.length / 1.5))
    for (const [off, color, w, op] of [[-2.4, '#7b4dff', 0.06, 0.9], [2.4, '#ff5fa2', 0.06, 0.9], [0, '#ffffff', 0.025, 0.25]] as const) {
      const shifted = new CatmullRomCurve3(this.curve.getSpacedPoints(segs / 4).map((p, i, all) => {
        const tan = (all[Math.min(all.length - 1, i + 1)].clone().sub(all[Math.max(0, i - 1)])).normalize()
        const side = new Vector3(-tan.z, 0, tan.x).normalize()
        return p.clone().addScaledVector(side, off).add(new Vector3(0, -0.6, 0))
      }))
      const geo = new TubeGeometry(shifted, segs, w, 6, false)
      const mat = new MeshBasicMaterial({ color, transparent: true, opacity: op, blending: AdditiveBlending, depthWrite: false })
      this.scene.add(new Mesh(geo, mat))
      this.disposables.push(geo, mat)
    }

    // Estrelas em volta da estrada
    const starN = Math.min(9000, Math.round(this.length * 7))
    const sp = new Float32Array(starN * 3), sc = new Float32Array(starN * 3)
    const pal = ['#ffffff', '#c4b5ff', '#ff9ccb', '#9be3ff'].map(c => new Color(c))
    for (let i = 0; i < starN; i++) {
      const p = this.curve.getPointAt(Math.random())
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 40
      sp[i * 3] = p.x + Math.cos(a) * r; sp[i * 3 + 1] = p.y + Math.sin(a) * r * 0.7; sp[i * 3 + 2] = p.z + (Math.random() - 0.5) * 10
      const c = pal[i % pal.length]; sc[i * 3] = c.r; sc[i * 3 + 1] = c.g; sc[i * 3 + 2] = c.b
    }
    const sg = new BufferGeometry(); sg.setAttribute('position', new BufferAttribute(sp, 3)); sg.setAttribute('color', new BufferAttribute(sc, 3))
    const sm = new PointsMaterial({ size: 0.35, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending })
    this.scene.add(new Points(sg, sm))
    this.disposables.push(sg, sm, this.sprite)

    // Portais
    stops.forEach((s, index) => {
      const d = this.distOfDay(s.day)
      const t = Math.min(1, d / this.length)
      const pos = this.curve.getPointAt(t), tan = this.curve.getTangentAt(t)
      const group = new Group()
      group.position.copy(pos)
      group.lookAt(pos.clone().add(tan))
      const R = s.big ? 3.4 : 2.7
      const mat = new MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false })
      const ring = new Mesh(new TorusGeometry(R, s.big ? 0.13 : 0.08, 12, 120), mat)
      const hmat = new MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false })
      const halo = new Mesh(new TorusGeometry(R, s.big ? 0.7 : 0.45, 12, 120), hmat)
      group.add(ring, halo)
      if (s.big) {
        // Prazo final do projeto: um segundo anel girando, dourado
        const m2 = new MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false })
        const r2 = new Mesh(new TorusGeometry(R * 0.82, 0.05, 8, 100), m2)
        r2.name = 'spin'
        group.add(r2); this.disposables.push(m2, r2.geometry)
      }
      this.scene.add(group)
      this.disposables.push(mat, hmat, ring.geometry, halo.geometry)
      this.portals.push({ index, day: s.day, group, ring, mat, halo, hmat, flash: 0, big: s.big })
    })

    this.bindInput(canvas)
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting })
    this.io.observe(host)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    // Abertura: chega voando de uns dias atrás até hoje
    this.dist = Math.max(0, this.distOfDay(-4) - 30)
    this.distT = this.distOfDay(0) - 7
    if (this.reduce) this.dist = this.distT
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Dia (relativo a hoje) que está na frente da câmera agora. */
  get day() { return (this.dist + 7) / DAY + this.opts.fromDay }

  /** Vai até o portal (um pouco antes dele, para vê-lo de frente). */
  goTo(index: number) {
    const p = this.portals[index]
    if (p) this.distT = this.clamp(this.distOfDay(p.day) - 9)
  }

  /** Vai até um dia (relativo a hoje), parando um pouco antes. */
  goToDay(day: number) { this.distT = this.clamp(this.distOfDay(day) - 7) }

  /** Próximo (+1) ou anterior (−1) portal a partir de onde estou. */
  step(dir: 1 | -1) {
    const here = this.distT + 9
    const list = dir > 0
      ? this.portals.filter(p => this.distOfDay(p.day) > here + 0.5)
      : [...this.portals].reverse().filter(p => this.distOfDay(p.day) < here - 0.5)
    if (list[0]) this.goTo(list[0].index)
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.io.disconnect()
    this.off.forEach(f => f())
    for (const s of this.sparks) { s.pts.geometry.dispose(); (s.pts.material as PointsMaterial).dispose() }
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private distOfDay(day: number) { return (day - this.opts.fromDay) * DAY }
  private clamp(d: number) { return Math.max(0, Math.min(this.length - AHEAD - 2, d)) }

  private resize() {
    this.W = this.host.clientWidth; this.H = this.host.clientHeight
    if (!this.W || !this.H) return
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H
    this.camera.updateProjectionMatrix()
  }

  private bindInput(canvas: HTMLCanvasElement) {
    // Rodinha: viaja pela estrada; nas pontas, a página rola normalmente
    const onWheel = (e: WheelEvent) => {
      const next = this.clamp(this.distT + e.deltaY * 0.05)
      if (Math.abs(next - this.distT) < 0.01) return
      e.preventDefault(); this.distT = next
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    this.off.push(() => canvas.removeEventListener('wheel', onWheel))
    // Arrastar para cima/baixo também anda (toque no celular)
    let drag: { y: number } | null = null
    const down = (e: PointerEvent) => { drag = { y: e.clientY }; try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ } }
    const move = (e: PointerEvent) => { if (!drag) return; this.distT = this.clamp(this.distT + (drag.y - e.clientY) * 0.12); drag.y = e.clientY }
    const up = () => { drag = null }
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
    this.off.push(() => {
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
    })
  }

  private burst(p: Portal) {
    const n = 140, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3)
    const c = p.group.position, R = p.big ? 3.4 : 2.7
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const local = new Vector3(Math.cos(a) * R, Math.sin(a) * R, 0).applyQuaternion(p.group.quaternion)
      pos[i * 3] = c.x + local.x; pos[i * 3 + 1] = c.y + local.y; pos[i * 3 + 2] = c.z + local.z
      const out = local.clone().normalize().multiplyScalar(2 + Math.random() * 5)
      vel[i * 3] = out.x; vel[i * 3 + 1] = out.y; vel[i * 3 + 2] = out.z + (Math.random() - 0.5) * 3
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3))
    const m = new PointsMaterial({ size: 0.28, map: this.sprite, color: p.mat.color.clone(), transparent: true, depthWrite: false, blending: AdditiveBlending })
    const pts = new Points(g, m)
    this.scene.add(pts)
    this.sparks.push({ pts, vel, life: 1 })
  }

  private loop = (now: number) => {
    const dt = Math.min(0.04, (now - this.last) / 1000); this.last = now
    if (this.visible) this.frame(dt, now / 1000)
    this.raf = requestAnimationFrame(this.loop)
  }

  private frame(dt: number, time: number) {
    const prev = this.dist
    this.dist += (this.distT - this.dist) * (this.reduce ? 1 : Math.min(1, dt * 3.2))
    this.speed = Math.abs(this.dist - prev) / Math.max(dt, 0.001)

    // Câmera em cima da estrada, olhando um pouco à frente; acelerando, o campo de visão abre (sensação de velocidade)
    const t = Math.min(1, this.dist / this.length), ta = Math.min(1, (this.dist + AHEAD) / this.length)
    this.curve.getPointAt(t, this.v3); this.curve.getPointAt(ta, this.v4)
    this.camera.position.set(this.v3.x, this.v3.y + EYE, this.v3.z)
    this.camera.lookAt(this.v4.x, this.v4.y + EYE * 0.6, this.v4.z)
    const fov = 62 + Math.min(18, this.speed * 0.35)
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * 0.15; this.camera.updateProjectionMatrix() }

    // Portais: giram, pulsam e brilham ao serem atravessados
    for (const p of this.portals) {
      const d = this.distOfDay(p.day)
      const near = Math.max(0, 1 - Math.abs(d - this.dist) / 40)
      p.ring.rotation.z = time * (p.big ? 0.6 : 0.25)
      const spin = p.group.getObjectByName('spin')
      if (spin) spin.rotation.z = -time * 1.2
      p.flash = Math.max(0, p.flash - dt * 1.4)
      p.mat.opacity = 0.55 + near * 0.4 + p.flash * 0.5
      p.hmat.opacity = 0.1 + near * 0.15 + p.flash * 0.6
      const s = 1 + p.flash * 0.25 + Math.sin(time * 2 + p.index) * 0.02
      p.group.scale.setScalar(s)
      // Atravessou: brilho + faíscas (só passando para a frente)
      if (prev < d && this.dist >= d && p.index !== this.lastPassed) {
        p.flash = 1; this.lastPassed = p.index
        if (!this.reduce) this.burst(p)
        this.opts.onPass?.(p.index)
      }
    }

    for (const s of this.sparks) {
      s.life -= dt * 1.2
      const pos = s.pts.geometry.attributes.position as BufferAttribute
      for (let i = 0; i < s.vel.length; i += 3) {
        pos.array[i] += s.vel[i] * dt; pos.array[i + 1] += s.vel[i + 1] * dt; pos.array[i + 2] += s.vel[i + 2] * dt
        s.vel[i] *= 0.95; s.vel[i + 1] *= 0.95; s.vel[i + 2] *= 0.95
      }
      pos.needsUpdate = true
      ;(s.pts.material as PointsMaterial).opacity = Math.max(0, s.life)
    }
    for (const s of this.sparks.filter(x => x.life <= 0)) { this.scene.remove(s.pts); s.pts.geometry.dispose(); (s.pts.material as PointsMaterial).dispose() }
    this.sparks = this.sparks.filter(x => x.life > 0)

    this.renderer.render(this.scene, this.camera)

    const onFrame = this.opts.onFrame
    if (onFrame) {
      const labels: StopLabel[] = this.portals.map(p => {
        const ahead = this.distOfDay(p.day) - this.dist
        this.v3.copy(p.group.position).add(new Vector3(0, (p.big ? 3.4 : 2.7) + 0.9, 0)).project(this.camera)
        const visible = ahead > 1.5 && ahead < 90 && this.v3.z < 1
        return { index: p.index, x: (this.v3.x + 1) / 2 * this.W, y: (1 - this.v3.y) / 2 * this.H, scale: Math.max(0.55, Math.min(1.25, 14 / ahead)), visible }
      })
      onFrame(labels, this.day)
    }
  }
}

function dotSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}
