<template>
  <div ref="host" class="lo-host" :class="{ 'lo-static': failed }">
    <span
      v-for="(c, n) in chips.slice(0, 5)" :key="n" :ref="el => { chipEls[n] = el as HTMLElement | null }"
      class="lo-chip" :class="{ 'lo-chip-extra': n >= 3 }"
      @pointerenter="orb?.setOrbit(false)" @pointerleave="orb?.setOrbit(true)"
    >
      <span v-if="c.icon" class="lo-chip-ico" :style="{ color: c.color }" v-html="c.icon" />
      <span class="truncate"><strong>{{ c.strong }}</strong>{{ c.rest }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { LivingOrb, type OrbShape, type SatPoint } from './livingOrb'

/**
 * Esfera viva para as telas do app. A fração organizada mostra o progresso
 * (0 = caos, 1 = esfera completa) e os selos andam presos aos anéis.
 * Arrastar gira, clicar solta uma onda. Sem WebGL, some sem quebrar a tela.
 */
export interface OrbChip { icon?: string; color?: string; strong: string; rest?: string }

const props = withDefaults(defineProps<{
  fraction?: number
  shape?: OrbShape
  chips?: OrbChip[]
  count?: number
  pointScale?: number
  /** Reta final: 0 = calma, 1 = atrasado (agita, bate e esquenta a esfera). */
  urgency?: number
  late?: boolean
  /** Parte do prazo que ainda resta (anel da contagem); null = sem anel. */
  countdown?: number | null
}>(), { fraction: 1, shape: 'sphere', chips: () => [], count: 3200, urgency: 0, late: false, countdown: null })

const host = ref<HTMLElement | null>(null)
const chipEls: (HTMLElement | null)[] = []
const failed = ref(false)
let orb: LivingOrb | null = null
const { isDark } = useTheme()

function placeChips(pts: SatPoint[]) {
  const h = host.value
  if (!h) return
  const W = h.clientWidth, H = h.clientHeight
  pts.forEach((p, n) => {
    const c = chipEls[n]
    if (!c) return
    const w2 = c.offsetWidth / 2, h2 = c.offsetHeight / 2
    const x = Math.max(w2, Math.min(W - w2, p.x)), y = Math.max(h2, Math.min(H - h2, p.y)), back = p.z < -0.4
    c.style.transform = `translate(${x - w2}px, ${y - h2}px) scale(${back ? 0.88 : 1})`
    c.style.opacity = String((back ? (W < 420 ? 0 : 0.5) : 1) * p.a)
    c.style.zIndex = back ? '0' : '3'
  })
}

onMounted(() => {
  if (!host.value) return
  try {
    orb = new LivingOrb(host.value, {
      count: props.count, fraction: props.fraction, shape: props.shape, pointScale: props.pointScale,
      dark: isDark.value, onFrame: placeChips,
    })
    orb.setUrgency(props.urgency, props.late)
    orb.setCountdown(props.countdown)
  } catch {
    failed.value = true // sem WebGL: os selos ficam parados, a tela segue normal
  }
})

watch(() => props.fraction, f => orb?.setFraction(f))
watch(() => [props.urgency, props.late] as const, ([u, l]) => orb?.setUrgency(u, l))
watch(() => props.countdown, c => orb?.setCountdown(c))
watch(() => props.shape, s => { orb?.setShape(s); orb?.pulse() })
watch(isDark, d => orb?.setDark(d))
onBeforeUnmount(() => { orb?.destroy(); orb = null })

defineExpose({
  pulse: () => orb?.pulse(),
  /** Caos (true) ou forma organizada na fração atual (false). */
  chaos: (on: boolean) => orb?.setFraction(on ? 0 : props.fraction),
})
</script>

<style>
.lo-host { position: relative; touch-action: pan-y; cursor: grab; }
.lo-host:active { cursor: grabbing; }
.lo-host .orb-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1; }
.lo-chip {
  position: absolute; left: 0; top: 0; z-index: 3; max-width: 70%;
  display: flex; align-items: center; gap: 0.45rem; padding: 0.45rem 0.7rem;
  border-radius: 0.8rem; font-size: 12.5px; white-space: nowrap; color: rgb(var(--d-300));
  background: rgb(var(--d-900) / 0.86); border: 1px solid rgb(var(--d-700) / 0.9);
  box-shadow: 0 14px 30px -16px rgb(60 30 140 / 0.45); backdrop-filter: blur(10px);
  will-change: transform, opacity; transition: scale 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.lo-chip:hover { scale: 1.07; }
.lo-chip strong { color: rgb(var(--ink-strong)); font-weight: 700; }
.lo-chip-ico { display: inline-grid; width: 1rem; height: 1rem; flex: 0 0 auto; }
.lo-chip-ico svg { width: 100%; height: 100%; }
/* Sem WebGL: selos empilhados num canto, sem órbita */
.lo-static .lo-chip { position: relative; display: inline-flex; margin: 0.25rem; transform: none !important; opacity: 1 !important; }
@media (max-width: 520px) { .lo-chip-extra { display: none; } }
</style>
