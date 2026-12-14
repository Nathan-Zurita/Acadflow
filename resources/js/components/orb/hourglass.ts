import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PerspectiveCamera, Plane, PMREMGenerator, PointLight, Points, PointsMaterial, RepeatWrapping, Scene, SRGBColorSpace,
  TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Ampulheta 3D do Pomodoro: vidro de verdade (refração), moldura com
 * pilares dourados e areia que escorre conforme o tempo passa.
 *
 * A areia é medida por VOLUME: o bulbo é curvo, então a altura da areia não
 * desce em linha reta; com uma tabela de volume por altura, a areia de cima
 * e a de baixo sempre somam o mesmo e batem com o tempo que falta. Em cima, a
 * superfície afunda num funil; embaixo, cresce um montinho. Enquanto conta,
 * centenas de grãos caem pelo gargalo.
 *
 * Arrastar para os lados gira a ampulheta; arrastar para cima ou para baixo
 * vira ela (onFlip). Quando a fase muda, chame flip(): ela dá meia-volta.
 */
export type HourglassPhase = 'work' | 'short-break' | 'long-break'
interface HourglassOptions { onFlip?: () => void }

const H = 1.9          // altura de cada bulbo (do gargalo até a ponta)
const NECK = 0.075     // raio do gargalo
const R = 1.0          // raio máximo do bulbo
const FILL = 1.2       // até onde a areia sobe no bulbo cheio
const SHRINK = 0.93    // a areia fica um pouco para dentro do vidro
const STEPS = 240
const GRAINS = 420
const SAND: Record<HourglassPhase, string> = { work: '#f6b86b', 'short-break': '#5eead4', 'long-break': '#86efac' }

/** Raio do vidro a uma distância t do gargalo (0 a H). */
function glassR(t: number) {
  const s = Math.min(1, Math.max(0, t / H))
  return NECK + (R - NECK) * Math.pow(Math.sin(Math.PI * Math.min(s, 0.985)), 0.62)
}
const sandR = (t: number) => glassR(t) * SHRINK

// Volume acumulado de areia do gargalo (t=0) até t
const dt = H / STEPS
const vol: number[] = [0]
for (let i = 1; i <= STEPS; i++) { const t = (i - 0.5) * dt; vol.push(vol[i - 1] + Math.PI * sandR(t) ** 2 * dt) }
const volAt = (t: number) => { const f = Math.min(STEPS, Math.max(0, t / dt)), i = Math.floor(f); return i >= STEPS ? vol[STEPS] : vol[i] + (vol[i + 1] - vol[i]) * (f - i) }
const TOTAL = volAt(FILL)
/** Altura t (a partir do gargalo) onde o volume acumulado chega a v. */
function heightFor(v: number) {
  let lo = 0, hi = H
  for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (volAt(m) < v) lo = m; else hi = m }
  return (lo + hi) / 2
}

