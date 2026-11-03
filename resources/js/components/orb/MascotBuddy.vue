<template>
  <div class="mb" :class="{ 'mb-hidden': failed }" @click.stop.prevent>
    <div ref="host" class="mb-host" role="img" :aria-label="`Mascote do grupo (${moodLabel})`" :title="'Cutuca eu!'" />
    <Transition name="mb-pop">
      <p v-if="bubble" :key="bubble" class="mb-bubble">{{ bubble }}</p>
    </Transition>
    <!-- Trocar de mascote (aparece ao passar o mouse) -->
    <button type="button" class="mb-swap" @click.stop.prevent="picking = true">Trocar</button>
    <MascotPicker v-if="picking" @close="picking = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Mascot, type MascotMood } from './mascot'
import { MASCOT_KINDS, type MascotKind } from './mascotRigs'
import { useAuthStore } from '@/stores/auth'

const MascotPicker = defineAsyncComponent(() => import('./MascotPicker.vue'))

/**
 * Mascote do grupo com balão de fala. O humor vem de fora (estado do projeto);
 * cutucar (clicar) faz ele falar uma frase do humor atual.
 */
const props = defineProps<{ mood: MascotMood }>()

const PHRASES: Record<MascotMood, string[]> = {
  happy: ['Mandaram bem!', 'Mais uma pra conta!', 'Tô orgulhoso desse grupo.', 'Esse quadro tá andando!'],
  worried: ['Tem tarefa atrasada… bora?', 'O prazo tá olhando pra gente.', 'Respira e ataca a mais urgente.'],
  sleepy: ['Zzz… ninguém mexe aqui faz dias.', 'Me acorda com uma tarefa concluída?', 'Tá tão quieto que dormi.'],
  neutral: ['Oi! Tô de olho no quadro.', 'Arrasta um cartão pra eu ver!', 'Bora tirar umas tarefas do caos?'],
}
const auth = useAuthStore()
const picking = ref(false)
// Personagem escolhido pela pessoa (salvo na conta)
const kind = computed<MascotKind>(() => ((MASCOT_KINDS as readonly string[]).includes(auth.user?.mascot ?? '') ? auth.user!.mascot as MascotKind : 'bolinha'))
const moodLabel = computed(() => ({ happy: 'feliz', worried: 'preocupado', sleepy: 'com sono', neutral: 'tranquilo' }[props.mood]))

const host = ref<HTMLElement | null>(null)
const mascot = shallowRef<Mascot | null>(null)
const failed = ref(false)
const bubble = ref('')
let bubbleTimer = 0

function say(text: string, ms = 2600) {
  bubble.value = text
  clearTimeout(bubbleTimer)
  bubbleTimer = window.setTimeout(() => { bubble.value = '' }, ms)
}
function pick(list: string[]) { return list[Math.floor(Math.random() * list.length)] }

onMounted(() => {
  if (!host.value) return
  try {
    mascot.value = new Mascot(host.value, { kind: kind.value, onPoke: () => say(pick(PHRASES[props.mood])) })
    mascot.value.setMood(props.mood)
  } catch {
    failed.value = true // sem WebGL: some sem quebrar o resto
  }
})
// Mudou de humor: ele comenta
watch(() => props.mood, (m, old) => {
  mascot.value?.setMood(m)
  if (old && m !== old) say(pick(PHRASES[m]))
})
// Trocou de mascote: o novo chega comemorando
watch(kind, k => { mascot.value?.setKind(k); mascot.value?.cheer(); say('Oi! Agora sou eu por aqui.') })
onBeforeUnmount(() => { clearTimeout(bubbleTimer); mascot.value?.destroy() })

defineExpose({
  /** Comemora (tarefa concluída). */
  cheer: (text = 'Isso! Concluída!') => { mascot.value?.cheer(); say(text) },
  /** Fica surpreso (ex.: a IA criou tarefas). */
  surprise: (text = 'Uau, quanta tarefa nova!') => { mascot.value?.surprise(); say(text) },
})
</script>

<style scoped>
.mb { position: relative; width: 100%; height: 100%; }
.mb-hidden { display: none; }
.mb-host { position: absolute; inset: 0; cursor: pointer; }
.mb-swap {
  position: absolute; left: 50%; bottom: 0.2rem; translate: -50% 0; z-index: 3; padding: 0.15rem 0.55rem; border-radius: 999px;
  font-size: 10.5px; font-weight: 700; color: #fff; background: rgb(20 14 40 / 0.8); border: 1px solid rgb(255 255 255 / 0.18);
  opacity: 0; transition: opacity 0.2s;
}
.mb:hover .mb-swap, .mb-swap:focus-visible { opacity: 1; }
.mb-host :deep(.mascot-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.mb-bubble {
  position: absolute; left: 50%; bottom: calc(100% - 0.8rem); translate: -50% 0; z-index: 2; width: max-content; max-width: 11rem; padding: 0.45rem 0.7rem;
  border-radius: 0.9rem 0.9rem 0.9rem 0.2rem; font-size: 12px; font-weight: 700; line-height: 1.3; color: #1a1030;
  background: #fff; box-shadow: 0 10px 24px -10px rgb(0 0 0 / 0.5); pointer-events: none;
}
.mb-pop-enter-active { transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s; transform-origin: 30% 100%; }
.mb-pop-leave-active { transition: opacity 0.25s; }
.mb-pop-enter-from { transform: scale(0.6); opacity: 0; }
.mb-pop-leave-to { opacity: 0; }
</style>
