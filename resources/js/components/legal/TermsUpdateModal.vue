<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="tu-title">
      <div class="w-full max-w-md rounded-2xl border border-dark-700 bg-dark-800 p-6 shadow-2xl">
        <h2 id="tu-title" class="font-display text-xl font-extrabold text-strong">Atualizamos nossos documentos</h2>
        <p class="mt-2 text-sm leading-relaxed text-dark-300">
          Os <RouterLink to="/termos" target="_blank" class="font-semibold text-accent-400 hover:text-accent-300">Termos de Uso</RouterLink>
          e a <RouterLink to="/privacidade" target="_blank" class="font-semibold text-accent-400 hover:text-accent-300">Política de Privacidade</RouterLink>
          ficaram mais claros: quem cuida dos seus dados, com quem eles são compartilhados, por quanto tempo ficam
          guardados, o direito de desistir de uma compra em 7 dias e a idade mínima para usar o AcadFlow.
        </p>
        <label class="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-dark-700 bg-dark-900/60 p-3 text-sm text-dark-200">
          <input v-model="checked" type="checkbox" class="mt-0.5 h-4 w-4 accent-[rgb(var(--accent-500))]">
          <span>Li e aceito os Termos de Uso e a Política de Privacidade.</span>
        </label>
        <p v-if="error" class="mt-2 text-sm text-red-400">{{ error }}</p>
        <div class="mt-5 flex items-center justify-between gap-3">
          <button type="button" class="text-sm text-dark-400 hover:text-dark-200" @click="logout">Sair da conta</button>
          <button type="button" class="btn-primary" :disabled="!checked || busy" @click="accept">{{ busy ? 'Salvando…' : 'Continuar' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import type { User } from '@/types'

/**
 * Quem ainda não aceitou a versão atual dos Termos e da Privacidade (contas
 * antigas, entrada pelo Google, documentos alterados) aceita aqui antes de
 * continuar. O aceite fica guardado com data e versão.
 */
const auth = useAuthStore()
const router = useRouter()
const checked = ref(false)
const busy = ref(false)
const error = ref('')
const open = computed(() => !!auth.user?.terms_outdated)

async function accept() {
  busy.value = true; error.value = ''
  try {
    const { data } = await api.post<{ user: User }>('/account/terms', { accept: true })
    auth.setUser(data.user)
  } catch (e: any) {
    error.value = e?.response?.data?.message ?? 'Não deu para salvar agora. Tente de novo.'
  } finally { busy.value = false }
}
async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>
