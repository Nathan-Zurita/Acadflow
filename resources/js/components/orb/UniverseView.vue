<template>
  <div ref="host" class="uv-host">
    <!-- Nome e progresso de cada projeto, presos ao planeta -->
    <button
      v-for="p in projects.slice(0, 8)" :key="p.id" :ref="el => { labelEls[p.id] = el as HTMLElement | null }"
      type="button" class="uv-label" :class="{ 'uv-hot': hovered === p.id }"
      :aria-label="pick ? p.name : `Abrir o projeto ${p.name}`" @click="select(p.id)"
      @pointerenter="emit('hover', p.id)" @pointerleave="emit('hover', null)"
    >
      <span class="uv-dot" :style="{ background: riskColor(p) }" />
      <span class="uv-name">{{ p.name }}</span>
      <span class="uv-pct">{{ p.progress }}%</span>
    </button>
    <div ref="sunEl" class="uv-sun">
      <strong>{{ Math.round(overall * 100) }}%</strong> {{ sunLabel }}
    </div>
    <p v-if="hint" class="uv-hint">{{ hint }}</p>

    <!-- Controles da vista: girar ou mover ao arrastar, zoom e centralizar -->
    <div v-if="projects.length" class="uv-tools" @pointerdown.stop @dblclick.stop>
      <div class="uv-seg" role="group" aria-label="Ao arrastar">
        <button type="button" :class="{ on: mode === 'rotate' }" :aria-pressed="mode === 'rotate'" title="Arrastar gira o sistema" @click="setMode('rotate')">
          <svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" /></svg>
          <span>Girar</span>
        </button>
        <button type="button" :class="{ on: mode === 'move' }" :aria-pressed="mode === 'move'" title="Arrastar move o sistema (ou use o botão direito / Shift)" @click="setMode('move')">
          <svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3m-3 15-3-3m3 3 3-3M3 12l3-3m-3 3 3 3m15-3-3-3m3 3-3 3" /></svg>
          <span>Mover</span>
        </button>
      </div>
      <button type="button" class="uv-btn" title="Aproximar" aria-label="Aproximar" @click="uni?.zoomBy(0.8)">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button type="button" class="uv-btn" title="Afastar" aria-label="Afastar" @click="uni?.zoomBy(1.25)">
        <svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>
      </button>
      <button type="button" class="uv-btn" title="Centralizar (ou duplo clique no espaço)" aria-label="Centralizar o sistema" @click="uni?.recenter()">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { Universe, type UniverseLabel, type UniverseMode, type UniverseProject } from './universe'
import { warpTransition } from './warp'

/**
 * Universo do semestre no painel. Ao clicar num planeta, a câmera voa até ele
 * e uma explosão de partículas toma a tela inteira; com a tela escura, roda
 * open(id) (quem usa decide para onde navegar) e a página nova é revelada.
 * Com `pick`, o clique só seleciona o planeta (sem voo nem navegação).
 */
const props = withDefaults(defineProps<{
  projects: UniverseProject[]
  overall: number
  hint?: string
  sunLabel?: string
  open?: (id: number) => unknown
  pick?: (id: number) => void
}>(), { hint: '', sunLabel: 'do semestre concluído' })
const emit = defineEmits<{ hover: [id: number | null] }>()

const host = ref<HTMLElement | null>(null)
const sunEl = ref<HTMLElement | null>(null)
const labelEls: Record<number, HTMLElement | null> = {}
const hovered = ref<number | null>(null)
const mode = ref<UniverseMode>('rotate')
const { isDark } = useTheme()
const uni = shallowRef<Universe | null>(null)
let busy = false

function setMode(m: UniverseMode) { mode.value = m; uni.value?.setMode(m) }

const riskColor = (p: UniverseProject) =>
  p.progress >= 100 ? '#22c55e' : p.risk === 'high' ? '#ef4444' : p.risk === 'medium' ? '#f59e0b' : '#7b4dff'

function place(labels: UniverseLabel[], sun: { x: number; y: number }) {
  for (const l of labels) {
    const el = labelEls[l.id]
    if (!el) continue
    // O nome não passa da borda do universo
    const W = host.value?.clientWidth ?? 0, H = host.value?.clientHeight ?? 0, half = el.offsetWidth / 2
    const x = W ? Math.max(half + 4, Math.min(W - half - 4, l.x)) : l.x
    // Planeta fora da vista (depois de mover ou dar zoom): o nome some junto
    const gone = W > 0 && (l.x < -20 || l.x > W + 20 || l.y < 0 || l.y > H + 30)
    el.style.transform = `translate(${x}px, ${l.y}px) translate(-50%, -100%)`
    el.style.opacity = gone ? '0' : String(l.alpha * (l.z < -3 && !l.hot ? 0.55 : 1))
    el.style.pointerEvents = gone ? 'none' : ''
    el.style.zIndex = l.z < 0 ? '2' : '4'
  }
  if (sunEl.value) sunEl.value.style.transform = `translate(${sun.x}px, ${sun.y}px) translate(-50%, 0)`
}

