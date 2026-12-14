import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, AmbientLight, CanvasTexture, CircleGeometry, ConeGeometry, CylinderGeometry, DirectionalLight,
  DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
  type BufferGeometry, type Material,
} from 'three'
import { buildFace, type Face } from './mascot'
import { buildRig, MASCOT_INFO, type MascotKind, type Rig } from './mascotRigs'

/**
 * Palco do ensaio da apresentação: cada pessoa num pedestal, com o próprio
 * mascote. Quem está falando sobe, fica sob o holofote, mexe a boca e segura o
 * bastão; um anel no chão do pedestal enche conforme o tempo passa (verde,
 * amarelo, vermelho). Quando a vez passa, o bastão voa em arco até o próximo
 * deixando um rastro. Os outros mascotes olham para quem fala; quem já falou
 * fica feliz. Os nomes são HTML por cima (onFrame dá a posição na tela).
 */
export interface StageSpeaker { key: string; kind: MascotKind }
export interface StageState {
  /** Índice de quem fala (-1: ninguém, ensaio parado). */
  active: number
  /** Quanto do tempo já passou (0 a 1; passa de 1 quando estoura). */
  k: number
  paused: boolean
  finished: boolean
}
export interface StageLabel { i: number; x: number; y: number }
interface StageOptions { state: () => StageState; onFrame?: (labels: StageLabel[]) => void }

interface Actor {
  root: Group; rig: Rig; face: Face; pedestal: Group; top: MeshStandardMaterial
  x: number; z: number; lift: number; hop: number; hopV: number; look: number; blink: number; nextBlink: number; talk: number
}

const TRAIL = 26
const mood = (k: number) => (k < 0.75 ? '#4ade80' : k < 0.92 ? '#fbbf24' : '#f87171')

export class RehearsalStage {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(32, 1, 0.1, 200)
  private actorsGroup = new Group()
  private actors: Actor[] = []
  private actorDisposables: (BufferGeometry | Material)[] = []
  private shared: { dispose(): void }[] = []
  private baton = new Group()
  private batonLight: PointLight
  private batonPos = new Vector3(0, 3, 0)
  private flight: { from: Vector3; to: Vector3; t: number } | null = null
  private lastActive = -2
  private trail: InstancedMesh
  private trailPts: Vector3[] = []
  private spot: Mesh
  private ring: Mesh; private ringCanvas = document.createElement('canvas'); private ringTex: CanvasTexture
  private ringK = -1; private ringColor = ''
  private width = 8; private scale = 0.7
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []
  private tmp = new Vector3(); private dummy = new Object3D()

  constructor(private host: HTMLElement, private opts: StageOptions) {
    const canvas = document.createElement('canvas')
    canvas.className = 'rehearsal-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace

    this.scene.add(new AmbientLight('#ffffff', 0.75))
    const key = new DirectionalLight('#ffffff', 1.9); key.position.set(3, 8, 7)
    const rim = new PointLight('#7b4dff', 60, 40); rim.position.set(-8, 4, -4)
    const rim2 = new PointLight('#ff5fa2', 40, 40); rim2.position.set(8, 3, -3)
    this.scene.add(key, rim, rim2)

    // Chão: disco escuro e brilhante que some nas bordas (sem linha de horizonte), com um degradê no centro
    const fade = document.createElement('canvas'); fade.width = fade.height = 128
    const fg = fade.getContext('2d')!, grad = fg.createRadialGradient(64, 64, 10, 64, 64, 64)
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.55, '#fff'); grad.addColorStop(1, '#000')
    fg.fillStyle = grad; fg.fillRect(0, 0, 128, 128)
    const fadeTex = new CanvasTexture(fade)
    const floorM = new MeshStandardMaterial({ color: '#141026', metalness: 0.7, roughness: 0.4, transparent: true, alphaMap: fadeTex, depthWrite: false })
    const floor = new Mesh(new CircleGeometry(18, 64), floorM); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.56
    this.shared.push(fadeTex)
    const glowM = new MeshBasicMaterial({ color: '#7b4dff', transparent: true, opacity: 0.12, depthWrite: false })
    const glow = new Mesh(new CircleGeometry(9, 64), glowM); glow.rotation.x = -Math.PI / 2; glow.position.y = -0.55
    this.scene.add(floor, glow)
    this.shared.push(floorM, floor.geometry, glowM, glow.geometry)

    // Holofote: um cone de luz de cima em quem fala
    const spotM = new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
    this.spot = new Mesh(new ConeGeometry(1.3, 7, 40, 1, true), spotM)
    this.spot.position.y = 3.2
    this.scene.add(this.spot)
    this.shared.push(spotM, this.spot.geometry)

