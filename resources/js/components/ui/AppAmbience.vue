<template>
  <div ref="root" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <span ref="spot" class="amb-spot" />
    <span class="amb-orb amb-1" />
    <span class="amb-orb amb-2" />
    <span class="amb-orb amb-3" />
    <span class="amb-orb amb-4" />
    <span class="amb-orb amb-5" />
    <span class="amb-grid" />
    <!-- Reta final: o fundo esquenta e pulsa (useDeadlineMood define --urgency / --beat) -->
    <span class="amb-warm" />
    <canvas ref="field" class="amb-field" />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { startAmbienceField, type AmbienceField } from './ambienceField'

/**
 * Fundo vivo do app: manchas de cor que derivam (e se deslocam um pouco com o
 * mouse, em profundidades diferentes), um holofote que segue o cursor e um
 * campo de pontos que vira constelação em volta dele.
 */
const root = ref<HTMLElement | null>(null)
const spot = ref<HTMLElement | null>(null)
const field = ref<HTMLCanvasElement | null>(null)
const { isDark } = useTheme()
let fx: AmbienceField | null = null

function accent() {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent-400').trim().replace(/\s+/g, ' ') || '139 92 246'
}

onMounted(() => {
  if (!field.value) return
  fx = startAmbienceField(field.value, (nx, ny) => {
    root.value?.style.setProperty('--px', nx.toFixed(3))
    root.value?.style.setProperty('--py', ny.toFixed(3))
    if (spot.value) spot.value.style.transform = `translate(${(nx + 0.5) * innerWidth}px, ${(ny + 0.5) * innerHeight}px)`
  })
  fx.setColor(accent(), isDark.value)
})
watch(isDark, d => nextTick(() => fx?.setColor(accent(), d)))
onBeforeUnmount(() => fx?.destroy())
</script>

<style scoped>
/* Orbs muito sutis — dão "vida" sem atrapalhar a leitura do conteúdo. */
.amb-orb {
  position: absolute;
  border-radius: 9999px;
  filter: blur(72px);
  mix-blend-mode: screen;
  will-change: transform;
  /* Paralaxe: cada mancha anda um pouco com o mouse, em profundidade diferente */
  translate: calc(var(--px, 0) * var(--depth, 40px)) calc(var(--py, 0) * var(--depth, 40px));
  transition: translate 1.6s cubic-bezier(0.22, 1, 0.36, 1);
}
.amb-1 { --depth: -70px; }
.amb-2 { --depth: 90px; }
.amb-3 { --depth: -120px; }
.amb-4 { --depth: 55px; }
.amb-5 { --depth: -45px; }
/* Holofote que segue o cursor */
.amb-spot {
  position: absolute; left: -300px; top: -300px; width: 600px; height: 600px; border-radius: 9999px;
  background: radial-gradient(circle, rgb(var(--accent-500) / 0.10), rgb(var(--accent-500) / 0.04) 40%, transparent 70%);
  transform: translate(-999px, -999px);
  transition: transform 0.9s cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.amb-field { position: absolute; inset: 0; width: 100%; height: 100%; }
.amb-warm {
  position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 70% 55% at 85% 105%, rgb(255 92 60 / 0.32), transparent 70%),
    radial-gradient(ellipse 55% 45% at 10% -5%, rgb(255 170 60 / 0.2), transparent 70%);
  opacity: calc(var(--urgency, 0) * 0.95);
  transition: opacity 1.5s ease;
  animation: ambBeat var(--beat, 1.2s) ease-in-out infinite;
}
@keyframes ambBeat { 0%, 100% { filter: brightness(1); } 18% { filter: brightness(1.45); } 36% { filter: brightness(1.1); } }
.amb-1 {
  top: -14%;
  left: -8%;
  width: 42vw;
  height: 42vw;
  max-width: 620px;
  max-height: 620px;
  background: radial-gradient(circle, rgb(var(--accent-500) / 0.16), transparent 70%);
  animation: ambDriftA 5s ease-in-out infinite;
}
.amb-2 {
  bottom: -18%;
  right: -10%;
  width: 46vw;
  height: 46vw;
  max-width: 680px;
  max-height: 680px;
  background: radial-gradient(circle, rgb(139 92 246 / 0.14), transparent 70%);
  animation: ambDriftB 5s ease-in-out infinite;
  animation-delay: -1.5s;
}
.amb-3 {
  top: 38%; left: 34%;
  width: 34vw; height: 34vw; max-width: 480px; max-height: 480px;
  background: radial-gradient(circle, rgb(34 211 238 / 0.12), transparent 72%);
  animation: ambDriftA 5s ease-in-out infinite;
  animation-delay: -3s;
}
.amb-4 {
  top: 2%; right: 24%;
  width: 30vw; height: 30vw; max-width: 420px; max-height: 420px;
  background: radial-gradient(circle, rgb(var(--accent-500) / 0.13), transparent 72%);
  animation: ambDriftB 5s ease-in-out infinite;
  animation-delay: -2.2s;
}
.amb-5 {
  bottom: 4%; left: 40%;
  width: 28vw; height: 28vw; max-width: 400px; max-height: 400px;
  background: radial-gradient(circle, rgb(139 92 246 / 0.12), transparent 72%);
  animation: ambDriftA 5s ease-in-out infinite;
  animation-delay: -4s;
}

@keyframes ambDriftA {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
  33%      { transform: translate3d(6%, -7%, 0) scale(1.08); }
  66%      { transform: translate3d(-5%, 5%, 0) scale(0.95); }
}
@keyframes ambDriftB {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
  50%      { transform: translate3d(-6%, 6%, 0) scale(1.06); }
}
/* Grade tecnológica quase imperceptível, com fade radial. */
.amb-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgb(var(--d-500) / 0.14) 1px, transparent 1px),
    linear-gradient(to bottom, rgb(var(--d-500) / 0.14) 1px, transparent 1px);
  background-size: 52px 52px;
  -webkit-mask-image: radial-gradient(ellipse 90% 70% at 50% 0%, #000 0%, transparent 70%);
          mask-image: radial-gradient(ellipse 90% 70% at 50% 0%, #000 0%, transparent 70%);
  opacity: 0.4;
}
@media (prefers-reduced-motion: reduce) {
  .amb-orb { animation: none !important; transition: none; }
  .amb-spot { display: none; }
  .amb-warm { animation: none; }
}
</style>
<style>
/* Tema claro: as manchas "multiplicam" a cor em vez de somar luz */
html[data-theme="light"] .amb-orb { mix-blend-mode: multiply; opacity: 0.75; }
html[data-theme="light"] .amb-spot { background: radial-gradient(circle, rgb(var(--accent-500) / 0.08), transparent 65%); }
</style>
