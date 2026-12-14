/**
 * Conta do sorteio da roleta, sem 3D: a roda 3D (roulette.ts) e o sorteio 2D
 * do visual Business usam as mesmas fórmulas. Com o ângulo inicial (th0) e a
 * força (w0), o giro para sempre no mesmo nome — é isso que quem assiste ao
 * vivo recebe.
 */
export const TAU = Math.PI * 2
export const norm = (a: number) => ((a % TAU) + TAU) % TAU

/** Ângulo da roda parada, antes do primeiro giro. */
export const START_THETA = Math.PI / 2 - 0.3

/** Duração do giro (s): começa na velocidade w0 e para suave em T. */
export const spinTime = (w0: number) => 4.8 + Math.min(3, Math.abs(w0) * 0.1)
/** Distância total do giro. */
export const spinDist = (w0: number) => (w0 * spinTime(w0)) / 3

/** Força sorteada pelo botão (forte o bastante para dar várias voltas). */
export const randomForce = () => (13 + Math.random() * 9) * (Math.random() < 0.5 ? -1 : 1)

/** Fatia embaixo da lingueta (no topo da roda) para o ângulo `theta`. */
export function sliceAt(theta: number, count: number) {
  const n = Math.max(1, count)
  return Math.floor(norm(Math.PI / 2 - theta) / (TAU / n)) % n
}

/** Onde o giro (th0, w0) para, com `count` fatias. */
export const landingIndex = (th0: number, w0: number, count: number) => sliceAt(th0 + spinDist(w0), count)