    // Anel do tempo (desenhado num canvas e deitado no pedestal de quem fala)
    this.ringCanvas.width = this.ringCanvas.height = 256
    this.ringTex = new CanvasTexture(this.ringCanvas); this.ringTex.colorSpace = SRGBColorSpace
    const ringM = new MeshBasicMaterial({ map: this.ringTex, transparent: true, depthWrite: false })
    this.ring = new Mesh(new PlaneGeometry(1, 1), ringM); this.ring.rotation.x = -Math.PI / 2
    this.scene.add(this.ring)
    this.shared.push(this.ringTex, ringM, this.ring.geometry)

    // Bastão: cabo dourado com pontas que brilham
    const goldM = new MeshPhysicalMaterial({ color: '#ffcf6b', metalness: 0.9, roughness: 0.2, clearcoat: 1, emissive: '#5a3a00', emissiveIntensity: 0.6 })
    const tipM = new MeshBasicMaterial({ color: '#ff8fd0' })
    const stick = new Mesh(new CylinderGeometry(0.07, 0.07, 1, 24), goldM)
    const band = new Mesh(new CylinderGeometry(0.085, 0.085, 0.22, 24), new MeshPhysicalMaterial({ color: '#7b4dff', roughness: 0.3, clearcoat: 1, emissive: '#2a1066' }))
    const tipA = new Mesh(new SphereGeometry(0.13, 24, 24), tipM); tipA.position.y = 0.55
    const tipB = new Mesh(new SphereGeometry(0.13, 24, 24), tipM); tipB.position.y = -0.55
    this.baton.add(stick, band, tipA, tipB)
    this.batonLight = new PointLight('#ff8fd0', 14, 6)
    this.baton.add(this.batonLight)
    this.scene.add(this.baton)
    this.shared.push(goldM, tipM, stick.geometry, band.geometry, band.material as Material, tipA.geometry, tipB.geometry)

    // Rastro do bastão em voo
    const trailM = new MeshBasicMaterial({ color: '#ffb3e6', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false })
    this.trail = new InstancedMesh(new SphereGeometry(0.09, 10, 10), trailM, TRAIL)
    this.trail.frustumCulled = false
    this.scene.add(this.trail)
    this.shared.push(trailM, this.trail.geometry)

