import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, AmbientLight, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry,
  DirectionalLight, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight,
  Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type BufferGeometry as BG, type Material,
} from 'three'
import { buildFace, type Face } from './mascot'
import { buildRig, type MascotKind, type Rig } from './mascotRigs'

/**
 * Foto do grupo: os mascotes de todo mundo juntos num cenário, posando.
 * Poses: sorrindo, pulando e comemorando (salto com giro e confete).
 * Cenários: palco (holofotes), galáxia (estrelas) e pôr do sol.
 * snapshot() devolve a imagem com os nomes, o nome do projeto e a data.
 */
export type PhotoPose = 'smile' | 'jump' | 'cheer'
export type PhotoScene = 'stage' | 'galaxy' | 'sunset'
export interface PhotoPerson { name: string; kind: MascotKind }

interface Actor { root: Group; rig: Rig; face: Face; x: number; z: number; hop: number; hopV: number; spin: number; blink: number; nextBlink: number }

const SCENES: Record<PhotoScene, { sky: [string, string, string]; floor: string; light: string }> = {
  stage: { sky: ['#0b0718', '#2a1356', '#5b21b6'], floor: '#1d1338', light: '#c4b5fd' },
  galaxy: { sky: ['#02010a', '#0d0b2e', '#3b1d6e'], floor: '#141033', light: '#93c5fd' },
  sunset: { sky: ['#3b1d6e', '#f472b6', '#fdba74'], floor: '#3f8f5a', light: '#ffd7a8' },
}

