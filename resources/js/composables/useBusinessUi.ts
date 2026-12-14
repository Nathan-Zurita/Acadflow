import { computed, watchEffect, type ComputedRef } from 'vue'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'

/**
 * Visual profissional do plano Business: uma decisão só, usada pelo app todo.
 *
 * - Dentro de um projeto (/projects/:id/...) vale o plano efetivo do DONO do
 *   projeto (`owner_business`, vindo da API): todo convidado vê o mesmo visual,
 *   e um assinante Business num projeto de outro plano vê o visual daquele projeto.
 * - Nas telas pessoais (início, calendário, projetos, configurações...) vale o
 *   plano efetivo da conta logada. Quem faz parte de uma organização Business também
 *   usa esse visual: o espaço da empresa tem a mesma cara para todos.
 *
 * É só aparência: nada aqui libera ou bloqueia recurso. Os limites e o que cada
 * plano libera continuam vindo de `plan_access` e do servidor.
 */
let state: ComputedRef<boolean> | null = null

/**
 * Último `owner_business` visto de cada projeto. Ao trocar de projeto, o store
 * troca o projeto atual ANTES de a rota mudar; sem isto, a tela que está saindo
 * re-renderizaria por um instante com o visual do outro projeto (e, vindo de um
 * projeto Business, chegaria a criar cenas 3D).
 */
const ownerBusinessById = new Map<number, boolean>()

function build(): ComputedRef<boolean> {
  const auth = useAuthStore()
  const projects = useProjectsStore()
  return computed(() => {
    if (!auth.user) return false
    const route = router.currentRoute.value
    // Só nas telas do app (logado). Páginas públicas (início do site, termos,
    // convite, verificação de relatório) ficam sempre com a experiência padrão.
    if (!route.matched.some(r => r.meta.auth)) return false
    const id = Number(route.params.id)
    if (route.path.startsWith('/projects/') && id) {
      const p = projects.currentProject
      if (p) ownerBusinessById.set(p.id, !!p.owner_business)
      // Projeto ainda carregando e nunca visto: visual padrão até saber o plano do dono
      return ownerBusinessById.get(id) ?? false
    }
    // Telas pessoais: assinante Business ou membro de uma organização Business
    return auth.user.plan === 'business' || !!auth.user.organization?.business
  })
}

/** `true` quando a tela atual deve usar o visual profissional (Business). */
export function useBusinessUi(): ComputedRef<boolean> {
  return (state ??= build())
}

/** Leitura pontual, para código fora de componente (confete, efeitos, cenas 3D). */
export function businessUiActive(): boolean {
  try {
    return useBusinessUi().value
  } catch {
    return false // fora do app (sem Pinia ainda): visual padrão
  }
}

/**
 * Trava das cenas 3D: toda cena WebGL chama isto antes de criar o renderer.
 * No Business a tela já usa a versão 2D; se alguma cena escapar, ela não chega
 * a inicializar (quem chama já trata o erro como "sem 3D").
 */
export function assertSceneAllowed(): void {
  if (businessUiActive()) throw new Error('Cena 3D desligada no visual Business')
}

/** Marca o <html> (data-ui="business") para o CSS global ficar sóbrio. Chamar uma vez, na raiz. */
export function installBusinessUi(): void {
  const on = useBusinessUi()
  watchEffect(() => {
    const root = document.documentElement
    if (on.value) root.dataset.ui = 'business'
    else delete root.dataset.ui
  })
}
