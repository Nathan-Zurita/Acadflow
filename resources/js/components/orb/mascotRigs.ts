import {
  BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, SphereGeometry, TorusGeometry, Vector2, type BufferGeometry, type Material, type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/**
 * Os 10 personagens do mascote. Cada um monta o próprio corpo (com orelhas,
 * rabinho, perninhas…) e diz onde ficam olhos e boca; o rosto (olhos que
 * seguem o mouse, piscada, bocas, bochechas) é o mesmo para todos e é
 * montado pelo Mascot. `animate` mexe nas partes próprias (rabo abanando,
 * tentáculos, antena piscando…).
 */
export const MASCOT_KINDS = ['bolinha', 'dino', 'gatinho', 'robo', 'pinguim', 'coruja', 'fantasma', 'polvo', 'sapo', 'cogumelo'] as const
export type MascotKind = typeof MASCOT_KINDS[number]

export const MASCOT_INFO: Record<MascotKind, { name: string; color: string }> = {
  bolinha: { name: 'Bolinha', color: '#8b5cff' },
  dino: { name: 'Dino', color: '#4cc77f' },
  gatinho: { name: 'Gatinho', color: '#ffa65c' },
  robo: { name: 'Robô', color: '#8fa3d6' },
  pinguim: { name: 'Pinguim', color: '#3b4566' },
  coruja: { name: 'Coruja', color: '#b0805e' },
  fantasma: { name: 'Fantasminha', color: '#d9d2ff' },
  polvo: { name: 'Polvo', color: '#ff7eb6' },
  sapo: { name: 'Sapo', color: '#7ed957' },
  cogumelo: { name: 'Cogumelo', color: '#ff5a5f' },
}

export interface FaceSpec {
  eyeX: number; eyeY: number; eyeZ: number; eyeScale?: number
  mouthY: number; mouthZ: number; mouthScale?: number
  cheekX: number; cheekY: number; cheekZ: number
  drop: [number, number, number]
  ink?: string // cor de sobrancelha e boca
  noMouth?: boolean
}
export interface AnimCtx { t: number; mood: string; hop: number; cheer: number }
export interface Rig {
  body: Group
  face: FaceSpec
  /** Flutua (sem pés no chão): a sombra fica fraca e ele boia. */
  floats?: boolean
  animate?: (c: AnimCtx) => void
  disposables: (BufferGeometry | Material)[]
}

/* ── ajudantes ──────────────────────────────────────────────────── */
function kit() {
  const disposables: (BufferGeometry | Material)[] = []
  const track = <T extends BufferGeometry | Material>(x: T) => { disposables.push(x); return x }
  const mat = (color: string, extra: Partial<ConstructorParameters<typeof MeshPhysicalMaterial>[0]> = {}) =>
    track(new MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4, sheenColor: new Color('#ffffff'), ...extra }))
  const mesh = (geo: BufferGeometry, m: Material, at: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) => {
    const o = new Mesh(track(geo), m)
    o.position.set(...at); o.scale.set(...scale)
    return o
  }
  /** Esfera com degradê de cor de baixo para cima. */
  const gradSphere = (r: number, top: string, bottom: string, seg = 56) => {
    const g = new SphereGeometry(r, seg, seg)
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3)
    const a = new Color(bottom), b = new Color(top), c = new Color()
    for (let i = 0; i < pos.count; i++) {
      c.copy(a).lerp(b, (pos.getY(i) / r + 1) / 2)
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new BufferAttribute(col, 3))
    return g
  }
  return { disposables, track, mat, mesh, gradSphere }
}

const faceDefault: FaceSpec = {
  eyeX: 0.36, eyeY: 0.2, eyeZ: 0.82, mouthY: -0.16, mouthZ: 0.95,
  cheekX: 0.6, cheekY: -0.08, cheekZ: 0.8, drop: [0.78, 0.55, 0.55],
}

