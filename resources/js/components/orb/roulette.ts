import {
  AmbientLight, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Scene,
  SphereGeometry, SRGBColorSpace, TorusGeometry, WebGLRenderer,
} from 'three'

/**
 * Roleta 3D da tarefa: uma roda com uma fatia por membro, borda dourada,
 * pinos e uma lingueta que bate em cada pino (o "tique").
 *
 * O giro é determinístico: com o ângulo inicial (th0) e a velocidade (w0), o
 * movimento é uma desaceleração suave de duração fixa (T, que depende da força):
 * th(t) = th0 + D·(1 − (1 − t/T)³), com D = w0·T/3, parando em th0 + D.
 * Por isso quem assiste ao vivo recebe só esses dois números e vê
 * o mesmo giro, parando no mesmo nome.
 */
export interface RouletteSlice { id: number; name: string; color: string }
interface RouletteOptions {
  /** Pode agarrar e girar com o mouse/dedo (quem está assistindo não pode). */
  interactive?: boolean
  onTick?: (speed: number) => void
  onLand?: (index: number) => void
  /** Giro começado aqui (botão ou arraste): para avisar o grupo. */
  onUserSpin?: (th0: number, w0: number) => void
}

// Duração do giro (s) e distância total: começa na velocidade w0 e para suave em T
const spinTime = (w0: number) => 4.8 + Math.min(3, Math.abs(w0) * 0.1)
const spinDist = (w0: number) => (w0 * spinTime(w0)) / 3
const R = 3            // raio das fatias
const TAU = Math.PI * 2
const norm = (a: number) => ((a % TAU) + TAU) % TAU

export class Roulette {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(35, 1, 0.1, 100)
  private root = new Group()
  private wheel = new Group()
  private slicesGroup = new Group()
  private pointerPivot = new Group()
  private sliceMats: MeshStandardMaterial[] = []
  private disposables: { dispose(): void }[] = []
  private sliceDisposables: { dispose(): void }[] = []
  private slices: RouletteSlice[] = []

  private theta = Math.PI / 2 - 0.3
  private spin: { t0: number; th0: number; w0: number } | null = null
  private landed = -1
  private lastIdx = -1
  private flap = 0
  private mx = 0; private my = 0
  private drag: { a: number; samples: { t: number; th: number }[] } | null = null
  private raf = 0; private last = performance.now(); private t = 0
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, slices: RouletteSlice[], private opts: RouletteOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'roulette-canvas'
    host.prepend(canvas)
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.camera.position.set(0, 0, 13.5)

    // Luz: ambiente + uma luz forte de cima e um brilho rosa de baixo
    this.scene.add(new AmbientLight('#ffffff', 0.7))
    const key = new DirectionalLight('#ffffff', 1.6); key.position.set(3, 6, 9)
    const rim = new PointLight('#ff5fa2', 40, 30); rim.position.set(-5, -4, 6)
    const fill = new PointLight('#7b4dff', 30, 30); fill.position.set(5, -2, 5)
    this.scene.add(key, rim, fill)

    // Halo atrás da roda
    const haloMat = new MeshBasicMaterial({ color: '#7b4dff', transparent: true, opacity: 0.16, depthWrite: false })
    const halo = new Mesh(new CircleGeometry(R + 1.3, 64), haloMat); halo.position.z = -0.6
    // Corpo: disco metálico + borda dourada
    const bodyMat = new MeshStandardMaterial({ color: '#1d1736', metalness: 0.6, roughness: 0.35 })
    const body = new Mesh(new CylinderGeometry(R + 0.22, R + 0.22, 0.5, 96), bodyMat); body.rotation.x = Math.PI / 2
    const goldMat = new MeshStandardMaterial({ color: '#ffcf6b', metalness: 0.9, roughness: 0.25, emissive: '#3a2400' })
    const rimRing = new Mesh(new TorusGeometry(R + 0.2, 0.1, 18, 180), goldMat); rimRing.position.z = 0.26
    // Miolo
    const hubMat = new MeshStandardMaterial({ color: '#7b4dff', metalness: 0.5, roughness: 0.3, emissive: '#2a1066' })
    const hub = new Mesh(new CylinderGeometry(0.62, 0.7, 0.42, 48), hubMat); hub.rotation.x = Math.PI / 2; hub.position.z = 0.42
    const cap = new Mesh(new SphereGeometry(0.34, 32, 32), goldMat); cap.position.z = 0.62
    this.wheel.add(halo, body, rimRing, this.slicesGroup, hub, cap)
    this.disposables.push(haloMat, bodyMat, goldMat, hubMat, halo.geometry, body.geometry, rimRing.geometry, hub.geometry, cap.geometry)

