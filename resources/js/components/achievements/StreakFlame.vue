<template>
  <RouterLink
    :to="{ path: '/', hash: '#conquistas' }" class="streak" :class="{ on: current > 0, cold: current > 0 && !today }"
    :title="tooltip" :aria-label="tooltip"
  >
    <svg class="flame" :style="{ scale: String(size) }" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="flameGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#ff5fa2" /><stop offset="0.55" stop-color="#ff8a3d" /><stop offset="1" stop-color="#ffd27a" />
        </linearGradient>
      </defs>
      <path class="outer" d="M12 2.5c1.2 4 5.8 6.2 5.8 11.3a5.8 5.8 0 0 1-11.6 0c0-2.9 1.7-4.6 2.9-5.8.3 1.8 1.4 3 2.6 3.4C11 8.3 11.2 5 12 2.5z" />
      <path class="inner" d="M12 11c.6 1.8 2.6 2.9 2.6 5.2a2.6 2.6 0 0 1-5.2 0c0-1.3.7-2.1 1.3-2.7.2.8.6 1.3 1.2 1.5-.1-1.5 0-2.8.1-4z" />
    </svg>
    <span class="num">{{ current }}</span>
  </RouterLink>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { achievementsState } from './achievements'

/**
 * Chama da sequência no topo do app: cresce com os dias seguidos entregando.
 * Apagada sem sequência; meio fria se a sequência está viva mas ainda falta
 * entregar hoje para não perdê-la.
 */
const current = computed(() => achievementsState.data?.streak.current ?? 0)
const today = computed(() => achievementsState.data?.streak.today ?? false)
const size = computed(() => 1 + Math.min(current.value, 14) * 0.035)
const tooltip = computed(() => {
  if (!current.value) return 'Conclua uma tarefa hoje para acender a sua sequência'
  const dias = `${current.value} dia${current.value === 1 ? '' : 's'} seguido${current.value === 1 ? '' : 's'} entregando`
  return today.value ? dias : `${dias}. Conclua uma tarefa hoje para manter a chama acesa`
})
</script>

<style scoped>
.streak {
  display: inline-flex; align-items: center; gap: 0.3rem; height: 2.25rem; padding: 0 0.7rem 0 0.55rem;
  border-radius: 9999px; border: 1px solid rgb(var(--d-700) / 0.9); background: rgb(var(--d-900) / 0.6);
  color: rgb(var(--d-400)); font-weight: 800; font-size: 0.85rem; font-variant-numeric: tabular-nums;
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.3s, box-shadow 0.3s;
}
.streak:hover { transform: translateY(-1px) scale(1.04); }
.flame { width: 1.15rem; height: 1.15rem; transform-origin: 50% 90%; transition: scale 0.6s cubic-bezier(0.34, 1.56, 0.64, 1); }
.flame .outer { fill: rgb(var(--d-600)); }
.flame .inner { fill: rgb(var(--d-500)); }
.streak.on { color: rgb(var(--ink-strong)); border-color: rgb(255 138 61 / 0.55); box-shadow: 0 0 18px -6px rgb(255 120 60 / 0.7); }
.streak.on .flame .outer { fill: url(#flameGrad); animation: flicker 1.6s ease-in-out infinite; transform-origin: 50% 90%; }
.streak.on .flame .inner { fill: #fff6d6; animation: flicker 1.1s ease-in-out infinite reverse; transform-origin: 50% 90%; }
.streak.cold { opacity: 0.75; box-shadow: none; }
.streak.cold .flame .outer { animation-duration: 3s; }
@keyframes flicker { 0%, 100% { transform: scale(1, 1) rotate(-1deg); } 50% { transform: scale(0.94, 1.07) rotate(2deg); } }
@media (prefers-reduced-motion: reduce) { .streak .flame path { animation: none !important; } }
</style>
