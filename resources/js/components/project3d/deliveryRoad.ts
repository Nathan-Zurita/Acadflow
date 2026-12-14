import { assertSceneAllowed } from '@/composables/useBusinessUi'
import * as THREE from 'three'

/**
 * Estrada até a entrega (3D). Responde "o grupo vai chegar a tempo?":
 * - o portal amarelo "Hoje" fica onde o calendário está (quanto do prazo passou);
 * - a bola roxa do grupo fica onde o trabalho está (quanto já foi feito);
 * - entre os dois, uma faixa vermelha (atrás do ritmo) ou verde (adiantado);
 * - cada tarefa com data vira um poste no dia da entrega dela, na cor do status;
 * - no fim, a faixa de chegada com a data de entrega.
 * Rolar ou arrastar anda pela estrada; clicar num poste leva a câmera até ele.
 */

export interface RoadTask {
  id: number
  title: string
  /** AAAA-MM-DD */
  date: string
  status: string
  label: string
  color: string
  who: string
  done: boolean
  late: boolean
}

export interface RoadData {
  projectId: number
  projectName: string
  start: string
  end: string
  today: string
  time: number
  work: number
  daysLeft: number
  pct: number
  paceText: string
  /** Cores das pessoas do grupo (bolinhas girando em volta da bola do grupo). */
  people: string[]
  tasks: RoadTask[]
}

export interface RoadHover {
  kind: 'task' | 'marker' | 'today'
  id?: number
  title: string
  sub: string
}

interface Options {
  onHover?: (h: RoadHover | null, x: number, y: number) => void
  onOpenTask?: (id: number) => void
}

const UP = new THREE.Vector3(0, 1, 0)
const T_MIN = 0.045, T_MAX = 0.93
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt))
const dateOf = (iso: string) => new Date(iso.slice(0, 10) + 'T00:00:00')
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000)
const fmtShort = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '').replace(',', '')
const FONT = 'Geist, Inter, system-ui, sans-serif'

