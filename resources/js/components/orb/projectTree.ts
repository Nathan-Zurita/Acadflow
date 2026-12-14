import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, Points, PointsMaterial, Quaternion, Raycaster, Scene, Shape, ShapeGeometry,
  SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Árvore do projeto numa ilha flutuante. Cada tarefa vira uma parte da árvore:
 *  - concluída: folha verde (as de prioridade alta ou urgente viram flor);
 *  - por fazer: broto;
 *  - atrasada: folha seca, que de vez em quando cai na grama.
 * A árvore cresce com o progresso do projeto e fica mais apagada quando o
 * risco é alto. O formato vem do número do projeto (sempre a mesma árvore).
 * Arrastar gira a ilha; passar o mouse numa folha mostra a tarefa (onHover).
 */
export interface TreeTask { id: number; title: string; kind: 'leaf' | 'flower' | 'bud' | 'dry' }
interface TreeOptions { onHover?: (task: TreeTask | null, x: number, y: number) => void }
type Slot = { pos: Vector3; normal: Vector3 }

const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

function leafShape() {
  const s = new Shape()
  s.moveTo(0, 0)
  s.quadraticCurveTo(0.11, 0.08, 0, 0.26)
  s.quadraticCurveTo(-0.11, 0.08, 0, 0)
  return s
}

export class ProjectTree {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(34, 1, 0.1, 100)
  private island = new Group()
  private tree = new Group()
  private disposables: { dispose(): void }[] = []
  private treeDisposables: { dispose(): void }[] = []
  private meshes: { mesh: InstancedMesh; tasks: TreeTask[]; base: { pos: Vector3; q: Quaternion; s: number }[] }[] = []
  private falling: { mesh: InstancedMesh; i: number; t: number; from: Vector3; to: Vector3 } | null = null
  private nextFall = 3
  private grow = 0; private growTarget = 1
  private fireflies: Points
  private ray = new Raycaster(); private mouse = new Vector2(9, 9); private pointerIn = false
  private hovered: { mesh: InstancedMesh; i: number } | null = null
  private rotY = 0; private rotV = 0.12; private drag: { x: number } | null = null
  private dummy = new Object3D()
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: TreeOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'tree-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace

    this.scene.add(new HemisphereLight('#dff7ff', '#3b2a55', 1.4), new AmbientLight('#ffffff', 0.25))
    const sun = new DirectionalLight('#fff3d6', 2.2); sun.position.set(4, 7, 5)
    this.scene.add(sun)

