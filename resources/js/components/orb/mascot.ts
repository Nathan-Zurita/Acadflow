import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AmbientLight, CanvasTexture, CircleGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  PerspectiveCamera, PointLight, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  TorusGeometry, Vector2, WebGLRenderer, type BufferGeometry, type Material,
} from 'three'
import { buildRig, type MascotKind, type Rig } from './mascotRigs'

/**
 * Mascote do grupo: um personagem 3D (bolinha, dino, gatinho… ver mascotRigs)
 * com olhos que seguem o mouse pela tela inteira, pisca sozinho e muda de
 * humor conforme o projeto:
 *  - happy: sorriso, bochechas e pulinhos (alguém concluiu algo há pouco);
 *  - worried: sobrancelhas tortas e gota de suor (tarefas atrasadas);
 *  - sleepy: olhos pesados e "z" subindo (grupo parado há dias);
 *  - neutral.
 * Reações: cheer() (salto com giro), surprise() (olhos arregalados) e o
 * cutucão (clique: balança como gelatina e chama onPoke).
 */
export type MascotMood = 'neutral' | 'happy' | 'worried' | 'sleepy'
export type { MascotKind } from './mascotRigs'
interface MascotOptions { kind?: MascotKind; onPoke?: () => void; interactive?: boolean }

export interface Face {
  eyes: { pupil: Mesh; shine: Mesh; brow: Mesh; group: Group }[]
  smile: Mesh; o: Mesh; line: Mesh
  cheeks: Mesh[]; drop: Mesh
  disposables: (BufferGeometry | Material)[]
}

export class Mascot {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.1, 50)
  private root = new Group()
  private rig!: Rig
  private face!: Face
  private zs: Sprite[] = []
  private zTex = zTexture()
  private shadow: Mesh
  private shared: (BufferGeometry | Material)[] = []
  private mood: MascotMood = 'neutral'
  private look = new Vector2(); private lookT = new Vector2()
  private squash = 0; private squashV = 0
  private hop = 0; private hopV = 0
  private spin = 0; private spinT = 0
  private cheerT = 0
  private blink = 0; private nextBlink = 2
  private surprised = 0
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: MascotOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'mascot-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.camera.position.set(0, 0.35, 6.4)
    this.camera.lookAt(0, 0.1, 0)

    this.scene.add(new AmbientLight('#ffffff', 0.95))
    const key = new DirectionalLight('#ffffff', 2.2); key.position.set(2, 4, 5)
    const rim = new PointLight('#ff5fa2', 18, 12); rim.position.set(-3, -1, 2)
    this.scene.add(key, rim)

    // "z" de sono
    for (let i = 0; i < 3; i++) {
      const m = new SpriteMaterial({ map: this.zTex, transparent: true, opacity: 0, depthWrite: false })
      const s = new Sprite(m); s.scale.setScalar(0.35)
      this.scene.add(s); this.zs.push(s); this.shared.push(m)
    }
    // Sombra no chão
    const shM = new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })
    const shG = new RingGeometry(0, 0.9, 32)
    this.shadow = new Mesh(shG, shM); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = -1.12; this.shadow.scale.set(1, 0.6, 1)
    this.scene.add(this.shadow)
    this.shared.push(shM, shG)

    this.scene.add(this.root)
    this.setKind(opts.kind ?? 'bolinha')
    if (opts.interactive !== false) this.bindInput(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Troca de personagem (mantém humor e olhar). */
  setKind(kind: MascotKind) {
    if (this.rig) {
      this.root.remove(this.rig.body)
      this.rig.disposables.forEach(d => d.dispose())
      this.face.disposables.forEach(d => d.dispose())
    }
    this.rig = buildRig(kind)
    this.root.add(this.rig.body)
    this.face = buildFace(this.rig)
  }

  setMood(m: MascotMood) { this.mood = m }
  /** Comemoração: salto com giro. */
  cheer() { this.hopV = 5.5; this.spinT += Math.PI * 2; this.squashV -= 6; this.cheerT = 1.4 }
  /** Surpresa: olhos arregalados e boca em "O" por um instante. */
  surprise() { this.surprised = 1.6; this.hopV = 3 }

  /** Foto do personagem agora (PNG), para miniaturas. */
  snapshot(): string {
    this.step(0.016)
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.rig.disposables.forEach(d => d.dispose())
    this.face.disposables.forEach(d => d.dispose())
    this.shared.forEach(d => d.dispose())
    this.zTex.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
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
    const t = this.t, mood = this.mood, face = this.face, spec = this.rig.face
    this.surprised = Math.max(0, this.surprised - dt)
    this.cheerT = Math.max(0, this.cheerT - dt)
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

    // Partes próprias do personagem (rabo, tentáculos, antena…)
    this.rig.animate?.({ t, mood, hop: this.hop, cheer: this.cheerT })

    // Piscar (e olhos pesados com sono / arregalados na surpresa)
    this.nextBlink -= dt
    if (this.nextBlink <= 0) { this.blink = 1; this.nextBlink = 2 + Math.random() * 3 }
    this.blink = Math.max(0, this.blink - dt * 7)
    const blinkK = this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2
    const open = sur ? 1.3 : mood === 'sleepy' ? 0.28 + Math.max(0, Math.sin(t * 0.7)) * 0.15 : mood === 'happy' ? 0.85 : 1
    const es = spec.eyeScale ?? 1
    for (const [i, e] of face.eyes.entries()) {
      const side = i === 0 ? -1 : 1
      e.group.scale.set((sur ? 1.15 : 1) * es, Math.max(0.06, open * (1 - blinkK * 0.94)) * es, es)
      e.pupil.position.set(this.look.x * 0.09, this.look.y * 0.08, 0.12)
      e.shine.position.set(0.05 + this.look.x * 0.09, 0.06 + this.look.y * 0.08, 0.2)
      const tilt = mood === 'worried' ? side * -0.45 : sur ? 0 : side * 0.12
      e.brow.rotation.z = Math.PI * 0.1 + tilt
      e.brow.position.y = (sur ? 0.5 : mood === 'worried' ? 0.42 : 0.38) / Math.max(0.3, e.group.scale.y / es)
      e.brow.visible = mood !== 'sleepy'
    }

    // Boca
    const ms = spec.mouthScale ?? 1
    face.smile.visible = !spec.noMouth && !sur && (mood === 'happy' || mood === 'neutral')
    face.smile.scale.set((mood === 'happy' ? 1.15 : 0.75) * ms, (mood === 'happy' ? 1 : 0.55) * Math.min(1.2, ms), 1)
    face.o.visible = !spec.noMouth && (sur || mood === 'worried')
    face.o.scale.setScalar((sur ? 1.3 : 0.8 + Math.sin(t * 6) * 0.05) * Math.min(1.2, ms))
    face.line.visible = !spec.noMouth && !sur && mood === 'sleepy'

    // Bochechas e gota de suor
    const cheekOp = mood === 'happy' || sur ? 0.65 : 0
    for (const ch of face.cheeks) { const m = ch.material as MeshBasicMaterial; m.opacity += (cheekOp - m.opacity) * 0.1 }
    const dm = face.drop.material as MeshPhysicalMaterial
    dm.opacity += ((mood === 'worried' ? 0.9 : 0) - dm.opacity) * 0.1
    const fall = (t * 0.5) % 1
    face.drop.position.set(spec.drop[0], spec.drop[1] - fall * 0.5, spec.drop[2])

    // "z" de sono subindo
    this.zs.forEach((z, i) => {
      const k = (t * 0.35 + i / 3) % 1
      z.position.set(0.7 + k * 0.6, 0.8 + k * 1.1, 0.3)
      ;(z.material as SpriteMaterial).opacity = mood === 'sleepy' ? Math.sin(k * Math.PI) * 0.9 : 0
      z.scale.setScalar(0.22 + k * 0.25)
    })

    // Sombra encolhe quando ele pula (e fica fraca em quem flutua)
    const s = 1 - Math.min(0.5, this.hop * 0.35)
    this.shadow.scale.set(s, s * 0.6, 1)
    ;(this.shadow.material as MeshBasicMaterial).opacity = (this.rig.floats ? 0.12 : 0.25) * s
  }
}

