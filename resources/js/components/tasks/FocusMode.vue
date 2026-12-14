<template>
  <Teleport to="body">
    <Transition name="fm">
      <div v-if="state.focusOpen" class="fm" :class="[state.phase, { hg: view === 'hourglass' && !business, biz: business }]" role="dialog" aria-modal="true" aria-label="Modo foco">
        <div v-if="!business" class="fm-bg" aria-hidden="true"><i /><i /><i /></div>
        <div v-if="!business" class="fm-flash" :class="{ on: flash }" aria-hidden="true" />

        <!-- Visual Business: sem esfera, ampulheta, aurora nem respiração; o tempo vira uma barra -->
        <template v-if="!business">
        <!-- Esfera que respira; no foco ela sai do caos conforme o tempo passa -->
        <div v-if="view === 'orb'" class="fm-orb-wrap" :style="{ animationDuration: breathMs + 'ms' }">
          <LivingOrbView ref="orb" class="fm-orb" :fraction="orbFraction" :count="3800" />
        </div>
        <!-- Ou a ampulheta: a areia escorre durante o foco e ela vira na pausa -->
        <HourglassView
          v-else class="fm-hourglass" :progress="progress" :running="state.running" :phase="state.phase"
          title="Arraste para os lados para girar; para cima ou para baixo para virar e recomeçar"
          @flip="flipRestart"
        />

        <!-- Escolher o que fica na tela -->
        <div class="fm-view" role="group" aria-label="Visual do modo foco">
          <button type="button" :class="{ on: view === 'hourglass' }" @click="setView('hourglass')">Ampulheta</button>
          <button type="button" :class="{ on: view === 'orb' }" @click="setView('orb')">Esfera</button>
        </div>
        </template>

        <div class="fm-ui">
          <p class="fm-phase">{{ phaseLabel }}</p>
          <p class="fm-time" aria-live="off">{{ display }}</p>
          <p v-if="state.taskTitle" class="fm-task">{{ state.taskTitle }}</p>
          <template v-if="business">
            <div class="fm-bar" role="progressbar" aria-label="Tempo da sessão" :aria-valuenow="Math.round(progress * 100)" aria-valuemin="0" aria-valuemax="100">
              <i :style="{ width: `${progress * 100}%` }" />
            </div>
            <p v-if="!state.running" class="fm-breath">Pausado</p>
          </template>
          <p v-else class="fm-breath" :key="breathIn ? 'in' : 'out'">{{ state.running ? (breathIn ? 'Inspire' : 'Expire') : 'Pausado' }}</p>

          <div class="fm-dots" aria-label="Sessões do ciclo">
            <span v-for="i in 4" :key="i" :class="{ on: i <= state.completedCycles % 4 || (state.completedCycles > 0 && state.completedCycles % 4 === 0) }" />
          </div>

          <div class="fm-controls">
            <button type="button" class="fm-btn" title="Recomeçar" aria-label="Recomeçar" @click="reset">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
            </button>
            <button type="button" class="fm-btn main" :aria-label="state.running ? 'Pausar' : 'Começar'" @click="toggle">
              <svg v-if="!state.running" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
              <svg v-else viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>
            </button>
            <button type="button" class="fm-btn" title="Pular fase" aria-label="Pular fase" @click="skip">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 5l7 7-7 7M6 5l7 7-7 7" /></svg>
            </button>
          </div>
          <p class="fm-hint">Espaço começa ou pausa · Esc sai do modo foco</p>
        </div>

        <button type="button" class="fm-exit" @click="exit">Sair do modo foco</button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import LivingOrbView from '@/components/orb/LivingOrbView.vue'
import HourglassView from '@/components/orb/HourglassView.vue'
import { confetti } from '@/components/orb/confetti'
import { usePomodoro } from '@/composables/usePomodoro'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Modo foco imersivo: tela cheia com aurora, a esfera respirando no ritmo de
 * inspira/expira e, durante o foco, saindo do caos conforme o tempo passa.
 * No fim de uma sessão de foco, as partículas explodem em comemoração.
 */
const { state, progress, display, toggle, skip, reset, closeFocus } = usePomodoro()
const orb = ref<InstanceType<typeof LivingOrbView> | null>(null)
const flash = ref(false)
const business = useBusinessUi()

const phaseLabel = computed(() => ({ work: 'Em foco', 'short-break': 'Pausa curta', 'long-break': 'Pausa longa' }[state.phase]))
const orbFraction = computed(() => (state.phase === 'work' ? 0.12 + 0.88 * progress.value : 1))
// Respiração: 4 s inspira + 4 s expira no foco; mais lenta na pausa
const breathMs = computed(() => (state.phase === 'work' ? 8000 : 11000))
const breathIn = ref(true)
let breathTimer: ReturnType<typeof setInterval> | null = null
let breathStart = 0