/** Perninhas curtas com pezinhos (gordinhos), presas embaixo do corpo. */
function legs(k: ReturnType<typeof kit>, color: string, x = 0.38, y = -0.92, footColor = color) {
  const g = new Group()
  const m = k.mat(color), fm = k.mat(footColor)
  const parts: Object3D[] = []
  for (const side of [-1, 1]) {
    const leg = new Group()
    leg.position.set(side * x, y, 0.05)
    leg.add(k.mesh(new CylinderGeometry(0.13, 0.15, 0.32, 16), m, [0, -0.06, 0]))
    leg.add(k.mesh(new SphereGeometry(0.2, 20, 20), fm, [0, -0.22, 0.08], [1, 0.55, 1.35]))
    g.add(leg); parts.push(leg)
  }
  return { group: g, parts }
}
/** Passinhos: as pernas sobem e descem alternadas quando ele está animado. */
const stepLegs = (parts: Object3D[], c: AnimCtx, speed = 9) => {
  const go = c.mood === 'happy' || c.cheer > 0
  parts.forEach((p, i) => {
    p.userData.base ??= p.position.y
    const target = go ? Math.max(0, Math.sin(c.t * speed + i * Math.PI)) * 0.08 : 0
    p.userData.off = (p.userData.off ?? 0) + (target - (p.userData.off ?? 0)) * 0.3
    p.position.y = p.userData.base + p.userData.off
  })
}

