<template>
  <div class="space-y-4">
    <!-- Pro grátis valendo agora -->
    <div v-if="freePro" class="fp-now">
      <span class="fp-badge">Pro grátis</span>
      <p class="text-sm text-dark-200">
        {{ freePro.source === 'trial' ? 'Teste de 7 dias' : 'Meses ganhos com indicações' }}:
        o Pro vale até <strong class="text-strong">{{ fmt(freePro.until) }}</strong> para os grupos que você criou.
        Para não travar depois, é só assinar abaixo.
      </p>
    </div>

    <!-- Teste ainda não usado -->
    <div v-else-if="trialAvailable" class="fp-trial">
      <div>
        <p class="font-display text-lg font-extrabold text-strong">Experimente o Pro por 7 dias</p>
        <p class="text-sm text-dark-300">Mural, ensaio da apresentação, votações sem limite e IA para todo mundo dos grupos que você criou. Sem cartão.</p>
      </div>
      <button type="button" class="btn-primary shrink-0" :disabled="starting" @click="startTrial">
        {{ starting ? 'Liberando…' : 'Começar teste grátis' }}
      </button>
    </div>

    <!-- Indique e ganhe -->
    <section class="card fp-ref">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="font-display text-lg font-extrabold text-strong">Indique e ganhe</h3>
          <p class="text-sm text-dark-400">
            Cada amigo que criar a conta pelo seu link e confirmar o e-mail vale <strong class="text-strong">1 mês de Pro</strong> para você
            (até {{ info?.max_months ?? 12 }} meses). Ele ainda começa com 7 dias de Pro grátis.
          </p>
        </div>
        <div v-if="info" class="fp-stats">
          <span><strong>{{ info.earned_months }}</strong> {{ info.earned_months === 1 ? 'mês ganho' : 'meses ganhos' }}</span>
          <span v-if="info.waiting"><strong>{{ info.waiting }}</strong> esperando confirmar o e-mail</span>
        </div>
      </div>

      <div v-if="info" class="fp-link">
        <input :value="info.link" readonly class="input flex-1 min-w-0" aria-label="Seu link de convite" @focus="($event.target as HTMLInputElement).select()">
        <button type="button" class="btn-secondary shrink-0" @click="copy">{{ copied ? 'Copiado' : 'Copiar' }}</button>
        <a :href="whatsapp" target="_blank" rel="noopener" class="btn-primary shrink-0">Mandar no WhatsApp</a>
      </div>
      <div v-else class="h-10 animate-pulse rounded-lg bg-dark-800" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { billingApi, type ReferralInfo } from '@/api/billing'
import { useFreePro } from '@/composables/useFreePro'

/** Teste grátis do Pro e "Indique e ganhe", na tela de planos. */
const { freePro, trialAvailable, starting, startTrial } = useFreePro()

const info = ref<ReferralInfo | null>(null)
const copied = ref(false)

const fmt = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
const whatsapp = computed(() => info.value
  ? `https://wa.me/?text=${encodeURIComponent(`Bora organizar o trabalho do grupo no AcadFlow? Kanban, mural, ensaio da apresentação e mais. Entra por aqui e ganha 7 dias de Pro: ${info.value.link}`)}`
  : '#')

async function copy() {
  if (!info.value) return
  try {
    await navigator.clipboard.writeText(info.value.link)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch { /* o campo já fica selecionado para copiar na mão */ }
}

onMounted(async () => {
  try { info.value = (await billingApi.referrals()).data } catch { /* card fica no esqueleto */ }
})
</script>

<style scoped>
.fp-now, .fp-trial {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 16px 18px; border-radius: 18px;
  background: linear-gradient(135deg, rgb(123 77 255 / 0.16), rgb(255 95 162 / 0.12)); border: 1px solid rgb(123 77 255 / 0.35);
}
.fp-trial > div { flex: 1 1 280px; }
.fp-badge { padding: 3px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
.fp-now p { flex: 1 1 260px; }
.fp-ref { display: grid; gap: 14px; }
.fp-stats { display: grid; gap: 2px; text-align: right; font-size: 12.5px; color: rgb(var(--d-400)); }
.fp-stats strong { color: rgb(var(--ink-strong)); font-size: 15px; }
.fp-link { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.fp-link .input { grid-column: 1 / -1; }
.fp-link .btn-secondary, .fp-link .btn-primary { justify-content: center; min-height: 44px; }
@media (min-width: 640px) { .fp-link { grid-template-columns: minmax(0, 1fr) auto auto; } .fp-link .input { grid-column: auto; } }
</style>
