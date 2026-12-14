import { assertSceneAllowed } from '@/composables/useBusinessUi'
import {
  AmbientLight, CanvasTexture, CylinderGeometry, DirectionalLight, Group, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PointLight, SRGBColorSpace, Scene, TorusGeometry, WebGLRenderer,
} from 'three'
import { ACH_ICONS, TIERS } from './achievements'

/**
 * Medalha 3D de metal girando: entra rodando e desacelerando até ficar de
 * frente, depois balança de leve e segue o mouse. A face é desenhada num
 * canvas com o ícone da conquista.
 */
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)

function faceTexture(icon: string, tier: string): CanvasTexture {
  const [light, dark] = (TIERS[tier] ?? TIERS.gold).colors
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(200, 170, 30, 256, 256, 260)
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, light); gr.addColorStop(1, dark)
  g.fillStyle = gr; g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill()
  // Anel interno em relevo
  g.lineWidth = 14; g.strokeStyle = 'rgba(255,255,255,0.55)'
  g.beginPath(); g.arc(256, 256, 206, 0, Math.PI * 2); g.stroke()
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.18)'
  g.beginPath(); g.arc(256, 256, 192, 0, Math.PI * 2); g.stroke()
  // Ícone
  g.save()
  g.translate(256 - 120, 256 - 120); g.scale(10, 10)
  g.lineCap = 'round'; g.lineJoin = 'round'
  g.lineWidth = 1.9; g.strokeStyle = 'rgba(40,24,10,0.82)'
  g.stroke(new Path2D(ACH_ICONS[icon] ?? ACH_ICONS.check))
  g.restore()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  // A tampa do cilindro mapeia a textura girada 90°: desfaz para o ícone ficar em pé
  tex.center.set(0.5, 0.5)
  tex.rotation = Math.PI / 2
  return tex
}

export function createMedal(host: HTMLElement, icon: string, tier: string) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  host.appendChild(canvas)
  assertSceneAllowed() // visual Business: a tela usa a versão 2D
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new Scene()
  const camera = new PerspectiveCamera(35, 1, 0.1, 50); camera.position.set(0, 0, 7)

  const [light, dark] = (TIERS[tier] ?? TIERS.gold).colors
  const face = faceTexture(icon, tier)
  const sideMat = new MeshStandardMaterial({ color: dark, metalness: 0.9, roughness: 0.28 })
  const faceMat = new MeshStandardMaterial({ map: face, metalness: 0.55, roughness: 0.32 })
  const coinGeo = new CylinderGeometry(1.45, 1.45, 0.24, 96)
  const coin = new Mesh(coinGeo, [sideMat, faceMat, faceMat])
  coin.rotation.x = Math.PI / 2
  const rimGeo = new TorusGeometry(1.45, 0.08, 18, 140)
  const rimMat = new MeshStandardMaterial({ color: light, metalness: 1, roughness: 0.22, emissive: light, emissiveIntensity: 0.15 })
  const rim = new Mesh(rimGeo, rimMat)
  const medal = new Group(); medal.add(coin, rim)
  scene.add(medal)

  scene.add(new AmbientLight('#ffffff', 0.55))
  const key = new DirectionalLight('#ffffff', 1.6); key.position.set(2, 3, 5); scene.add(key)
  const violet = new PointLight('#9b7bff', 22, 12); scene.add(violet)
  const pink = new PointLight('#ff6fb0', 16, 12); scene.add(pink)

  let mx = 0, my = 0, raf = 0
  const onMove = (e: PointerEvent) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5 }
  addEventListener('pointermove', onMove)
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  }
  resize(); addEventListener('resize', resize)

  const t0 = performance.now()
  const frame = (now: number) => {
    const t = (now - t0) / 1000
    const k = Math.min(1, t / 1.7)
    // Entrada: cresce girando e desacelera até ficar de frente
    medal.scale.setScalar(reduce ? 1 : Math.max(0.001, easeOutBack(Math.min(1, t / 0.9))))
    const spin = reduce ? 0 : (1 - (1 - Math.pow(1 - k, 3))) * Math.PI * 6
    medal.rotation.y = spin + Math.sin(t * 1.3) * 0.28 * k + mx * 0.6
    medal.rotation.x = Math.sin(t * 0.9) * 0.08 + my * 0.4
    // Brilho: luzes orbitando passam pela face
    violet.position.set(Math.cos(t * 1.4) * 3.2, Math.sin(t * 1.1) * 2, 3)
    pink.position.set(Math.cos(t * 1.4 + Math.PI) * 3.2, Math.sin(t * 0.8 + 1) * 2, 2.6)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    destroy() {
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', onMove); removeEventListener('resize', resize)
      ;[face, sideMat, faceMat, coinGeo, rimGeo, rimMat].forEach(d => d.dispose())
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove()
    },
  }
}