function exit() {
  closeFocus()
}

// Ampulheta ou esfera (cada um escolhe; fica lembrado neste navegador)
const VIEW_KEY = 'acadflow:focus-view'
const readView = (): 'hourglass' | 'orb' => { try { return localStorage.getItem(VIEW_KEY) === 'orb' ? 'orb' : 'hourglass' } catch { return 'hourglass' } }
const view = ref<'hourglass' | 'orb'>(readView())
function setView(v: 'hourglass' | 'orb') {
  view.value = v
  try { localStorage.setItem(VIEW_KEY, v) } catch { /* sem armazenamento: só nesta vez */ }
}
/** Virou a ampulheta com o mouse: recomeça o foco do zero e já começa a contar. */
function flipRestart() { reset(); if (!state.running) toggle() }

const onKey = (e: KeyboardEvent) => {
  if (!state.focusOpen) return
  if (e.key === 'Escape') { e.preventDefault(); exit() }
  else if (e.key === ' ' && !(e.target as HTMLElement | null)?.closest('input, textarea')) { e.preventDefault(); toggle() }
}

watch(() => state.focusOpen, open => {
  if (open) {
    addEventListener('keydown', onKey)
    breathStart = performance.now()
    breathTimer = setInterval(() => {
      const half = breathMs.value / 2
      breathIn.value = Math.floor((performance.now() - breathStart) / half) % 2 === 0
    }, 200)
    // Tela cheia de verdade, se o navegador deixar
    document.documentElement.requestFullscreen?.().catch(() => { /* recusado: segue na janela */ })
  } else {
    removeEventListener('keydown', onKey)
    if (breathTimer) { clearInterval(breathTimer); breathTimer = null }
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  }
})

// Fim de uma sessão de foco: clarão, partículas explodindo e confete
watch(() => state.phaseEndedAt, () => {
  if (!state.focusOpen || state.lastEndedPhase !== 'work' || business.value) return
  flash.value = true
  setTimeout(() => { flash.value = false }, 700)
  orb.value?.chaos(true)
  orb.value?.pulse()
  confetti(innerWidth / 2, innerHeight / 2, 200)
  setTimeout(() => confetti(innerWidth / 2, innerHeight / 2.6, 120), 400)
  setTimeout(() => orb.value?.chaos(false), 1300)
})

// Título da aba mostra o tempo enquanto conta
const baseTitle = document.title
watch(() => [state.running, display.value, state.phase] as const, ([running, time]) => {
  document.title = running ? `${time} · ${phaseLabel.value}` : baseTitle
})

onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  if (breathTimer) clearInterval(breathTimer)
})
</script>

