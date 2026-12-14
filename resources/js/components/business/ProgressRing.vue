<template>
  <div class="pr" :style="{ width: `${size}px`, height: `${size}px` }" role="img" :aria-label="label">
    <svg :viewBox="`0 0 ${size} ${size}`" :width="size" :height="size" aria-hidden="true">
      <circle class="pr-track" :cx="size / 2" :cy="size / 2" :r="r" :stroke-width="stroke" />
      <circle
        class="pr-fill" :class="`tone-${tone}`" :cx="size / 2" :cy="size / 2" :r="r" :stroke-width="stroke"
        :stroke-dasharray="circ" :stroke-dashoffset="circ * (1 - clamped)"
      />
    </svg>
    <div class="pr-center"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

/** Anel de progresso em 2D (SVG): substitui esferas e ampulhetas no visual Business. */
const props = withDefaults(defineProps<{
  /** De 0 a 1 */
  value: number
  size?: number
  stroke?: number
  tone?: 'accent' | 'ok' | 'warn' | 'bad'
  /** Texto para leitores de tela */
  label?: string
}>(), { size: 96, stroke: 8, tone: 'accent', label: '' })

const r = computed(() => (props.size - props.stroke) / 2)
const circ = computed(() => 2 * Math.PI * r.value)
const clamped = computed(() => Math.min(1, Math.max(0, props.value || 0)))
</script>

<style scoped>
.pr { position: relative; flex: none; display: inline-grid; place-items: center; }
.pr svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.pr-track { fill: none; stroke: rgb(var(--d-700)); }
.pr-fill { fill: none; stroke-linecap: round; stroke: rgb(var(--accent-500)); transition: stroke-dashoffset 0.5s ease; }
.pr-fill.tone-ok { stroke: #22c55e; }
.pr-fill.tone-warn { stroke: #f59e0b; }
.pr-fill.tone-bad { stroke: #ef4444; }
.pr-center { position: relative; display: grid; place-items: center; text-align: center; line-height: 1.1; }
@media (prefers-reduced-motion: reduce) { .pr-fill { transition: none; } }
</style>