    this.scene.add(this.actorsGroup)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Quem está no palco, na ordem da apresentação. */
  setSpeakers(list: StageSpeaker[]) {
    for (const a of this.actors) this.actorsGroup.remove(a.root, a.pedestal)
    this.actorDisposables.forEach(d => d.dispose()); this.actorDisposables = []
    this.actors = []
    const n = Math.max(1, list.length)
    const gap = Math.min(2.7, 15 / n)
    this.scale = Math.min(0.62, gap * 0.27)
    this.width = (n - 1) * gap + 2.4
    const pedGeo = new CylinderGeometry(gap * 0.36, gap * 0.4, 0.5, 48)
    const capGeo = new CylinderGeometry(gap * 0.37, gap * 0.37, 0.05, 48)
    const pedM = new MeshStandardMaterial({ color: '#221a3f', metalness: 0.6, roughness: 0.35 })
    this.actorDisposables.push(pedGeo, capGeo, pedM)

    list.forEach((sp, i) => {
      const x = (i - (n - 1) / 2) * gap, z = -Math.pow(x / Math.max(1, this.width / 2), 2) * 1.6
      const pedestal = new Group()
      const top = new MeshStandardMaterial({ color: MASCOT_INFO[sp.kind]?.color ?? '#8b5cff', metalness: 0.4, roughness: 0.3, emissive: '#000000' })
      const body = new Mesh(pedGeo, pedM); body.position.y = -0.3
      const cap = new Mesh(capGeo, top); cap.position.y = -0.03
      pedestal.add(body, cap)
      pedestal.position.set(x, 0, z)
      this.actorDisposables.push(top)

      const rig = buildRig(sp.kind)
      const face = buildFace(rig)
      const root = new Group(); root.add(rig.body)
      root.scale.setScalar(this.scale)
      this.actorDisposables.push(...rig.disposables, ...face.disposables)
      this.actorsGroup.add(pedestal, root)
      this.actors.push({ root, rig, face, pedestal, top, x, z, lift: 0, hop: 0, hopV: 0, look: 0, blink: 0, nextBlink: 1 + Math.random() * 3, talk: 0 })
    })
    this.lastActive = -2
    this.resize()
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.actorDisposables.forEach(d => d.dispose())
    this.shared.forEach(d => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss() // devolve na hora a vaga de 3D do navegador (o limite é ~16 por página)
    this.renderer.domElement.remove()
  }

  private resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight
    if (!W || !H) return
    this.renderer.setSize(W, H, false)
    this.camera.aspect = W / H
    // Afasta a câmera até a fileira inteira caber na largura
    const fovH = 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect)
    const dist = Math.max(9.5, (this.width / 2 + 0.6) / Math.tan(fovH / 2)) // grupo pequeno: não fica gigante
    // Olha um pouco acima dos mascotes: eles descem no quadro e sobra o alto para o cronômetro
    this.camera.position.set(0, dist * 0.32, dist)
    this.camera.lookAt(0, 0.7 + dist * 0.09, -0.4)
    this.camera.updateProjectionMatrix()
  }

  /** Para onde vai o bastão: acima da cabeça de quem fala (ou no alto, no meio). */
  private batonTarget(i: number, out: Vector3) {
    const a = this.actors[i]
    if (!a) return out.set(0, 2.6, -0.5)
    return out.set(a.x + this.scale * 1.15, 0.5 + a.lift + this.scale * 1.9, a.z + 0.2)
  }

  private drawRing(k: number, color: string) {
    const kk = Math.round(Math.min(1, k) * 200) / 200
    if (kk === this.ringK && color === this.ringColor) return
    this.ringK = kk; this.ringColor = color
    const g = this.ringCanvas.getContext('2d')!, c = 128
    g.clearRect(0, 0, 256, 256)
    g.lineCap = 'round'
    g.lineWidth = 16; g.strokeStyle = 'rgba(255,255,255,0.12)'
    g.beginPath(); g.arc(c, c, 108, 0, Math.PI * 2); g.stroke()
    if (kk > 0) {
      g.strokeStyle = color; g.shadowColor = color; g.shadowBlur = 18
      g.beginPath(); g.arc(c, c, 108, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * kk); g.stroke()
    }
    this.ringTex.needsUpdate = true
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt
    const st = this.opts.state()
    const t = this.t, n = this.actors.length
    const active = st.finished ? -1 : st.active

    // A vez mudou: o bastão sai voando em arco
    if (active !== this.lastActive) {
      const to = this.batonTarget(active, new Vector3())
      if (this.lastActive === -2 || this.reduce) this.batonPos.copy(to)
      else {
        this.flight = { from: this.batonPos.clone(), to, t: 0 }
        if (active >= 0 && this.actors[active]) this.actors[active].hopV = 4.2
      }
      this.lastActive = active
    }

    // Mascotes: quem fala sobe, mexe a boca e dá pulinhos; os outros olham para ele
    const speaker = active >= 0 ? this.actors[active] : null
    this.actors.forEach((a, i) => {
      const isActive = i === active
      const done = st.finished || (active >= 0 && i < active)
      a.lift += ((isActive ? 0.35 : 0) - a.lift) * Math.min(1, dt * 6)
      a.pedestal.position.y = a.lift
      a.hopV -= 14 * dt; a.hop += a.hopV * dt
      if (a.hop < 0) { a.hop = 0; a.hopV = st.finished && Math.random() < 0.02 ? 3.2 : 0 }
      const breathe = Math.sin(t * 2.2 + i) * 0.02
      a.root.position.set(a.x, a.lift + this.scale * 1.12 + a.hop * this.scale, a.z)
      a.root.scale.set(this.scale * (1 - breathe * 0.5), this.scale * (1 + breathe), this.scale)
      const targetLook = speaker && !isActive ? Math.max(-0.9, Math.min(0.9, (speaker.x - a.x) * 0.25)) : 0
      a.look += (targetLook - a.look) * Math.min(1, dt * 4)
      a.root.rotation.y = a.look * 0.7 + (isActive && !st.paused ? Math.sin(t * 1.6) * 0.15 : 0)
      a.rig.animate?.({ t, mood: done ? 'happy' : 'neutral', hop: a.hop, cheer: st.finished ? 1 : 0 })

      // Rosto
      a.nextBlink -= dt
      if (a.nextBlink <= 0) { a.blink = 1; a.nextBlink = 2 + Math.random() * 3 }
      a.blink = Math.max(0, a.blink - dt * 7)
      const bk = a.blink > 0.5 ? (1 - a.blink) * 2 : a.blink * 2
      for (const e of a.face.eyes) {
        e.group.scale.set(1, Math.max(0.06, 1 - bk * 0.94), 1)
        e.pupil.position.set(a.look * 0.12, 0, 0.12)
        e.shine.position.set(0.05 + a.look * 0.12, 0.06, 0.2)
        e.brow.visible = false
      }
      const talking = isActive && !st.paused
      a.talk = talking ? (Math.sin(t * 16) + Math.sin(t * 9.3)) * 0.5 : 0
      const spec = a.rig.face
      a.face.o.visible = !spec.noMouth && talking && a.talk > -0.2
      a.face.o.scale.setScalar(0.7 + Math.max(0, a.talk) * 0.6)
      a.face.smile.visible = !spec.noMouth && !a.face.o.visible
      a.face.smile.scale.set(done ? 1.1 : 0.8, done ? 1 : 0.6, 1)
      a.face.line.visible = false
      for (const ch of a.face.cheeks) { const m = ch.material as MeshBasicMaterial; m.opacity += ((done || isActive ? 0.6 : 0) - m.opacity) * 0.1 }
      ;(a.face.drop.material as MeshPhysicalMaterial).opacity = isActive && st.k > 1 ? 0.9 : 0
      a.face.drop.position.set(spec.drop[0], spec.drop[1] - ((t * 0.5) % 1) * 0.5, spec.drop[2])
      a.top.emissive.set(isActive ? mood(st.k) : '#000000')
      a.top.emissiveIntensity = isActive ? 0.5 + Math.sin(t * 4) * 0.15 : 0
    })

    // Holofote e anel do tempo em quem fala
    const spotM = this.spot.material as MeshBasicMaterial
    spotM.opacity += ((speaker ? (st.paused ? 0.05 : 0.11) : 0) - spotM.opacity) * 0.1
    if (speaker) {
      this.spot.position.x += (speaker.x - this.spot.position.x) * Math.min(1, dt * 6)
      this.spot.position.z = speaker.z
      const color = st.k > 1 ? (Math.sin(t * 8) > 0 ? '#f87171' : '#fca5a5') : mood(st.k)
      this.drawRing(st.k, color)
      this.ring.visible = true
      const sz = this.scale * 4.1
      this.ring.scale.set(sz, sz, 1)
      this.ring.position.set(speaker.x, speaker.lift + 0.02, speaker.z)
    } else this.ring.visible = false

    // Bastão: voa em arco ou flutua girando acima de quem fala
    const target = this.batonTarget(active, this.tmp)
    if (this.flight) {
      const f = this.flight
      f.t = Math.min(1, f.t + dt / 0.9)
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
      this.batonPos.lerpVectors(f.from, target, e)
      this.batonPos.y += Math.sin(Math.PI * e) * 1.8
      this.baton.rotation.z = -Math.PI * 2 * e
      if (f.t >= 1) this.flight = null
    } else {
      this.batonPos.lerp(target, Math.min(1, dt * 8))
      this.baton.rotation.z = 0.5 + Math.sin(t * 2) * 0.12
    }
    this.baton.position.set(this.batonPos.x, this.batonPos.y + (this.flight ? 0 : Math.sin(t * 2.4) * 0.08), this.batonPos.z)
    if (!st.paused) this.baton.rotation.y += dt * (this.flight ? 9 : 1.4)
    this.batonLight.intensity = st.paused ? 4 : 14 + Math.sin(t * 5) * 4

    // Rastro: guarda as últimas posições durante o voo e vai apagando
    this.trailPts.unshift(this.baton.position.clone())
    if (this.trailPts.length > TRAIL) this.trailPts.length = TRAIL
    for (let i = 0; i < TRAIL; i++) {
      const p = this.trailPts[i] ?? this.baton.position
      const s = this.flight ? (1 - i / TRAIL) * 1.3 : 0.0001
      this.dummy.position.copy(p); this.dummy.scale.setScalar(s); this.dummy.updateMatrix()
      this.trail.setMatrixAt(i, this.dummy.matrix)
    }
    this.trail.instanceMatrix.needsUpdate = true

    this.renderer.render(this.scene, this.camera)

    // Posição dos nomes na tela (na frente de cada pedestal, como uma plaquinha)
    if (this.opts.onFrame && n) {
      const W = this.host.clientWidth, H = this.host.clientHeight
      this.opts.onFrame(this.actors.map((a, i) => {
        const p = new Vector3(a.x, a.lift - 0.3, a.z + 0.45).project(this.camera)
        return { i, x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H }
      }))
    }
    this.raf = requestAnimationFrame(this.loop)
  }
}