    // Lingueta no topo: gira num pivô e bate nos pinos
    const pMat = new MeshStandardMaterial({ color: '#ffffff', metalness: 0.3, roughness: 0.2, emissive: '#331a55' })
    const pointer = new Mesh(new ConeGeometry(0.34, 0.95, 32), pMat)
    pointer.rotation.z = Math.PI; pointer.position.y = -0.48
    const pinBall = new Mesh(new SphereGeometry(0.2, 24, 24), goldMat)
    this.pointerPivot.add(pointer, pinBall)
    this.pointerPivot.position.set(0, R + 0.95, 0.75)
    this.disposables.push(pMat, pointer.geometry, pinBall.geometry)

    this.root.add(this.wheel, this.pointerPivot)
    this.root.position.y = -0.3
    this.scene.add(this.root)

    this.setSlices(slices)
    this.bindPointer(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  get spinning() { return !!this.spin || !!this.drag }

  /** Troca quem está na roda (antes de girar). */
  setSlices(slices: RouletteSlice[]) {
    this.slices = slices
    for (const c of [...this.slicesGroup.children]) this.slicesGroup.remove(c)
    this.sliceDisposables.forEach(d => d.dispose()); this.sliceDisposables = []
    this.sliceMats = []
    this.landed = -1
    const n = Math.max(1, slices.length), s = TAU / n
    const pegGeo = new SphereGeometry(0.1, 16, 16)
    const pegMat = new MeshStandardMaterial({ color: '#ffe3a3', metalness: 0.9, roughness: 0.2 })
    const lineMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 })
    const lineGeo = new BoxGeometry(R, 0.03, 0.02)
    this.sliceDisposables.push(pegGeo, pegMat, lineMat, lineGeo)

