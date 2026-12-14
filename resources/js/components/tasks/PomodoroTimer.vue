<template>
  <div class="p-6 space-y-6">
    <!-- Cycle indicator -->
    <div class="flex justify-center gap-1.5">
      <div
        v-for="i in 4" :key="i"
        class="w-2.5 h-2.5 rounded-full transition-all"
        :class="i <= completedCycles % 4
          ? 'bg-accent-500 scale-110'
          : 'bg-dark-700'"
      />
    </div>

    <!-- Phase label -->
    <div class="text-center">
      <span class="text-xs font-semibold uppercase tracking-widest px-3 py-1 rounded-full"
        :class="phaseStyle.badge">
        {{ phaseLabel }}
      </span>
    </div>

    <!-- Ampulheta 3D e o tempo -->
    <!-- Visual Business: anel 2D com o tempo no meio -->
    <div v-if="business" class="flex justify-center">
      <ProgressRing :value="progress" :size="184" :stroke="10" :tone="phase === 'work' ? 'accent' : 'ok'" :label="`${phaseLabel}: ${display} restantes`">
        <span class="text-4xl font-bold tabular-nums" :class="phaseStyle.text">{{ display }}</span>
      </ProgressRing>
    </div>
    <div v-else class="flex items-center justify-center gap-5">
      <HourglassView
        class="h-56 w-40 shrink-0" :progress="progress" :running="running" :phase="phase"
        title="Arraste para os lados para girar; para cima ou para baixo para virar e recomeçar"
        @flip="flipRestart"
      />
      <div class="text-center">
        <span class="block text-4xl font-bold tabular-nums" :class="phaseStyle.text">{{ display }}</span>
        <span class="mt-1 block text-xs text-dark-500">vire a ampulheta<br>para recomeçar</span>
      </div>
    </div>

    <!-- Controls -->
    <div class="flex items-center justify-center gap-3">
      <button @click="reset"
        class="w-10 h-10 rounded-full border border-dark-700 hover:border-dark-600 text-dark-500 hover:text-dark-300 flex items-center justify-center transition-colors"
        title="Resetar">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      </button>

      <button aria-label="Iniciar ou pausar o cronômetro" @click="toggle"
        class="w-16 h-16 rounded-full flex items-center justify-center text-white font-semibold transition-all shadow-lg active:scale-95"
        :class="running ? 'bg-dark-700 hover:bg-dark-600' : phaseStyle.button">
        <svg v-if="!running" class="w-6 h-6 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
        <svg v-else class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
        </svg>
      </button>

      <button @click="skip"
        class="w-10 h-10 rounded-full border border-dark-700 hover:border-dark-600 text-dark-500 hover:text-dark-300 flex items-center justify-center transition-colors"
        title="Pular fase">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 5l7 7-7 7M6 5l7 7-7 7" />
        </svg>
      </button>
    </div>

    <!-- Stats -->
    <div class="grid grid-cols-2 gap-3">
      <div class="bg-dark-700/40 rounded-xl px-4 py-3 text-center">
        <p class="text-2xl font-bold text-dark-100">{{ completedCycles }}</p>
        <p class="text-xs text-dark-500 mt-0.5">Sessões concluídas</p>
      </div>
      <div class="bg-dark-700/40 rounded-xl px-4 py-3 text-center">
        <p class="text-2xl font-bold text-dark-100">{{ formatMin(completedCycles * WORK_DURATION) }}</p>
        <p class="text-xs text-dark-500 mt-0.5">Minutos focados</p>
      </div>
    </div>

    <!-- Modo foco imersivo (tela cheia, mesmo relógio) -->
    <div class="flex justify-center">
      <button type="button" class="focus-cta" @click="openFocus">
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        Entrar no modo foco
      </button>
    </div>

    <!-- Sound toggle -->
    <div class="flex items-center justify-center gap-2">
      <button @click="soundEnabled = !soundEnabled"
        class="flex items-center gap-2 text-xs text-dark-500 hover:text-dark-300 transition-colors">
        <svg v-if="soundEnabled" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M15.536 8.464a5 5 0 010 7.072M12 6v12m0 0l-3-3m3 3l3-3M9.172 9.172a4 4 0 000 5.656" />
        </svg>
        <svg v-else class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
        </svg>
        {{ soundEnabled ? 'Som ativado' : 'Som desativado' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { POMODORO, usePomodoro } from '@/composables/usePomodoro'
import HourglassView from '@/components/orb/HourglassView.vue'
import ProgressRing from '@/components/business/ProgressRing.vue'
import { useBusinessUi } from '@/composables/useBusinessUi'

const props = defineProps<{
  projectId: number
  taskId: number
  taskTitle?: string
}>()

// O relógio é compartilhado com o modo foco em tela cheia (usePomodoro)
const pomo = usePomodoro()
const { state, progress, display, toggle, skip, reset, openFocus } = pomo
onMounted(() => pomo.bind(props.projectId, props.taskId, props.taskTitle ?? ''))

const WORK_DURATION = POMODORO.work
// Visual Business: anel 2D no lugar da ampulheta 3D
const business = useBusinessUi()
const phase = computed(() => state.phase)
const running = computed(() => state.running)
const completedCycles = computed(() => state.completedCycles)
const soundEnabled = computed({ get: () => state.soundEnabled, set: v => { state.soundEnabled = v } })

const phaseLabel = computed(() => ({
  'work':        'Em foco',
  'short-break': 'Pausa curta',
  'long-break':  'Pausa longa',
}[phase.value]))

const phaseStyle = computed(() => ({
  'work':        { badge: 'bg-red-500/15 text-red-400',    text: 'text-red-400',    stroke: '#f87171', button: 'bg-red-500 hover:bg-red-400' },
  'short-break': { badge: 'bg-teal-500/15 text-teal-400',  text: 'text-teal-400',  stroke: '#2dd4bf', button: 'bg-teal-500 hover:bg-teal-400' },
  'long-break':  { badge: 'bg-green-500/15 text-green-400', text: 'text-green-400', stroke: '#4ade80', button: 'bg-green-500 hover:bg-green-400' },
}[phase.value]))

/** Virou a ampulheta com o mouse: recomeça o foco do zero e já começa a contar. */
function flipRestart() { reset(); toggle() }

function formatMin(seconds: number) {
  return Math.floor(seconds / 60)
}
</script>

<style scoped>
.focus-cta {
  display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.6rem 1.1rem; border-radius: 0.75rem;
  font-size: 0.85rem; font-weight: 700; color: #fff;
  background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2);
  box-shadow: 0 10px 26px -10px rgb(123 77 255 / 0.7);
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.focus-cta:hover { transform: translateY(-2px); }
:global(html[data-ui="business"] .focus-cta) { background: rgb(var(--accent-600)); box-shadow: none; transition: background-color 0.2s; }
:global(html[data-ui="business"] .focus-cta:hover) { transform: none; background: rgb(var(--accent-500)); }
</style>
