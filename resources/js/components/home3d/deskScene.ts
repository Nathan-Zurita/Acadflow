import { assertSceneAllowed } from '@/composables/useBusinessUi'
import * as THREE from 'three'

/**
 * Mesa de estudo 3D do Início (computador). Cada objeto é uma ferramenta:
 * ampulheta = Pomodoro, post-it = lembrete rápido, calendário = reuniões,
 * celular = aprovações, caneca = sequência, caderno = anotações, luminária = tema.
 *
 * A cena só cuida do desenho e das animações; o que cada clique FAZ de verdade
 * fica com quem a cria (`onAction`). Para no fora da tela / aba escondida e
 * libera tudo em `dispose()`.
 */
export type DeskKey = 'notes' | 'notes-open' | 'cal' | 'pomo' | 'lamp' | 'phone' | 'board' | 'mug'

export interface MeetingPage { top: string; day: string; time: string; title: string; hint: string }
export interface PhoneScreen { approvals: string; approvalsSub: string; meeting: string; meetingSub: string; streak: string; streakSub: string }

export interface DeskOptions {
  canvas: HTMLCanvasElement
  /** Elemento cujo tamanho a cena acompanha (o topo do Início). */
  host: HTMLElement
  /** Balão com <b> (nome) e <span> (o que faz). */
  tip: HTMLElement
  dark: boolean
  onAction: (key: DeskKey) => void
}

type ItemKey = 'notes' | 'cal' | 'pomo' | 'lamp' | 'phone' | 'board' | 'mug'
interface ItemData { key: ItemKey; name: string; hint: string; ring: number; tipY: number; lift: number; baseY: number }

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt))
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/**
 * Cores escritas como na prévia (r128, sem gestão de cor): o hex era lido como
 * linear. Mantém o mesmo visual aprovado na prévia.
 */
const lin = (hex: number) => new THREE.Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, THREE.LinearSRGBColorSpace)

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
function fit(g: CanvasRenderingContext2D, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text
  let t = text
  while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void
function canvasTex(w: number, h: number, draw: Draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d')!, w, h)
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  return tex
}
function redraw(tex: THREE.CanvasTexture, draw: Draw) {
  const c = tex.image as HTMLCanvasElement, g = c.getContext('2d')!
  g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height); tex.needsUpdate = true
}
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0, ...o, color: lin(color), ...(o.emissive !== undefined ? { emissive: lin(o.emissive as number) } : {}) })
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], cast = true) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m
}
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, y, z); return o }

const FONT_D = '"Bricolage Grotesque", Geist, system-ui, sans-serif'
const FONT_B = 'Geist, system-ui, sans-serif'