/** Rosto (olhos, sobrancelhas, bocas, bochechas, gota) nos lugares que o personagem pediu. */
export function buildFace(rig: Rig): Face {
  const f = rig.face, ink = f.ink ?? '#3b1f6e'
  const disposables: (BufferGeometry | Material)[] = []
  const track = <T extends BufferGeometry | Material>(x: T) => { disposables.push(x); return x }
  const white = track(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.2, clearcoat: 1 }))
  const black = track(new MeshBasicMaterial({ color: '#1a1030' }))
  const shineM = track(new MeshBasicMaterial({ color: '#ffffff' }))
  const inkM = track(new MeshBasicMaterial({ color: ink }))
  const eg = track(new SphereGeometry(0.24, 32, 32)), pg = track(new SphereGeometry(0.12, 24, 24)), sg = track(new SphereGeometry(0.04, 12, 12))
  const browG = track(new TorusGeometry(0.16, 0.035, 8, 24, Math.PI * 0.8))

  const eyes: Face['eyes'] = []
  for (const side of [-1, 1]) {
    const group = new Group()
    group.position.set(side * f.eyeX, f.eyeY, f.eyeZ)
    const w = new Mesh(eg, white); w.scale.set(1, 1.12, 0.6)
    const p = new Mesh(pg, black); p.position.z = 0.12
    const s = new Mesh(sg, shineM); s.position.set(0.05, 0.06, 0.2)
    const brow = new Mesh(browG, inkM); brow.position.set(0, 0.38, 0.05)
    group.add(w, p, s, brow)
    rig.body.add(group)
    eyes.push({ pupil: p, shine: s, brow, group })
  }

  const smile = new Mesh(track(new TorusGeometry(0.2, 0.04, 8, 32, Math.PI)), inkM)
  smile.position.set(0, f.mouthY, f.mouthZ); smile.rotation.z = Math.PI
  const o = new Mesh(track(new TorusGeometry(0.09, 0.035, 8, 24)), inkM)
  o.position.set(0, f.mouthY - 0.06, f.mouthZ)
  const line = new Mesh(track(new TorusGeometry(0.12, 0.03, 8, 24, Math.PI * 0.35)), inkM)
  line.position.set(0, f.mouthY - 0.02, f.mouthZ + 0.01); line.rotation.z = Math.PI + Math.PI * 0.325
  rig.body.add(smile, o, line)

  const cheekM = track(new MeshBasicMaterial({ color: '#ff8fc0', transparent: true, opacity: 0 }))
  const cheekG = track(new CircleGeometry(0.13, 24))
  const cheeks = [-1, 1].map(side => {
    const ch = new Mesh(cheekG, cheekM); ch.position.set(side * f.cheekX, f.cheekY, f.cheekZ); ch.rotation.y = side * 0.55
    rig.body.add(ch); return ch
  })

  const drop = new Mesh(track(new SphereGeometry(0.1, 16, 16)), track(new MeshPhysicalMaterial({ color: '#7dd3fc', roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0 })))
  drop.scale.set(1, 1.5, 1)
  rig.body.add(drop)

  return { eyes, smile, o, line, cheeks, drop, disposables }
}

function zTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!
  g.font = '800 52px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#c4b5ff'; g.fillText('z', 32, 34)
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace
  return tex
}
