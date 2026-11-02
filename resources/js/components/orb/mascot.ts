import {
  AmbientLight, BufferAttribute, CanvasTexture, CircleGeometry, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, PerspectiveCamera, PointLight, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial,
  SRGBColorSpace, TorusGeometry, Vector2, WebGLRenderer,
} from 'three'

/**
 * Mascote do grupo: uma bolinha 3D com olhos que seguem o mouse pela tela
 * inteira, pisca sozinha e muda de humor conforme o projeto:
 *  - happy: sorriso, bochechas e pulinhos (alguém concluiu algo há pouco);
 *  - worried: sobrancelhas tortas e gota de suor (tarefas atrasadas);
 *  - sleepy: olhos pesados e "z" subindo (grupo parado há dias);
 *  - neutral.
 * Reações: cheer() (salto com giro), surprise() (olhos arregalados) e o
 * cutucão (clique: balança como gelatina e chama onPoke).
 */
export type MascotMood = 'neutral' | 'happy' | 'worried' | 'sleepy'
interface MascotOptions { onPoke?: () => void }

export class Mascot {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.1, 50)
  private root = new Group()
  private body: Mesh
  private eyes: { white: Mesh; pupil: Mesh; shine: Mesh; brow: Mesh; group: Group }[] = []
  private mouthSmile: Mesh; private mouthO: Mesh; private mouthLine: Mesh
  private cheeks: Mesh[] = []
  private drop: Mesh
  private zs: Sprite[] = []
  private shadow: Mesh
  private disposables: { dispose(): void }[] = []
  private mood: MascotMood = 'neutral'
  private look = new Vector2(); private lookT = new Vector2()
  private squash = 0; private squashV = 0
  private hop = 0; private hopV = 0
  private spin = 0; private spinT = 0
  private blink = 0; private nextBlink = 2
  private surprised = 0
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: MascotOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'mascot-canvas'
    host.prepend(canvas)
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.camera.position.set(0, 0.35, 6.2)
    this.camera.lookAt(0, 0.1, 0)

    this.scene.add(new AmbientLight('#ffffff', 0.9))
    const key = new DirectionalLight('#ffffff', 2.2); key.position.set(2, 4, 5)
    const rim = new PointLight('#ff5fa2', 18, 12); rim.position.set(-3, -1, 2)
    this.scene.add(key, rim)

    // Corpo: degradê violeta → rosa (cor por vértice) e acabamento de bala de goma
    const bg = new SphereGeometry(1, 64, 64)
    const pos = bg.attributes.position, col = new Float32Array(pos.count * 3)
    const top = new Color('#8b5cff'), bottom = new Color('#ff6fb1'), c = new Color()
    for (let i = 0; i < pos.count; i++) {
      c.copy(bottom).lerp(top, (pos.getY(i) + 1) / 2)
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    bg.setAttribute('color', new BufferAttribute(col, 3))
    const bm = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.6, sheenColor: new Color('#ffd1ec') })
    this.body = new Mesh(bg, bm)
    this.root.add(this.body)
    this.disposables.push(bg, bm)

    // Olhos (branco + pupila + brilho) e sobrancelhas
    const white = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.2, clearcoat: 1 })
    const black = new MeshBasicMaterial({ color: '#1a1030' })
    const shineM = new MeshBasicMaterial({ color: '#ffffff' })
    const browM = new MeshBasicMaterial({ color: '#3b1f6e' })
    const eg = new SphereGeometry(0.24, 32, 32), pg = new SphereGeometry(0.12, 24, 24), sg = new SphereGeometry(0.04, 12, 12)
    const browG = new TorusGeometry(0.16, 0.035, 8, 24, Math.PI * 0.8)
    this.disposables.push(white, black, shineM, browM, eg, pg, sg, browG)
    for (const side of [-1, 1]) {
      const group = new Group()
      group.position.set(side * 0.36, 0.2, 0.82)
      const w = new Mesh(eg, white); w.scale.set(1, 1.12, 0.6)
      const p = new Mesh(pg, black); p.position.z = 0.12
      const s = new Mesh(sg, shineM); s.position.set(0.05, 0.06, 0.2)
      const brow = new Mesh(browG, browM)
      brow.position.set(0, 0.38, 0.05); brow.rotation.z = Math.PI * 0.1
      group.add(w, p, s, brow)
      this.root.add(group)
      this.eyes.push({ white: w, pupil: p, shine: s, brow, group })
    }

    // Bocas (uma visível por vez): sorriso, "O" de surpresa e linha (sono/neutro)
    const mouthM = new MeshBasicMaterial({ color: '#3b1f6e' })
    const smileG = new TorusGeometry(0.2, 0.04, 8, 32, Math.PI)
    this.mouthSmile = new Mesh(smileG, mouthM); this.mouthSmile.position.set(0, -0.16, 0.95); this.mouthSmile.rotation.z = Math.PI
    const oG = new TorusGeometry(0.09, 0.035, 8, 24)
    this.mouthO = new Mesh(oG, mouthM); this.mouthO.position.set(0, -0.22, 0.95)
    const lineG = new TorusGeometry(0.12, 0.03, 8, 24, Math.PI * 0.35)
    this.mouthLine = new Mesh(lineG, mouthM); this.mouthLine.position.set(0, -0.18, 0.96); this.mouthLine.rotation.z = Math.PI + Math.PI * 0.325
    this.root.add(this.mouthSmile, this.mouthO, this.mouthLine)
    this.disposables.push(mouthM, smileG, oG, lineG)

    // Bochechas
    const cheekM = new MeshBasicMaterial({ color: '#ff8fc0', transparent: true, opacity: 0 })
    const cheekG = new CircleGeometry(0.13, 24)
    for (const side of [-1, 1]) {
      const ch = new Mesh(cheekG, cheekM); ch.position.set(side * 0.6, -0.08, 0.8); ch.rotation.y = side * 0.55
      this.root.add(ch); this.cheeks.push(ch)
    }
    this.disposables.push(cheekM, cheekG)

    // Gota de suor (preocupado)
    const dropM = new MeshPhysicalMaterial({ color: '#7dd3fc', roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0 })
    const dropG = new SphereGeometry(0.1, 16, 16)
    this.drop = new Mesh(dropG, dropM); this.drop.scale.set(1, 1.5, 1)
    this.root.add(this.drop)
    this.disposables.push(dropM, dropG)

    // "z" de sono
    const zt = zTexture()
    for (let i = 0; i < 3; i++) {
      const m = new SpriteMaterial({ map: zt, transparent: true, opacity: 0, depthWrite: false })
      const s = new Sprite(m); s.scale.setScalar(0.35)
      this.scene.add(s); this.zs.push(s); this.disposables.push(m)
    }
    this.disposables.push(zt)

    // Sombra no chão
    const shM = new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })
    const shG = new RingGeometry(0, 0.9, 32)
    this.shadow = new Mesh(shG, shM); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = -1.08; this.shadow.scale.set(1, 0.6, 1)
    this.scene.add(this.shadow)
    this.disposables.push(shM, shG)

    this.scene.add(this.root)
    this.bindInput(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  setMood(m: MascotMood) { this.mood = m }
  /** Comemoração: salto com giro. */
  cheer() { this.hopV = 5.5; this.spinT += Math.PI * 2; this.squashV -= 6 }
  /** Surpresa: olhos arregalados e boca em "O" por um instante. */
  surprise() { this.surprised = 1.6; this.hopV = 3 }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.disposables.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight
    if (!W || !H) return
    this.renderer.setSize(W, H, false)
    this.camera.aspect = W / H
    this.camera.updateProjectionMatrix()
  }

  private bindInput(canvas: HTMLCanvasElement) {
    // Os olhos seguem o mouse pela tela inteira
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.45)
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260)
      this.lookT.set((dx / d) * k, (-dy / d) * k)
    }
    addEventListener('pointermove', onMove, { passive: true })
    this.off.push(() => removeEventListener('pointermove', onMove))
    const onClick = (e: MouseEvent) => {
      e.preventDefault(); e.stopPropagation()
      this.squashV += 9; this.hopV = Math.max(this.hopV, 2.5)
      this.opts.onPoke?.()
    }
    canvas.addEventListener('click', onClick)
    this.off.push(() => canvas.removeEventListener('click', onClick))
  }

  private loop = (now: number) => {
    const dt = Math.min(0.04, (now - this.last) / 1000); this.last = now
    this.t += dt
    if (!this.reduce) this.step(dt)
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }

  private step(dt: number) {
    const t = this.t, mood = this.mood
    this.surprised = Math.max(0, this.surprised - dt)
    const sur = this.surprised > 0

    // Molas: amassado (gelatina), pulo e giro
    this.squashV += (-this.squash * 90 - this.squashV * 7) * dt; this.squash += this.squashV * dt
    if (mood === 'happy' && this.hop <= 0.001 && Math.sin(t * 2.6) > 0.995) this.hopV = 2.6 // pulinhos de alegria
    this.hopV -= 14 * dt; this.hop += this.hopV * dt
    if (this.hop < 0) { if (this.hopV < -2) this.squashV += this.hopV * 1.2; this.hop = 0; this.hopV = 0 }
    this.spin += (this.spinT - this.spin) * Math.min(1, dt * 5)

    const breathe = Math.sin(t * (mood === 'sleepy' ? 1.2 : 2.2)) * (mood === 'sleepy' ? 0.045 : 0.025)
    const sq = this.squash
    this.root.scale.set(1 + sq * 0.5 - breathe * 0.5, 1 - sq + breathe, 1 + sq * 0.5)
    const shake = mood === 'worried' ? Math.sin(t * 40) * 0.015 * (Math.sin(t * 1.3) > 0.6 ? 1 : 0) : 0
    this.root.position.set(shake, this.hop * 0.45 + (mood === 'sleepy' ? -0.05 : 0), 0)

    // Olhar segue o mouse; o corpo vira um pouquinho junto
    this.look.lerp(this.lookT, Math.min(1, dt * 8))
    this.root.rotation.y = this.look.x * 0.35 + this.spin
    this.root.rotation.x = -this.look.y * 0.18 + (mood === 'sleepy' ? 0.12 : 0)
    this.root.rotation.z = mood === 'sleepy' ? Math.sin(t * 0.6) * 0.06 : 0

    // Piscar (e olhos pesados com sono / arregalados na surpresa)
    this.nextBlink -= dt
    if (this.nextBlink <= 0) { this.blink = 1; this.nextBlink = 2 + Math.random() * 3 }
    this.blink = Math.max(0, this.blink - dt * 7)
    const blinkK = this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2
    const open = sur ? 1.3 : mood === 'sleepy' ? 0.28 + Math.max(0, Math.sin(t * 0.7)) * 0.15 : mood === 'happy' ? 0.85 : 1
    for (const [i, e] of this.eyes.entries()) {
      const side = i === 0 ? -1 : 1
      e.group.scale.set(sur ? 1.15 : 1, Math.max(0.06, open * (1 - blinkK * 0.94)), 1)
      e.pupil.position.set(this.look.x * 0.09, this.look.y * 0.08, 0.12)
      e.shine.position.set(0.05 + this.look.x * 0.09, 0.06 + this.look.y * 0.08, 0.2)
      // Sobrancelha: preocupada (inclinada para dentro e para cima), surpresa (alta), normal
      const tilt = mood === 'worried' ? side * -0.45 : sur ? 0 : side * 0.12
      e.brow.rotation.z = Math.PI * 0.1 + tilt
      e.brow.position.y = (sur ? 0.5 : mood === 'worried' ? 0.42 : 0.38) / Math.max(0.3, e.group.scale.y)
      e.brow.visible = mood !== 'sleepy'
    }

    // Boca
    this.mouthSmile.visible = !sur && (mood === 'happy' || mood === 'neutral')
    this.mouthSmile.scale.set(mood === 'happy' ? 1.15 : 0.75, mood === 'happy' ? 1 : 0.55, 1)
    this.mouthO.visible = sur || mood === 'worried'
    this.mouthO.scale.setScalar(sur ? 1.3 : 0.8 + Math.sin(t * 6) * 0.05)
    this.mouthLine.visible = !sur && mood === 'sleepy'

    // Bochechas e gota de suor
    const cheekOp = mood === 'happy' || sur ? 0.65 : 0
    for (const ch of this.cheeks) (ch.material as MeshBasicMaterial).opacity += (cheekOp - (ch.material as MeshBasicMaterial).opacity) * 0.1
    const dm = this.drop.material as MeshPhysicalMaterial
    dm.opacity += ((mood === 'worried' ? 0.9 : 0) - dm.opacity) * 0.1
    const fall = (t * 0.5) % 1
    this.drop.position.set(0.78, 0.55 - fall * 0.5, 0.55)

    // "z" de sono subindo
    this.zs.forEach((z, i) => {
      const k = (t * 0.35 + i / 3) % 1
      z.position.set(0.7 + k * 0.6, 0.8 + k * 1.1, 0.3)
      ;(z.material as SpriteMaterial).opacity = mood === 'sleepy' ? Math.sin(k * Math.PI) * 0.9 : 0
      z.scale.setScalar(0.22 + k * 0.25)
    })

    // Sombra encolhe quando ele pula
    const s = 1 - Math.min(0.5, this.hop * 0.35)
    this.shadow.scale.set(s, s * 0.6, 1)
    ;(this.shadow.material as MeshBasicMaterial).opacity = 0.25 * s
  }
}

function zTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  g.font = '800 52px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#c4b5ff'; g.fillText('z', 32, 34)
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace
  return tex
}
