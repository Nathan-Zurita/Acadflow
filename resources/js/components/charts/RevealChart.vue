<template>
  <div ref="host" class="reveal-chart" :class="{ 'is-on': visible }" :style="{ minHeight: `${height}px` }">
    <apexchart v-if="visible" :type="type" :height="height" :options="merged" :series="series" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Gráfico que só se desenha quando entra na tela: assim a animação de
 * "crescer" acontece na frente da pessoa, e não escondida abaixo da dobra.
 * As barras e fatias entram uma depois da outra.
 */
const props = defineProps<{
  type: 'area' | 'bar' | 'donut' | 'line' | 'pie' | 'radialBar'
  height: number | string
  options: Record<string, any>
  series: any[]
}>()

const host = ref<HTMLElement | null>(null)
const visible = ref(false)
let io: IntersectionObserver | null = null
const reduce = typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

const merged = computed(() => ({
  ...props.options,
  chart: {
    ...props.options.chart,
    animations: reduce
      ? { enabled: false }
      : {
          enabled: true,
          speed: props.type === 'donut' || props.type === 'pie' ? 1100 : 1300,
          animateGradually: { enabled: true, delay: 130 },
          dynamicAnimation: { enabled: true, speed: 500 },
        },
    // Sombra brilhante só nas linhas. Nos outros tipos a chave nem pode existir
    // vazia: o ApexCharts lê dropShadow.enabled e quebra ao desenhar barras.
    ...(props.type === 'area' || props.type === 'line'
      ? { dropShadow: { enabled: !reduce, top: 6, left: 0, blur: 10, opacity: 0.35, color: props.options.colors?.[0] } }
      : {}),
  },
}))

onMounted(() => {
  if (!host.value || typeof IntersectionObserver === 'undefined') { visible.value = true; return }
  io = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) { visible.value = true; io?.disconnect(); io = null }
  }, { threshold: 0.35 })
  io.observe(host.value)
})
onBeforeUnmount(() => io?.disconnect())
</script>

<style scoped>
.reveal-chart { position: relative; }
/* Um brilho atravessa o gráfico enquanto ele se desenha */
.reveal-chart.is-on::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; border-radius: 0.75rem;
  background: linear-gradient(100deg, transparent 20%, rgb(var(--accent-400) / 0.14) 45%, transparent 60%);
  background-size: 260% 100%;
  animation: rc-sweep 1.5s 0.15s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes rc-sweep { from { background-position: 130% 0; opacity: 1; } 85% { opacity: 1; } to { background-position: -40% 0; opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .reveal-chart.is-on::after { display: none; } }
</style>
