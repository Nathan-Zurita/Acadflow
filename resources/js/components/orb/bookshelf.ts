import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AmbientLight, BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, PointLight, Raycaster, Scene, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three'

/**
 * Estante de arquivos: cada arquivo é um livro na prateleira (cor pelo tipo,
 * nome na lombada, mais grosso quanto maior o arquivo) e as imagens viram
 * porta-retratos com a própria foto. Passar o mouse puxa o livro um pouco
 * (onHover dá a posição para a etiqueta); clicar tira o livro da estante, vira
 * de frente, abre a capa e chama onOpen.
 */
export interface ShelfFile { id: number; name: string; mime: string; size: number; url: string }
interface ShelfOptions {
  onHover?: (id: number | null, x: number, y: number) => void
  onOpen?: (id: number) => void
}
interface Item {
  file: ShelfFile; group: Group; cover?: Group; base: Vector3; w: number; h: number
  hover: number; open: number // 0 → 1 enquanto sai e abre
}

const PER_SHELF = 12
const SHELF_MAX = 9.2
/** Largura de cada item na prateleira (livro mais grosso quanto maior o arquivo). */
const bookW = (size: number) => 0.2 + Math.min(0.26, Math.log10(Math.max(1, size / 20000)) * 0.09)
const itemW = (f: { mime: string; size: number }) => (f.mime.startsWith('image/') ? 0.78 : bookW(f.size) + 0.03)
const ROW_H = 1.9

const TYPE: { test: (m: string) => boolean; color: string; label: string }[] = [
  { test: m => m === 'application/pdf', color: '#d9485f', label: 'PDF' },
  { test: m => m.includes('sheet') || m.includes('excel') || m.includes('csv'), color: '#2f9e6b', label: 'PLAN' },
  { test: m => m.includes('presentation') || m.includes('powerpoint'), color: '#e8853d', label: 'SLIDE' },
  { test: m => m.includes('word') || m.includes('document') || m.startsWith('text/'), color: '#3b6fd6', label: 'DOC' },
  { test: m => m.startsWith('video/'), color: '#7b4dff', label: 'VÍDEO' },
  { test: m => m.startsWith('audio/'), color: '#c13cff', label: 'ÁUDIO' },
  { test: () => true, color: '#6b7280', label: 'ARQ' },
]
const typeOf = (m: string) => TYPE.find(t => t.test(m))!
const hash = (n: number) => { let x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x) }

function spineTexture(name: string, label: string, color: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512
  const g = c.getContext('2d')!
  const base = new Color(color)
  const gr = g.createLinearGradient(0, 0, 128, 0)
  gr.addColorStop(0, `#${base.clone().multiplyScalar(0.7).getHexString()}`); gr.addColorStop(0.5, color); gr.addColorStop(1, `#${base.clone().multiplyScalar(0.75).getHexString()}`)
  g.fillStyle = gr; g.fillRect(0, 0, 128, 512)
  // Faixas douradas em cima e embaixo
  g.fillStyle = 'rgba(255,214,140,0.85)'; g.fillRect(0, 26, 128, 6); g.fillRect(0, 420, 128, 6)
  // Nome na vertical
  g.save(); g.translate(64, 226); g.rotate(-Math.PI / 2)
  let size = 40
  const text = name.replace(/\.[^.]+$/, '')
  g.font = `800 ${size}px "Bricolage Grotesque", Geist, sans-serif`
  while (g.measureText(text).width > 360 && size > 18) { size -= 2; g.font = `800 ${size}px "Bricolage Grotesque", Geist, sans-serif` }
  let shown = text
  while (g.measureText(shown).width > 360 && shown.length > 4) shown = shown.slice(0, -2)
  if (shown !== text) shown += '…'
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(shown, 0, 0)
  g.restore()
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = '800 26px Geist, sans-serif'; g.textAlign = 'center'
  g.fillText(label, 64, 468)
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4
  return tex
}

