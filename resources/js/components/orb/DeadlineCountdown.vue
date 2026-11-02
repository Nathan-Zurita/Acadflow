<template>
  <div v-if="phase !== 'none'" class="dc" :class="`dc-${phase}`">
    <!-- Selo da fase -->
    <span class="dc-chip">
      <span class="dc-dot" />
      {{ chip }}
    </span>

    <!-- Compacto (cabeçalho do Kanban): selo + texto curto, com segundos na reta final -->
    <p v-if="compact" class="dc-line">
      <template v-if="phase === 'late' || phase === 'done'">{{ phase === 'done' ? 'Tudo concluído' : `Entrega ${label}` }}</template>
      <template v-else>Faltam <strong class="tabular-nums">{{ compactClock }}</strong></template>
    </p>
    <!-- Longe da entrega: só uma linha -->
    <p v-else-if="phase === 'calm'" class="dc-line">Entrega em <strong>{{ label }}</strong></p>
    <p v-else-if="phase === 'late'" class="dc-line">Entrega <strong>{{ label }}</strong></p>
    <p v-else-if="phase === 'done'" class="dc-line">Projeto concluído antes do prazo. Mandaram bem.</p>

    <!-- Reta final: relógio ao vivo, cada número vira quando muda -->
    <div v-else class="dc-clock" role="timer" :aria-label="`Faltam ${label} para a entrega`">
      <div v-for="u in units" :key="u.k" class="dc-unit">
        <span class="dc-num">
          <Transition name="dc-flip" mode="out-in"><span :key="u.v">{{ String(u.v).padStart(2, '0') }}</span></Transition>
        </span>
        <span class="dc-cap">{{ u.cap }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DeadlinePhase } from '@/composables/useDeadline'

/** Contagem regressiva da entrega, no clima da fase (calma → reta final → é hoje). */
const props = defineProps<{
  phase: DeadlinePhase
  label: string
  parts: { d: number; h: number; m: number; s: number }
  compact?: boolean
}>()

const compactClock = computed(() => {
  const { d, h, m, s } = props.parts
  if (props.phase === 'calm') return props.label
  const pad = (v: number) => String(v).padStart(2, '0')
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}min` : `${pad(h)}:${pad(m)}:${pad(s)}`
})

const chip = computed(() => ({
  none: '', calm: 'No ritmo', near: 'Entrega chegando', final: 'Reta final', today: 'É hoje', late: 'Prazo estourado', done: 'Entregue',
}[props.phase]))

const units = computed(() => {
  const { d, h, m, s } = props.parts
  const list = [{ k: 'h', v: h, cap: 'horas' }, { k: 'm', v: m, cap: 'min' }, { k: 's', v: s, cap: 'seg' }]
  return d > 0 ? [{ k: 'd', v: d, cap: d === 1 ? 'dia' : 'dias' }, ...list] : list
})
</script>

<style scoped>
.dc { --c: #a78bfa; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 0.9rem; }
.dc-near { --c: #fbbf24; }
.dc-final, .dc-today { --c: #ff7a59; }
.dc-late { --c: #f87171; }
.dc-done { --c: #34d399; }

.dc-chip {
  display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.25rem 0.65rem; border-radius: 999px;
  font-size: 12px; font-weight: 700; color: var(--c);
  background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
}
.dc-dot { width: 7px; height: 7px; border-radius: 999px; background: var(--c); box-shadow: 0 0 10px var(--c); }
.dc-final .dc-dot, .dc-today .dc-dot, .dc-late .dc-dot { animation: dc-beat 0.9s ease-in-out infinite; }
.dc-today .dc-chip { animation: dc-glow 1.6s ease-in-out infinite; }
@keyframes dc-beat { 0%, 60%, 100% { transform: scale(1); } 20% { transform: scale(1.7); } 40% { transform: scale(1.15); } }
@keyframes dc-glow { 50% { box-shadow: 0 0 22px -2px var(--c); } }

.dc-line { font-size: 13px; color: rgb(var(--d-400)); }
.dc-line strong { color: rgb(var(--ink-strong)); }

.dc-clock { display: flex; gap: 0.45rem; }
.dc-unit { display: flex; flex-direction: column; align-items: center; gap: 0.2rem; }
.dc-num {
  position: relative; display: grid; place-items: center; min-width: 3rem; height: 3.1rem; padding: 0 0.4rem; overflow: hidden;
  border-radius: 0.8rem; font-family: theme('fontFamily.display'); font-size: 1.6rem; font-weight: 800; font-variant-numeric: tabular-nums;
  color: rgb(var(--ink-strong)); perspective: 300px;
  background: linear-gradient(180deg, rgb(var(--d-800) / 0.95), rgb(var(--d-900) / 0.95));
  border: 1px solid color-mix(in srgb, var(--c) 35%, rgb(var(--d-700)));
  box-shadow: 0 10px 24px -14px color-mix(in srgb, var(--c) 70%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.06);
}
/* Linha do "flip" no meio do número */
.dc-num::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgb(0 0 0 / 0.35); }
.dc-cap { font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-500)); }

.dc-flip-enter-active, .dc-flip-leave-active { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s; transform-origin: 50% 50%; }
.dc-flip-enter-from { transform: rotateX(-80deg); opacity: 0; }
.dc-flip-leave-to { transform: rotateX(80deg); opacity: 0; }
.dc-flip-enter-active span, .dc-flip-leave-active span { display: inline-block; }

:global(html[data-theme="light"] .dc-num) { background: linear-gradient(180deg, #fff, rgb(var(--d-900))); }
@media (prefers-reduced-motion: reduce) {
  .dc-dot, .dc-chip { animation: none !important; }
  .dc-flip-enter-active, .dc-flip-leave-active { transition: none; }
}
</style>