/* ── personagens ────────────────────────────────────────────────── */
export function buildRig(kind: MascotKind): Rig {
  const k = kit()
  const body = new Group()

  switch (kind) {
    case 'dino': {
      const skin = k.mat('#4cc77f'), dark = k.mat('#2fa866'), belly = k.mat('#fff1b8'), spike = k.mat('#ff9f43')
      body.add(k.mesh(new SphereGeometry(1, 56, 56), skin, [0, 0, 0], [1, 0.95, 0.92]))
      body.add(k.mesh(new SphereGeometry(0.62, 40, 40), belly, [0, -0.28, 0.5], [1, 0.95, 0.55]))
      // Espinhos nas costas
      for (const [y, z, rx] of [[0.98, -0.1, 0], [0.78, -0.62, -0.7], [0.32, -0.92, -1.25]]) {
        const s = k.mesh(new ConeGeometry(0.17, 0.34, 16), spike, [0, y, z]); s.rotation.x = rx
        body.add(s)
      }
      // Rabinho
      const tail = new Group(); tail.position.set(0.2, -0.55, -0.75)
      const tm = k.mesh(new ConeGeometry(0.3, 0.9, 20), skin, [0, 0, -0.38]); tm.rotation.x = -Math.PI / 2 - 0.35
      tail.add(tm); body.add(tail)
      // Bracinhos
      for (const s of [-1, 1]) body.add(k.mesh(new SphereGeometry(0.16, 16, 16), dark, [s * 0.82, -0.25, 0.35], [0.8, 1.2, 0.8]))
      const lg = legs(k, '#4cc77f', 0.4, -0.88, '#2fa866'); body.add(lg.group)
      return { body, face: { ...faceDefault, eyeY: 0.28 }, disposables: k.disposables, animate: c => {
        tail.rotation.y = Math.sin(c.t * (c.mood === 'happy' ? 7 : 3)) * 0.45
        stepLegs(lg.parts, c)
      } }
    }
    case 'gatinho': {
      const fur = k.mat('#ffa65c'), inner = k.mat('#ffc8d8'), white = k.mat('#fff6ec'), whisk = k.track(new MeshBasicMaterial({ color: '#7a4a2a' }))
      body.add(k.mesh(new SphereGeometry(1, 56, 56), fur, [0, 0, 0], [1.02, 0.95, 0.95]))
      const ears: Mesh[] = []
      for (const s of [-1, 1]) {
        const ear = k.mesh(new ConeGeometry(0.3, 0.5, 4), fur, [s * 0.55, 0.9, 0]); ear.rotation.z = -s * 0.35; ear.rotation.y = Math.PI / 4
        ear.add(k.mesh(new ConeGeometry(0.17, 0.3, 4), inner, [0, -0.04, 0.09]))
        body.add(ear); ears.push(ear)
        // Bigodes
        for (const dy of [-0.05, 0.05]) {
          const w = k.mesh(new CylinderGeometry(0.012, 0.012, 0.55, 6), whisk, [s * 0.62, -0.12 + dy, 0.82]); w.rotation.z = Math.PI / 2 + s * dy * 3
          body.add(w)
        }
      }
      body.add(k.mesh(new SphereGeometry(0.3, 24, 24), white, [0, -0.2, 0.82], [1.2, 0.8, 0.6]))
      body.add(k.mesh(new SphereGeometry(0.07, 12, 12), inner, [0, -0.08, 1.0]))
      const tail = new Group(); tail.position.set(-0.6, -0.5, -0.6)
      const tg = new TorusGeometry(0.45, 0.1, 12, 30, Math.PI * 1.1)
      tail.add(k.mesh(tg, fur, [0, 0.35, 0])); body.add(tail)
      const lg = legs(k, '#ffa65c', 0.36, -0.88, '#fff6ec'); body.add(lg.group)
      return { body, face: { ...faceDefault, mouthY: -0.26, mouthZ: 1.0, mouthScale: 0.7 }, disposables: k.disposables, animate: c => {
        tail.rotation.z = Math.sin(c.t * 2.2) * 0.35
        const twitch = Math.sin(c.t * 0.9) > 0.97 ? Math.sin(c.t * 40) * 0.15 : 0
        ears[0].rotation.x = twitch
        stepLegs(lg.parts, c)
      } }
    }
    case 'robo': {
      const metal = k.mat('#9fb0dc', { metalness: 0.55, roughness: 0.3 }), plate = k.mat('#1b2340', { roughness: 0.15 }), accent = k.mat('#5ce1e6', { emissive: new Color('#5ce1e6'), emissiveIntensity: 0.6 })
      body.add(k.mesh(new RoundedBoxGeometry(1.8, 1.7, 1.45, 4, 0.28), metal))
      body.add(k.mesh(new RoundedBoxGeometry(1.4, 0.95, 0.2, 4, 0.12), plate, [0, 0.08, 0.66]))
      for (const s of [-1, 1]) body.add(Object.assign(k.mesh(new CylinderGeometry(0.2, 0.2, 0.18, 20), metal, [s * 0.98, 0.1, 0]), {}))
      body.children.slice(-2).forEach(e => { e.rotation.z = Math.PI / 2 })
      body.add(k.mesh(new CylinderGeometry(0.035, 0.035, 0.45, 8), metal, [0, 1.05, 0]))
      const bulbMat = k.mat('#ff5f7a', { emissive: new Color('#ff5f7a'), emissiveIntensity: 1 })
      const bulb = k.mesh(new SphereGeometry(0.12, 16, 16), bulbMat, [0, 1.32, 0]); body.add(bulb)
      body.add(k.mesh(new RoundedBoxGeometry(0.5, 0.12, 0.05, 2, 0.04), accent, [0, -0.6, 0.73]))
      const lg = legs(k, '#7d8dba', 0.42, -0.95, '#5b6a96'); body.add(lg.group)
      return { body, face: { ...faceDefault, eyeX: 0.33, eyeY: 0.18, eyeZ: 0.7, mouthY: -0.17, mouthZ: 0.79, ink: '#5ce1e6', cheekZ: 0.76, cheekY: -0.12 }, disposables: k.disposables, animate: c => {
        bulbMat.emissiveIntensity = 0.4 + (Math.sin(c.t * (c.mood === 'worried' ? 12 : 3)) + 1) * 0.5
        stepLegs(lg.parts, c, 7)
      } }
    }
    case 'pinguim': {
      const dark = k.mat('#2e3654'), white = k.mat('#fbfbff'), orange = k.mat('#ff9f1c')
      body.add(k.mesh(new SphereGeometry(1, 56, 56), dark, [0, 0, 0], [0.95, 1.08, 0.9]))
      body.add(k.mesh(new SphereGeometry(0.78, 48, 48), white, [0, -0.08, 0.3], [0.95, 1.08, 0.75]))
      const beak = k.mesh(new ConeGeometry(0.11, 0.28, 16), orange, [0, 0.0, 0.98]); beak.rotation.x = Math.PI / 2; body.add(beak)
      const wings: Mesh[] = []
      for (const s of [-1, 1]) {
        const w = k.mesh(new SphereGeometry(0.42, 24, 24), dark, [s * 0.9, -0.15, 0], [0.25, 1, 0.6]); w.rotation.z = s * 0.25
        body.add(w); wings.push(w)
        body.add(k.mesh(new SphereGeometry(0.2, 16, 16), orange, [s * 0.32, -1.02, 0.25], [1.1, 0.4, 1.5]))
      }
      return { body, face: { ...faceDefault, eyeY: 0.32, eyeX: 0.3, eyeZ: 0.78, mouthY: -0.2, mouthZ: 0.92, mouthScale: 0.6 }, disposables: k.disposables, animate: c => {
        const flap = c.mood === 'happy' || c.cheer > 0 ? Math.sin(c.t * 14) * 0.5 : Math.sin(c.t * 1.5) * 0.08
        wings[0].rotation.z = -0.25 - flap; wings[1].rotation.z = 0.25 + flap
      } }
    }
    case 'coruja': {
      const brown = k.mat('#b0805e'), light = k.mat('#f3dcc2'), disc = k.mat('#e8c9a5'), beakM = k.mat('#ffb347')
      body.add(k.mesh(new SphereGeometry(1, 56, 56), brown, [0, 0, 0], [1, 1.02, 0.95]))
      body.add(k.mesh(new SphereGeometry(0.6, 40, 40), light, [0, -0.38, 0.55], [1, 0.9, 0.5]))
      for (const s of [-1, 1]) {
        body.add(k.mesh(new SphereGeometry(0.34, 32, 32), disc, [s * 0.36, 0.22, 0.74], [1, 1, 0.35]))
        const tuft = k.mesh(new ConeGeometry(0.13, 0.4, 12), brown, [s * 0.55, 0.95, 0]); tuft.rotation.z = -s * 0.5; body.add(tuft)
      }
      const beak = k.mesh(new ConeGeometry(0.09, 0.22, 12), beakM, [0, -0.02, 0.96]); beak.rotation.x = Math.PI / 2 + 0.4; body.add(beak)
      const wings: Mesh[] = []
      for (const s of [-1, 1]) { const w = k.mesh(new SphereGeometry(0.45, 24, 24), brown, [s * 0.92, -0.1, 0], [0.3, 0.9, 0.6]); body.add(w); wings.push(w) }
      const lg = legs(k, '#ffb347', 0.3, -0.95, '#ffb347'); body.add(lg.group)
      return { body, face: { ...faceDefault, eyeX: 0.36, eyeY: 0.22, eyeZ: 0.86, eyeScale: 1.15, mouthY: -0.25, mouthZ: 0.93, mouthScale: 0.55 }, disposables: k.disposables, animate: c => {
        body.rotation.z = Math.sin(c.t * 0.8) * (c.mood === 'sleepy' ? 0.02 : 0.06)
        const flap = c.cheer > 0 ? Math.sin(c.t * 16) * 0.6 : 0
        wings[0].rotation.z = flap; wings[1].rotation.z = -flap
      } }
    }
    case 'fantasma': {
      const ghost = k.mat('#f1edff', { transparent: true, opacity: 0.92, emissive: new Color('#b9a8ff'), emissiveIntensity: 0.18 })
      // Corpo de "lençol": perfil girado, com a barra ondulada
      const pts: Vector2[] = []
      for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI / 2; pts.push(new Vector2(Math.sin(a) * 0.95, Math.cos(a) * 0.95)) }
      pts.push(new Vector2(0.97, -0.4), new Vector2(1.0, -0.95))
      const lathe = new LatheGeometry(pts.reverse(), 48)
      const pos = lathe.attributes.position
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -0.9) {
        const a = Math.atan2(pos.getZ(i), pos.getX(i)); pos.setY(i, pos.getY(i) + Math.sin(a * 6) * 0.12)
      }
      lathe.computeVertexNormals()
      const sheet = k.mesh(lathe, ghost); sheet.material.side = 2; body.add(sheet)
      for (const s of [-1, 1]) body.add(k.mesh(new SphereGeometry(0.2, 16, 16), ghost, [s * 0.95, -0.2, 0.1], [0.7, 1, 0.7]))
      return { body, floats: true, face: { ...faceDefault, eyeY: 0.18, eyeZ: 0.8, ink: '#5b4b9a' }, disposables: k.disposables, animate: c => {
        body.position.y = Math.sin(c.t * 1.6) * 0.12 + 0.12
        sheet.rotation.y = Math.sin(c.t * 0.7) * 0.15
      } }
    }
    case 'polvo': {
      const pink = k.mat('#ff7eb6'), spots = k.mat('#ff5b9c')
      body.add(k.mesh(k.gradSphere(1, '#ff8ec4', '#ff6aa8'), k.mat('#ffffff', { vertexColors: true }), [0, 0.12, 0], [1, 1.02, 0.95]))
      ;[[0.5, 0.65, 0.55], [-0.62, 0.5, 0.5], [0.15, 0.95, 0.15]].forEach(p => body.add(k.mesh(new SphereGeometry(0.1, 12, 12), spots, p as [number, number, number], [1, 1, 0.4])))
      const arms: Group[] = []
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6
        const arm = new Group(); arm.position.set(Math.cos(a) * 0.55, -0.7, Math.sin(a) * 0.55); arm.userData.a = a
        for (let j = 0; j < 4; j++) arm.add(k.mesh(new SphereGeometry(0.17 - j * 0.03, 14, 14), pink, [Math.cos(a) * j * 0.18, -j * 0.08, Math.sin(a) * j * 0.18]))
        body.add(arm); arms.push(arm)
      }
      return { body, face: { ...faceDefault, eyeY: 0.3, eyeZ: 0.85, mouthY: -0.08, mouthZ: 0.98 }, disposables: k.disposables, animate: c => {
        arms.forEach((arm, i) => {
          arm.children.forEach((seg, j) => {
            const a = arm.userData.a as number, w = Math.sin(c.t * 3 + i + j * 0.8) * 0.06 * j
            seg.position.set(Math.cos(a) * j * 0.18 + w, -j * 0.08 + Math.abs(w) * 0.5, Math.sin(a) * j * 0.18 - w)
          })
        })
      } }
    }
    case 'sapo': {
      const green = k.mat('#7ed957'), belly = k.mat('#e9ffd6'), dark = k.mat('#5bb83a')
      body.add(k.mesh(new SphereGeometry(1, 56, 56), green, [0, -0.1, 0], [1.12, 0.82, 0.95]))
      body.add(k.mesh(new SphereGeometry(0.7, 40, 40), belly, [0, -0.35, 0.45], [1.1, 0.75, 0.6]))
      for (const s of [-1, 1]) {
        body.add(k.mesh(new SphereGeometry(0.32, 28, 28), green, [s * 0.42, 0.62, 0.42]))
        body.add(k.mesh(new SphereGeometry(0.34, 24, 24), dark, [s * 0.85, -0.72, 0.1], [0.9, 0.55, 1.3]))
        body.add(k.mesh(new SphereGeometry(0.16, 16, 16), dark, [s * 0.42, -0.86, 0.6], [1.2, 0.5, 1.2]))
      }
      return { body, face: { ...faceDefault, eyeX: 0.42, eyeY: 0.66, eyeZ: 0.62, eyeScale: 0.95, mouthY: -0.02, mouthZ: 0.92, mouthScale: 1.7, cheekY: 0.02, cheekX: 0.68 }, disposables: k.disposables, animate: c => {
        // Pernas de trás esticam quando ele pula (filhos 3 e 6: perna de cada lado)
        const hopLegs = Math.max(0, c.hop) * 0.6
        body.children[3].scale.y = 0.55 + hopLegs; body.children[6].scale.y = 0.55 + hopLegs
      } }
    }
    case 'cogumelo': {
      const cap = k.mat('#ff5a5f'), dot = k.mat('#ffffff'), stem = k.mat('#fff1dc')
      body.add(k.mesh(new CylinderGeometry(0.62, 0.7, 1.15, 40), stem, [0, -0.35, 0]))
      body.add(k.mesh(new SphereGeometry(0.66, 40, 40), stem, [0, -0.88, 0], [1.05, 0.25, 1.05]))
      const capG = new Group(); capG.position.y = 0.2
      capG.add(k.mesh(new SphereGeometry(1.08, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2), cap, [0, 0, 0], [1, 0.85, 1]))
      ;[[0.35, 0.72, 0.6], [-0.55, 0.55, 0.62], [0.75, 0.42, 0.1], [-0.2, 0.86, -0.3], [0.05, 0.5, 0.92]].forEach(p =>
        capG.add(k.mesh(new SphereGeometry(0.13, 14, 14), dot, p as [number, number, number], [1, 0.45, 1])))
      body.add(capG)
      const lg = legs(k, '#fff1dc', 0.3, -0.98, '#e8c9a5'); body.add(lg.group)
      return { body, face: { ...faceDefault, eyeX: 0.26, eyeY: -0.12, eyeZ: 0.62, eyeScale: 0.85, mouthY: -0.45, mouthZ: 0.68, mouthScale: 0.75, cheekX: 0.45, cheekY: -0.35, cheekZ: 0.6, drop: [0.62, 0.0, 0.5] }, disposables: k.disposables, animate: c => {
        capG.rotation.z = Math.sin(c.t * 1.8) * 0.05; capG.rotation.x = Math.sin(c.t * 1.3) * 0.03
        stepLegs(lg.parts, c)
      } }
    }
    default: {
      // Bolinha: o mascote original, degradê violeta → rosa
      body.add(k.mesh(k.gradSphere(1, '#8b5cff', '#ff6fb1', 64), k.mat('#ffffff', { vertexColors: true, roughness: 0.28, clearcoat: 1, sheenColor: new Color('#ffd1ec'), sheen: 0.6 })))
      return { body, face: { ...faceDefault }, disposables: k.disposables }
    }
  }
}
