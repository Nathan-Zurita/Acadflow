<template>
  <div class="yo">
    <!-- Perfil -->
    <section class="yo-me">
      <UserAvatar v-if="auth.user" :user="auth.user" class="yo-av h-20 w-20 rounded-full text-3xl" />
      <h1 class="font-display">{{ auth.user?.display_name || auth.user?.name }}</h1>
      <p>{{ auth.user?.email }}</p>
      <span v-if="streak > 0 && !business" class="yo-streak">{{ streak }} {{ streak === 1 ? 'dia seguido' : 'dias seguidos' }} usando o AcadFlow</span>
    </section>

    <!-- Plano -->
    <RouterLink to="/settings/plans" class="yo-plan">
      <span class="yo-plan-mark">{{ planShort }}</span>
      <p><b>{{ planTitle }}</b>{{ planText }}</p>
      <span class="yo-go">Ver</span>
    </RouterLink>

    <!-- Conquistas -->
    <section v-if="medals.length && !business">
      <h2 class="yo-h">Conquistas<span>{{ unlocked }} de {{ medals.length }}</span></h2>
      <div class="yo-medals">
        <div v-for="m in medals.slice(0, 8)" :key="m.key" class="yo-medal" :class="[m.tier, { off: !m.unlocked }]" :title="m.text">
          <i />
          <span>{{ m.unlocked ? m.title : '???' }}</span>
        </div>
      </div>
    </section>

    <!-- Atalhos -->
    <nav class="yo-list" aria-label="Opções da conta">
      <button type="button" class="yo-li" @click="toggleTheme">
        <span class="yo-ic" style="--c:#7b4dff"><svg viewBox="0 0 24 24"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" /></svg></span>
        Tema escuro
        <span class="yo-switch" :class="{ on: isDark }" aria-hidden="true"><i /></span>
      </button>
      <button type="button" class="yo-li" @click="openPalette()">
        <span class="yo-ic" style="--c:#0ea5e9"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg></span>
        Buscar no AcadFlow<span class="yo-arrow">›</span>
      </button>
      <RouterLink to="/settings/plans" class="yo-li">
        <span class="yo-ic" style="--c:#ff5fa2"><svg viewBox="0 0 24 24"><path d="M20 12v8H4v-8M2 7h20v5H2zM12 20V7" /></svg></span>
        Indique e ganhe<span class="yo-arrow">›</span>
      </RouterLink>
      <button v-if="canInstall" type="button" class="yo-li" @click="installApp">
        <span class="yo-ic" style="--c:#22c55e"><svg viewBox="0 0 24 24"><path d="M12 4v12M6 10l6 6 6-6M5 20h14" /></svg></span>
        Instalar o app<span class="yo-arrow">›</span>
      </button>
      <div v-else-if="showIosHelp" class="yo-li yo-static">
        <span class="yo-ic" style="--c:#22c55e"><svg viewBox="0 0 24 24"><path d="M12 4v12M6 10l6 6 6-6M5 20h14" /></svg></span>
        <span class="yo-help">Instale no iPhone: toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b></span>
      </div>
      <RouterLink v-if="auth.user?.organization || auth.user?.plan === 'business'" to="/organizacao" class="yo-li">
        <span class="yo-ic" style="--c:#6366f1"><svg viewBox="0 0 24 24"><path d="M4 21V6l8-3 8 3v15M2 21h20M10 21v-4h4v4" /></svg></span>
        {{ auth.user?.organization?.name ?? 'Organização' }}<span class="yo-arrow">›</span>
      </RouterLink>
      <RouterLink to="/settings" class="yo-li">
        <span class="yo-ic" style="--c:#f59e0b"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg></span>
        Configurações<span class="yo-arrow">›</span>
      </RouterLink>
      <RouterLink to="/retrospectiva" class="yo-li">
        <span class="yo-ic" style="--c:#a855f7"><svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z" /></svg></span>
        Retrospectiva do semestre<span class="yo-arrow">›</span>
      </RouterLink>
    </nav>

    <button type="button" class="yo-out" @click="logout">Sair da conta</button>
    <p class="yo-legal"><RouterLink to="/termos">Termos</RouterLink> · <RouterLink to="/privacidade">Privacidade</RouterLink></p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'
import { useShortcuts } from '@/composables/useShortcuts'
import { usePwa } from '@/composables/usePwa'
import { useFreePro } from '@/composables/useFreePro'
import { useToast } from '@/composables/useToast'
import { achievementsState } from '@/components/achievements/achievements'
import { useBusinessUi } from '@/composables/useBusinessUi'
import UserAvatar from '@/components/ui/UserAvatar.vue'

/**
 * "Você" (aba do celular): perfil, plano, conquistas e tudo o que ficava no
 * topo do app (tema, busca, sair), para o topo do celular ficar limpo.
 */
const auth = useAuthStore()
const { isDark, toggle } = useTheme()
const { openPalette } = useShortcuts()
const { canInstall, showIosHelp, install } = usePwa()
const { freePro, daysLeft } = useFreePro()
const toast = useToast()

// Visual Business (plano da conta): sem sequência nem conquistas
const business = useBusinessUi()
const streak = computed(() => achievementsState.data?.streak.current ?? 0)
const medals = computed(() => [...(achievementsState.data?.items ?? [])].sort((a, b) => Number(b.unlocked) - Number(a.unlocked)))
const unlocked = computed(() => medals.value.filter(m => m.unlocked).length)

