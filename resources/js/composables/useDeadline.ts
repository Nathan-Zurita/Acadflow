import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/**
 * Contagem regressiva até a entrega do projeto. A entrega vale até o fim do
 * dia (23:59:59, horário local). Com mais de 2 dias, o relógio anda de minuto
 * em minuto; na reta final, de segundo em segundo.
 *
 * urgency vai de 0 (calma, 14+ dias) a 1 (atrasado), subindo devagar no
 * começo e rápido no fim; é ela que agita a esfera e esquenta o fundo.
 */
export type DeadlinePhase = 'none' | 'calm' | 'near' | 'final' | 'today' | 'late' | 'done'

const DAY = 86_400_000

export function useDeadline(deadline: Ref<string | null | undefined>, startedAt: Ref<string | null | undefined>, done?: Ref<boolean>) {
  const now = ref(Date.now())
  let timer = 0

  const due = computed(() => {
    if (!deadline.value) return null
    const [y, m, d] = deadline.value.slice(0, 10).split('-').map(Number)
    return new Date(y, m - 1, d, 23, 59, 59).getTime()
  })
  const msLeft = computed(() => (due.value === null ? 0 : due.value - now.value))

  const phase = computed<DeadlinePhase>(() => {
    if (due.value === null) return 'none'
    if (done?.value) return 'done'
    const left = msLeft.value
    if (left < 0) return 'late'
    if (new Date(due.value).toDateString() === new Date(now.value).toDateString()) return 'today'
    if (left <= 3 * DAY) return 'final'
    if (left <= 7 * DAY) return 'near'
    return 'calm'
  })

  const urgency = computed(() => {
    if (phase.value === 'none' || phase.value === 'done') return 0
    if (phase.value === 'late') return 1
    const u = Math.max(0, Math.min(1, 1 - msLeft.value / (14 * DAY)))
    return u * u
  })

  /** Parte do prazo que ainda resta (de quando o projeto começou até a entrega). */
  const fractionLeft = computed(() => {
    if (due.value === null) return null
    const start = startedAt.value ? new Date(startedAt.value).getTime() : due.value - 30 * DAY
    const total = Math.max(DAY, due.value - start)
    return Math.max(0, Math.min(1, msLeft.value / total))
  })

  const parts = computed(() => {
    const s = Math.max(0, Math.floor(Math.abs(msLeft.value) / 1000))
    return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }
  })

  /** Texto curto: "18 dias", "2d 14h", "5h 12min", "atrasado há 2 dias". */
  const label = computed(() => {
    const { d, h, m } = parts.value
    switch (phase.value) {
      case 'none': return ''
      case 'done': return 'entregue'
      case 'late': return d > 0 ? `atrasado há ${d} dia${d > 1 ? 's' : ''}` : `atrasado há ${h}h`
      case 'calm': return `${d} dias`
      default: return d > 0 ? `${d}d ${h}h` : `${h}h ${String(m).padStart(2, '0')}min`
    }
  })

  function schedule() {
    clearTimeout(timer)
    const fast = phase.value === 'final' || phase.value === 'today'
    timer = window.setTimeout(() => { now.value = Date.now(); schedule() }, fast ? 1000 : 30_000)
  }
  onMounted(schedule)
  watch(phase, schedule)
  onBeforeUnmount(() => clearTimeout(timer))

  return { phase, urgency, msLeft, fractionLeft, parts, label }
}