    // Ilha: grama em cima, terra embaixo afinando, e umas pedrinhas
    const grassM = new MeshStandardMaterial({ color: '#4fb06a', roughness: 0.9 })
    const dirtM = new MeshStandardMaterial({ color: '#6b4a33', roughness: 1 })
    const top = new Mesh(new CylinderGeometry(2.1, 2.0, 0.28, 48), grassM); top.position.y = -0.14
    const under = new Mesh(new ConeGeometry(2.0, 1.5, 48), dirtM); under.rotation.x = Math.PI; under.position.y = -1.08
    this.island.add(top, under)
    this.disposables.push(grassM, dirtM, top.geometry, under.geometry)
    const stoneM = new MeshStandardMaterial({ color: '#8d86a8', roughness: 0.8 })
    const stoneG = new SphereGeometry(0.12, 12, 10)
    const r = rng(7)
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2, d = 1.2 + r() * 0.9
      const s = new Mesh(stoneG, stoneM); s.position.set(Math.cos(a) * d, 0.02, Math.sin(a) * d); s.scale.set(1 + r(), 0.6, 1 + r() * 0.6)
      this.island.add(s)
    }
    this.disposables.push(stoneM, stoneG)

    // Vaga-lumes
    const fGeo = new BufferGeometry(), fp = new Float32Array(40 * 3)
    for (let i = 0; i < 40; i++) fp.set([(r() - 0.5) * 4, 0.3 + r() * 3, (r() - 0.5) * 4], i * 3)
    fGeo.setAttribute('position', new BufferAttribute(fp, 3))
    const fMat = new PointsMaterial({ color: '#fff4a8', size: 0.07, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false })
    this.fireflies = new Points(fGeo, fMat)
    this.disposables.push(fGeo, fMat)

    this.island.add(this.tree, this.fireflies)
    this.scene.add(this.island)
    this.bindPointer(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Monta a árvore: tarefas, progresso (0 a 1), risco e o número do projeto (formato). */
  build(tasks: TreeTask[], progress: number, risk: 'low' | 'medium' | 'high', seed: number) {
    this.tree.clear()
    this.treeDisposables.forEach(d => d.dispose()); this.treeDisposables = []
    this.meshes = []; this.hovered = null; this.falling = null
    const track = <T extends { dispose(): void }>(x: T) => { this.treeDisposables.push(x); return x }
    const rand = rng(seed * 9973 + 17)

    // Galhos: cada um se divide em 2 ou 3, mais finos e curtos, puxando para cima
    const tubes: BufferGeometry[] = []
    const tufts: { pos: Vector3; r: number }[] = []
    const fullness = 0.65 + 0.5 * Math.max(0, Math.min(1, progress)) // a copa enche com o progresso
    const growBranch = (start: Vector3, dir: Vector3, len: number, rad: number, depth: number) => {
      const end = start.clone().addScaledVector(dir, len)
      const mid = start.clone().lerp(end, 0.5).add(new Vector3((rand() - 0.5) * len * 0.25, 0, (rand() - 0.5) * len * 0.25))
      const curve = new CatmullRomCurve3([start, mid, end])
      tubes.push(new TubeGeometry(curve, 8, rad, 8, false))
      // Nas pontas dos galhos de cima nascem os tufos da copa
      if (depth <= 2) tufts.push({ pos: end.clone(), r: (depth === 1 ? 0.55 : 0.68) * (0.85 + rand() * 0.3) * fullness })
      if (depth <= 1) return
      const kids = depth >= 4 ? 3 : 2 + (rand() < 0.5 ? 1 : 0)
      const spin0 = rand() * Math.PI * 2
      for (let c = 0; c < kids; c++) {
        // Filhos espalhados em volta (não tombam todos para o mesmo lado)
        const ang = spin0 + (c / kids) * Math.PI * 2 + (rand() - 0.5) * 0.6
        const axis = new Vector3(Math.cos(ang), 0, Math.sin(ang))
        const nd = dir.clone().applyAxisAngle(axis, 0.45 + rand() * 0.35)
        nd.y += 0.3; nd.normalize()
        growBranch(end, nd, len * (0.7 + rand() * 0.1), rad * 0.62, depth - 1)
      }
    }
    growBranch(new Vector3(0, -0.05, 0), new Vector3(0, 1, 0), 1.45, 0.26, 4)
    const barkGeo = track(mergeGeometries(tubes)!)
    tubes.forEach(t => t.dispose())
    const barkM = track(new MeshStandardMaterial({ color: risk === 'high' ? '#5d4a3f' : '#6e4a35', roughness: 0.9 }))
    this.tree.add(new Mesh(barkGeo, barkM))

    // Copa: tufos facetados (mais apagados quando o risco é alto)
    const sat = risk === 'high' ? 0.45 : risk === 'medium' ? 0.75 : 1
    const tuftGeo = track(new IcosahedronGeometry(1, 1))
    const tuftM = track(new MeshStandardMaterial({ roughness: 0.85, flatShading: true }))
    const canopy = new InstancedMesh(tuftGeo, tuftM, tufts.length)
    tufts.forEach((tf, i) => {
      this.dummy.position.copy(tf.pos); this.dummy.rotation.set(rand() * 3, rand() * 3, 0); this.dummy.scale.setScalar(tf.r)
      this.dummy.updateMatrix(); canopy.setMatrixAt(i, this.dummy.matrix)
      canopy.setColorAt(i, new Color().setHSL((105 + rand() * 30) / 360, 0.5 * sat, 0.3 + rand() * 0.08))
    })
    this.dummy.rotation.set(0, 0, 0)
    this.tree.add(canopy)

    // Lugares das tarefas: na casca dos tufos, mais para o lado de fora e para cima
    const slots: Slot[] = []
    for (const tf of tufts) {
      for (let k = 0; k < 9; k++) {
        const n = new Vector3(rand() - 0.5, rand() * 0.9 - 0.15, rand() - 0.5).normalize()
        slots.push({ pos: tf.pos.clone().addScaledVector(n, tf.r * 0.98), normal: n })
      }
    }

    // Distribui as tarefas pelos lugares (sempre igual para o mesmo projeto)
    const order = slots.map((_, i) => i).sort(() => rand() - 0.5)
    const byKind: Record<TreeTask['kind'], TreeTask[]> = { leaf: [], flower: [], bud: [], dry: [] }
    for (const t of tasks) byKind[t.kind].push(t)
    // Sem tarefas ainda: algumas folhinhas para a árvore não ficar pelada
    const leaves = byKind.leaf.length || tasks.length ? byKind.leaf : Array.from({ length: 8 }, (_, i) => ({ id: -i - 1, title: '', kind: 'leaf' as const }))
    let next = 0
    const take = () => slots[order[next++ % order.length]]

    const leafGeo = track(new ShapeGeometry(leafShape()))
    const mk = (geo: BufferGeometry, list: TreeTask[], color: (i: number) => Color, scale: number) => {
      if (!list.length) return
      const mat = track(new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide }))
      const mesh = new InstancedMesh(geo, mat, list.length)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.frustumCulled = false
      const base: { pos: Vector3; q: Quaternion; s: number }[] = []
      list.forEach((_, i) => {
        const sl = take()
        const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), sl.normal)
        q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * Math.PI * 2))
        base.push({ pos: sl.pos.clone(), q, s: scale * (0.85 + rand() * 0.4) })
        mesh.setColorAt(i, color(i))
      })
      this.tree.add(mesh)
      this.meshes.push({ mesh, tasks: list, base })
    }
    const green = (i: number) => new Color().setHSL((88 + ((i * 37) % 30)) / 360, 0.75 * sat, 0.5 + ((i * 13) % 10) / 100)
    mk(leafGeo, leaves, green, 1.9)
    mk(leafGeo, byKind.dry, i => new Color().setHSL((22 + ((i * 11) % 18)) / 360, 0.75, 0.45), 1.9)
    // Broto: gotinha verde-clara
    const budGeo = track(new SphereGeometry(0.055, 10, 8)); budGeo.scale(1, 1.5, 1)
    mk(budGeo, byKind.bud, () => new Color('#d9ffc4'), 1.8)
    // Flor: cinco pétalas + miolo (uma geometria só)
    const petals: BufferGeometry[] = []
    for (let p = 0; p < 5; p++) {
      const g = new SphereGeometry(0.06, 8, 6); g.scale(1, 0.35, 0.55); g.translate(0.065, 0, 0); g.rotateY((p / 5) * Math.PI * 2)
      petals.push(g)
    }
    const core = new SphereGeometry(0.035, 8, 6); core.translate(0, 0.015, 0); petals.push(core)
    const flowerGeo = track(mergeGeometries(petals)!)
    petals.forEach(g => g.dispose())
    mk(flowerGeo, byKind.flower, i => new Color(['#ff7eb6', '#ffd166', '#c4a7ff', '#ff9f7a'][i % 4]), 2.4)

    this.growTarget = 0.82 + 0.25 * Math.max(0, Math.min(1, progress))
    this.grow = this.reduce ? this.growTarget : 0.001
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.treeDisposables.forEach(d => d.dispose())
    this.disposables.forEach(d => d.dispose())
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
    const dist = Math.max(3.2 / Math.tan(fov), 2.7 / (Math.tan(fov) * this.camera.aspect))
    this.camera.position.set(0, dist * 0.32, dist)
    this.camera.lookAt(0, 1.45, 0)
    this.camera.updateProjectionMatrix()
  }

  private bindPointer(canvas: HTMLCanvasElement) {
    const on = <K extends keyof HTMLElementEventMap>(ev: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(ev, fn); this.off.push(() => canvas.removeEventListener(ev, fn))
    }
    on('pointerdown', e => { this.drag = { x: e.clientX }; try { canvas.setPointerCapture(e.pointerId) } catch { /* sem captura */ } })
    on('pointermove', e => {
      const r = canvas.getBoundingClientRect()
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      this.pointerIn = true
      if (this.drag) { const dx = e.clientX - this.drag.x; this.rotY += dx * 0.01; this.rotV = dx * 0.01 / 0.016; this.drag.x = e.clientX }
    })
    const end = () => { this.drag = null }
    on('pointerup', end); on('pointercancel', end)
    on('pointerleave', () => { this.pointerIn = false; this.setHover(null) })
  }

  private setHover(h: { mesh: InstancedMesh; i: number } | null) {
    if (h?.mesh === this.hovered?.mesh && h?.i === this.hovered?.i) return
    this.hovered = h
    if (!h) this.opts.onHover?.(null, 0, 0)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt
    const t = this.t

    // Gira sozinha devagar; arrastar dá um empurrão
    if (!this.drag) { this.rotV += (0.12 - this.rotV) * Math.min(1, dt * 1.2); this.rotY += this.rotV * dt }
    this.island.rotation.y = this.reduce ? 0.4 : this.rotY
    this.island.position.y = this.reduce ? 0 : Math.sin(t * 0.8) * 0.06

    // Cresce ao abrir
    this.grow += (this.growTarget - this.grow) * Math.min(1, dt * 1.6)
    this.tree.scale.setScalar(this.grow)

    // Folhas balançam no vento (as secas, mais); de vez em quando uma seca cai
    if (!this.falling && !this.reduce) {
      this.nextFall -= dt
      const dry = this.meshes.find(m => m.tasks[0]?.kind === 'dry')
      if (dry && this.nextFall <= 0) {
        const i = Math.floor(Math.random() * dry.tasks.length), b = dry.base[i]
        const a = Math.random() * Math.PI * 2, d = 0.6 + Math.random() * 1.2
        this.falling = { mesh: dry.mesh, i, t: 0, from: b.pos.clone(), to: new Vector3(Math.cos(a) * d, 0.02 / this.grow, Math.sin(a) * d) }
        this.nextFall = 5 + Math.random() * 5
      }
    }
    const appear = Math.min(1, Math.max(0, (this.grow / this.growTarget - 0.55) / 0.45))
    for (const m of this.meshes) {
      const dryKind = m.tasks[0]?.kind === 'dry'
      m.base.forEach((b, i) => {
        const isHover = this.hovered?.mesh === m.mesh && this.hovered.i === i
        const wind = this.reduce ? 0 : Math.sin(t * (dryKind ? 3.2 : 1.8) + i * 1.7) * (dryKind ? 0.35 : 0.16)
        this.dummy.position.copy(b.pos)
        this.dummy.quaternion.copy(b.q)
        this.dummy.rotateX(wind); this.dummy.rotateZ(wind * 0.6)
        let s = b.s * appear * (isHover ? 1.6 : 1)
        if (this.falling && this.falling.mesh === m.mesh && this.falling.i === i) {
          const f = this.falling, k = Math.min(1, f.t / 3)
          this.dummy.position.lerpVectors(f.from, f.to, k)
          this.dummy.position.x += Math.sin(k * 14) * 0.15 * (1 - k)
          this.dummy.rotateZ(k * 9)
          if (k >= 1) s *= Math.max(0, 1 - (f.t - 3) / 2) // some na grama
        }
        this.dummy.scale.setScalar(Math.max(0.0001, s))
        this.dummy.updateMatrix()
        m.mesh.setMatrixAt(i, this.dummy.matrix)
      })
      m.mesh.instanceMatrix.needsUpdate = true
      m.mesh.computeBoundingSphere()
    }
    if (this.falling) { this.falling.t += dt; if (this.falling.t > 5) this.falling = null }

    // Vaga-lumes piscando
    ;(this.fireflies.material as PointsMaterial).opacity = 0.45 + Math.sin(t * 2.3) * 0.35

    // Folha sob o mouse
    if (this.pointerIn && this.opts.onHover) {
      this.ray.setFromCamera(this.mouse, this.camera)
      const hit = this.ray.intersectObjects(this.meshes.map(m => m.mesh), false)[0]
      const m = hit ? this.meshes.find(x => x.mesh === hit.object) : null
      const task = m && hit?.instanceId !== undefined ? m.tasks[hit.instanceId] : null
      if (m && task && task.id > 0) {
        this.setHover({ mesh: m.mesh, i: hit!.instanceId! })
        const p = m.base[hit!.instanceId!].pos.clone()
        this.tree.localToWorld(p); p.project(this.camera)
        this.opts.onHover(task, (p.x * 0.5 + 0.5) * this.host.clientWidth, (-p.y * 0.5 + 0.5) * this.host.clientHeight)
      } else this.setHover(null)
    }

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
}