const plan = computed(() => auth.user?.plan ?? 'free')
const planShort = computed(() => (plan.value === 'business' ? 'B' : plan.value === 'ultra' ? 'U' : plan.value === 'pro' ? 'P' : 'G'))
const planTitle = computed(() => {
  if (freePro.value) return `Pro grátis · ${daysLeft.value <= 1 ? 'acaba hoje' : `${daysLeft.value} dias`}`
  return plan.value === 'business' ? 'Plano Business' : plan.value === 'ultra' ? 'Plano Ultra Grupo' : plan.value === 'pro' ? 'Plano Pro Grupo' : 'Plano Gratuito'
})
const planText = computed(() => {
  if (freePro.value) return 'Assine para o mural e o ensaio não travarem.'
  if (plan.value === 'free') return 'Conheça o Pro: mural, ensaio e relatório para o professor.'
  return 'Obrigado por apoiar o AcadFlow.'
})

function toggleTheme(e: MouseEvent) { toggle(e.currentTarget as HTMLElement) }
async function installApp() {
  if (await install()) toast.success('Pronto! O AcadFlow está na sua tela inicial.')
}
async function logout() {
  await auth.logout()
  // Recarrega: limpa os dados da conta anterior nesta aba
  window.location.assign('/login')
}
</script>

<style scoped>
.yo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.yo-me { display: grid; justify-items: center; gap: 2px; padding: 8px 0 4px; text-align: center; }
.yo-av { box-shadow: 0 0 0 3px rgb(var(--d-950)), 0 0 0 5px rgb(var(--accent-500) / 0.6), 0 18px 40px -16px #ff5fa2; margin-bottom: 10px; }
.yo-me h1 { font-size: 24px; font-weight: 800; color: rgb(var(--ink-strong)); }
.yo-me p { font-size: 13px; color: rgb(var(--d-400)); }
.yo-streak { margin-top: 8px; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #f59e0b; background: rgb(245 158 11 / 0.14); }

.yo-plan {
  display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 20px;
  background: linear-gradient(135deg, rgb(var(--accent-500) / 0.24), rgb(255 95 162 / 0.12)); border: 1px solid rgb(var(--accent-500) / 0.4);
}
.yo-plan-mark { flex: none; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 20px; font-weight: 800; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }
.yo-plan p { flex: 1; min-width: 0; font-size: 12.5px; line-height: 1.4; color: rgb(var(--d-300)); }
.yo-plan b { display: block; font-size: 15px; color: rgb(var(--ink-strong)); }
.yo-go { padding: 7px 14px; border-radius: 12px; font-size: 13px; font-weight: 800; color: #fff; background: rgb(var(--accent-500)); }

.yo-h { display: flex; justify-content: space-between; margin: 4px 4px 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-500)); }
.yo-h span { letter-spacing: 0; text-transform: none; color: rgb(var(--accent-400)); }
.yo-medals { display: flex; gap: 8px; margin: 0 -1rem; padding: 0 1rem 2px; overflow-x: auto; scrollbar-width: none; }
.yo-medals::-webkit-scrollbar { display: none; }
.yo-medal { flex: none; display: grid; justify-items: center; gap: 6px; width: 84px; padding: 12px 6px; border-radius: 16px; text-align: center; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.yo-medal i { width: 36px; height: 36px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff9, transparent 42%), linear-gradient(135deg, #f59e0b, #b45309); box-shadow: 0 8px 18px -8px #f59e0b; }
.yo-medal.silver i { background: radial-gradient(circle at 35% 30%, #fff, transparent 42%), linear-gradient(135deg, #cbd5e1, #64748b); box-shadow: 0 8px 18px -8px #94a3b8; }
.yo-medal.gold i { background: radial-gradient(circle at 35% 30%, #fff, transparent 42%), linear-gradient(135deg, #fde047, #f59e0b); box-shadow: 0 8px 18px -8px #facc15; }
.yo-medal.off i { background: rgb(var(--d-700)); box-shadow: none; }
.yo-medal span { font-size: 10.5px; font-weight: 700; line-height: 1.2; color: rgb(var(--d-300)); }
.yo-medal.off span { color: rgb(var(--d-500)); }

.yo-list { overflow: hidden; border-radius: 20px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.yo-li { display: flex; width: 100%; align-items: center; gap: 12px; min-height: 56px; padding: 0 14px; text-align: left; font-size: 14.5px; font-weight: 600; color: rgb(var(--ink-strong)); border-bottom: 1px solid rgb(var(--d-700) / 0.6); -webkit-tap-highlight-color: transparent; }
.yo-li:last-child { border-bottom: 0; }
.yo-li:active { background: rgb(var(--d-800)); }
.yo-static { padding: 10px 14px; }
.yo-ic { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); }
.yo-ic svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.yo-arrow { margin-left: auto; font-size: 20px; color: rgb(var(--d-500)); }
.yo-help { font-size: 13px; font-weight: 500; line-height: 1.4; color: rgb(var(--d-300)); }
.yo-help b { color: rgb(var(--ink-strong)); }
.yo-switch { position: relative; margin-left: auto; width: 46px; height: 28px; border-radius: 999px; background: rgb(var(--d-700)); transition: background-color 0.25s; }
.yo-switch i { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 999px; background: #fff; box-shadow: 0 2px 6px rgb(0 0 0 / 0.3); transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
.yo-switch.on { background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }
.yo-switch.on i { transform: translateX(18px); }
.yo-out { min-height: 52px; border-radius: 16px; font-size: 14.5px; font-weight: 800; color: #ef4444; background: rgb(239 68 68 / 0.1); border: 1px solid rgb(239 68 68 / 0.3); }
.yo-legal { text-align: center; font-size: 12px; color: rgb(var(--d-500)); }
.yo-legal a { color: rgb(var(--d-400)); }
</style>