async function select(id: number) {
  if (props.pick) { props.pick(id); return }
  if (busy || !props.open) return
  busy = true
  const r = host.value?.getBoundingClientRect()
  const at = uni.value?.planetScreen(id)
  const x = r && at ? r.left + at.x : innerWidth / 2
  const y = r && at ? r.top + at.y : innerHeight / 2
  void uni.value?.flyTo(id) // a câmera mergulha no planeta enquanto a tela escurece
  await warpTransition({ x, y, colors: uni.value?.planetColors(id), navigate: () => props.open!(id) })
  busy = false
}

onMounted(() => {
  if (!host.value) return
  try {
    uni.value = new Universe(host.value, props.projects, props.overall, {
      dark: isDark.value,
      onFrame: place,
      onHover: id => { hovered.value = id; emit('hover', id) },
      onSelect: select,
    })
  } catch {
    uni.value = null // sem WebGL: os nomes ficam como lista simples (ver CSS .uv-host:not(:has(canvas)))
  }
})

watch(() => [props.projects, props.overall] as const, ([p, o]) => uni.value?.setProjects(p, o), { deep: true })
watch(isDark, d => uni.value?.setDark(d))
onBeforeUnmount(() => { uni.value?.destroy(); uni.value = null })
</script>

<style>
.uv-host { position: relative; overflow: hidden; touch-action: pan-y; cursor: grab; }
.uv-host:active { cursor: grabbing; }
.uv-host .orb-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1; }
.uv-label {
  position: absolute; left: 0; top: 0; z-index: 3; max-width: 220px;
  display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.6rem;
  border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; cursor: pointer;
  color: rgb(var(--d-200)); background: rgb(var(--d-900) / 0.78); border: 1px solid rgb(var(--d-700) / 0.9);
  backdrop-filter: blur(8px); box-shadow: 0 10px 24px -14px rgb(0 0 0 / 0.6);
  will-change: transform, opacity; transition: scale 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.25s, color 0.2s;
}
.uv-label:hover, .uv-label.uv-hot { scale: 1.1; color: rgb(var(--ink-strong)); box-shadow: 0 14px 30px -12px rgb(123 77 255 / 0.6); }
.uv-dot { width: 7px; height: 7px; border-radius: 999px; flex: 0 0 auto; box-shadow: 0 0 10px currentColor; }
.uv-name { overflow: hidden; text-overflow: ellipsis; }
.uv-pct { color: rgb(var(--d-400)); font-variant-numeric: tabular-nums; }
.uv-sun {
  position: absolute; left: 0; top: 0; z-index: 3; pointer-events: none; white-space: nowrap;
  font-size: 12px; color: rgb(var(--d-300)); text-shadow: 0 1px 8px rgb(var(--d-950));
}
.uv-sun strong { color: rgb(var(--ink-strong)); font-weight: 800; }
.uv-hint { position: absolute; right: 1rem; bottom: 0.75rem; z-index: 3; margin: 0; font-size: 12px; color: rgb(var(--d-500)); pointer-events: none; }
/* Controles da vista */
.uv-tools {
  position: absolute; left: 0.75rem; bottom: 0.75rem; z-index: 5; display: flex; align-items: center; gap: 0.35rem;
  padding: 0.3rem; border-radius: 0.9rem; cursor: default;
  background: rgb(var(--d-900) / 0.72); border: 1px solid rgb(var(--d-700) / 0.8); backdrop-filter: blur(10px);
  box-shadow: 0 12px 30px -16px rgb(0 0 0 / 0.6);
}
.uv-seg { display: flex; gap: 2px; padding: 2px; border-radius: 0.65rem; background: rgb(var(--d-800) / 0.8); }
.uv-seg button, .uv-btn {
  display: inline-flex; align-items: center; gap: 0.35rem; height: 1.9rem; border-radius: 0.55rem;
  font-size: 12px; font-weight: 600; color: rgb(var(--d-400)); transition: background 0.2s, color 0.2s;
}
.uv-seg button { padding: 0 0.6rem; }
.uv-btn { width: 1.9rem; justify-content: center; }
.uv-seg button:hover, .uv-btn:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-700) / 0.7); }
.uv-seg button.on { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #c13cff); box-shadow: 0 6px 16px -8px rgb(var(--accent-500) / 0.8); }
.uv-tools svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.uv-host.uv-panning, .uv-host.uv-panning:active { cursor: move; }
.uv-host:not(:has(canvas)) .uv-tools { display: none; }
html[data-theme="light"] .uv-tools { background: rgb(255 255 255 / 0.8); border-color: rgb(255 255 255 / 0.95); box-shadow: 0 12px 30px -16px rgb(60 30 140 / 0.35); }
@media (max-width: 640px) { .uv-seg span { display: none; } .uv-hint { display: none; } }
/* Sem WebGL: nomes em lista, sem órbita */
.uv-host:not(:has(canvas)) { display: flex; flex-wrap: wrap; align-content: center; justify-content: center; gap: 0.5rem; cursor: default; }
.uv-host:not(:has(canvas)) .uv-label, .uv-host:not(:has(canvas)) .uv-sun { position: static; transform: none !important; opacity: 1 !important; }
@media (max-width: 640px) { .uv-label { font-size: 11px; max-width: 150px; } }
</style>