<style scoped>
.fm { --a: #7b4dff; --b: #ff5fa2; position: fixed; inset: 0; z-index: 95; overflow: hidden; color: #fff; background: #07060f; display: grid; place-items: center; user-select: none; }
.fm.short-break { --a: #14b8a6; --b: #3ec7ff; }
.fm.long-break { --a: #16a34a; --b: #a3e635; }
.fm-bg i { position: absolute; border-radius: 999px; filter: blur(100px); opacity: 0.4; transition: background 1.5s ease; animation: fm-drift 22s ease-in-out infinite alternate; }
.fm-bg i:nth-child(1) { width: 60vmax; height: 60vmax; left: -20vmax; top: -25vmax; background: var(--a); }
.fm-bg i:nth-child(2) { width: 55vmax; height: 55vmax; right: -20vmax; bottom: -25vmax; background: var(--b); animation-duration: 28s; }
.fm-bg i:nth-child(3) { width: 30vmax; height: 30vmax; left: 35%; top: 40%; background: var(--a); opacity: 0.18; }
@keyframes fm-drift { to { transform: translate(5vmax, 3vmax) scale(1.1); } }

.fm-orb-wrap { position: absolute; inset: 0; display: grid; place-items: center; animation: fm-breathe 8s ease-in-out infinite; }
.fm-orb { width: min(92vmin, 900px) !important; height: min(92vmin, 900px) !important; opacity: 0.85; }
@keyframes fm-breathe { 0%, 100% { transform: scale(0.92); } 50% { transform: scale(1.06); } }

/* Com a ampulheta: ela à esquerda e o relógio à direita (no celular, um embaixo do outro) */
.fm-bg { position: absolute; inset: 0; pointer-events: none; }
.fm.hg { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; justify-items: center; padding: 0 4vw; }
.fm-hourglass { position: relative; z-index: 2; width: min(42vw, 460px); height: min(84vh, 760px); }
@media (max-width: 767px) {
  .fm.hg { grid-template-columns: 1fr; grid-template-rows: 46vh auto; align-content: center; }
  .fm-hourglass { width: 70vw; height: 46vh; }
}
.fm-view { position: absolute; z-index: 3; top: max(16px, env(safe-area-inset-top)); left: 16px; display: flex; padding: 3px; border-radius: 12px; background: rgb(255 255 255 / 0.08); border: 1px solid rgb(255 255 255 / 0.16); backdrop-filter: blur(10px); }
.fm-view button { padding: 6px 12px; border-radius: 9px; font-size: 12.5px; font-weight: 700; color: rgb(255 255 255 / 0.7); }
.fm-view button.on { color: #fff; background: rgb(255 255 255 / 0.16); }

.fm-ui { position: relative; z-index: 2; display: grid; justify-items: center; gap: 10px; text-align: center; pointer-events: none; }
.fm-ui button { pointer-events: auto; }
.fm-phase { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: rgb(255 255 255 / 0.8); }
.fm-time { margin: 0; font-family: "Bricolage Grotesque", Geist, sans-serif; font-weight: 800; font-size: clamp(5rem, 18vw, 10rem); line-height: 0.95; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; text-shadow: 0 10px 60px rgb(0 0 0 / 0.45); }
.fm-task { margin: 0; max-width: 32ch; font-size: 16px; color: rgb(255 255 255 / 0.8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fm-breath { margin: 4px 0 0; font-size: 14px; letter-spacing: 0.08em; color: rgb(255 255 255 / 0.6); animation: fm-fade 0.8s ease both; }
@keyframes fm-fade { from { opacity: 0; transform: translateY(4px); } }
.fm-dots { display: flex; gap: 8px; margin-top: 4px; }
.fm-dots span { width: 9px; height: 9px; border-radius: 99px; background: rgb(255 255 255 / 0.22); transition: background 0.4s, box-shadow 0.4s; }
.fm-dots span.on { background: #fff; box-shadow: 0 0 12px var(--b); }
.fm-controls { display: flex; align-items: center; gap: 16px; margin-top: 14px; }
.fm-btn { width: 52px; height: 52px; display: grid; place-items: center; border-radius: 999px; color: #fff; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.2); backdrop-filter: blur(10px); transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s; }
.fm-btn:hover { transform: scale(1.08); background: rgb(255 255 255 / 0.16); }
.fm-btn svg { width: 22px; height: 22px; }
.fm-btn.main { width: 76px; height: 76px; background: linear-gradient(135deg, var(--a), var(--b)); border-color: transparent; box-shadow: 0 16px 40px -12px var(--a); }
.fm-btn.main svg { width: 30px; height: 30px; }
.fm-hint { margin: 8px 0 0; font-size: 12px; color: rgb(255 255 255 / 0.45); }
.fm-exit { position: absolute; z-index: 3; top: max(16px, env(safe-area-inset-top)); right: 16px; padding: 9px 14px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #fff; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.2); }
.fm-exit:hover { background: rgb(255 255 255 / 0.18); }
.fm-flash { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(circle, rgb(255 255 255 / 0.85), transparent 60%); opacity: 0; transition: opacity 0.6s ease; }
.fm-flash.on { opacity: 1; transition-duration: 0.12s; }
.fm-enter-active, .fm-leave-active { transition: opacity 0.6s ease, transform 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
.fm-enter-from, .fm-leave-to { opacity: 0; transform: scale(1.04); }
@media (prefers-reduced-motion: reduce) { .fm-orb-wrap, .fm-bg i, .fm-breath { animation: none; } }

/* ── Visual Business: tela cheia sóbria, só o tempo e os controles ── */
.fm.biz { background: #0c0d14; }
.fm.biz .fm-time { text-shadow: none; }
.fm.biz .fm-breath { animation: none; }
.fm-bar { width: min(420px, 70vw); height: 6px; margin-top: 6px; border-radius: 99px; overflow: hidden; background: rgb(255 255 255 / 0.14); }
.fm-bar i { display: block; height: 100%; border-radius: inherit; background: var(--a); transition: width 1s linear; }
.fm.biz .fm-dots span.on { box-shadow: none; }
.fm.biz .fm-btn { backdrop-filter: none; transition: background 0.2s; }
.fm.biz .fm-btn:hover { transform: none; }
.fm.biz .fm-btn.main { background: var(--a); box-shadow: none; }
.fm.biz .fm-btn:focus-visible, .fm.biz .fm-exit:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .fm-bar i { transition: none; } }
</style>
