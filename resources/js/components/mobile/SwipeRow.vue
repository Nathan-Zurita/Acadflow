<template>
  <!-- Linha que se arrasta: para a direita conclui, para a esquerda apaga -->
  <div class="sw" :class="{ dragging, gone }" :style="{ '--h': height }">
    <div v-show="dx !== 0" class="sw-under" :class="dx > 0 ? 'right' : 'left'" aria-hidden="true">
      <span v-if="dx > 0" class="sw-act" :class="{ armed: dx > threshold }">
        <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>{{ rightLabel }}
      </span>
      <span v-else-if="dx < 0" class="sw-act" :class="{ armed: -dx > threshold }">
        {{ leftLabel }}<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
      </span>
    </div>
    <div
      ref="face" class="sw-face" :style="{ transform: `translateX(${dx}px)` }"
      @pointerdown="down" @click.capture="swallow"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

/**
 * Gesto de celular para tarefas: arrastar para a direita conclui e para a
 * esquerda apaga (quem usa decide; o apagar vem com "Desfazer"). Só pega o
 * gesto quando o dedo anda mais na horizontal: rolar a lista continua normal.
 */
const props = withDefaults(defineProps<{ rightLabel?: string; leftLabel?: string; canRight?: boolean; canLeft?: boolean }>(), {
  rightLabel: 'Concluir', leftLabel: 'Apagar', canRight: true, canLeft: true,
})
const emit = defineEmits<{ (e: 'right'): void; (e: 'left'): void }>()

const face = ref<HTMLElement | null>(null)
const dx = ref(0)
const dragging = ref(false)
const gone = ref(false)
const height = ref('auto')
const threshold = 90
let moved = false

function down(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const x0 = e.clientX
  const y0 = e.clientY
  let mode: 'undecided' | 'swipe' | 'scroll' = 'undecided'
  moved = false

  const move = (ev: PointerEvent) => {
    const mx = ev.clientX - x0
    const my = ev.clientY - y0
    if (mode === 'undecided') {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      mode = Math.abs(mx) > Math.abs(my) * 1.2 ? 'swipe' : 'scroll'
      if (mode === 'swipe') face.value?.setPointerCapture?.(ev.pointerId)
    }
    if (mode !== 'swipe') return
    moved = true
    dragging.value = true
    let v = mx
    if (v > 0 && !props.canRight) v = 0
    if (v < 0 && !props.canLeft) v = 0
    // Resistência depois do ponto de ação
    const lim = threshold * 1.6
    if (Math.abs(v) > lim) v = Math.sign(v) * (lim + (Math.abs(v) - lim) * 0.25)
    if ((Math.abs(dx.value) <= threshold) !== (Math.abs(v) <= threshold) && Math.abs(v) > threshold) navigator.vibrate?.(10)
    dx.value = v
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    dragging.value = false
    const v = dx.value
    if (v > threshold) finish('right')
    else if (v < -threshold) finish('left')
    else dx.value = 0
  }
  window.addEventListener('pointermove', move, { passive: true })
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

function finish(side: 'right' | 'left') {
  const w = face.value?.offsetWidth ?? 320
  dx.value = side === 'right' ? w : -w
  // Some deslizando e fecha o espaço; quem usa decide se o item sai da lista
  height.value = `${face.value?.offsetHeight ?? 0}px`
  setTimeout(() => { gone.value = true }, 160)
  setTimeout(() => {
    side === 'right' ? emit('right') : emit('left')
    dx.value = 0
    gone.value = false
    height.value = 'auto'
  }, 380)
}

// Depois de arrastar, o toque não vira clique (não abre a tarefa)
function swallow(e: MouseEvent) {
  if (moved) { e.stopPropagation(); e.preventDefault(); moved = false }
}
</script>

<style scoped>
.sw { position: relative; border-radius: 16px; overflow: hidden; touch-action: pan-y; max-height: var(--h); transition: max-height 0.22s ease, opacity 0.22s, margin 0.22s; }
.sw.gone { max-height: 0 !important; opacity: 0; margin-top: 0 !important; margin-bottom: 0 !important; }
.sw-under { position: absolute; inset: 0; display: flex; align-items: center; padding: 0 18px; font-size: 13px; font-weight: 800; }
.sw-under.right { justify-content: flex-start; background: #16a34a; color: #fff; }
.sw-under.left { justify-content: flex-end; background: #dc2626; color: #fff; }
.sw-act { display: inline-flex; align-items: center; gap: 6px; opacity: 0.75; transform: scale(0.92); transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s; }
.sw-act.armed { opacity: 1; transform: scale(1.08); }
.sw-act svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.sw-face { position: relative; transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); will-change: transform; }
.sw.dragging .sw-face { transition: none; }
</style>
