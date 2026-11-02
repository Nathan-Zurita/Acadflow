<template>
  <div ref="host" class="uv-host">
    <!-- Nome e progresso de cada projeto, presos ao planeta -->
    <button
      v-for="p in projects.slice(0, 8)" :key="p.id" :ref="el => { labelEls[p.id] = el as HTMLElement | null }"
      type="button" class="uv-label" :class="{ 'uv-hot': hovered === p.id }"
      :aria-label="`Abrir o projeto ${p.name}`" @click="select(p.id)"
    >
      <span class="uv-dot" :style="{ background: riskColor(p) }" />
      <span class="uv-name">{{ p.name }}</span>
      <span class="uv-pct">{{ p.progress }}%</span>
    </button>
    <div ref="sunEl" class="uv-sun">
      <strong>{{ Math.round(overall * 100) }}%</strong> do semestre concluído
    </div>
    <p v-if="hint" class="uv-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { Universe, type UniverseLabel, type UniverseProject } from './universe'
import { warpTransition } from './warp'

/**
 * Universo do semestre no painel. Ao clicar num planeta, a câmera voa até ele
 * e uma explosão de partículas toma a tela inteira; com a tela escura, roda
 * open(id) (quem usa decide para onde navegar) e a página nova é revelada.
 */
const props = withDefaults(defineProps<{
  projects: UniverseProject[]
  overall: number
  hint?: string
  open: (id: number) => unknown
}>(), { hint: '' })

const host = ref<HTMLElement | null>(null)
const sunEl = ref<HTMLElement | null>(null)
const labelEls: Record<number, HTMLElement | null> = {}
const hovered = ref<number | null>(null)
const { isDark } = useTheme()
let uni: Universe | null = null
let busy = false

const riskColor = (p: UniverseProject) =>
  p.progress >= 100 ? '#22c55e' : p.risk === 'high' ? '#ef4444' : p.risk === 'medium' ? '#f59e0b' : '#7b4dff'

function place(labels: UniverseLabel[], sun: { x: number; y: number }) {
  for (const l of labels) {
    const el = labelEls[l.id]
    if (!el) continue
    // O nome não passa da borda do universo
    const W = host.value?.clientWidth ?? 0, half = el.offsetWidth / 2
    const x = W ? Math.max(half + 4, Math.min(W - half - 4, l.x)) : l.x
    el.style.transform = `translate(${x}px, ${l.y}px) translate(-50%, -100%)`
    el.style.opacity = String(l.alpha * (l.z < -3 && !l.hot ? 0.55 : 1))
    el.style.zIndex = l.z < 0 ? '2' : '4'
  }
  if (sunEl.value) sunEl.value.style.transform = `translate(${sun.x}px, ${sun.y}px) translate(-50%, 0)`
}

async function select(id: number) {
  if (busy) return
  busy = true
  const r = host.value?.getBoundingClientRect()
  const at = uni?.planetScreen(id)
  const x = r && at ? r.left + at.x : innerWidth / 2
  const y = r && at ? r.top + at.y : innerHeight / 2
  void uni?.flyTo(id) // a câmera mergulha no planeta enquanto a tela escurece
  await warpTransition({ x, y, colors: uni?.planetColors(id), navigate: () => props.open(id) })
  busy = false
}

onMounted(() => {
  if (!host.value) return
  try {
    uni = new Universe(host.value, props.projects, props.overall, {
      dark: isDark.value,
      onFrame: place,
      onHover: id => { hovered.value = id },
      onSelect: select,
    })
  } catch {
    uni = null // sem WebGL: os nomes ficam como lista simples (ver CSS .uv-host:not(:has(canvas)))
  }
})

watch(() => [props.projects, props.overall] as const, ([p, o]) => uni?.setProjects(p, o), { deep: true })
watch(isDark, d => uni?.setDark(d))
onBeforeUnmount(() => { uni?.destroy(); uni = null })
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
/* Sem WebGL: nomes em lista, sem órbita */
.uv-host:not(:has(canvas)) { display: flex; flex-wrap: wrap; align-content: center; justify-content: center; gap: 0.5rem; cursor: default; }
.uv-host:not(:has(canvas)) .uv-label, .uv-host:not(:has(canvas)) .uv-sun { position: static; transform: none !important; opacity: 1 !important; }
@media (max-width: 640px) { .uv-label { font-size: 11px; max-width: 150px; } }
</style>
