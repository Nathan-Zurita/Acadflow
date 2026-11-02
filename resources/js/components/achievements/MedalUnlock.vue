<template>
  <Teleport to="body">
    <Transition name="mu">
      <div v-if="item" class="mu" role="dialog" aria-modal="true" :aria-label="`Conquista desbloqueada: ${item.title}`" @click.self="next">
        <div class="mu-rays" aria-hidden="true" />
        <div class="mu-box">
          <p class="mu-kicker">Conquista desbloqueada</p>
          <div ref="stage" :key="item.key" class="mu-stage" />
          <span class="mu-tier" :class="item.tier">{{ TIERS[item.tier]?.label }}</span>
          <h2 class="mu-title">{{ item.title }}</h2>
          <p class="mu-text">{{ item.text }}</p>
          <button ref="okBtn" type="button" class="mu-btn" @click="next">
            {{ achievementsState.queue.length > 1 ? 'Próxima conquista' : 'Continuar' }}
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { confetti } from '@/components/orb/confetti'
import { achievementsState, TIERS } from './achievements'
import { createMedal } from './medal3d'

/**
 * Tela cheia de conquista: a medalha 3D entra girando com raios de luz e
 * confete. Mostra uma de cada vez da fila; Esc ou "Continuar" passa.
 */
const item = computed(() => achievementsState.queue[0] ?? null)
const stage = ref<HTMLElement | null>(null)
const okBtn = ref<HTMLElement | null>(null)
let medal: { destroy(): void } | null = null

function next() { achievementsState.queue.shift() }
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && item.value) next() }

watch(item, async it => {
  medal?.destroy(); medal = null
  if (!it) { removeEventListener('keydown', onKey); return }
  addEventListener('keydown', onKey)
  await nextTick()
  if (stage.value) {
    try { medal = createMedal(stage.value, it.icon, it.tier) } catch { medal = null }
  }
  okBtn.value?.focus()
  setTimeout(() => confetti(innerWidth / 2, innerHeight * 0.42, it.tier === 'gold' ? 180 : 110), 650)
})
onBeforeUnmount(() => { medal?.destroy(); removeEventListener('keydown', onKey) })
</script>

<style scoped>
.mu {
  position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 24px;
  background: radial-gradient(circle at 50% 42%, rgb(60 30 140 / 0.55), rgb(8 7 16 / 0.92) 60%);
  backdrop-filter: blur(6px); color: #fff;
}
/* Raios de luz girando atrás da medalha */
.mu-rays {
  position: absolute; left: 50%; top: 42%; width: 140vmax; height: 140vmax; translate: -50% -50%; pointer-events: none;
  background: repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.07) 0deg 6deg, transparent 6deg 18deg);
  -webkit-mask-image: radial-gradient(circle, #000 0%, transparent 45%); mask-image: radial-gradient(circle, #000 0%, transparent 45%);
  animation: mu-spin 24s linear infinite;
}
@keyframes mu-spin { to { rotate: 360deg; } }
.mu-box { position: relative; display: grid; justify-items: center; text-align: center; gap: 10px; max-width: 420px; }
.mu-kicker { margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: rgb(255 255 255 / 0.75); animation: mu-in 0.6s 0.1s both; }
.mu-stage { position: relative; width: min(320px, 70vw); aspect-ratio: 1; }
.mu-tier { padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; animation: mu-in 0.6s 0.9s both; }
.mu-tier.bronze { background: rgb(246 185 138 / 0.18); color: #f6b98a; }
.mu-tier.silver { background: rgb(238 240 250 / 0.16); color: #eef0fa; }
.mu-tier.gold { background: rgb(255 228 143 / 0.18); color: #ffe48f; }
.mu-title { margin: 0; font-family: "Bricolage Grotesque", Geist, sans-serif; font-weight: 800; font-size: clamp(2rem, 6vw, 2.8rem); letter-spacing: -0.03em; line-height: 1.02; animation: mu-in 0.7s 1s both; }
.mu-text { margin: 0; color: rgb(255 255 255 / 0.78); font-size: 16px; animation: mu-in 0.7s 1.1s both; }
.mu-btn { margin-top: 10px; padding: 12px 22px; border-radius: 14px; font-weight: 700; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 12px 30px -10px rgb(123 77 255 / 0.7); animation: mu-in 0.7s 1.25s both; transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
.mu-btn:hover { transform: translateY(-2px); }
@keyframes mu-in { from { opacity: 0; transform: translateY(14px); filter: blur(6px); } }
.mu-enter-active, .mu-leave-active { transition: opacity 0.45s ease; }
.mu-enter-from, .mu-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .mu-rays, .mu-box * { animation: none !important; } }
</style>
