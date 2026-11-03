<template>
  <div ref="host" class="hg-host" :title="title">
    <!-- Sem WebGL: um relógio simples no lugar -->
    <span v-if="failed" class="hg-fallback">{{ Math.round(progress * 100) }}%</span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Hourglass, type HourglassPhase } from './hourglass'

/** Ampulheta 3D ligada ao Pomodoro: a areia acompanha o tempo e ela vira quando a fase muda. */
const props = defineProps<{ progress: number; running: boolean; phase: HourglassPhase; title?: string }>()
const emit = defineEmits<{ (e: 'flip'): void }>()
const host = ref<HTMLElement | null>(null)
const hg = shallowRef<Hourglass | null>(null)
const failed = ref(false)

onMounted(() => {
  if (!host.value) return
  try {
    hg.value = new Hourglass(host.value, { onFlip: () => { hg.value?.flip(); emit('flip') } })
    hg.value.set(props.progress, props.running, props.phase)
  } catch { failed.value = true }
})
watch(() => [props.progress, props.running, props.phase] as const, ([p, r, ph]) => hg.value?.set(p, r, ph))
// Mudou de fase (fim do foco, fim da pausa, pulou ou recomeçou): meia-volta
watch(() => props.phase, () => hg.value?.flip())
onBeforeUnmount(() => hg.value?.destroy())

defineExpose({ flip: () => hg.value?.flip() })
</script>

<style scoped>
.hg-host { position: relative; touch-action: none; cursor: grab; }
.hg-host:active { cursor: grabbing; }
.hg-host :deep(.hourglass-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hg-fallback { position: absolute; inset: 0; display: grid; place-items: center; font-size: 2rem; font-weight: 800; }
</style>