    slices.forEach((sl, i) => {
      const a0 = i * s, mid = a0 + s / 2
      const mat = new MeshStandardMaterial({ color: sl.color, metalness: 0.15, roughness: 0.45, emissive: new Color(sl.color).multiplyScalar(0.12) })
      const geo = new CircleGeometry(R, 64, a0, s)
      const m = new Mesh(geo, mat); m.position.z = 0.27
      this.slicesGroup.add(m); this.sliceMats.push(mat); this.sliceDisposables.push(mat, geo)

      // Divisória e pino na borda
      const line = new Mesh(lineGeo, lineMat)
      line.position.set(Math.cos(a0) * R / 2, Math.sin(a0) * R / 2, 0.29); line.rotation.z = a0
      const peg = new Mesh(pegGeo, pegMat)
      peg.position.set(Math.cos(a0) * (R - 0.08), Math.sin(a0) * (R - 0.08), 0.36)
      this.slicesGroup.add(line, peg)

      // Nome escrito ao longo da fatia
      const tex = this.label(sl.name)
      const lm = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
      const lg = new PlaneGeometry(2.05, 0.51)
      const lab = new Mesh(lg, lm)
      lab.position.set(Math.cos(mid) * R * 0.6, Math.sin(mid) * R * 0.6, 0.31); lab.rotation.z = mid
      this.slicesGroup.add(lab); this.sliceDisposables.push(tex, lm, lg)
    })
    this.lastIdx = this.indexAt(this.theta)
  }

  /** Giro pelo botão: força sorteada (forte o bastante para dar várias voltas). */
  spinRandom() {
    if (this.spinning || this.slices.length < 2) return
    const w0 = (13 + Math.random() * 9) * (Math.random() < 0.5 ? -1 : 1)
    this.startSpin(this.theta, w0, true)
  }

  /** Giro vindo de outra pessoa (ao vivo): mesmo começo e força = mesmo resultado. */
  play(th0: number, w0: number) { this.startSpin(th0, w0, false) }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.sliceDisposables.forEach(d => d.dispose())
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private startSpin(th0: number, w0: number, mine: boolean) {
    this.landed = -1
    this.theta = th0
    if (this.reduce) {
      this.theta = th0 + spinDist(w0)
      this.land()
      if (mine) this.opts.onUserSpin?.(th0, w0)
      return
    }
    this.spin = { t0: performance.now(), th0, w0 }
    if (mine) this.opts.onUserSpin?.(th0, w0)
  }

  private land() {
    this.spin = null
    const i = this.indexAt(this.theta)
    this.landed = i
    this.opts.onLand?.(i)
  }

  /** Fatia embaixo da lingueta (no topo da roda). */
  private indexAt(theta: number) {
    const n = Math.max(1, this.slices.length)
    return Math.floor(norm(Math.PI / 2 - theta) / (TAU / n)) % n
  }

  private label(text: string) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128
    const g = c.getContext('2d')!
    const first = text.split(' ')[0]
    let size = 66
    g.font = `800 ${size}px "Bricolage Grotesque", "Geist", sans-serif`
    while (g.measureText(first).width > 440 && size > 30) { size -= 4; g.font = `800 ${size}px "Bricolage Grotesque", "Geist", sans-serif` }
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 10; g.shadowOffsetY = 3
    g.fillStyle = '#ffffff'
    g.fillText(first, 256, 66)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  private resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight
    if (!W || !H) return
    this.renderer.setSize(W, H, false)
    this.camera.aspect = W / H
    // Tela estreita: afasta a câmera para a roda inteira caber
    this.camera.position.z = W / H < 0.9 ? 13.5 / Math.max(0.55, W / H) * 0.9 : 13.5
    this.camera.updateProjectionMatrix()
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    const angleOf = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return Math.atan2(-(e.clientY - (r.top + r.height * 0.52)), e.clientX - (r.left + r.width / 2))
    }
    on('pointermove', e => {
      const r = canvas.getBoundingClientRect()
      this.mx = ((e.clientX - r.left) / r.width) * 2 - 1; this.my = ((e.clientY - r.top) / r.height) * 2 - 1
      const d = this.drag
      if (!d) return
      const a = angleOf(e)
      let da = a - d.a
      if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU
      d.a = a; this.theta += da
      const now = performance.now()
      d.samples.push({ t: now, th: this.theta })
      while (d.samples.length > 2 && now - d.samples[0].t > 90) d.samples.shift()
    })
    on('pointerleave', () => { this.mx = 0; this.my = 0 })
    on('pointerdown', e => {
      if (!this.opts.interactive || this.spin || this.slices.length < 2) return
      this.landed = -1
      this.drag = { a: angleOf(e), samples: [{ t: performance.now(), th: this.theta }] }
      try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ }
    })
    const release = () => {
      const d = this.drag
      if (!d) return
      this.drag = null
      const first = d.samples[0], lastS = d.samples[d.samples.length - 1]
      const dt = (lastS.t - first.t) / 1000
      const w = dt > 0 ? (lastS.th - first.th) / dt : 0
      // Empurrão fraco não conta; forte demais é limitado (para a roda não "teletransportar")
      if (Math.abs(w) < 2) return
      const w0 = Math.sign(w) * Math.min(26, Math.max(11, Math.abs(w)))
      this.startSpin(this.theta, w0, true)
    }
    on('pointerup', release)
    on('pointercancel', release)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt
    if (this.spin) {
      const { t0, th0, w0 } = this.spin
      const el = (now - t0) / 1000
      const T = spinTime(w0), k = Math.min(1, el / T)
      this.theta = th0 + spinDist(w0) * (1 - Math.pow(1 - k, 3))
      if (k >= 1) { this.theta = th0 + spinDist(w0); this.land() }
    }

    // Tique: a lingueta bate a cada pino que passa
    const idx = this.indexAt(this.theta)
    if (idx !== this.lastIdx) {
      const sp = this.spin, k = sp ? Math.min(1, (now - sp.t0) / 1000 / spinTime(sp.w0)) : 1
      const speed = sp ? Math.abs(sp.w0) * (1 - k) ** 2 : 4
      this.flap = Math.min(0.55, 0.18 + speed * 0.03) * (Math.sign(this.spin?.w0 ?? 1) || 1)
      this.opts.onTick?.(speed)
      this.lastIdx = idx
    }
    this.flap *= Math.pow(0.0008, dt) // volta rápido para o lugar
    this.pointerPivot.rotation.z = this.flap

    this.wheel.rotation.z = this.theta
    // Leve inclinação 3D que segue o mouse
    this.root.rotation.x += ((-0.16 + this.my * 0.12) - this.root.rotation.x) * 0.08
    this.root.rotation.y += ((this.mx * 0.22) - this.root.rotation.y) * 0.08

    // Fatia sorteada brilha; as outras apagam um pouco
    this.sliceMats.forEach((m, i) => {
      const win = this.landed === i, dim = this.landed >= 0 && !win
      const target = win ? 3 + Math.sin(this.t * 6) * 1.5 : dim ? 0.3 : 1
      m.emissiveIntensity += (target - m.emissiveIntensity) * 0.15
      m.color.set(this.slices[i].color)
      if (dim) m.color.multiplyScalar(0.4)
    })

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
}