export class Hourglass {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.1, 100)
  private glassGroup = new Group()
  private disposables: { dispose(): void }[] = []
  private sandMats: MeshStandardMaterial[] = []
  private topClip = new Plane(new Vector3(0, -1, 0), 0); private topLocal = new Plane(new Vector3(0, -1, 0), 0)
  private botClip = new Plane(new Vector3(0, -1, 0), 0); private botLocal = new Plane(new Vector3(0, -1, 0), 0)
  private funnel: Mesh; private mound: Mesh; private stream: Mesh
  private grains: Points; private grainY = new Float32Array(GRAINS); private grainV = new Float32Array(GRAINS)
  private glow: PointLight
  private sandColor = new Color(SAND.work); private sandTarget = new Color(SAND.work)

  private progress = 0; private shown = 0; private running = false
  private flipT = -1
  private spin = 0; private spinV = 0.15
  private drag: { x: number; y: number; last: number; flipped: boolean } | null = null
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: HourglassOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'hourglass-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.localClippingEnabled = true

    // Reflexos do vidro: um "estúdio" de luz em volta
    const pmrem = new PMREMGenerator(this.renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environment = env
    pmrem.dispose()
    this.disposables.push(env)
    this.scene.add(new AmbientLight('#ffffff', 0.35))
    const key = new DirectionalLight('#ffffff', 1.4); key.position.set(3, 5, 6)
    const rim = new PointLight('#a78bfa', 18, 20); rim.position.set(-4, 2, -3)
    this.glow = new PointLight(SAND.work, 6, 6); this.glow.position.set(0, -1.4, 0)
    this.scene.add(key, rim)

    // Vidro (os dois bulbos num perfil só)
    const prof: Vector2[] = []
    for (let i = 0; i <= 160; i++) { const y = -H + (2 * H * i) / 160; prof.push(new Vector2(glassR(Math.abs(y)) + 0.02, y)) }
    const glassGeo = new LatheGeometry(prof, 96)
    // Vidro transparente que só reflete a luz (a refração de verdade fica leitosa sobre fundo transparente)
    const glassMat = new MeshPhysicalMaterial({ color: '#e9e2ff', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6, depthWrite: false, side: DoubleSide })
    const glass = new Mesh(glassGeo, glassMat)
    this.disposables.push(glassGeo, glassMat)

    // Areia: textura de grãos (pontinhos claros e escuros) também usada como relevo
    const grainTex = this.grainTexture()
    const sandMat = (plane: Plane) => {
      const m = new MeshStandardMaterial({ color: SAND.work, roughness: 0.95, metalness: 0, map: grainTex, bumpMap: grainTex, bumpScale: 0.6, side: DoubleSide, clippingPlanes: [plane] })
      this.sandMats.push(m); this.disposables.push(m)
      return m
    }
    const topProf: Vector2[] = [], botProf: Vector2[] = [new Vector2(0, -H + 0.02)]
    for (let i = 0; i <= 120; i++) { const t = (H * i) / 120; topProf.push(new Vector2(sandR(t), t)) }
    for (let i = 120; i >= 0; i--) { const t = (H * i) / 120; botProf.push(new Vector2(sandR(t), -t)) }
    const topGeo = new LatheGeometry(topProf, 64), botGeo = new LatheGeometry(botProf, 64)
    const topSand = new Mesh(topGeo, sandMat(this.topClip)), botSand = new Mesh(botGeo, sandMat(this.botClip))
    // Funil (em cima, ponta para baixo) e montinho (embaixo, ponta para cima)
    const coneGeo = new ConeGeometry(1, 1, 64, 1, true)
    const capMat = new MeshStandardMaterial({ color: SAND.work, roughness: 0.95, map: grainTex, bumpMap: grainTex, bumpScale: 0.6, side: DoubleSide })
    this.sandMats.push(capMat)
    this.funnel = new Mesh(coneGeo, capMat); this.funnel.rotation.x = Math.PI
    this.mound = new Mesh(coneGeo, capMat)
    this.disposables.push(grainTex, topGeo, botGeo, coneGeo, capMat)

    // Fio de areia caindo + grãos soltos
    const streamGeo = new CylinderGeometry(0.028, 0.04, 1, 10, 1, true)
    const streamMat = new MeshStandardMaterial({ color: SAND.work, roughness: 0.8, transparent: true, opacity: 0.85 })
    this.sandMats.push(streamMat)
    this.stream = new Mesh(streamGeo, streamMat)
    const gGeo = new BufferGeometry()
    gGeo.setAttribute('position', new BufferAttribute(new Float32Array(GRAINS * 3), 3))
    const gMat = new PointsMaterial({ color: SAND.work, size: 0.1, transparent: true, opacity: 0.95, depthWrite: false })
    this.grains = new Points(gGeo, gMat); this.grains.frustumCulled = false
    for (let i = 0; i < GRAINS; i++) { this.grainY[i] = -Math.random() * 1.5; this.grainV[i] = Math.random() * 2 }
    const sparkMat = new PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false })
    const sparks = new Points(gGeo, sparkMat); sparks.frustumCulled = false
    this.disposables.push(streamGeo, streamMat, gGeo, gMat, sparkMat)

    // Moldura: tampas de laca roxa com aro dourado e três pilares
    const gold = new MeshPhysicalMaterial({ color: '#ffcf6b', metalness: 1, roughness: 0.22, clearcoat: 0.6 })
    const lacquer = new MeshPhysicalMaterial({ color: '#2b1b52', metalness: 0.3, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 })
    const capGeo = new CylinderGeometry(1.34, 1.34, 0.18, 72)
    const rimGeo = new TorusGeometry(1.34, 0.035, 12, 96)
    const frame = new Group()
    for (const s of [-1, 1]) {
      const cap = new Mesh(capGeo, lacquer); cap.position.y = s * (H + 0.09)
      const r1 = new Mesh(rimGeo, gold); r1.rotation.x = Math.PI / 2; r1.position.y = s * (H + 0.09) + 0.09
      const r2 = r1.clone(); r2.position.y = s * (H + 0.09) - 0.09
      frame.add(cap, r1, r2)
    }
    const pillarGeo = new CylinderGeometry(0.05, 0.05, 2 * H + 0.1, 20)
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 6
      const p = new Mesh(pillarGeo, gold); p.position.set(Math.cos(a) * 1.17, 0, Math.sin(a) * 1.17)
      frame.add(p)
    }
    this.disposables.push(gold, lacquer, capGeo, rimGeo, pillarGeo)

    this.glassGroup.add(topSand, botSand, this.funnel, this.mound, this.stream, this.grains, sparks, glass, frame, this.glow)
    this.scene.add(this.glassGroup)

    this.bindPointer(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Quanto do tempo já passou (0 a 1), se está contando e a fase (muda a cor da areia). */
  set(progress: number, running: boolean, phase: HourglassPhase) {
    this.progress = Math.min(1, Math.max(0, progress))
    this.running = running
    this.sandTarget.set(SAND[phase])
  }

  /** Meia-volta (troca de fase): a areia que estava embaixo passa a ficar em cima. */
  flip() {
    if (this.reduce) { this.shown = this.progress; return }
    if (this.flipT >= 0) return // já está virando
    this.flipT = 0
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private grainTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 9000; i++) {
      const v = 150 + Math.floor(Math.random() * 105)
      g.fillStyle = `rgb(${v},${v},${v})`
      g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5)
    }
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping; tex.repeat.set(3, 3)
    return tex
  }

  private resize() {
    const W = this.host.clientWidth, Hh = this.host.clientHeight
    if (!W || !Hh) return
    this.renderer.setSize(W, Hh, false)
    this.camera.aspect = W / Hh
    // Cabe a ampulheta inteira (altura e largura)
    const half = H + 0.45, halfW = 1.6
    const fov = (this.camera.fov * Math.PI) / 360
    const dist = Math.max(half / Math.tan(fov), halfW / (Math.tan(fov) * this.camera.aspect)) * 1.08
    this.camera.position.set(0, dist * 0.12, dist)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    on('pointerdown', e => {
      this.drag = { x: e.clientX, y: e.clientY, last: e.clientX, flipped: false }
      try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    on('pointermove', e => {
      const d = this.drag
      if (!d) return
      // Para os lados: gira; para cima/baixo (bem mais que para os lados): vira
      this.spinV = (e.clientX - d.last) * 0.012 / 0.016
      this.spin += (e.clientX - d.last) * 0.012
      d.last = e.clientX
      if (!d.flipped && Math.abs(e.clientY - d.y) > 60 && Math.abs(e.clientY - d.y) > Math.abs(e.clientX - d.x) * 1.5) {
        d.flipped = true
        this.opts.onFlip?.()
      }
    })
    const end = () => { this.drag = null }
    on('pointerup', end); on('pointercancel', end)
  }

  private loop = (now: number) => {
    const dts = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dts

    // Giro: inércia ao soltar e voltinha lenta sozinha
    if (!this.drag) { this.spinV += (0.15 - this.spinV) * Math.min(1, dts * 1.5); this.spin += this.spinV * dts }
    this.glassGroup.rotation.y = this.spin

    // Meia-volta
    if (this.flipT >= 0) {
      this.flipT = Math.min(1, this.flipT + dts / 1.1)
      const k = this.flipT, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
      this.glassGroup.rotation.z = Math.PI * e
      this.glassGroup.position.y = Math.sin(Math.PI * k) * 0.35
      if (this.flipT >= 1) { this.flipT = -1; this.glassGroup.rotation.z = 0; this.glassGroup.position.y = 0; this.shown = this.progress }
    } else {
      this.shown += (this.progress - this.shown) * Math.min(1, dts * 4)
      this.glassGroup.position.y = this.reduce ? 0 : Math.sin(this.t * 0.9) * 0.04
    }

    // Cor da areia (troca suave entre foco e pausa)
    this.sandColor.lerp(this.sandTarget, Math.min(1, dts * 2))
    for (const m of this.sandMats) m.color.copy(this.sandColor)
    ;(this.grains.material as PointsMaterial).color.copy(this.sandColor)
    this.glow.color.copy(this.sandColor)

    // Níveis pela tabela de volume
    const up = 1 - this.shown
    const tTop = heightFor(up * TOTAL)                       // em cima: do gargalo para cima
    const dBot = H - heightFor(vol[STEPS] - this.shown * TOTAL) // embaixo: do fundo para cima
    const yBot = -H + dBot
    this.topLocal.constant = tTop; this.botLocal.constant = yBot
    this.glassGroup.updateMatrixWorld()
    this.topClip.copy(this.topLocal).applyMatrix4(this.glassGroup.matrixWorld)
    this.botClip.copy(this.botLocal).applyMatrix4(this.glassGroup.matrixWorld)

    // Funil em cima (afunda mais quando está escorrendo) e montinho embaixo
    const rTop = sandR(tTop), fd = up > 0.002 ? Math.min(0.28, rTop * 0.35) * (this.running ? 1 : 0.7) : 0
    this.funnel.visible = up > 0.002
    this.funnel.scale.set(rTop, Math.max(0.001, fd), rTop)
    this.funnel.position.y = tTop - fd / 2
    const rBot = sandR(H - dBot), mh = this.shown > 0.002 ? Math.min(0.32, rBot * 0.4) : 0
    this.mound.visible = this.shown > 0.002
    this.mound.scale.set(rBot, Math.max(0.001, mh), rBot)
    this.mound.position.y = yBot + mh / 2
    this.glow.position.y = yBot + 0.2
    this.glow.intensity = 2 + this.shown * 8

    // Fio de areia e grãos caindo (só enquanto conta e ainda tem areia em cima)
    const pour = this.running && this.flipT < 0 && up > 0.002 && !this.reduce
    const pileTop = yBot + mh
    const len = Math.max(0.01, -0.02 - pileTop)
    this.stream.visible = pour
    this.stream.scale.set(1, len, 1); this.stream.position.y = -0.02 - len / 2
    const pos = this.grains.geometry.attributes.position as BufferAttribute
    for (let i = 0; i < GRAINS; i++) {
      if (pour) {
        this.grainV[i] += 9.8 * dts * 0.35
        this.grainY[i] -= this.grainV[i] * dts
        if (this.grainY[i] < pileTop) { this.grainY[i] = -0.02 - Math.random() * 0.1; this.grainV[i] = Math.random() * 0.6 }
        const spread = 0.012 + (-0.02 - this.grainY[i]) * 0.012
        pos.setXYZ(i, Math.sin(i * 12.9898) * spread, this.grainY[i], Math.cos(i * 78.233) * spread)
      } else pos.setXYZ(i, 0, -999, 0)
    }
    pos.needsUpdate = true

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
}
