<template>
  <div class="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-dark-950 px-4 text-dark-100">
    <AuthBackground />

    <div class="relative z-10 w-full max-w-md">
      <div v-if="loading" class="text-center" role="status">
        <div class="mx-auto mb-4 h-12 w-12">
          <span class="block h-full w-full rounded-full border-4 border-accent-500/25 border-t-accent-500 animate-spin" />
        </div>
        <p class="text-sm text-dark-400">Abrindo o convite…</p>
      </div>

      <!-- Convite de outra conta -->
      <div v-else-if="wrongAccount" class="glass border-gradient rounded-2xl p-8 text-center animate-scale-in">
        <div class="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-amber-500/25 bg-amber-500/10 text-amber-400">
          <svg class="relative h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20a6 6 0 0 0-12 0"/><circle cx="12" cy="10" r="4"/><circle cx="12" cy="12" r="10"/></svg>
        </div>
        <h2 class="text-xl font-semibold tracking-tight text-strong">Convite de outra conta</h2>
        <p class="mt-1.5 text-sm text-dark-400">
          Este convite foi enviado para <strong class="font-medium text-dark-200">{{ invite?.email_hint }}</strong>.
          Entre com a conta desse e-mail, ou crie uma conta com ele.
        </p>
        <button type="button" class="btn-cta mt-6" @click="switchAccount">Trocar de conta</button>
      </div>

      <!-- Inválido / vencido / sem vaga -->
      <div v-else-if="errorMessage" class="glass border-gradient rounded-2xl p-8 text-center animate-scale-in">
        <div class="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-red-500/25 bg-red-500/10 text-red-400">
          <svg class="relative h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>
        </div>
        <h2 class="text-xl font-semibold tracking-tight text-strong">{{ errorTitle }}</h2>
        <p class="mt-1.5 text-sm text-dark-400">{{ errorMessage }}</p>
        <RouterLink to="/" class="btn-cta mt-6">Ir ao início</RouterLink>
      </div>

      <!-- Entrou -->
      <div v-else-if="joined" class="glass border-gradient rounded-2xl p-8 text-center animate-scale-in">
        <div class="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
          <svg class="relative h-8 w-8 check-draw" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg>
        </div>
        <h2 class="text-xl font-semibold tracking-tight text-strong">
          {{ alreadyMember ? 'Você já faz parte' : `Você entrou em ${joinedName}` }}
        </h2>
        <p class="mt-1.5 text-sm text-dark-400">
          Os projetos da organização em que você for incluído aparecem na sua lista. Ao criar um projeto, escolha a organização em "Onde criar".
        </p>
        <RouterLink to="/organizacao" class="btn-cta mt-6">Ver a organização</RouterLink>
      </div>

      <!-- Recusou -->
      <div v-else-if="declined" class="glass border-gradient rounded-2xl p-8 text-center animate-scale-in">
        <h2 class="text-xl font-semibold tracking-tight text-strong">Convite recusado</h2>
        <p class="mt-1.5 text-sm text-dark-400">Avisamos quem convidou. Se mudar de ideia, peça um novo convite.</p>
        <RouterLink to="/" class="btn-cta mt-6">Ir ao início</RouterLink>
      </div>

      <!-- Prévia do convite -->
      <div v-else-if="invite" class="glass border-gradient rounded-2xl p-8 animate-scale-in">
        <div class="text-center">
          <div class="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl text-2xl font-semibold text-white" :style="{ background: orgColor }">
            <span class="relative">{{ invite.organization.name?.[0]?.toUpperCase() || '#' }}</span>
          </div>
          <p class="text-xs font-medium uppercase tracking-wide text-dark-500">Convite para a organização</p>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight text-strong">{{ invite.organization.name }}</h1>

          <div v-if="invite.invited_by" class="mt-4 inline-flex items-center gap-2 rounded-full border border-white/8 bg-dark-800/60 py-1 pl-1 pr-3">
            <img v-if="invite.invited_by.avatar" :src="invite.invited_by.avatar" alt="" class="h-6 w-6 rounded-full object-cover" />
            <span v-else class="flex h-6 w-6 items-center justify-center rounded-full bg-accent-500/20 text-[11px] font-semibold text-accent-300">
              {{ invite.invited_by.name?.[0]?.toUpperCase() }}
            </span>
            <span class="text-xs text-dark-300">Convidado por <strong class="font-medium text-strong">{{ invite.invited_by.name }}</strong></span>
          </div>

          <div class="mt-3 flex items-center justify-center gap-2 text-xs text-dark-500">
            <span>{{ invite.organization.members_count }} {{ invite.organization.members_count === 1 ? 'pessoa' : 'pessoas' }}</span>
            <span class="h-1 w-1 rounded-full bg-dark-600" />
            <span class="rounded-full bg-accent-500/15 px-2 py-0.5 font-medium text-accent-400">{{ invite.role === 'admin' ? 'Administrador' : 'Membro' }}</span>
          </div>
          <p v-if="invite.kind === 'email' && invite.email_hint" class="mt-3 text-xs text-dark-500">Enviado para {{ invite.email_hint }}</p>
        </div>

        <p class="mt-5 text-sm leading-relaxed text-dark-400">
          Ao entrar, você passa a usar o plano Business da organização nos projetos dela. Seus projetos pessoais continuam só seus.
        </p>

        <div class="mt-6 space-y-3">
          <template v-if="isLoggedIn">
            <button type="button" class="btn-cta" :disabled="busy" @click="accept">{{ busy ? 'Entrando…' : `Entrar como ${auth.user?.name?.split(' ')[0]}` }}</button>
            <button v-if="invite.kind === 'email'" type="button" class="btn-ghost" :disabled="busy" @click="decline">Recusar convite</button>
            <button type="button" class="w-full text-center text-xs text-dark-500 underline underline-offset-4 hover:text-dark-300" @click="switchAccount">Não é você? Trocar de conta</button>
          </template>
          <template v-else>
            <p class="text-center text-sm text-dark-400">Entre ou crie uma conta{{ invite.kind === 'email' ? ' com o e-mail que recebeu o convite' : '' }} para continuar.</p>
            <RouterLink :to="`/login?redirect=${encodeURIComponent(fullPath)}`" class="btn-cta">Fazer login</RouterLink>
            <RouterLink :to="`/register?redirect=${encodeURIComponent(fullPath)}`" class="btn-ghost">Criar conta</RouterLink>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { organizationApi, type OrgInviteInfo } from '@/api/organization'
