<template>
  <div class="flex flex-col items-center justify-center px-6 py-14 text-center animate-rise">
    <!-- Ilustração Lottie (LottieFiles) quando fornecida -->
    <LottieIcon v-if="lottie && !business" :animation-data="lottie" :size="lottieSize" :loop="loopLottie" class="-mb-2" />
    <!-- Senão, a esfera em caos: passar o mouse nela (ou no botão de criar) organiza -->
    <div
      v-else-if="orb && !business" class="empty-orb" title="Arraste para girar"
      @pointerenter="organized = true" @pointerleave="organized = false"
    >
      <span class="empty-glow" aria-hidden="true" />
      <LivingOrbView :fraction="organized ? 1 : 0.03" :count="1600" :point-scale="2" class="h-full w-full" />
    </div>
    <!-- Visual Business: só o ícone, sem esfera, animação nem brilho -->
    <div v-else class="empty-icon" :class="{ biz: business }">
      <span class="empty-glow" aria-hidden="true" />
      <slot name="icon">
        <svg class="relative h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 7l2-3h14l2 3M3 7v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7M3 7h18M9 11a3 3 0 0 0 6 0" />
        </svg>
      </slot>
    </div>

    <h3 class="text-base font-semibold text-dark-100" :class="!business && orb && !lottie ? 'mt-1' : 'mt-5'">{{ title }}</h3>
    <p v-if="description" class="mt-1.5 max-w-sm text-sm leading-relaxed text-dark-400">{{ description }}</p>

    <div
      v-if="$slots.action" class="mt-6"
      @pointerenter="organized = true" @pointerleave="organized = false"
      @focusin="organized = true" @focusout="organized = false"
    >
      <slot name="action" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import { useBusinessUi } from '@/composables/useBusinessUi'

// Assíncronos: o lottie-web e o Three.js só são baixados quando aparecem.
const LottieIcon = defineAsyncComponent(() => import('./LottieIcon.vue'))
const LivingOrbView = defineAsyncComponent(() => import('@/components/orb/LivingOrbView.vue'))

withDefaults(defineProps<{
  title: string
  description?: string
  /** Objeto JSON de uma animação Lottie (LottieFiles) para ilustrar o estado. */
  lottie?: object
  lottieSize?: number
  loopLottie?: boolean
  /** Esfera em caos no lugar do ícone (padrão). `false` volta ao ícone do slot. */
  orb?: boolean
}>(), { lottieSize: 150, loopLottie: false, orb: true })

defineSlots<{ icon?: () => any; action?: () => any }>()

// Vazio = bagunça; chegar perto de criar algo organiza a esfera
const organized = ref(false)
const business = useBusinessUi()
</script>

<style scoped>
.empty-orb {
  position: relative; width: min(20rem, 80vw); height: 13rem;
  /* Bordas suaves: o caos vira uma nuvem, e não um retângulo de pontos */
  -webkit-mask-image: radial-gradient(ellipse 50% 50% at center, #000 55%, transparent 100%);
          mask-image: radial-gradient(ellipse 50% 50% at center, #000 55%, transparent 100%);
}
.empty-orb .empty-glow { inset: 22%; opacity: 0.55; }
.empty-icon {
  position: relative;
  display: inline-flex;
  height: 4rem;
  width: 4rem;
  align-items: center;
  justify-content: center;
  border-radius: 1.25rem;
  color: rgb(var(--accent-300));
  background: linear-gradient(160deg, rgb(var(--accent-500) / 0.16), rgb(var(--accent-500) / 0.04));
  border: 1px solid rgb(var(--accent-500) / 0.2);
}
.empty-glow {
  position: absolute;
  inset: -0.5rem;
  border-radius: 9999px;
  background: radial-gradient(circle, rgb(var(--accent-500) / 0.28), transparent 70%);
  filter: blur(14px);
  opacity: 0.7;
  pointer-events: none;
}
.empty-icon.biz { color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.1); border-color: rgb(var(--accent-500) / 0.18); }
.empty-icon.biz .empty-glow { display: none; }
@media (prefers-reduced-motion: reduce) {
  .empty-icon { animation: none; }
}
</style>
