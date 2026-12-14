import { onBeforeUnmount, watch, type Ref } from 'vue'
import { confetti } from '@/components/orb/confetti'
import type { DeadlinePhase } from './useDeadline'
import { useToast } from './useToast'
import { businessUiActive } from './useBusinessUi'

/**
 * O clima da reta final fora da esfera:
 * - o fundo do app esquenta e pulsa no ritmo da urgência (--urgency / --beat);
 * - no dia da entrega, uma chuva de confete e um aviso (uma vez por dia por projeto).
 */
export function useDeadlineMood(projectId: number, projectName: Ref<string | undefined>, phase: Ref<DeadlinePhase>, urgency: Ref<number>) {
  const root = document.documentElement
  const toast = useToast()

  watch(urgency, u => {
    root.style.setProperty('--urgency', u.toFixed(3))
    root.style.setProperty('--beat', `${(1 / (1.1 + u * 1.6)).toFixed(2)}s`)
  }, { immediate: true })

  watch(phase, p => {
    if (p !== 'today') return
    const key = `acadflow:entrega:${projectId}:${new Date().toDateString()}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch { /* sem storage: comemora mesmo assim */ }
    // Três rajadas, da esquerda, do meio e da direita
    ;[0.2, 0.5, 0.8].forEach((x, i) => setTimeout(() => confetti(innerWidth * x, innerHeight * 0.32, 90), 250 + i * 260))
    // (o confete não aparece no visual Business; o aviso fica, em tom sóbrio)
    toast.info(businessUiActive()
      ? `A entrega de ${projectName.value ?? 'o projeto'} é hoje.`
      : `É hoje! Dia de entregar ${projectName.value ?? 'o projeto'}. Bora fechar com chave de ouro.`)
  }, { immediate: true })

  onBeforeUnmount(() => {
    root.style.removeProperty('--urgency')
    root.style.removeProperty('--beat')
  })
}