import AuthBackground from '@/components/auth/AuthBackground.vue'

/**
 * Convite para a organização (Business). Diferente do convite de projeto, não
 * entra sozinho: entrar numa empresa é uma decisão, então pede o clique.
 */
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const token = computed(() => route.params.token as string)
const fullPath = computed(() => route.fullPath)
const isLoggedIn = computed(() => !!auth.user)

const loading = ref(true)
const busy = ref(false)
const invite = ref<OrgInviteInfo | null>(null)
const wrongAccount = ref(false)
const errorTitle = ref('Convite indisponível')
const errorMessage = ref('')
const joined = ref(false)
const joinedName = ref('')
const alreadyMember = ref(false)
const declined = ref(false)

const COLORS = ['#4f46e5', '#0f766e', '#be185d', '#b45309', '#1d4ed8', '#7c3aed', '#047857', '#0369a1']
const orgColor = computed(() => {
  const name = invite.value?.organization.name ?? ''
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return COLORS[Math.abs(hash) % COLORS.length]
})

onMounted(async () => {
  try {
    invite.value = (await organizationApi.inviteInfo(token.value)).data
  } catch {
    errorTitle.value = 'Link inválido'
    errorMessage.value = 'Este convite venceu, foi cancelado ou já foi usado. Peça um novo a quem convidou.'
    loading.value = false
    return
  }
  // O aceite exige e-mail verificado: verifica e volta aqui
  if (isLoggedIn.value && !auth.isVerified) {
    router.replace({ path: '/verify-email', query: { redirect: fullPath.value } })
    return
  }
  loading.value = false
})

async function accept() {
  busy.value = true
  try {
    const { data } = await organizationApi.acceptInvite(token.value)
    joinedName.value = data.organization.name
    alreadyMember.value = !!data.already_member
    joined.value = true
    await auth.fetchMe()
  } catch (e: any) {
    const res = e?.response
    if (res?.status === 403 && res.data?.wrong_account) wrongAccount.value = true
    else {
      errorTitle.value = res?.data?.limit_reached === 'seats' ? 'Sem vagas' : 'Não foi possível entrar'
      errorMessage.value = res?.data?.message ?? 'Tente de novo em instantes.'
    }
  } finally {
    busy.value = false
  }
}

async function decline() {
  busy.value = true
  try {
    await organizationApi.declineInvite(token.value)
    declined.value = true
  } catch (e: any) {
    if (e?.response?.status === 403 && e.response.data?.wrong_account) wrongAccount.value = true
    else errorMessage.value = e?.response?.data?.message ?? 'Não foi possível recusar o convite.'
  } finally {
    busy.value = false
  }
}

async function switchAccount() {
  await auth.logout()
  // Recarrega: limpa os stores para a próxima conta desta aba
  window.location.assign('/login?redirect=' + encodeURIComponent(fullPath.value))
}
</script>

<style scoped>
.btn-cta {
  display: flex; width: 100%; align-items: center; justify-content: center; border-radius: 0.75rem; padding: 0.65rem 1rem;
  font-size: 0.875rem; font-weight: 600; color: #fff;
  background: linear-gradient(180deg, rgb(var(--accent-500)), rgb(var(--accent-600)));
  box-shadow: 0 8px 24px -8px rgb(var(--accent-600) / 0.6), inset 0 1px 0 0 rgb(255 255 255 / 0.2);
  transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.2s;
}
.btn-cta:hover:not(:disabled) { filter: brightness(1.07); }
.btn-cta:active:not(:disabled) { transform: scale(0.98); }
.btn-cta:disabled, .btn-ghost:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-ghost {
  display: flex; width: 100%; align-items: center; justify-content: center; border-radius: 0.75rem; padding: 0.65rem 1rem;
  font-size: 0.875rem; font-weight: 600; color: rgb(var(--d-200)); background: rgb(var(--d-800) / 0.6);
  backdrop-filter: blur(8px); border: 1px solid rgb(255 255 255 / 0.08);
  transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s, border-color 0.2s;
}
.btn-ghost:hover:not(:disabled) { background: rgb(var(--d-700) / 0.7); border-color: rgb(255 255 255 / 0.14); }
.check-draw path { stroke-dasharray: 26; stroke-dashoffset: 26; animation: draw 0.5s cubic-bezier(0.65, 0, 0.35, 1) 0.15s forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .check-draw path { animation: none; stroke-dashoffset: 0; } }
</style>
