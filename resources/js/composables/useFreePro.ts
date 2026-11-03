import { computed, ref } from 'vue'
import { billingApi } from '@/api/billing'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'

const starting = ref(false)

/**
 * Pro sem pagar: o teste de 7 dias (uma vez por conta) e os meses ganhos
 * indicando amigos. Ao começar o teste, o projeto aberto já destrava na hora.
 */
export function useFreePro() {
  const auth = useAuthStore()
  const toast = useToast()

  const freePro = computed(() => auth.user?.free_pro ?? null)
  const trialAvailable = computed(() => !!auth.user?.trial_available)
  const daysLeft = computed(() => {
    if (!freePro.value) return 0
    return Math.max(0, Math.ceil((new Date(freePro.value.until).getTime() - Date.now()) / 86_400_000))
  })

  async function startTrial() {
    if (starting.value) return
    starting.value = true
    try {
      const { data } = await billingApi.startTrial()
      auth.setUser(data.user)
      const projects = useProjectsStore()
      if (projects.currentProject) await projects.fetchProject(projects.currentProject.id)
      toast.success('Pronto: 7 dias de Pro liberados para os grupos que você criou.')
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? 'Não foi possível começar o teste agora.')
    } finally {
      starting.value = false
    }
  }

  return { freePro, trialAvailable, daysLeft, starting, startTrial }
}
