import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color,
  CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Points, PointsMaterial, Raycaster, Scene, Shape, ExtrudeGeometry,
  SRGBColorSpace, TorusGeometry, Vector2, Vector3, WebGLRenderer, type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ACH_ICONS, TIERS } from './achievements'

/**
 * Vitrine de troféus: duas prateleiras iluminadas com um troféu por conquista.
 * O nível muda o troféu (bronze menor, prata, ouro maior com estrela) e uma
 * plaquinha na base mostra o ícone. As que faltam são silhuetas de vidro
 * fosco com um anel no pedestal mostrando o progresso.
 *
 * Passar o mouse levanta e gira o troféu (onHover dá a posição na tela para a
 * etiqueta em HTML); clicar chama onPick. forge(key) "forja" um troféu recém-
 * ganho: ele desce em brasa, esfria até virar metal e solta faíscas.
 */
export interface TrophyItem { key: string; icon: string; tier: string; unlocked: boolean; progress: number; target: number }
interface CaseOptions {
  onHover?: (key: string | null, x: number, y: number) => void
  onPick?: (key: string) => void
}
interface Trophy {
  item: TrophyItem; group: Group; cup: Group; base: Vector3
  mats: MeshPhysicalMaterial[]; hover: number; spin: number
  forge: number // 1 = começou a forjar agora; vai a 0
}

const PER_SHELF = 6
const GAP = 1.35
const SHELF_Y = [0.95, -1.05]
const SPARKS = 160

/** Perfil da taça (lathe): base, haste, bojo e borda. */
function cupProfile() {
  const p: [number, number][] = [
    [0, 0], [0.4, 0], [0.42, 0.04], [0.4, 0.1], [0.26, 0.13], [0.2, 0.17], [0.09, 0.22], [0.075, 0.42], [0.11, 0.5],
    [0.2, 0.55], [0.34, 0.66], [0.43, 0.82], [0.47, 1.0], [0.48, 1.08], [0.5, 1.1], [0.46, 1.11], [0.44, 1.02], [0.4, 0.86], [0.3, 0.7], [0, 0.62],
  ]
  return p.map(([x, y]) => new Vector2(x, y))
}

function starShape(r = 0.16) {
  const s = new Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? r * 0.45 : r
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr
    if (i) s.lineTo(x, y); else s.moveTo(x, y)
  }
  s.closePath()
  return s
}

function plaqueTexture(icon: string, tier: string, unlocked: boolean) {
  const [light, dark] = (TIERS[tier] ?? TIERS.gold).colors
  const c = document.createElement('canvas'); c.width = 256; c.height = 128
  const g = c.getContext('2d')!
  const gr = g.createLinearGradient(0, 0, 0, 128)
  gr.addColorStop(0, unlocked ? light : '#4b4470'); gr.addColorStop(1, unlocked ? dark : '#2a2547')
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128)
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 116)
  g.save(); g.translate(128 - 48, 64 - 48); g.scale(4, 4)
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2
  g.strokeStyle = unlocked ? 'rgba(40,24,10,0.85)' : 'rgba(255,255,255,0.55)'
  g.stroke(new Path2D(ACH_ICONS[icon] ?? ACH_ICONS.check))
  g.restore()
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace
  return tex
}