export class GroupPhoto {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.1, 200)
  private people = new Group()
  private actors: Actor[] = []
  private actorDisposables: (BG | Material)[] = []
  private shared: { dispose(): void }[] = []
  private sky: Mesh; private floor: Mesh
  private stars: Points; private sun: Mesh; private spots = new Group()
  private confetti: Points; private confettiVel: Float32Array
  private fill: PointLight
  private pose: PhotoPose = 'smile'
  private names: string[] = []
  private width = 4
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement) {
    const canvas = document.createElement('canvas')
    canvas.className = 'photo-canvas'
    host.prepend(canvas)
    // preserveDrawingBuffer: para tirar a foto do que está na tela
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace

    this.scene.add(new AmbientLight('#ffffff', 0.9))
    const key = new DirectionalLight('#ffffff', 2); key.position.set(2, 5, 7)
    this.fill = new PointLight('#c4b5fd', 30, 30); this.fill.position.set(-5, 3, 4)
    this.scene.add(key, this.fill)

    // Céu: uma esfera por dentro com degradê (as cores mudam com o cenário)
    const skyGeo = new SphereGeometry(60, 32, 24)
    skyGeo.setAttribute('color', new BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3))
    this.sky = new Mesh(skyGeo, new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthWrite: false }))
    this.floor = new Mesh(new CircleGeometry(30, 64), new MeshStandardMaterial({ color: '#1d1338', roughness: 0.8 }))
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -1.15
    this.scene.add(this.sky, this.floor)
    this.shared.push(skyGeo, this.sky.material as Material, this.floor.geometry, this.floor.material as Material)

    // Estrelas (galáxia), sol (pôr do sol) e holofotes (palco)
    const sGeo = new BufferGeometry(), sp = new Float32Array(900 * 3)
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.05, r = 50
      sp.set([Math.cos(u) * Math.sin(v * Math.PI) * r, Math.cos(v * Math.PI) * r * 0.6 + 8, -Math.abs(Math.sin(u) * Math.sin(v * Math.PI) * r)], i * 3)
    }
    sGeo.setAttribute('position', new BufferAttribute(sp, 3))
    this.stars = new Points(sGeo, new PointsMaterial({ color: '#ffffff', size: 0.25, transparent: true, opacity: 0.9, depthWrite: false }))
    this.sun = new Mesh(new CircleGeometry(4, 48), new MeshBasicMaterial({ color: '#ffe0a3', transparent: true, opacity: 0.95 }))
    this.sun.position.set(0, 3.2, -40)
    const coneGeo = new ConeGeometry(2.2, 12, 40, 1, true)
    const coneM = new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.07, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
    for (const x of [-4, 0, 4]) { const c = new Mesh(coneGeo, coneM); c.position.set(x, 4.8, -1); c.rotation.z = x * -0.06; this.spots.add(c) }
    this.scene.add(this.stars, this.sun, this.spots)
    this.shared.push(sGeo, this.stars.material as Material, this.sun.geometry, this.sun.material as Material, coneGeo, coneM)

    // Confete da comemoração
    const cGeo = new BufferGeometry(), cp = new Float32Array(260 * 3), cc = new Float32Array(260 * 3)
    const palette = ['#ff7eb6', '#ffd166', '#7b4dff', '#5eead4', '#ffffff'].map(h => new Color(h))
    for (let i = 0; i < 260; i++) { cp[i * 3 + 1] = -99; const c = palette[i % palette.length]; cc.set([c.r, c.g, c.b], i * 3) }
    cGeo.setAttribute('position', new BufferAttribute(cp, 3)); cGeo.setAttribute('color', new BufferAttribute(cc, 3))
    this.confetti = new Points(cGeo, new PointsMaterial({ size: 0.12, vertexColors: true, depthWrite: false }))
    this.confetti.frustumCulled = false
    this.confettiVel = new Float32Array(260 * 3)
    this.scene.add(this.confetti)
    this.shared.push(cGeo, this.confetti.material as Material)

    this.scene.add(this.people)
    this.setScene('stage')
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  setPeople(list: PhotoPerson[]) {
    for (const a of this.actors) this.people.remove(a.root)
    this.actorDisposables.forEach(d => d.dispose()); this.actorDisposables = []
    this.actors = []
    this.names = list.map(p => p.name.split(' ')[0])
    const n = Math.max(1, list.length)
    // Até 6 numa fila; mais que isso, duas fileiras (a de trás um pouco mais alta)
    const perRow = n > 6 ? Math.ceil(n / 2) : n
    const gap = Math.min(2.1, 11 / perRow)
    this.width = (perRow - 1) * gap + 2.2
    list.forEach((p, i) => {
      const row = n > 6 && i >= perRow ? 1 : 0, col = row ? i - perRow : i, inRow = row ? n - perRow : perRow
      const x = (col - (inRow - 1) / 2) * gap + (row ? gap / 2 : 0)
      const z = row ? -1.6 : -Math.pow(x / Math.max(1, this.width / 2), 2) * 0.8
      const rig = buildRig(p.kind), face = buildFace(rig)
      const root = new Group(); root.add(rig.body)
      root.position.set(x, row ? 0.25 : 0, z)
      this.actorDisposables.push(...rig.disposables, ...face.disposables)
      this.people.add(root)
      this.actors.push({ root, rig, face, x, z, hop: 0, hopV: 0, spin: 0, blink: 0, nextBlink: 1 + Math.random() * 3 })
    })
    this.resize()
  }

  setPose(p: PhotoPose) {
    this.pose = p
    if (p === 'cheer') { this.actors.forEach((a, i) => { a.hopV = 5 + (i % 2) * 0.6; a.spin = Math.PI * 2 }); this.burst() }
  }

  setScene(s: PhotoScene) {
    const sc = SCENES[s]
    const [top, mid, bot] = sc.sky.map(h => new Color(h))
    const pos = this.sky.geometry.attributes.position, col = this.sky.geometry.attributes.color as BufferAttribute
    const c = new Color()
    for (let i = 0; i < pos.count; i++) {
      const k = (pos.getY(i) / 60 + 1) / 2 // 0 embaixo, 1 em cima
      if (k > 0.5) c.copy(mid).lerp(top, (k - 0.5) * 2); else c.copy(bot).lerp(mid, k * 2)
      col.setXYZ(i, c.r, c.g, c.b)
    }
    col.needsUpdate = true
    ;(this.floor.material as MeshStandardMaterial).color.set(sc.floor)
    this.fill.color.set(sc.light)
    this.stars.visible = s === 'galaxy'
    this.sun.visible = s === 'sunset'
    this.spots.visible = s === 'stage'
  }

  /** A foto: o 3D com os nomes embaixo de cada um e uma faixa com o projeto e a data. */
  snapshot(title: string, subtitle: string): Promise<Blob | null> {
    this.renderer.render(this.scene, this.camera)
    const src = this.renderer.domElement
    const W = src.width, H = src.height, s = W / this.host.clientWidth
    const out = document.createElement('canvas'); out.width = W; out.height = H
    const g = out.getContext('2d')!
    g.drawImage(src, 0, 0)
    g.textAlign = 'center'; g.textBaseline = 'top'
    this.actors.forEach((a, i) => {
      const p = new Vector3(a.x, -1.1, a.z + 0.4).add(new Vector3(0, a.root.position.y > 0.2 ? 0.25 : 0, 0)).project(this.camera)
      const x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * H + 6 * s
      g.font = `800 ${15 * s}px "Bricolage Grotesque", Geist, sans-serif`
      const w = g.measureText(this.names[i]).width + 18 * s
      g.fillStyle = 'rgba(10,7,24,0.65)'
      g.beginPath(); g.roundRect(x - w / 2, y, w, 24 * s, 12 * s); g.fill()
      g.fillStyle = '#ffffff'; g.fillText(this.names[i], x, y + 5 * s)
    })
    // Faixa de cima
    const grad = g.createLinearGradient(0, 0, 0, 90 * s)
    grad.addColorStop(0, 'rgba(10,7,24,0.75)'); grad.addColorStop(1, 'rgba(10,7,24,0)')
    g.fillStyle = grad; g.fillRect(0, 0, W, 90 * s)
    g.textAlign = 'left'
    g.fillStyle = '#ffffff'; g.font = `800 ${22 * s}px "Bricolage Grotesque", Geist, sans-serif`
    g.fillText(title, 20 * s, 16 * s)
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `600 ${13 * s}px Geist, sans-serif`
    g.fillText(subtitle, 20 * s, 46 * s)
    g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `800 ${13 * s}px "Bricolage Grotesque", Geist, sans-serif`
    g.fillText('AcadFlow', W - 18 * s, 18 * s)
    return new Promise(res => out.toBlob(res, 'image/png'))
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

  private burst() {
    const pos = this.confetti.geometry.attributes.position as BufferAttribute
    for (let i = 0; i < 260; i++) {
      pos.setXYZ(i, (Math.random() - 0.5) * this.width, 3.5 + Math.random() * 2, (Math.random() - 0.5) * 2)
      this.confettiVel.set([(Math.random() - 0.5) * 1.5, -0.6 - Math.random() * 1.5, (Math.random() - 0.5) * 0.6], i * 3)
    }
    pos.needsUpdate = true
  }

  private resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight
    if (!W || !H) return
    this.renderer.setSize(W, H, false)
    this.camera.aspect = W / H
    const fov = (this.camera.fov * Math.PI) / 360
    const dist = Math.max(3.3 / Math.tan(fov), (this.width / 2 + 1.1) / (Math.tan(fov) * this.camera.aspect))
    this.camera.position.set(0, 0.7, dist)
    this.camera.lookAt(0, -0.15, 0)
    this.camera.updateProjectionMatrix()
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt
    const t = this.t
    this.actors.forEach((a, i) => {
      // Pulando: cada um no seu tempo; comemorando: salto alto com giro
      if (this.pose === 'jump' && a.hop <= 0.001 && a.hopV <= 0 && Math.sin(t * 3 + i * 1.3) > 0.97) a.hopV = 3.6
      if (this.pose === 'cheer' && a.hop <= 0.001 && a.hopV <= 0 && Math.sin(t * 1.4 + i) > 0.985) { a.hopV = 4.8; a.spin += Math.PI * 2 }
      a.hopV -= 14 * dt; a.hop += a.hopV * dt
      if (a.hop < 0) { a.hop = 0; a.hopV = 0 }
      const breathe = Math.sin(t * 2.2 + i) * 0.025
      a.root.position.y = (a.z < -1 ? 0.25 : 0) + a.hop * 0.5
      a.root.scale.set(1 - breathe * 0.5, 1 + breathe, 1)
      const turned = (a.root.userData.spun ??= 0) as number
      a.root.userData.spun = turned + (a.spin - turned) * Math.min(1, dt * 4)
      a.root.rotation.y = a.root.userData.spun + Math.sin(t * 1.1 + i) * 0.12
      a.rig.animate?.({ t, mood: 'happy', hop: a.hop, cheer: this.pose === 'cheer' ? 1 : 0 })

      // Rosto: olhando para a câmera, sorrindo, piscando
      a.nextBlink -= dt
      if (a.nextBlink <= 0) { a.blink = 1; a.nextBlink = 2 + Math.random() * 3 }
      a.blink = Math.max(0, a.blink - dt * 7)
      const bk = a.blink > 0.5 ? (1 - a.blink) * 2 : a.blink * 2
      for (const e of a.face.eyes) {
        e.group.scale.set(1, Math.max(0.06, (this.pose === 'smile' ? 0.85 : 1) * (1 - bk * 0.94)), 1)
        e.pupil.position.set(-a.x * 0.01, 0, 0.12); e.shine.position.set(0.05, 0.06, 0.2)
        e.brow.visible = false
      }
      const spec = a.rig.face, open = this.pose !== 'smile' && a.hop > 0.05
      a.face.o.visible = !spec.noMouth && open
      a.face.smile.visible = !spec.noMouth && !open
      a.face.smile.scale.set(1.15, 1, 1)
      a.face.line.visible = false
      for (const ch of a.face.cheeks) (ch.material as MeshBasicMaterial).opacity = 0.65
      ;(a.face.drop.material as MeshStandardMaterial).opacity = 0
    })

    // Confete caindo
    const pos = this.confetti.geometry.attributes.position as BufferAttribute
    for (let i = 0; i < 260; i++) {
      if (pos.getY(i) < -1.2) continue
      pos.setXYZ(i, pos.getX(i) + this.confettiVel[i * 3] * dt + Math.sin(t * 4 + i) * 0.004, pos.getY(i) + this.confettiVel[i * 3 + 1] * dt, pos.getZ(i))
    }
    pos.needsUpdate = true
    this.sun.scale.setScalar(1 + Math.sin(t * 0.6) * 0.02)

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
}
