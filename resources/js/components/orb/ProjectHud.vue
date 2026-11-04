<template>
  <RouterLink
    ref="root" :to="to" class="project-hud" :class="{ 'hud-bump': bump, 'hud-alert': overdue > 0, 'hud-small': small }"
    :title="`${progress}% do projeto concluído — abrir a visão geral`"
  >
    <!-- Mascote do grupo, em pé ao lado da esfera -->
    <div class="hud-mascot"><MascotBuddy ref="buddy" :mood="mood" /></div>
    <LivingOrbView ref="orb" class="hud-orb" :fraction="fraction" :count="1100" :urgency="urgency" :late="late" :countdown="countdown" />
    <span class="hud-caption">
      <strong>{{ progress }}%</strong> concluído
      <span v-if="overdue" class="hud-overdue">{{ overdue }} atrasada{{ overdue > 1 ? 's' : '' }}</span>
      <span v-if="deadlineLabel" class="hud-deadline" :class="{ 'is-late': late }">{{ late ? deadlineLabel : `faltam ${deadlineLabel}` }}</span>
    </span>
  </RouterLink>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import MascotBuddy from './MascotBuddy.vue'
import type { MascotMood } from './mascot'
import LivingOrbView from './LivingOrbView.vue'
import { flyParticles } from './flight'

/**
 * Mini-esfera do projeto fixa no canto do Kanban. Cada tarefa concluída
 * vira partículas que voam até ela (absorb) e a esfera se organiza mais um
 * pouco; com tarefa atrasada, ela treme em vermelho de tempos em tempos.
 */
const props = withDefaults(defineProps<{
  done: number; total: number; overdue: number; to: string
  /** Reta final da entrega (ver useDeadline) */
  urgency?: number; late?: boolean; countdown?: number | null; deadlineLabel?: string
  /** Humor do mascote (estado do grupo) */
  mood?: MascotMood
}>(), { urgency: 0, late: false, countdown: null, deadlineLabel: '', mood: 'neutral' })

const root = ref<{ $el: HTMLElement } | null>(null)
const orb = ref<InstanceType<typeof LivingOrbView> | null>(null)
const buddy = ref<InstanceType<typeof MascotBuddy> | null>(null)
const bump = ref(false)
const small = innerWidth < 640
const progress = computed(() => (props.total ? Math.round(props.done / props.total * 100) : 0))
// Sempre com um núcleo (30%) para a esfera ser reconhecível
const fraction = computed(() => (props.total ? 0.3 + 0.7 * props.done / props.total : 0.15))

function absorb(from: DOMRect, colors: string[]) {
  const el = root.value?.$el
  if (!el) return
  const r = el.getBoundingClientRect()
  const to = { x: r.left + r.width / 2, y: r.top + r.width / 2 }
  flyParticles(from, to, colors, () => {
    orb.value?.pulse()
    buddy.value?.cheer()
    bump.value = false
    requestAnimationFrame(() => { bump.value = true })
    setTimeout(() => { bump.value = false }, 650)
  })
}

defineExpose({ absorb, surprise: (text?: string) => buddy.value?.surprise(text) })
</script>

<style scoped>
.project-hud {
  position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 40;
  display: flex; flex-direction: column; align-items: center; gap: 0.25rem;
  width: 9.5rem; padding: 0.5rem 0.5rem 0.65rem; border-radius: 1.5rem;
  background: rgb(var(--d-900) / 0.72); border: 1px solid rgb(var(--d-700) / 0.9);
  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 20px 50px -20px rgb(60 30 140 / 0.55);
  transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.3s;
}
.project-hud:hover { transform: translateY(-3px) scale(1.03); box-shadow: 0 24px 60px -18px rgb(123 77 255 / 0.55); }
/* Mascote em pé no "chão", à esquerda da esfera */
.hud-mascot { position: absolute; right: calc(100% + 0.25rem); bottom: -0.6rem; width: 8.5rem; height: 8.5rem; z-index: 2; }
.hud-small .hud-mascot { width: 5.5rem; height: 5.5rem; bottom: -0.4rem; }
.hud-orb { width: 100%; height: 8rem; }
.hud-caption { font-size: 12px; color: rgb(var(--d-300)); text-align: center; line-height: 1.3; }
.hud-caption strong { color: rgb(var(--ink-strong)); font-weight: 800; }
.hud-overdue { display: block; color: #f87171; font-weight: 600; }
/* Celular: menor e acima da barra de baixo */
@media (max-width: 1023px) {
  .project-hud { right: 0.75rem; bottom: calc(92px + env(safe-area-inset-bottom)); width: 6.4rem; padding: 0.35rem 0.35rem 0.5rem; border-radius: 1.2rem; }
  .hud-orb { height: 5.2rem; }
  .hud-caption { font-size: 10.5px; }
  .hud-mascot { width: 5rem; height: 5rem; bottom: -0.3rem; }
}
.hud-deadline { display: block; margin-top: 0.15rem; color: #ff9a6b; font-weight: 700; font-variant-numeric: tabular-nums; }
.hud-deadline.is-late { color: #f87171; }
.hud-bump { animation: hud-bump 0.6s cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes hud-bump { 35% { transform: scale(1.12); box-shadow: 0 0 0 6px rgb(123 77 255 / 0.25), 0 24px 60px -18px rgb(123 77 255 / 0.7); } }
/* Tarefa atrasada: borda avermelhada e um tremor curto a cada 6 s */
.hud-alert { border-color: rgb(239 68 68 / 0.55); animation: hud-shake 6s ease-in-out infinite; }
.hud-alert.hud-bump { animation: hud-bump 0.6s cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes hud-shake {
  0%, 6%, 100% { translate: 0 0; }
  1% { translate: -3px 0; } 2% { translate: 3px 0; } 3% { translate: -2px 0; } 4% { translate: 2px 0; } 5% { translate: -1px 0; }
}
.hud-small { width: 6.5rem; right: 0.75rem; bottom: 0.75rem; }
.hud-small .hud-orb { height: 5.25rem; }
@media (max-width: 1023px) { .hud-small { bottom: calc(92px + env(safe-area-inset-bottom)); } }
@media (prefers-reduced-motion: reduce) { .hud-alert, .hud-bump { animation: none; } }
</style>