export function createStudyDesk(opts: DeskOptions) {
  const { canvas, host, tip, onAction } = opts
  // Lança se o WebGL não abrir: quem chama mostra o aviso discreto.
  assertSceneAllowed() // visual Business: a tela usa a versão 2D
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  let W = 1, H = 1
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120)
  const root = new THREE.Group(); scene.add(root)
  // Luzes físicas (three novo): ×π para bater com a prévia em r128.
  const hemi = new THREE.HemisphereLight(lin(0xd6ccff), lin(0x231b40), 0.8 * Math.PI); scene.add(hemi)
  const key = new THREE.DirectionalLight(lin(0xffffff), 0.75 * Math.PI); key.position.set(-6, 11, 7); key.castShadow = true
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); key.shadow.bias = -0.0008; key.shadow.radius = 4
  scene.add(key)

  const deskMat = std(0x2b2448, { roughness: 0.9 }), padMat = std(0x3a2f66, { roughness: 1 })
  const top = mesh(new THREE.BoxGeometry(12.4, 0.5, 6.8), deskMat, false); top.position.y = -0.25; root.add(top)
  const pad = mesh(new THREE.BoxGeometry(6.6, 0.04, 3.8), padMat, false); pad.position.set(-0.8, 0.02, 0.7); root.add(pad)

  const items: THREE.Group[] = []
  function item(k: ItemKey, name: string, hint: string, group: THREE.Group, ring = 1.2, tipY = 1.6) {
    group.userData = { key: k, name, hint, ring, tipY, lift: 0, baseY: group.position.y } satisfies ItemData
    root.add(group); items.push(group); return group
  }
  const byKey = (k: ItemKey) => items.find(g => (g.userData as ItemData).key === k)!

  /* ── Caderno → Suas anotações ── */
  const nb = new THREE.Group(); nb.position.set(-2.5, 0.04, 0.75); nb.rotation.y = 0.16
  nb.add(at(mesh(new THREE.BoxGeometry(2.6, 0.22, 3.2), std(0xf6f3ff, { roughness: 0.95 })), 0, 0.11, 0))
  let notesTitle = 'Anotações', notesLines: string[] = []
  const notesDraw: Draw = (g, w, h) => {
    g.fillStyle = '#fbfaff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9d2f5'; g.lineWidth = 2
    for (let y = 120; y < h; y += 44) { g.beginPath(); g.moveTo(30, y); g.lineTo(w - 30, y); g.stroke() }
    g.strokeStyle = '#ff9cc4'; g.beginPath(); g.moveTo(70, 0); g.lineTo(70, h); g.stroke()
    g.fillStyle = '#3b2f6b'; g.font = `700 38px ${FONT_D}`; g.fillText(fit(g, notesTitle, w - 110), 86, 92)
    g.font = `500 27px ${FONT_B}`; g.fillStyle = '#4b4369'
    const lines = notesLines.length ? notesLines.map(l => `• ${l}`) : ['Nenhuma anotação ainda.', 'Clique de novo para', 'começar a primeira.']
    lines.slice(0, 9).forEach((l, i) => g.fillText(fit(g, l, w - 120), 86, 152 + i * 44))
    g.fillStyle = '#7b4dff'; g.font = `700 25px ${FONT_B}`; g.fillText('Clique para abrir as notas', 86, h - 40)
  }
  const notesTex = canvasTex(512, 640, notesDraw)
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 3.1), new THREE.MeshStandardMaterial({ map: notesTex, roughness: 0.95 }))
  page.rotation.x = -Math.PI / 2; page.position.y = 0.222; page.receiveShadow = true; nb.add(page)
  const coverPivot = new THREE.Group(); coverPivot.position.set(-1.31, 0.245, 0); nb.add(coverPivot)
  const cover = mesh(new THREE.BoxGeometry(2.66, 0.05, 3.28), std(0x7b4dff, { roughness: 0.55 })); cover.position.x = 1.33; coverPivot.add(cover)
  let coverSub = ''
  const coverDraw: Draw = (g) => {
    roundRect(g, 0, 0, 400, 146, 22); g.fillStyle = '#ffffff'; g.fill()
    g.fillStyle = '#3b2f6b'; g.font = `800 46px ${FONT_D}`; g.fillText('NOTAS', 30, 70)
    g.font = `500 28px ${FONT_B}`; g.fillStyle = '#6a628c'; g.fillText(fit(g, coverSub, 340), 30, 116)
  }
  const coverTex = canvasTex(400, 146, coverDraw)
  const coverLabel = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.62), new THREE.MeshBasicMaterial({ map: coverTex, transparent: true }))
  coverLabel.rotation.x = -Math.PI / 2; coverLabel.position.set(1.33, 0.028, -0.5); coverPivot.add(coverLabel)
  const band = mesh(new THREE.BoxGeometry(0.09, 0.06, 3.3), std(0xff5fa2)); band.position.set(2.2, 0.01, 0); coverPivot.add(band)
  item('notes', 'Suas anotações', 'Clique para abrir o caderno', nb, 2.0, 1.2)
  let coverOpen = 0, coverTarget = 0

  /* ── Calendário de mesa → próximas reuniões ── */
  const cal = new THREE.Group(); cal.position.set(0.85, 0, -1.45); cal.rotation.y = -0.22
  let pages: MeetingPage[] = []
  const calDraw = (m: MeetingPage | undefined): Draw => (g, w, h) => {
    roundRect(g, 0, 0, w, h, 26); g.fillStyle = '#ffffff'; g.fill()
    g.fillStyle = '#7b4dff'; g.fillRect(0, 0, w, 96); g.fillStyle = '#fff'; g.font = `800 44px ${FONT_D}`
    if (!m) {
      g.fillText('AGENDA', 34, 64)
      g.fillStyle = '#1b1530'; g.font = `800 64px ${FONT_D}`; g.fillText('Sem reuniões', 30, 220)
      g.fillStyle = '#4b4369'; g.font = `600 32px ${FONT_B}`; g.fillText('nos próximos 7 dias', 34, 290)
      return
    }
    g.fillText(m.top, 34, 64)
    g.fillStyle = '#1b1530'; g.font = `800 170px ${FONT_D}`; g.fillText(m.day, 30, 270)
    g.fillStyle = '#ff5fa2'; g.font = `700 54px ${FONT_B}`; g.fillText(m.time, 300, 200)
    g.fillStyle = '#4b4369'; g.font = `600 32px ${FONT_B}`; g.fillText(fit(g, m.title, w - 60), 34, 340)
  }
  let calIdx = 0
  const board = new THREE.Group(); board.position.y = 1.62; board.rotation.x = -0.3; cal.add(board)
  const backTex = canvasTex(512, 384, calDraw(undefined))
  const frontTex = canvasTex(512, 384, calDraw(undefined))
  const boardMesh = mesh(new THREE.BoxGeometry(2.1, 1.58, 0.05), std(0xe9e4fb)); boardMesh.position.y = -0.8; board.add(boardMesh)
  const under = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.9 })); under.position.set(0, -0.82, 0.028); board.add(under)
  const pagePivot = new THREE.Group(); pagePivot.position.z = 0.04; board.add(pagePivot)
  const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.9, side: THREE.DoubleSide })); leaf.position.y = -0.82; leaf.castShadow = true; pagePivot.add(leaf)
  const back = mesh(new THREE.BoxGeometry(2.1, 1.58, 0.05), std(0x3b2f6b)); back.position.set(0, 0.8, -0.5); back.rotation.x = 0.32; cal.add(back)
  const rings = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 12), std(0xc9c2e8, { metalness: 0.6, roughness: 0.3 })); rings.rotation.z = Math.PI / 2; rings.position.y = 1.64; cal.add(rings)
  item('cal', 'Próximas reuniões', 'Sem reuniões nos próximos 7 dias', cal, 1.6, 2.1)
  let flip = -1, calWiggle = 0
  function paintPages() {
    redraw(frontTex, calDraw(pages[calIdx]))
    redraw(backTex, calDraw(pages.length > 1 ? pages[(calIdx + 1) % pages.length] : pages[calIdx]))
    const m = pages[calIdx]
    ;(cal.userData as ItemData).hint = m ? (pages.length > 1 ? `${m.hint} · clique para ver a seguinte` : m.hint) : 'Sem reuniões nos próximos 7 dias'
  }

  /* ── Ampulheta → Pomodoro ── */
  const hg = new THREE.Group(); hg.position.set(3.35, 0, 0.35)
  const pivot = new THREE.Group(); pivot.position.y = 1.16; hg.add(pivot)
  const capMat = std(0x3b2f6b, { roughness: 0.5 })
  ;[-1.06, 1.06].forEach(y => { const c = mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.14, 32), capMat); c.position.y = y; pivot.add(c) })
  const postMat = std(0xc9a6ff, { metalness: 0.5, roughness: 0.3 })
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; const p = mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.0, 10), postMat); p.position.set(Math.cos(a) * 0.66, 0, Math.sin(a) * 0.66); pivot.add(p) }
  const prof = [[0.6, -1], [0.58, -0.8], [0.48, -0.45], [0.18, -0.12], [0.06, 0], [0.18, 0.12], [0.48, 0.45], [0.58, 0.8], [0.6, 1]].map(([r, y]) => new THREE.Vector2(r, y))
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), new THREE.MeshStandardMaterial({ color: lin(0xe4ddff), transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }))
  pivot.add(glass)
  const sandMat = std(0xff8cc0, { roughness: 0.9, emissive: 0xff5fa2, emissiveIntensity: 0.15 })
  const sandTop = mesh(new THREE.ConeGeometry(0.46, 0.62, 32), sandMat, false); sandTop.rotation.x = Math.PI; pivot.add(sandTop)
  const sandBot = mesh(new THREE.ConeGeometry(0.5, 0.62, 32), sandMat, false); pivot.add(sandBot)
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 8), sandMat); pivot.add(stream)
  item('pomo', 'Pomodoro', 'Clique para virar e focar 25 min', hg, 1.25, 2.5)
  let fill = 0, fillTarget = 0, running = false, flipT = -1, afterFlip: (() => void) | null = null, flipFill = 1
  function placeSand() {
    const st = Math.cbrt(Math.max(fill, 0.0001)), sb = Math.cbrt(Math.max(1 - fill, 0.0001))
    sandTop.scale.setScalar(st); sandTop.position.y = 0.1 + 0.31 * st; sandTop.visible = fill > 0.01
    sandBot.scale.setScalar(sb); sandBot.position.y = -0.99 + 0.31 * sb; sandBot.visible = fill < 0.99
    const topY = 0.1, botY = -0.99 + 0.62 * sb
    stream.visible = running && fill > 0.002 && flipT < 0; stream.scale.y = Math.max(0.01, topY - botY); stream.position.y = (topY + botY) / 2
  }
  placeSand()

  /* ── Luminária → tema ── */
  const lamp = new THREE.Group(); lamp.position.set(-4.5, 0, -1.75)
  const lampMat = std(0x3b2f6b, { roughness: 0.45, metalness: 0.3 })
  lamp.add(at(mesh(new THREE.CylinderGeometry(0.55, 0.66, 0.16, 32), lampMat), 0, 0.08, 0))
  const arm1 = new THREE.Group(); arm1.position.y = 0.16; arm1.rotation.z = -0.3; lamp.add(arm1)
  arm1.add(at(mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.2, 10), lampMat), 0, 1.1, 0))
  const joint = mesh(new THREE.SphereGeometry(0.11, 16, 12), lampMat); joint.position.set(0.65, 2.26, 0); lamp.add(joint)
  const arm2 = new THREE.Group(); arm2.position.copy(joint.position); arm2.rotation.z = -1.9; lamp.add(arm2)
  arm2.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 10), lampMat), 0, 0.8, 0))
  const headPos = new THREE.Vector3(2.17, 1.74, 0)
  const head = mesh(new THREE.ConeGeometry(0.46, 0.62, 32, 1, true), std(0x7b4dff, { roughness: 0.4, side: THREE.DoubleSide })); head.position.copy(headPos); head.rotation.z = 0.35; lamp.add(head)
  const bulbMat = new THREE.MeshStandardMaterial({ color: lin(0xfff1d6), emissive: lin(0xffc98a), emissiveIntensity: 1.6 })
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), bulbMat); bulb.position.copy(headPos).add(new THREE.Vector3(0.04, -0.26, 0)); lamp.add(bulb)
  // Intensidade física: ×π e compensando a queda 1/d^decay (o r128 caía linear até `distance`).
  const SPOT = 19
  const spot = new THREE.SpotLight(lin(0xffc98a), SPOT, 11, 0.78, 0.65, 1.4); spot.position.copy(bulb.position); spot.castShadow = true; spot.shadow.mapSize.set(512, 512); lamp.add(spot)
  const spotTarget = new THREE.Object3D(); spotTarget.position.set(2.0, 0, 2.4); lamp.add(spotTarget); spot.target = spotTarget
  item('lamp', 'Luminária', 'Clique para trocar tema claro / escuro', lamp, 1.1, 3.0)
  let lampOn = opts.dark ? 1 : 0, lampTarget = lampOn

  // Poeira na luz
  const dustN = 90, dustPos = new Float32Array(dustN * 3), dustSeed: number[][] = []
  for (let i = 0; i < dustN; i++) dustSeed.push([Math.random(), Math.random(), Math.random(), Math.random()])
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: lin(0xffd7a8), size: 0.05, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }))
  root.add(dust)

  /* ── Celular → aprovações ── */
  const phone = new THREE.Group(); phone.position.set(-0.15, 0, 1.95); phone.rotation.y = -0.42
  phone.add(at(mesh(new THREE.BoxGeometry(1.02, 0.09, 2.0), std(0x15121f, { roughness: 0.35, metalness: 0.4 })), 0, 0.045, 0))
  let phoneData: PhoneScreen = { approvals: 'Nada para aprovar', approvalsSub: 'Tudo revisado', meeting: 'Sem reuniões', meetingSub: 'nos próximos 7 dias', streak: 'Sequência', streakSub: 'Conclua 1 tarefa hoje' }
  const phoneDraw: Draw = (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#2a1d5c'); gr.addColorStop(1, '#4a1d4f'); g.fillStyle = gr; g.fillRect(0, 0, w, h)
    const now = new Date()
    g.fillStyle = '#fff'; g.font = `700 78px ${FONT_D}`; g.textAlign = 'center'
    g.fillText(now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), w / 2, 150)
    g.font = `500 24px ${FONT_B}`; g.fillStyle = 'rgba(255,255,255,.7)'
    g.fillText(fit(g, now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), w - 30), w / 2, 190)
    const card = (y: number, t1: string, t2: string, col: string) => {
      g.textAlign = 'left'; roundRect(g, 22, y, w - 44, 110, 26); g.fillStyle = 'rgba(255,255,255,.14)'; g.fill()
      g.fillStyle = col; g.beginPath(); g.arc(62, y + 55, 18, 0, 7); g.fill()
      g.fillStyle = '#fff'; g.font = `700 25px ${FONT_B}`; g.fillText(fit(g, t1, w - 130), 96, y + 48)
      g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `500 21px ${FONT_B}`; g.fillText(fit(g, t2, w - 130), 96, y + 82)
    }
    card(250, phoneData.approvals, phoneData.approvalsSub, '#f5a524')
    card(376, phoneData.meeting, phoneData.meetingSub, '#38bdf8')
    card(502, phoneData.streak, phoneData.streakSub, '#ff5fa2')
  }
  const screenTex = canvasTex(360, 720, phoneDraw)
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.86), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })); screen.rotation.x = -Math.PI / 2; screen.position.y = 0.095; phone.add(screen)
  item('phone', 'Avisos no celular', 'Nada esperando você aprovar', phone, 1.3, 0.9)
  let buzz = 0, nextBuzz = 4, buzzOn = false, clockMin = -1

  /* ── Post-its → lembrete rápido ── */
  const notes = new THREE.Group(); notes.position.set(1.95, 0, 1.35)
  ;[0x7ee2a8, 0xff9cc8, 0xffd166].forEach((c, i) => { const n = mesh(new THREE.BoxGeometry(1.0, 0.03, 1.0), std(c, { roughness: 0.95 })); n.position.y = 0.015 + i * 0.032; n.rotation.y = (i - 1) * 0.12; notes.add(n) })
  const peel = new THREE.Group(); peel.position.set(-0.5, 0.11, 0); notes.add(peel)
  const topNoteTex = canvasTex(300, 300, (g) => {
    g.fillStyle = '#ffd166'; g.fillRect(0, 0, 300, 300); g.fillStyle = '#5a3d00'
    g.font = `800 54px ${FONT_D}`; g.fillText('Lembrar', 30, 100)
    g.font = `600 32px ${FONT_B}`; g.fillText('de anotar', 30, 160); g.fillText('uma tarefa', 30, 204)
  })
  const noteMats = [std(0xffd166), std(0xffd166), new THREE.MeshStandardMaterial({ map: topNoteTex, roughness: 0.95 }), std(0xffd166), std(0xffd166), std(0xffd166)]
  const topNote = mesh(new THREE.BoxGeometry(1.0, 0.03, 1.0), noteMats); topNote.position.x = 0.5; peel.add(topNote)
  item('board', 'Lembrete rápido', 'Clique para anotar uma tarefa (ou aperte N)', notes, 1.0, 1.0)
  let peelT = -1, peelFired = false

  /* ── Caneca → sequência ── */
  const mug = new THREE.Group(); mug.position.set(-4.65, 0, 1.4)
  const mugMat = std(0xf1edff, { roughness: 0.5 })
  mug.add(at(mesh(new THREE.CylinderGeometry(0.42, 0.37, 0.86, 36, 1, true), std(0xf1edff, { roughness: 0.5, side: THREE.DoubleSide })), 0, 0.43, 0))
  mug.add(at(mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.04, 36), mugMat), 0, 0.02, 0))
  mug.add(at(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 36), std(0x4a2a1a, { roughness: 0.2 }), false), 0, 0.74, 0))
  const stripe = mesh(new THREE.CylinderGeometry(0.425, 0.41, 0.12, 36, 1, true), std(0xff5fa2)); stripe.position.y = 0.5; mug.add(stripe)
  const handle = mesh(new THREE.TorusGeometry(0.22, 0.06, 12, 24, Math.PI), mugMat); handle.position.set(0.42, 0.45, 0); handle.rotation.z = -Math.PI / 2; mug.add(handle)
  const steamTex = canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
  })
  const steam: THREE.Sprite[] = []
  for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false })); s.userData.o = i / 6; mug.add(s); steam.push(s) }
  item('mug', 'Sua sequência', 'Conclua 1 tarefa hoje para acender', mug, 1.0, 1.6)
  let steamBoost = 0, steamLevel = 1

  /* ── Livros (enfeite) ── */
  const books = new THREE.Group(); books.position.set(4.75, 0, -1.95); root.add(books)
  ;([[0x38bdf8, 1.9, 0.34], [0xff5fa2, 1.7, 0.3], [0xf5a524, 1.8, 0.36]] as const).forEach(([c, w, h], i) => {
    const b = mesh(new THREE.BoxGeometry(w, h, 1.25), std(c, { roughness: 0.8 })); b.position.y = [0.17, 0.49, 0.82][i]; b.rotation.y = (i - 1) * 0.14; books.add(b)
  })

  /* ── Anel de destaque ── */
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 64), new THREE.MeshBasicMaterial({ color: lin(0x9b7bff), transparent: true, opacity: 0, depthWrite: false }))
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; root.add(ring)

  let hovered: THREE.Group | null = null, dragAz = 0, dragAzT = 0
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  const meshes: THREE.Object3D[] = []
  items.forEach(g => g.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o) }))

  function setTheme(dark: boolean) {
    deskMat.color.copy(lin(dark ? 0x2b2448 : 0xe7def9)); padMat.color.copy(lin(dark ? 0x3a2f66 : 0xd4c8f5))
    hemi.intensity = (dark ? 0.75 : 1.05) * Math.PI; key.intensity = (dark ? 0.7 : 1.0) * Math.PI; lampTarget = dark ? 1 : 0
  }
  setTheme(opts.dark)

  function click(g: THREE.Group) {
    const k = (g.userData as ItemData).key
    if (k === 'notes') {
      if (coverTarget) onAction('notes-open')
      else { coverTarget = 1; onAction('notes') }
      return
    }
    if (k === 'cal') { if (pages.length > 1) { if (flip < 0) flip = 0 } else calWiggle = 0.5; onAction('cal'); return }
    if (k === 'phone') { buzz = 0.45; onAction('phone'); return }
    if (k === 'board') { if (peelT < 0) { peelT = 0; peelFired = false } return }
    if (k === 'mug') { steamBoost = 2.5; onAction('mug'); return }
    onAction(k)
  }

  function layout() {
    camera.aspect = W / H; camera.updateProjectionMatrix()
    root.position.x = W > 900 ? 2.1 : W > 640 ? 1.2 : 0
    root.position.z = W > 640 ? 0 : 1.2
  }

  const target = new THREE.Vector3(), wp = new THREE.Vector3()
  function update(dt: number, t: number, still: boolean) {
    mouse.sx = damp(mouse.sx, still ? 0 : mouse.x, 4, dt); mouse.sy = damp(mouse.sy, still ? 0 : mouse.y, 4, dt)
    dragAz = damp(dragAz, dragAzT, 6, dt)
    const aspect = W / H, radius = aspect > 2 ? 15.5 : 15.5 + (2 - aspect) * 9
    const az = dragAz + mouse.sx * 0.13 - 0.05, pol = 1.0 - mouse.sy * 0.06
    target.set(root.position.x, 0.3, root.position.z)
    camera.position.set(target.x + radius * Math.sin(pol) * Math.sin(az), target.y + radius * Math.cos(pol), target.z + radius * Math.sin(pol) * Math.cos(az))
    camera.lookAt(target)

    items.forEach(g => { const u = g.userData as ItemData; u.lift = damp(u.lift, g === hovered ? 1 : 0, 10, dt); g.position.y = u.baseY + u.lift * 0.16 })
    if (hovered) { ring.position.x = hovered.position.x; ring.position.z = hovered.position.z; ring.scale.setScalar((hovered.userData as ItemData).ring * (1 + (still ? 0 : Math.sin(t * 4) * 0.03))) }
    const rm = ring.material as THREE.MeshBasicMaterial
    rm.opacity = damp(rm.opacity, hovered ? 0.75 : 0, 10, dt)

    coverOpen = damp(coverOpen, coverTarget, 5, dt); coverPivot.rotation.z = coverOpen * Math.PI * 0.97

    if (flip >= 0) {
      flip += dt / 0.9; const e = ease(Math.min(flip, 1)); pagePivot.rotation.x = -e * (Math.PI - 0.62)
      if (flip >= 1) { calIdx = (calIdx + 1) % Math.max(1, pages.length); pagePivot.rotation.x = 0; flip = -1; paintPages() }
    }
    if (calWiggle > 0) { calWiggle = Math.max(0, calWiggle - dt); cal.rotation.y = -0.22 + Math.sin(calWiggle * 30) * 0.04 * (calWiggle / 0.5) } else cal.rotation.y = -0.22

    if (flipT >= 0) {
      flipT += dt / 1.0; const e = ease(Math.min(flipT, 1)); pivot.rotation.z = e * Math.PI; pivot.position.y = 1.16 + Math.sin(e * Math.PI) * 0.45
      if (flipT >= 1) { pivot.rotation.z = 0; pivot.position.y = 1.16; fill = flipFill; flipT = -1; const cb = afterFlip; afterFlip = null; cb?.() }
    } else {
      fill = damp(fill, fillTarget, 6, dt)
    }
    placeSand()

    lampOn = damp(lampOn, lampTarget, 5, dt); spot.intensity = SPOT * lampOn; bulbMat.emissiveIntensity = 0.15 + 1.6 * lampOn
    ;(dust.material as THREE.PointsMaterial).opacity = 0.75 * lampOn
    bulb.getWorldPosition(wp); root.worldToLocal(wp)
    const dt3 = still ? 0 : t
    for (let i = 0; i < dustN; i++) {
      const s = dustSeed[i], h = (s[0] + dt3 * 0.03 * (0.5 + s[3])) % 1
      const r = h * 1.9 * s[1]
      dustPos[i * 3] = wp.x + 1.1 * h + Math.cos(s[2] * 6.28 + dt3 * 0.3) * r * 0.6
      dustPos[i * 3 + 1] = wp.y - h * 1.75
      dustPos[i * 3 + 2] = wp.z + 1.3 * h + Math.sin(s[2] * 6.28 + dt3 * 0.3) * r * 0.6
    }
    dustGeo.attributes.position.needsUpdate = true

    // Celular vibra de vez em quando só se há algo esperando você
    if (buzzOn && !still) { nextBuzz -= dt; if (nextBuzz <= 0) { buzz = 0.45; nextBuzz = 9 + Math.random() * 4 } }
    if (buzz > 0) { buzz -= dt; phone.rotation.y = -0.42 + Math.sin(t * 70) * 0.05 * (buzz / 0.45) } else phone.rotation.y = -0.42
    const min = new Date().getMinutes()
    if (min !== clockMin) { clockMin = min; redraw(screenTex, phoneDraw) }

    if (peelT >= 0) {
      peelT += dt / 1.4; const p = peelT
      peel.rotation.z = Math.min(p * 3, 1) * 0.9; peel.position.y = 0.11 + Math.max(0, p - 0.25) * 3.2; peel.position.x = -0.5 - Math.max(0, p - 0.25) * 1.2
      noteMats.forEach(m => { m.transparent = true; m.opacity = 1 - clamp((p - 0.45) / 0.4, 0, 1) })
      if (!peelFired && p >= 0.32) { peelFired = true; onAction('board') }
      if (peelT >= 1.15) { peelT = -1; peel.rotation.z = 0; peel.position.set(-0.5, 0.11, 0); noteMats.forEach(m => { m.opacity = 1; m.transparent = false }) }
    }

    steamBoost = Math.max(0, steamBoost - dt)
    const ts = still ? 0.5 : t
    steam.forEach((s, i) => {
      const k = (s.userData.o + ts * (0.18 + steamBoost * 0.12)) % 1
      s.position.set(Math.sin(ts * 1.3 + i) * 0.1 * k, 0.8 + k * (1.3 + steamBoost * 0.3), Math.cos(ts + i) * 0.08 * k)
      s.scale.setScalar(0.25 + k * (0.55 + steamBoost * 0.1))
      ;(s.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * (0.22 * steamLevel + steamBoost * 0.1)
    })
  }

  /* ── Palco: tamanho, ponteiro, laço de quadros ── */
  function resize() {
    const r = host.getBoundingClientRect(); if (r.width < 2) return
    W = r.width; H = r.height; renderer.setSize(W, H, false); layout()
  }
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3()
  let inside = false, down: { x: number; y: number; moved: number } | null = null, hov: THREE.Group | null = null
  const tipB = tip.querySelector('b')!, tipS = tip.querySelector('span')!
  function pick(): THREE.Group | null {
    if (!inside) return null
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(meshes, false)[0]; if (!hit) return null
    let o: THREE.Object3D | null = hit.object
    while (o && !(o.userData && o.userData.key)) o = o.parent
    return o as THREE.Group | null
  }
  const onMove = (e: PointerEvent) => {
    setNdc(e)
    mouse.x = ndc.x; mouse.y = ndc.y
    if (down) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      down.moved += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY
      if (down.moved > 6) { canvas.classList.add('dragging'); dragAzT = clamp(dragAzT - dx * 0.005, -0.75, 0.75) }
    }
    wake()
  }
  const setNdc = (e: PointerEvent) => {
    const rc = canvas.getBoundingClientRect(); inside = true
    ndc.x = ((e.clientX - rc.left) / rc.width) * 2 - 1; ndc.y = -((e.clientY - rc.top) / rc.height) * 2 + 1
  }
  const onDown = (e: PointerEvent) => { setNdc(e); down = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId) }
  const onUp = () => {
    // Toque/clique sem mexer o mouse antes: escolhe o objeto na hora
    const h = hov ?? (down && down.moved <= 6 ? pick() : null)
    if (down && down.moved <= 6 && h) click(h)
    down = null; canvas.classList.remove('dragging')
  }
  const onLeave = () => { inside = false; mouse.x = 0; mouse.y = 0 }
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)

  function showTip(title: string, sub: string, x: number, y: number) {
    tipB.textContent = title; tipS.textContent = sub
    tip.style.left = `${Math.max(110, Math.min(W - 110, x))}px`; tip.style.top = `${Math.max(78, y)}px`; tip.classList.add('show')
  }
  const hideTip = () => tip.classList.remove('show')

  // Só desenha com a mesa na tela e a aba visível
  let onScreen = true, raf = 0, last = performance.now(), disposed = false
  const io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; wake() })
  io.observe(host)
  const onVis = () => wake()
  document.addEventListener('visibilitychange', onVis)
  const motionMq = matchMedia('(prefers-reduced-motion: reduce)')
  let still = reduceMotion()
  const onMotion = () => { still = motionMq.matches }
  motionMq.addEventListener?.('change', onMotion)

  function frame(now: number) {
    raf = 0
    if (disposed || !onScreen || document.hidden) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    const h = down && down.moved > 6 ? null : pick()
    if (h !== hov) { hov = h; hovered = h; canvas.classList.toggle('pointing', !!h); if (!h) hideTip() }
    update(dt, now / 1000, still)
    if (hov) {
      hov.getWorldPosition(v); v.y += (hov.userData as ItemData).tipY; v.project(camera)
      const u = hov.userData as ItemData
      showTip(u.name, u.hint, ((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H)
    }
    renderer.render(scene, camera)
  }
  function wake() {
    if (disposed || raf || !onScreen || document.hidden) return
    last = performance.now(); raf = requestAnimationFrame(frame)
  }
  wake()

  function setInfo(k: ItemKey, name: string, hint: string) { const u = byKey(k).userData as ItemData; u.name = name; u.hint = hint }

  return {
    setTheme,
    /** fill = quanto de areia ainda está em cima (0..1). */
    setPomodoro(f: number, isRunning: boolean) { fillTarget = clamp(f, 0, 1); running = isRunning; wake() },
    /** Vira a ampulheta; ao terminar, a areia fica toda em cima e chama `done`. */
    flipHourglass(done: () => void) {
      if (flipT >= 0) return
      if (still) { fill = 1; fillTarget = 1; done(); return }
      flipFill = 1; fillTarget = 1; afterFlip = done; flipT = 0; wake()
    },
    get flipping() { return flipT >= 0 },
    setMeetings(list: MeetingPage[]) { pages = list; calIdx = Math.min(calIdx, Math.max(0, list.length - 1)); if (flip < 0) paintPages() },
    setPhone(d: PhoneScreen, hasPending: boolean) { phoneData = d; buzzOn = hasPending; redraw(screenTex, phoneDraw) },
    setNotes(title: string, lines: string[], sub: string) { notesTitle = title; notesLines = lines; coverSub = sub; redraw(notesTex, notesDraw); redraw(coverTex, coverDraw) },
    setStreak(level: number) { steamLevel = level },
    closeCover() { coverTarget = 0 },
    setInfo,
    /** Mesma ação do clique, para os botões acessíveis por teclado. */
    trigger(k: ItemKey) { click(byKey(k)) },
    dispose() {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect(); io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      motionMq.removeEventListener?.('change', onMotion)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), texs = new Set<THREE.Texture>()
      scene.traverse(o => {
        const m = o as THREE.Mesh
        if (m.geometry) geos.add(m.geometry)
        const ms = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []
        ms.forEach(mt => { mats.add(mt); const map = (mt as THREE.MeshStandardMaterial).map; if (map) texs.add(map) })
      })
      geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); texs.forEach(t => t.dispose())
      key.shadow.map?.dispose(); spot.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export type StudyDeskController = ReturnType<typeof createStudyDesk>