export class Bookshelf {
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(32, 1, 0.1, 100)
  private shelf = new Group()
  private items: Item[] = []
  private disposables: { dispose(): void }[] = []
  private ray = new Raycaster(); private mouse = new Vector2(9, 9); private pointerIn = false
  private hovered: Item | null = null
  private opening: Item | null = null
  private rows = 1
  private shelfW = SHELF_MAX
  private par = new Vector2(); private parT = new Vector2()
  private loader = new TextureLoader()
  private t = 0; private raf = 0; private last = performance.now()
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private opts: ShelfOptions = {}) {
    const canvas = document.createElement('canvas')
    canvas.className = 'shelf-canvas'
    host.prepend(canvas)
    assertSceneAllowed() // visual Business: a tela usa a versão 2D
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.scene.add(new AmbientLight('#ffffff', 0.9))
    const key = new DirectionalLight('#fff4e0', 1.7); key.position.set(3, 6, 8)
    this.scene.add(key, this.shelf)
    this.bindPointer(canvas)
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.off.push(() => ro.disconnect())
    this.raf = requestAnimationFrame(this.loop)
  }

  setFiles(files: ShelfFile[]) {
    this.shelf.clear()
    this.disposables.forEach(d => d.dispose()); this.disposables = []
    this.items = []; this.hovered = null; this.opening = null
    const track = <T extends { dispose(): void }>(x: T) => { this.disposables.push(x); return x }
    this.rows = Math.max(1, Math.ceil(files.length / PER_SHELF))
    // A estante tem o tamanho do que guarda (poucos arquivos: estante menor, livros maiores na tela)
    let widest = 0
    for (let r = 0; r < this.rows; r++) widest = Math.max(widest, files.slice(r * PER_SHELF, (r + 1) * PER_SHELF).reduce((s, f) => s + itemW(f) + 0.05, 0))
    this.shelfW = Math.min(SHELF_MAX, Math.max(3.4, widest + 1.2))
    const SHELF_W = this.shelfW

    // Móvel de madeira escura: fundo, laterais e uma prateleira por fileira
    const wood = track(new MeshStandardMaterial({ color: '#3a2a22', roughness: 0.75 }))
    const woodDark = track(new MeshStandardMaterial({ color: '#241812', roughness: 0.85 }))
    const totalH = this.rows * ROW_H + 0.3
    const back = new Mesh(track(new BoxGeometry(SHELF_W + 0.4, totalH, 0.1)), woodDark); back.position.set(0, totalH / 2 - 0.15, -0.55)
    this.shelf.add(back)
    const sideGeo = track(new BoxGeometry(0.2, totalH + 0.2, 1.2))
    for (const s of [-1, 1]) { const side = new Mesh(sideGeo, wood); side.position.set(s * (SHELF_W / 2 + 0.2), totalH / 2 - 0.15, 0); this.shelf.add(side) }
    const plankGeo = track(new BoxGeometry(SHELF_W + 0.6, 0.14, 1.2))
    for (let r = 0; r <= this.rows; r++) { const p = new Mesh(plankGeo, wood); p.position.set(0, r * ROW_H - 0.07, 0); this.shelf.add(p) }
    // Luz quentinha em cada prateleira
    for (let r = 0; r < this.rows; r++) { const l = new PointLight('#ffcf8a', 6, 5); l.position.set(0, r * ROW_H + 1.6, 1.2); this.shelf.add(l) }

    files.forEach((f, i) => {
      const row = this.rows - 1 - Math.floor(i / PER_SHELF) // o primeiro arquivo na prateleira de cima
      const group = new Group()
      if (f.mime.startsWith('image/')) {
        // Porta-retrato com a própria imagem
        const w = 0.62, h = 0.82
        const frame = new Mesh(track(new BoxGeometry(w + 0.1, h + 0.1, 0.06)), track(new MeshStandardMaterial({ color: '#d9b26b', metalness: 0.6, roughness: 0.35 })))
        const photoM = track(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }))
        this.loader.load(f.url, tex => { tex.colorSpace = SRGBColorSpace; photoM.map = track(tex as Texture); photoM.needsUpdate = true }, undefined, () => { photoM.color.set('#4b5563') })
        const photo = new Mesh(track(new PlaneGeometry(w, h)), photoM); photo.position.z = 0.032
        const stand = new Group(); stand.add(frame, photo); stand.position.y = h / 2 + 0.05; stand.rotation.x = -0.12
        group.add(stand)
        this.items.push({ file: f, group, base: new Vector3(), w: w + 0.16, h: h + 0.1, hover: 0, open: 0 })
      } else {
        // Livro: lombada com o nome, miolo claro e uma capa que abre
        const t = typeOf(f.mime)
        const w = bookW(f.size)
        const h = 1.05 + hash(f.id) * 0.38, d = 0.78
        const cover = track(new MeshStandardMaterial({ color: t.color, roughness: 0.55 }))
        const spine = track(new MeshStandardMaterial({ map: track(spineTexture(f.name, t.label, t.color)), roughness: 0.5 }))
        const pages = track(new MeshStandardMaterial({ color: '#f3ecd9', roughness: 0.9 }))
        // Corpo (miolo) e a capa de trás; a da frente fica num pivô para abrir
        const body = new Mesh(track(new BoxGeometry(w * 0.86, h * 0.96, d * 0.97)), pages)
        body.position.y = h / 2
        const backCover = new Mesh(track(new BoxGeometry(0.03, h, d)), cover); backCover.position.set(-w / 2 + 0.015, h / 2, 0)
        const spineM = new Mesh(track(new PlaneGeometry(w, h)), spine); spineM.position.set(0, h / 2, d / 2 + 0.001)
        const spineBox = new Mesh(track(new BoxGeometry(w, h, 0.03)), cover); spineBox.position.set(0, h / 2, d / 2 - 0.014)
        const coverPivot = new Group(); coverPivot.position.set(w / 2 - 0.015, 0, d / 2)
        const frontCover = new Mesh(track(new BoxGeometry(0.03, h, d)), cover); frontCover.position.set(0, h / 2, -d / 2)
        coverPivot.add(frontCover)
        group.add(body, backCover, spineBox, spineM, coverPivot)
        this.items.push({ file: f, group, cover: coverPivot, base: new Vector3(), w: w + 0.03, h, hover: 0, open: 0 })
      }
      group.userData.row = row
      this.shelf.add(group)
    })

    // Arruma lado a lado em cada prateleira (centralizado), com um vãozinho entre eles
    for (let r = 0; r < this.rows; r++) {
      const inRow = this.items.filter(it => it.group.userData.row === r)
      const total = inRow.reduce((s, it) => s + it.w + 0.05, 0)
      let x = -Math.min(total, this.shelfW) / 2
      for (const it of inRow) {
        it.base.set(x + it.w / 2, r * ROW_H, 0)
        it.group.position.copy(it.base)
        // Um ou outro livro levemente inclinado, como estante de verdade
        if (!it.file.mime.startsWith('image/') && hash(it.file.id + 3) > 0.85) it.group.rotation.z = -0.08
        x += it.w + 0.05
      }
    }
    this.resize()
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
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
    const halfH = (this.rows * ROW_H) / 2 + 0.5, halfW = this.shelfW / 2 + 0.6
    const dist = Math.max(halfH / Math.tan(fov), halfW / (Math.tan(fov) * this.camera.aspect))
    const cy = (this.rows * ROW_H) / 2 - 0.1
    this.camera.position.set(0, cy + 0.6, dist + 0.8)
    this.camera.lookAt(0, cy, 0)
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
    on('click', () => {
      const it = this.hovered
      if (!it || this.opening) return
      if (this.reduce) { this.opts.onOpen?.(it.file.id); return }
      this.opening = it
    })
  }

  private setHover(it: Item | null) {
    if (it === this.hovered) return
    this.hovered = it
    this.host.style.cursor = it ? 'pointer' : ''
    if (!it) this.opts.onHover?.(null, 0, 0)
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now
    this.t += dt
    this.par.lerp(this.parT, Math.min(1, dt * 3))
    this.shelf.rotation.y = this.reduce ? 0 : this.par.x * 0.08
    this.shelf.rotation.x = this.reduce ? 0 : -this.par.y * 0.03

    if (this.pointerIn && !this.opening) {
      this.ray.setFromCamera(this.mouse, this.camera)
      const hits = this.ray.intersectObjects(this.items.map(i => i.group), true)
      let o = hits[0]?.object as unknown as Group | undefined
      let found: Item | null = null
      while (o && !found) { found = this.items.find(i => i.group === o) ?? null; o = o.parent as Group | undefined }
      this.setHover(found)
    }

    for (const it of this.items) {
      const on = it === this.hovered
      it.hover += ((on ? 1 : 0) - it.hover) * Math.min(1, dt * 9)
      if (it === this.opening) {
        it.open = Math.min(1, it.open + dt / 0.9)
        const k = it.open, e = 1 - Math.pow(1 - k, 3)
        // Sai da estante, vem para a frente, vira de frente e abre a capa
        it.group.position.set(it.base.x * (1 - e), it.base.y + e * 0.3, e * 2.2)
        it.group.rotation.set(0, -Math.PI / 2 * e * (it.cover ? 1 : 0), 0)
        if (it.cover) it.cover.rotation.y = -Math.max(0, (k - 0.55) / 0.45) * 2.3
        if (k >= 1) {
          const id = it.file.id
          this.opening = null
          it.open = 0
          this.opts.onOpen?.(id)
        }
      } else {
        it.group.position.set(it.base.x, it.base.y + it.hover * 0.06, it.hover * 0.32)
        it.group.rotation.y = it.cover ? -it.hover * 0.18 : 0
        if (it.cover) it.cover.rotation.y = 0
      }
    }

    if (this.hovered && this.opts.onHover && !this.opening) {
      const p = this.hovered.group.localToWorld(new Vector3(0, this.hovered.h + 0.15, 0)).project(this.camera)
      this.opts.onHover(this.hovered.file.id, (p.x * 0.5 + 0.5) * this.host.clientWidth, (-p.y * 0.5 + 0.5) * this.host.clientHeight)
    }

    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
}