export class TrophyCase {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.1, 100)
  private root = new Group()
  private shelfGroup = new Group()
  private trophies: Trophy[] = []
  private itemDisposables: { dispose(): void }[] = []
  private shared: { dispose(): void }[] = []
  private ray = new Raycaster(); private mouse = new Vector2(9, 9); private pointerIn = false
  private hovered: Trophy | null = null
  private par = new Vector2(); private parT = new Vector2()
  private sparks: Points; private sparkPos = new Float32Array(SPARKS * 3); private sparkVel = new Float32Array(SPARKS * 3); private sparkLife = new Float32Array(SPARKS)
  private width = 8
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: CaseOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'trophy-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping

    const pmrem = new PMREMGenerator(this.renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environment = env; pmrem.dispose(); this.shared.push(env)
    this.scene.add(new AmbientLight('#ffffff', 0.4))
    const key = new DirectionalLight('#ffffff', 1.2); key.position.set(2, 5, 6)
    this.scene.add(key)

    // Faíscas da forja
    const sGeo = new BufferGeometry(); sGeo.setAttribute('position', new BufferAttribute(this.sparkPos, 3))
    const sMat = new PointsMaterial({ color: '#ffb347', size: 0.07, transparent: true, blending: AdditiveBlending, depthWrite: false })
    this.sparks = new Points(sGeo, sMat); this.sparks.frustumCulled = false
    for (let i = 0; i < SPARKS; i++) this.sparkPos[i * 3 + 1] = -999
    this.shared.push(sGeo, sMat)

    this.root.add(this.shelfGroup, this.sparks)
    this.scene.add(this.root)
    this.bindPointer(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  setItems(items: TrophyItem[]) {
    this.shelfGroup.clear()
    this.itemDisposables.forEach(d => d.dispose()); this.itemDisposables = []
    this.trophies = []; this.hovered = null
    const track = <T extends { dispose(): void }>(x: T) => { this.itemDisposables.push(x); return x }

    const perShelf = Math.min(PER_SHELF, Math.max(1, Math.ceil(items.length / 2)))
    const shelves = Math.max(1, Math.ceil(items.length / perShelf))
    this.width = perShelf * GAP + 0.8

    // Prateleiras de laca com uma fita de luz na frente
    const shelfGeo = track(new RoundedBoxGeometry(this.width, 0.14, 1.1, 3, 0.05))
    const shelfM = track(new MeshPhysicalMaterial({ color: '#2b1b52', roughness: 0.25, metalness: 0.2, clearcoat: 1 }))
    const ledGeo = track(new PlaneGeometry(this.width - 0.1, 0.035))
    const ledM = track(new MeshBasicMaterial({ color: '#b69cff' }))
    const glowGeo = track(new CircleGeometry(0.75, 40))
    const glowM = track(new MeshBasicMaterial({ color: '#7b4dff', transparent: true, opacity: 0.16, depthWrite: false }))
    for (let s = 0; s < shelves; s++) {
      const y = SHELF_Y[s] ?? SHELF_Y[0] - s * 2
      const shelf = new Mesh(shelfGeo, shelfM); shelf.position.set(0, y - 0.07, 0)
      const led = new Mesh(ledGeo, ledM); led.position.set(0, y - 0.07, 0.56)
      const lamp = new PointLight('#c4b0ff', 10, 4.5); lamp.position.set(0, y + 1.5, 0.9)
      this.shelfGroup.add(shelf, led, lamp)
    }

    // Peças comuns dos troféus
    const cupGeo = track(new LatheGeometry(cupProfile(), 64))
    const handleGeo = track(new TorusGeometry(0.17, 0.032, 12, 28, Math.PI * 1.15))
    const pedGeo = track(new CylinderGeometry(0.42, 0.46, 0.22, 48))
    const pedM = track(new MeshPhysicalMaterial({ color: '#1b1430', roughness: 0.35, metalness: 0.3, clearcoat: 0.8 }))
    const plaqueGeo = track(new PlaneGeometry(0.42, 0.21))
    const starGeo = track(new ExtrudeGeometry(starShape(), { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }))
    const ringBackGeo = track(new TorusGeometry(0.44, 0.018, 8, 64))
    const ringBackM = track(new MeshBasicMaterial({ color: '#3a3360' }))
    const ringM = track(new MeshBasicMaterial({ color: '#a78bfa' }))
    const frost = () => track(new MeshPhysicalMaterial({ color: '#d9ccff', roughness: 0.55, metalness: 0, transparent: true, opacity: 0.2, clearcoat: 0.6, depthWrite: false }))

    items.forEach((item, i) => {
      const s = Math.floor(i / perShelf), col = i % perShelf
      const inRow = Math.min(perShelf, items.length - s * perShelf)
      const x = (col - (inRow - 1) / 2) * GAP, y = SHELF_Y[s] ?? SHELF_Y[0] - s * 2
      const group = new Group(); group.position.set(x, y, 0)

      const ped = new Mesh(pedGeo, pedM); ped.position.y = 0.11
      const plaque = new Mesh(plaqueGeo, track(new MeshStandardMaterial({ map: track(plaqueTexture(item.icon, item.tier, item.unlocked)), metalness: 0.4, roughness: 0.4 })))
      plaque.position.set(0, 0.11, 0.455); plaque.rotation.x = -0.05
      group.add(ped, plaque)

      // A taça (de metal no nível certo, ou de vidro fosco)
      const [light, dark] = (TIERS[item.tier] ?? TIERS.gold).colors
      const mats: MeshPhysicalMaterial[] = []
      const metal = () => {
        const m = track(new MeshPhysicalMaterial({ color: new Color(light).lerp(new Color(dark), 0.35), metalness: 1, roughness: 0.18, clearcoat: 0.7, emissive: '#ff6a00', emissiveIntensity: 0 }))
        mats.push(m); return m
      }
      const mat = item.unlocked ? metal() : frost()
      const cup = new Group()
      const body = new Mesh(cupGeo, mat)
      const hl = new Mesh(handleGeo, mat); hl.position.set(-0.46, 0.84, 0); hl.rotation.z = Math.PI / 2 + 0.2
      const hr = new Mesh(handleGeo, mat); hr.position.set(0.46, 0.84, 0); hr.rotation.z = -Math.PI / 2 - 0.2
      cup.add(body, hl, hr)
      if (item.tier === 'gold') {
        const star = new Mesh(starGeo, mat); star.position.set(0, 1.32, -0.025)
        cup.add(star)
      }
      const scale = item.tier === 'gold' ? 1 : item.tier === 'silver' ? 0.9 : 0.8
      cup.scale.setScalar(scale)
      cup.position.y = 0.22
      group.add(cup)

      // Anel de progresso no pedestal (só nas que faltam)
      if (!item.unlocked) {
        const back = new Mesh(ringBackGeo, ringBackM); back.rotation.x = -Math.PI / 2; back.position.y = 0.225
        const k = Math.max(0.02, Math.min(1, item.progress / Math.max(1, item.target)))
        const ring = new Mesh(track(new TorusGeometry(0.44, 0.022, 8, 64, Math.PI * 2 * k)), ringM)
        ring.rotation.set(-Math.PI / 2, 0, Math.PI / 2); ring.position.y = 0.228
        group.add(back, ring)
      }

      this.shelfGroup.add(group)
      this.trophies.push({ item, group, cup, base: new Vector3(x, y, 0), mats, hover: 0, spin: (i * 0.7) % (Math.PI * 2), forge: 0 })
    })
    this.resize()
  }

  /** Forja um troféu recém-ganho: desce em brasa, esfria e solta faíscas. */
  forge(key: string) {
    const tr = this.trophies.find(t => t.item.key === key && t.item.unlocked)
    if (!tr || this.reduce) return
    tr.forge = 1
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.itemDisposables.forEach(d => d.dispose())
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
    const fov = (this.camera.fov * Math.PI) / 360
    const dist = Math.max(2.45 / Math.tan(fov), (this.width / 2 + 0.3) / (Math.tan(fov) * this.camera.aspect))
    this.camera.position.set(0, 0.5, dist)
    this.camera.lookAt(0, 0.35, 0)
    this.camera.updateProjectionMatrix()
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    on('pointermove', e => {
      const r = canvas.getBoundingClientRect()
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      this.parT.set(this.mouse.x, this.mouse.y)
      this.pointerIn = true
    })
    on('pointerleave', () => { this.pointerIn = false; this.parT.set(0, 0); this.setHover(null) })
    on('click', () => { if (this.hovered) this.opts.onPick?.(this.hovered.item.key) })
  }

  private setHover(t: Trophy | null) {
    if (t === this.hovered) return
    this.hovered = t
    this.host.style.cursor = t ? 'pointer' : ''
    if (!t) this.opts.onHover?.(null, 0, 0)
  }

  private pick() {
    if (!this.pointerIn) return
    this.ray.setFromCamera(this.mouse, this.camera)
    const hits = this.ray.intersectObjects(this.trophies.map(t => t.group), true)
    const obj: Object3D | undefined = hits[0]?.object
    this.setHover(obj ? this.trophies.find(t => t.group === obj.parent || t.group === obj.parent?.parent) ?? null : null)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt

    // A vitrine acompanha o mouse de leve
    this.par.lerp(this.parT, Math.min(1, dt * 3))
    this.root.rotation.y = this.reduce ? 0 : this.par.x * 0.16
    this.root.rotation.x = this.reduce ? 0 : -this.par.y * 0.05

    this.pick()
    for (const tr of this.trophies) {
      const on = tr === this.hovered
      tr.hover += ((on ? 1 : 0) - tr.hover) * Math.min(1, dt * 8)
      tr.spin += dt * (tr.item.unlocked ? 0.5 + tr.hover * 3.5 : tr.hover * 1.5)
      tr.cup.rotation.y = this.reduce ? 0 : tr.spin
      let lift = tr.hover * 0.14
      // Forja: desce do alto em brasa e esfria até virar metal
      if (tr.forge > 0) {
        const k = 1 - tr.forge
        const fall = k < 0.45 ? 1 - (k / 0.45) ** 2 : 0
        lift += fall * 2.2
        tr.cup.scale.setScalar((tr.item.tier === 'gold' ? 1 : tr.item.tier === 'silver' ? 0.9 : 0.8) * (0.7 + 0.3 * Math.min(1, k / 0.45)))
        for (const m of tr.mats) m.emissiveIntensity = 2.4 * Math.max(0, 1 - k * 1.2)
        if (k >= 0.45 && k - dt / 1.8 < 0.45) this.burst(tr) // bateu na base: faíscas
        tr.forge = Math.max(0, tr.forge - dt / 1.8)
        if (!tr.forge) for (const m of tr.mats) m.emissiveIntensity = 0
      }
      tr.cup.position.y = 0.22 + lift + (tr.item.unlocked && !this.reduce ? Math.sin(this.t * 1.6 + tr.spin * 0.1) * 0.015 : 0)
    }

    // Etiqueta do troféu sob o mouse (posição na tela)
    if (this.hovered && this.opts.onHover) {
      const p = this.hovered.group.localToWorld(new Vector3(0, 1.45, 0)).project(this.camera)
      this.opts.onHover(this.hovered.item.key, (p.x * 0.5 + 0.5) * this.host.clientWidth, (-p.y * 0.5 + 0.5) * this.host.clientHeight)
    }

    // Faíscas: sobem, caem e apagam
    let alive = false
    for (let i = 0; i < SPARKS; i++) {
      if (this.sparkLife[i] <= 0) continue
      alive = true
      this.sparkLife[i] -= dt
      this.sparkVel[i * 3 + 1] -= 6 * dt
      for (let a = 0; a < 3; a++) this.sparkPos[i * 3 + a] += this.sparkVel[i * 3 + a] * dt
      if (this.sparkLife[i] <= 0) this.sparkPos[i * 3 + 1] = -999
    }
    if (alive || this.sparks.visible) (this.sparks.geometry.attributes.position as BufferAttribute).needsUpdate = true
    ;(this.sparks.material as PointsMaterial).opacity = alive ? 1 : 0

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }

  private burst(tr: Trophy) {
    const o = tr.base
    for (let i = 0; i < SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, v = 1.2 + Math.random() * 2.4
      this.sparkPos.set([o.x, o.y + 0.35, o.z + 0.1], i * 3)
      this.sparkVel.set([Math.cos(a) * v * 0.6, 1.5 + Math.random() * 2.5, Math.sin(a) * v * 0.4], i * 3)
      this.sparkLife[i] = 0.6 + Math.random() * 0.7
    }
  }
}