interface Palette {
  bg: number; ground: number; dots: number; dotsOpacity: number; hemi: number; sun: number
  road: { base: string; edge: string; dash: string }
  dayText: string; dayLine: number; stars: number; check: string
}
const DARK: Palette = {
  bg: 0x100e1f, ground: 0x0f0d1e, dots: 0x4a3f86, dotsOpacity: 0.85, hemi: 1.9, sun: 1.6,
  road: { base: '#221c3d', edge: '#9d8fe0', dash: '#ff5fa2' },
  dayText: 'rgba(205,196,240,.78)', dayLine: 0x8f86c4, stars: 0.8, check: '#1b1530',
}
const LIGHT: Palette = {
  bg: 0xf1ecfd, ground: 0xebe4fc, dots: 0xa898e2, dotsOpacity: 0.9, hemi: 3.4, sun: 1.5,
  road: { base: '#d9cff4', edge: '#7b6bc4', dash: '#e23f7c' },
  dayText: 'rgba(78,64,140,.82)', dayLine: 0x7b6bc4, stars: 0, check: '#2a2147',
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
function fit(g: CanvasRenderingContext2D, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text
  let t = text
  while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!, w, h)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export class DeliveryRoadScene {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(48, 1, 0.1, 220)
  private curve: THREE.CatmullRomCurve3
  private bg = new THREE.Color(DARK.bg)
  private hemi = new THREE.HemisphereLight(0xc8bcff, 0x1b1535, DARK.hemi)
  private sun = new THREE.DirectionalLight(0xffffff, DARK.sun)
  private groundMat: THREE.MeshStandardMaterial
  private dots: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private stars: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private roadMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private glow: THREE.CanvasTexture
  private dyn = new THREE.Group()
  private pal: Palette = DARK

  private data: RoadData | null = null
  private milestones: THREE.Group[] = []
  private marker: THREE.Group | null = null
  private today: THREE.Group | null = null
  private pickables: THREE.Object3D[] = []
  private tToday = 0
  private tUs = 0
  private camT = 0
  private camTarget = 0
  private hovered: THREE.Group | null = null
  private flash: { g: THREE.Group; until: number } | null = null

  private W = 1
  private H = 1
  private raf = 0
  private last = 0
  private visible = true
  private inside = false
  private down: { x: number; y: number; moved: number } | null = null
  private ndc = new THREE.Vector2()
  private ray = new THREE.Raycaster()
  private mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private off: Array<() => void> = []
  private tmp = new THREE.Vector3()
  private len = 1

  constructor(private host: HTMLElement, private opts: Options = {}) {
    // Sem WebGL o construtor lança: o componente mostra a versão sem 3D.
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.canvas = this.renderer.domElement
    this.canvas.className = 'road-canvas'
    host.appendChild(this.canvas)

    const { scene } = this
    scene.background = this.bg
    scene.fog = new THREE.Fog(this.bg, 16, 62)
    scene.add(this.hemi)
    this.sun.position.set(6, 12, 6); scene.add(this.sun)

    // Caminho da estrada: começa reta e vai serpenteando até a chegada
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 11; i++) pts.push(new THREE.Vector3(Math.sin(i * 0.75) * 5.5 * Math.min(1, i / 2), 0, -i * 8.5))
    this.curve = new THREE.CatmullRomCurve3(pts)
    const LEN = this.curve.getLength(); this.len = LEN

    this.groundMat = new THREE.MeshStandardMaterial({ color: DARK.ground, roughness: 1 })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), this.groundMat)
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, -40); scene.add(ground)

    // Chão com pontinhos soltos (nada de grade)
    const dN = 2600, dPos = new Float32Array(dN * 3)
    for (let i = 0; i < dN; i++) { dPos[i * 3] = (Math.random() - 0.5) * 90; dPos[i * 3 + 1] = -0.005; dPos[i * 3 + 2] = 12 - Math.random() * 110 }
    const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3))
    this.dots = new THREE.Points(dGeo, new THREE.PointsMaterial({ color: DARK.dots, size: 0.09, transparent: true, opacity: DARK.dotsOpacity, depthWrite: false }))
    scene.add(this.dots)

    // Estrelas (só no tema noturno)
    const sN = 700, sPos = new Float32Array(sN * 3)
    for (let i = 0; i < sN; i++) { sPos[i * 3] = (Math.random() - 0.5) * 140; sPos[i * 3 + 1] = 3 + Math.random() * 40; sPos[i * 3 + 2] = 10 - Math.random() * 140 }
    const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
    this.stars = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: 0xcfc4ff, size: 0.16, transparent: true, opacity: DARK.stars, depthWrite: false }))
    scene.add(this.stars)

    const roadTex = this.roadTexture()
    roadTex.wrapT = THREE.RepeatWrapping; roadTex.repeat.set(1, LEN / 9)
    this.roadMesh = new THREE.Mesh(this.ribbon(3.4, 0, 1, 0.01, 500), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 }))
    scene.add(this.roadMesh)

    this.glow = canvasTex(128, 128, g => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    })
    scene.add(this.dyn)

    this.bindEvents()
    this.resize()
    this.start()
  }

  /* ── API ─────────────────────────────────────────────────────── */

  setData(data: RoadData) {
    const same = this.data?.projectId === data.projectId
    const keep = this.camTarget
    this.data = data
    this.build()
    if (same) this.camTarget = keep
    else { this.camT = Math.max(0, this.camTarget - 0.12); if (this.reduce) this.camT = this.camTarget }
    this.renderOnce()
  }

  setTheme(dark: boolean) {
    this.pal = dark ? DARK : LIGHT
    const p = this.pal
    this.bg.setHex(p.bg); (this.scene.fog as THREE.Fog).color.setHex(p.bg)
    this.groundMat.color.setHex(p.ground)
    this.dots.material.color.setHex(p.dots); this.dots.material.opacity = p.dotsOpacity
    this.stars.material.opacity = p.stars; this.stars.visible = p.stars > 0
    this.hemi.intensity = p.hemi; this.sun.intensity = p.sun
    const old = this.roadMesh.material.map
    const tex = this.roadTexture()
    if (old) { tex.wrapT = THREE.RepeatWrapping; tex.repeat.copy(old.repeat); old.dispose() }
    this.roadMesh.material.map = tex; this.roadMesh.material.needsUpdate = true
    if (this.data) this.build()
    this.renderOnce()
  }

  /** Leva a câmera até a tarefa e destaca o poste por um instante. */
  focusTask(id: number) {
    const g = this.milestones.find(m => m.userData.id === id)
    if (!g) return
    this.camTarget = clamp(g.userData.t as number, T_MIN, T_MAX)
    if (this.reduce) this.camT = this.camTarget
    this.flash = { g, until: performance.now() + 1800 }
  }

  /** Teclado: anda pela estrada. */
  nudge(dir: number) {
    this.camTarget = clamp(this.camTarget + dir * 0.05, T_MIN, T_MAX)
    if (this.reduce) this.camT = this.camTarget
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f()); this.off = []
    this.clearDyn()
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      mats.forEach(mat => { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose() })
    })
    this.glow.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }

  /* ── Montagem ────────────────────────────────────────────────── */

  private roadTexture() {
    const c = this.pal.road
    return canvasTex(128, 512, (g, w, h) => {
      g.fillStyle = c.base; g.fillRect(0, 0, w, h)
      g.fillStyle = c.edge; g.fillRect(8, 0, 5, h); g.fillRect(w - 13, 0, 5, h)
      g.fillStyle = c.dash; g.fillRect(w / 2 - 3, 0, 6, h * 0.45)
    })
  }

  private ribbon(width: number, from: number, to: number, y: number, segs: number) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = []
    for (let i = 0; i <= segs; i++) {
      const t = from + (to - from) * i / segs
      const p = this.curve.getPointAt(t), s = this.sideVec(t)
      const l = p.clone().addScaledVector(s, -width / 2), r = p.clone().addScaledVector(s, width / 2)
      pos.push(l.x, y, l.z, r.x, y, r.z); uv.push(0, t, 1, t)
      if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx); geo.computeVertexNormals()
    return geo
  }

  private sideVec(t: number) { return new THREE.Vector3().crossVectors(this.curve.getTangentAt(t), UP).normalize() }

  private alongRoad(o: THREE.Object3D, t: number) {
    const tg = this.curve.getTangentAt(t)
    o.rotation.order = 'YXZ'; o.rotation.y = Math.atan2(-tg.x, -tg.z)
  }

  private labelSprite(title: string, sub: string, dot: string, w = 3.3) {
    const tex = canvasTex(640, 176, g => {
      roundRect(g, 6, 6, 628, 164, 44); g.fillStyle = 'rgba(20,16,40,0.9)'; g.fill()
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.16)'; g.stroke()
      g.fillStyle = dot; g.beginPath(); g.arc(62, 88, 15, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#ffffff'; g.font = `600 48px ${FONT}`; g.fillText(fit(g, title, 500), 98, 80)
      g.fillStyle = '#bcb5dc'; g.font = `500 34px ${FONT}`; g.fillText(fit(g, sub, 500), 98, 128)
    })
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    s.scale.set(w, w * 0.275, 1)
    return s
  }

  private flatText(text: string, t: number, offset: number, color: string) {
    const tex = canvasTex(256, 80, g => { g.fillStyle = color; g.font = `600 40px ${FONT}`; g.textAlign = 'center'; g.fillText(text, 128, 54) })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.47), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
    const p = this.curve.getPointAt(t).addScaledVector(this.sideVec(t), offset)
    m.position.set(p.x, 0.025, p.z); this.alongRoad(m, t); m.rotation.x = -Math.PI / 2
    return m
  }

  private clearDyn() {
    this.dyn.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      mats.forEach(mat => { const map = (mat as THREE.MeshBasicMaterial).map; if (map && map !== this.glow) map.dispose(); mat.dispose() })
    })
    this.dyn.clear()
    this.milestones = []; this.pickables = []; this.marker = null; this.today = null; this.hovered = null; this.flash = null
  }

  private build() {
    const d = this.data
    if (!d) return
    this.clearDyn()
    const dyn = this.dyn, pal = this.pal
    const start = dateOf(d.start), end = dateOf(d.end), now = dateOf(d.today)
    const span = Math.max(1, daysBetween(start, end))
    const tOf = (x: Date) => clamp(daysBetween(start, x) / span, 0, 1) * 0.97
    this.tToday = clamp(d.time, 0, 1) * 0.97
    this.tUs = clamp(d.work, 0, 1) * 0.97

    // Dias marcados no chão
    const step = Math.max(1, Math.ceil(span / 15))
    for (let i = 0; i <= span; i += step) {
      const day = new Date(start); day.setDate(day.getDate() + i)
      if (daysBetween(now, day) === 0) continue
      const t = tOf(day)
      const lbl = day.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '').replace(',', '')
      dyn.add(this.flatText(lbl, t, -1.0, pal.dayText))
      const p0 = this.curve.getPointAt(t)
      const line = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.05), new THREE.MeshBasicMaterial({ color: pal.dayLine, transparent: true, opacity: 0.35, depthWrite: false }))
      line.position.set(p0.x, 0.02, p0.z); this.alongRoad(line, t); line.rotation.x = -Math.PI / 2
      dyn.add(line)
    }

    // Portal "Hoje": onde o calendário está
    const ptd = this.curve.getPointAt(this.tToday)
    const todayG = new THREE.Group(); todayG.position.copy(ptd); this.alongRoad(todayG, this.tToday); dyn.add(todayG)
    const todayMat = new THREE.MeshBasicMaterial({ color: 0xffd166 })
    for (const x of [-1.95, 1.95]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 10), todayMat)
      c.position.set(x, 1.3, 0); todayG.add(c); this.pickables.push(c)
    }
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 0.16), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95, depthWrite: false }))
    strip.rotation.x = -Math.PI / 2; strip.position.y = 0.03; todayG.add(strip)
    const todayLab = this.labelSprite('Hoje', `${fmtShort(now)} · ${this.leftText(d.daysLeft)}`, '#ffd166')
    todayLab.position.set(-2.9, 3.0, 0); todayG.add(todayLab)
    todayG.userData = { key: 'today', lab: todayLab }
    this.today = todayG

    // Trilha do trabalho feito
    if (this.tUs > 0.002) {
      dyn.add(new THREE.Mesh(this.ribbon(0.42, 0, this.tUs, 0.02, 200), new THREE.MeshBasicMaterial({ color: 0x9b7bff, transparent: true, opacity: 0.95, depthWrite: false })))
      dyn.add(new THREE.Mesh(this.ribbon(2.0, 0, this.tUs, 0.018, 200), new THREE.MeshBasicMaterial({ color: 0x7b4dff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending })))
    }
    // A diferença: vermelho se o grupo ficou para trás do "Hoje", verde se passou dele
    if (Math.abs(this.tUs - this.tToday) > 0.004) {
      const behind = this.tUs < this.tToday
      dyn.add(new THREE.Mesh(
        this.ribbon(1.1, Math.min(this.tUs, this.tToday), Math.max(this.tUs, this.tToday), 0.021, 120),
        new THREE.MeshBasicMaterial({ color: behind ? 0xf0506e : 0x22c55e, transparent: true, opacity: 0.5, depthWrite: false }),
      ))
    }

    // Tarefas: um poste no dia da entrega de cada uma
    const perDay = new Map<string, number>()
    d.tasks.forEach((task, i) => {
      const t = tOf(dateOf(task.date))
      const k = perDay.get(task.date) ?? 0; perDay.set(task.date, k + 1)
      const side = i % 2 ? 1 : -1, s = this.sideVec(t)
      const tt = clamp(t + Math.floor(k / 2) * 0.006, 0, 0.985)
      const base = this.curve.getPointAt(tt).addScaledVector(s, side * (2.55 + Math.floor(k / 2) * 0.9))
      const g = new THREE.Group(); g.position.copy(base); dyn.add(g)
      const col = new THREE.Color(task.color)
      const lit = task.status !== 'backlog' && task.status !== 'pending' || task.done
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 10), new THREE.MeshStandardMaterial({ color: 0x8f86c4, roughness: 0.4 }))
      post.position.y = 0.8; g.add(post)
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 18), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: lit ? 0.9 : 0.25, roughness: 0.3 }))
      orb.position.y = 1.78; g.add(orb)
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: col, transparent: true, opacity: lit ? 0.6 : 0.25, depthWrite: false, blending: THREE.AdditiveBlending }))
      halo.position.y = 1.78; halo.scale.setScalar(1.7); g.add(halo)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 32), new THREE.MeshBasicMaterial({ color: task.late ? 0xf0506e : col, transparent: true, opacity: 0.6, depthWrite: false }))
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring)
      const dueTxt = fmtShort(dateOf(task.date))
      const lab = this.labelSprite(task.title, `${task.label} · ${task.who} · ${dueTxt}`, task.color)
      lab.position.y = 2.75; g.add(lab)
      g.userData = { key: 'task', id: task.id, task, t: tt, orb, lab, halo }
      this.milestones.push(g); this.pickables.push(orb, post)
    })

    // Chegada
    const tEnd = 0.985, pe = this.curve.getPointAt(tEnd)
    const gate = new THREE.Group(); gate.position.copy(pe); this.alongRoad(gate, tEnd); dyn.add(gate)
    for (const x of [-2.1, 2.1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.4, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }))
      c.position.set(x, 1.7, 0); gate.add(c)
    }
    const check = canvasTex(256, 32, g => {
      for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? pal.check : '#ffffff'; g.fillRect(i * 16, j * 16, 16, 16) }
    })
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.5, 0.14), new THREE.MeshBasicMaterial({ map: check }))
    bar.position.y = 3.3; gate.add(bar)
    const endLab = this.labelSprite(`Entrega · ${fmtShort(end)}`, `${d.projectName} · ${d.pct}% pronto`, '#7b4dff', 4.2)
    endLab.position.y = 4.4; gate.add(endLab)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 1.6, 60, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7b4dff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    beam.position.y = 30; gate.add(beam)

    // Bola do grupo: onde o trabalho está
    const marker = new THREE.Group(); const pm = this.curve.getPointAt(this.tUs)
    marker.position.set(pm.x, 0, pm.z); dyn.add(marker)
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), new THREE.MeshStandardMaterial({ color: 0x9b7bff, emissive: 0x7b4dff, emissiveIntensity: 1.1, roughness: 0.25 }))
    core.position.y = 0.9; marker.add(core)
    const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0x9b7bff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }))
    coreGlow.position.y = 0.9; coreGlow.scale.setScalar(2.6); marker.add(coreGlow)
    const pl = new THREE.PointLight(0x9b7bff, 9, 9, 1); pl.position.y = 1.2; marker.add(pl)
    const people = (d.people.length ? d.people : ['#7b4dff', '#0ea5e9', '#ec4899', '#16a34a']).slice(0, 6)
    const members = people.map((c, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color(c), emissive: new THREE.Color(c), emissiveIntensity: 0.7 }))
      m.userData.a = i / people.length * Math.PI * 2; marker.add(m); return m
    })
    const ml = this.labelSprite('Vocês estão aqui', `${d.pct}% do trabalho · ${d.paceText}`, '#9b7bff')
    ml.position.set(1.9, 2.2, 0); marker.add(ml)
    marker.userData = { key: 'marker', core, members, ml }
    this.marker = marker
    this.pickables.push(core)

    this.camTarget = clamp(Math.min(this.tUs, this.tToday) + 0.01, T_MIN, T_MAX)
    if (!this.camT) this.camT = this.camTarget
  }

  private leftText(n: number) {
    if (n > 1) return `faltam ${n} dias`
    if (n === 1) return 'falta 1 dia'
    if (n === 0) return 'a entrega é hoje'
    return `prazo passou há ${-n} ${n === -1 ? 'dia' : 'dias'}`
  }

  /* ── Interação ───────────────────────────────────────────────── */

  private bindEvents() {
    const c = this.canvas
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, ev: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(ev, fn as EventListener, o)
      this.off.push(() => el.removeEventListener(ev, fn as EventListener, o))
    }
    on(c, 'pointermove', e => {
      const r = c.getBoundingClientRect(); this.inside = true
      this.ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      this.mouse.x = this.ndc.x; this.mouse.y = this.ndc.y
      if (this.down) {
        const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y
        this.down.moved += Math.abs(dx) + Math.abs(dy); this.down.x = e.clientX; this.down.y = e.clientY
        if (this.down.moved > 6) {
          c.classList.add('dragging')
          this.camTarget = clamp(this.camTarget + dy * 0.0016 - dx * 0.0004, T_MIN, T_MAX)
          if (this.reduce) this.camT = this.camTarget
        }
      }
      this.wake()
    })
    on(c, 'pointerdown', e => { this.down = { x: e.clientX, y: e.clientY, moved: 0 }; c.setPointerCapture(e.pointerId) })
    on(c, 'pointerup', () => {
      if (this.down && this.down.moved <= 6 && this.hovered) this.click(this.hovered)
      this.down = null; c.classList.remove('dragging')
    })
    on(c, 'pointercancel', () => { this.down = null; c.classList.remove('dragging') })
    on(c, 'pointerleave', () => { this.inside = false; this.mouse.x = 0; this.mouse.y = 0; this.setHover(null) })
    on(c, 'wheel', e => {
      // Nas pontas da estrada a rolagem volta para a página
      const before = this.camTarget
      this.camTarget = clamp(this.camTarget + e.deltaY * 0.00035, T_MIN, T_MAX)
      if (this.camTarget !== before) { e.preventDefault(); if (this.reduce) this.camT = this.camTarget; this.wake() }
    }, { passive: false })
    const onVis = () => (document.hidden ? this.stop() : this.start())
    document.addEventListener('visibilitychange', onVis)
    this.off.push(() => document.removeEventListener('visibilitychange', onVis))

    const ro = new ResizeObserver(() => this.resize()); ro.observe(this.host)
    this.off.push(() => ro.disconnect())
    // Fora da tela, para de desenhar
    const io = new IntersectionObserver(es => {
      this.visible = es.some(e => e.isIntersecting)
      if (this.visible) this.start(); else this.stop()
    })
    io.observe(this.host)
    this.off.push(() => io.disconnect())
  }

  private click(g: THREE.Group) {
    const u = g.userData
    if (u.key === 'task') {
      this.camTarget = clamp(u.t, T_MIN, T_MAX)
      if (this.reduce) this.camT = this.camTarget
      this.opts.onOpenTask?.(u.id)
    } else if (u.key === 'marker' || u.key === 'today') {
      this.camTarget = clamp((u.key === 'marker' ? this.tUs : this.tToday) + 0.01, T_MIN, T_MAX)
      if (this.reduce) this.camT = this.camTarget
    }
  }

  private pick(): THREE.Group | null {
    if (!this.inside || (this.down && this.down.moved > 6)) return null
    this.ray.setFromCamera(this.ndc, this.camera)
    const hit = this.ray.intersectObjects(this.pickables, false)[0]
    if (!hit) return null
    let o: THREE.Object3D | null = hit.object
    while (o && !(o.userData && o.userData.key)) o = o.parent
    return (o as THREE.Group) ?? null
  }

  private setHover(g: THREE.Group | null) {
    if (g === this.hovered) return
    this.hovered = g
    this.canvas.classList.toggle('pointing', !!g)
    if (!g) this.opts.onHover?.(null, 0, 0)
  }

  private hoverInfo(g: THREE.Group): RoadHover | null {
    const d = this.data
    if (!d) return null
    const u = g.userData
    if (u.key === 'marker') return { kind: 'marker', title: 'Vocês estão aqui', sub: `${d.pct}% do trabalho · ${d.paceText}` }
    if (u.key === 'today') return { kind: 'today', title: 'Hoje no calendário', sub: `${Math.round(d.time * 100)}% do prazo passou · ${this.leftText(d.daysLeft)}` }
    const t = u.task as RoadTask
    return { kind: 'task', id: t.id, title: t.title, sub: `${t.label} · ${t.who} · ${fmtShort(dateOf(t.date))}${t.late ? ' · atrasada' : ''} · clique para abrir` }
  }

  /* ── Laço ────────────────────────────────────────────────────── */

  private resize() {
    const r = this.host.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    this.W = r.width; this.H = r.height
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H
    this.camera.fov = this.W / this.H < 1.2 ? 62 : 48
    this.camera.updateProjectionMatrix()
    this.renderOnce()
  }

  private start() {
    if (this.raf || !this.visible || document.hidden) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }
  private stop() { cancelAnimationFrame(this.raf); this.raf = 0 }
  private wake() { this.start() }

  private renderOnce() { this.update(0, performance.now() / 1000); this.renderer.render(this.scene, this.camera) }

  private loop = (now: number) => {
    this.raf = 0
    if (!this.visible || document.hidden) return
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    const h = this.pick()
    this.setHover(h)
    this.update(dt, now / 1000)
    if (this.hovered) {
      const info = this.hoverInfo(this.hovered)
      this.hovered.getWorldPosition(this.tmp)
      this.tmp.y += this.hovered.userData.key === 'today' ? 2.9 : this.hovered.userData.key === 'marker' ? 1.7 : 2.3
      this.tmp.project(this.camera)
      this.opts.onHover?.(info, (this.tmp.x + 1) / 2 * this.W, (1 - this.tmp.y) / 2 * this.H)
    }
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }

  private update(dt: number, time: number) {
    const t = this.reduce ? 0 : time
    const m = this.mouse
    m.sx = damp(m.sx, this.reduce ? 0 : m.x, 3, dt); m.sy = damp(m.sy, this.reduce ? 0 : m.y, 3, dt)
    this.camT = this.reduce || !dt ? (dt ? this.camTarget : this.camT || this.camTarget) : damp(this.camT, this.camTarget, 3.2, dt)
    // A câmera fica um trecho atrás do ponto que olha; no começo da estrada ela
    // recua em linha reta para fora dela, assim o que está no dia 1 não cola na lente.
    const back = this.camT - 0.075, cb = Math.max(0, back)
    const p = this.curve.getPointAt(cb), tg = this.curve.getTangentAt(cb), s = this.sideVec(cb)
    if (back < 0) p.addScaledVector(tg, back * this.len)
    const look = this.curve.getPointAt(Math.min(this.camT + 0.03, 1))
    // O texto do ritmo fica à esquerda: a câmera vai um pouco para o lado e a estrada aparece à direita
    const shift = this.W > 900 ? -2.2 : 0
    this.camera.position.copy(p).addScaledVector(tg, -3).add(new THREE.Vector3(0, 4.6 + m.sy * 0.5, 0)).addScaledVector(s, shift + m.sx * 0.9)
    this.camera.lookAt(look.x + s.x * shift * 0.5, 0.9, look.z + s.z * shift * 0.5)

    const nowMs = performance.now()
    if (this.flash && nowMs > this.flash.until) this.flash = null
    const k = dt || 1
    for (const g of this.milestones) {
      const u = g.userData, on = g === this.hovered || g === this.flash?.g
      const orb = u.orb as THREE.Mesh, halo = u.halo as THREE.Sprite, lab = u.lab as THREE.Sprite
      orb.scale.setScalar(dt ? damp(orb.scale.x, on ? 1.35 : 1, 10, dt) : on ? 1.35 : 1)
      orb.position.y = 1.78 + Math.sin(t * 2 + u.t * 40) * 0.06
      halo.position.y = orb.position.y
      halo.scale.setScalar(orb.scale.x * (1.6 + Math.sin(t * 3 + u.t * 30) * 0.12))
      const far = clamp((this.camera.position.distanceTo(g.position) - 8) / 6, 0, 1)
      const target = on ? 1 : 0.9 * far
      lab.material.opacity = dt ? damp(lab.material.opacity, target, 8, k) : target
    }
    // Etiquetas dos marcos somem quando ficam colados na câmera
    const nearFade = (o: THREE.Object3D | null, lab: THREE.Sprite | undefined) => {
      if (!o || !lab) return
      lab.material.opacity = clamp((this.camera.position.distanceTo(o.position) - 5) / 4, 0, 1)
    }
    nearFade(this.today, this.today?.userData.lab)
    nearFade(this.marker, this.marker?.userData.ml)
    if (this.marker) {
      const u = this.marker.userData
      ;(u.core as THREE.Mesh).position.y = 0.9 + Math.sin(t * 2) * 0.08
      ;(u.members as THREE.Mesh[]).forEach((mm, i) => {
        const a = mm.userData.a + t * 1.1
        mm.position.set(Math.cos(a) * 0.85, 0.9 + Math.sin(t * 2 + i) * 0.15, Math.sin(a) * 0.85)
      })
    }
  }
}
