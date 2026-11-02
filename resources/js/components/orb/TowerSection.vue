<template>
  <section class="tw card relative overflow-hidden !p-0">
    <div class="grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <!-- Texto e controles -->
      <div class="relative z-10 flex flex-col p-6 sm:p-8">
        <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent-400">Torre de entregas</p>
        <h2 class="mt-2 font-display text-2xl font-extrabold leading-tight text-strong sm:text-3xl">
          <template v-if="data && data.blocks.length">{{ data.blocks.length }} bloco{{ data.blocks.length > 1 ? 's' : '' }} no {{ data.period }}</template>
          <template v-else-if="data">Sua torre começa no primeiro bloco</template>
          <template v-else>Montando a torre…</template>
        </h2>
        <p class="mt-2 max-w-sm text-sm leading-relaxed text-dark-400">
          Cada tarefa concluída nos seus projetos vira um bloco, do mais antigo (embaixo) ao mais novo (no topo).
          Os seus estão na cor cheia.
        </p>

        <dl v-if="data && data.blocks.length" class="mt-5 grid grid-cols-3 gap-2">
          <div class="tw-stat"><dt>Andares</dt><dd>{{ Math.ceil(data.blocks.length / 3) }}</dd></div>
          <div class="tw-stat"><dt>Seus</dt><dd>{{ data.mine }}</dd></div>
          <div class="tw-stat"><dt>Novos</dt><dd :class="{ 'text-accent-300': fresh > 0 }">{{ fresh > 0 ? `+${fresh}` : '0' }}</dd></div>
        </dl>

        <!-- Legenda: cor de cada projeto -->
        <div v-if="legend.length" class="mt-4 flex flex-wrap gap-1.5">
          <span v-for="p in legend" :key="p.id" class="tw-chip" :style="{ '--c': p.color }">
            <span class="tw-dot" />{{ p.name }}
          </span>
        </div>

        <div v-if="data && data.blocks.length" class="mt-auto flex flex-wrap gap-2 pt-6">
          <button v-if="!fallen" type="button" class="btn-primary" @click="knock">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16M7 16l3-9 4 3 3-6" /></svg>
            Derrubar a torre
          </button>
          <button v-else type="button" class="btn-primary" @click="rebuild">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" /></svg>
            Reconstruir
          </button>
          <p class="w-full text-xs text-dark-500">Arraste para girar · role para aproximar · passe o mouse num bloco</p>
        </div>
      </div>

      <!-- A torre -->
      <div ref="host" class="tw-host h-[380px] sm:h-[440px]">
        <div v-if="data && !data.blocks.length" class="tw-empty">
          <span class="tw-ghost" />
          <p>Conclua uma tarefa e o primeiro bloco cai aqui.</p>
        </div>
        <!-- Balão com a tarefa do bloco -->
        <div v-if="tip" class="tw-tip" :style="{ transform: `translate(${tip.x}px, ${tip.y}px)` }">
          <p class="tw-tip-title">{{ tip.title }}</p>
          <p class="tw-tip-sub"><span class="tw-dot" :style="{ background: tip.color }" />{{ tip.project }} · {{ tip.when }}</p>
          <p v-if="tip.mine" class="tw-tip-mine">Concluída por você</p>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { towerApi, type TowerData } from '@/api/projects'
import { useTheme } from '@/composables/useTheme'
import { Tower } from './tower'

const COLORS = ['#7b4dff', '#ff5fa2', '#3ec7ff', '#ffb547', '#22c55e', '#a78bfa', '#f97316', '#14b8a6']
const SEEN_KEY = 'acadflow:tower-seen'

const host = ref<HTMLElement | null>(null)
const data = ref<TowerData | null>(null)
const tower = shallowRef<Tower | null>(null)
const fallen = ref(false)
const fresh = ref(0)
const tip = ref<{ x: number; y: number; title: string; project: string; when: string; color: string; mine: boolean } | null>(null)
const { isDark } = useTheme()

const colorOf = computed(() => {
  const map = new Map<number, string>()
  data.value?.projects.forEach((p, i) => map.set(p.id, COLORS[i % COLORS.length]))
  return map
})
// Só os projetos que têm bloco na torre
const legend = computed(() => {
  const used = new Set(data.value?.blocks.map(b => b.project_id))
  return (data.value?.projects ?? []).filter(p => used.has(p.id)).map(p => ({ ...p, color: colorOf.value.get(p.id) ?? COLORS[0] }))
})

function onHover(i: number | null, x: number, y: number) {
  const b = i !== null ? data.value?.blocks[i] : null
  if (!b) { tip.value = null; return }
  const W = host.value?.clientWidth ?? 0
  tip.value = {
    x: Math.min(Math.max(8, x + 14), W - 230), y: Math.max(8, y - 70),
    title: b.title,
    project: data.value?.projects.find(p => p.id === b.project_id)?.name ?? '',
    when: b.done_at ? new Date(b.done_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '',
    color: colorOf.value.get(b.project_id) ?? COLORS[0],
    mine: b.mine,
  }
}

function knock() { tower.value?.knock(); fallen.value = true; tip.value = null }
function rebuild() { tower.value?.rebuild(); fallen.value = false }

onMounted(async () => {
  try {
    data.value = (await towerApi.get()).data
  } catch {
    data.value = { period: '', projects: [], blocks: [], mine: 0 }
  }
  const blocks = data.value.blocks
  if (!blocks.length) return
  // Blocos que chegaram desde a última visita caem por último, com destaque
  let seen = blocks.length
  try { seen = Number(localStorage.getItem(SEEN_KEY) ?? 0) } catch { /* sem storage */ }
  const newFrom = seen > 0 && seen < blocks.length ? seen : blocks.length
  fresh.value = blocks.length - newFrom
  await nextTick()
  if (!host.value) return
  try {
    tower.value = new Tower(host.value, blocks.map(b => ({ color: colorOf.value.get(b.project_id) ?? COLORS[0], mine: b.mine })), {
      dark: isDark.value, newFrom, onHover,
      onSettled: () => { try { localStorage.setItem(SEEN_KEY, String(blocks.length)) } catch { /* sem storage */ } },
    })
    tower.value.setDark(isDark.value)
  } catch {
    tower.value = null // sem WebGL: fica só o texto
  }
})
watch(isDark, d => tower.value?.setDark(d))
onBeforeUnmount(() => tower.value?.destroy())
</script>

<style scoped>
.tw { background: radial-gradient(90% 80% at 80% 100%, rgb(123 77 255 / 0.14), transparent 60%), rgb(var(--d-800)); }
.tw-host { position: relative; touch-action: pan-y; cursor: grab; }
.tw-host:active { cursor: grabbing; }
.tw-host :deep(.tower-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tw-stat { border-radius: 0.8rem; padding: 0.55rem 0.4rem; text-align: center; background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700) / 0.7); }
.tw-stat dt { font-size: 11px; color: rgb(var(--d-500)); }
.tw-stat dd { margin-top: 0.1rem; font-family: theme('fontFamily.display'); font-size: 1.4rem; font-weight: 800; color: rgb(var(--ink-strong)); font-variant-numeric: tabular-nums; }
.tw-chip { display: inline-flex; align-items: center; gap: 0.35rem; max-width: 100%; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: rgb(var(--d-300)); background: rgb(var(--d-900) / 0.6); border: 1px solid rgb(var(--d-700) / 0.8); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-dot { display: inline-block; width: 8px; height: 8px; flex: 0 0 auto; border-radius: 3px; background: var(--c); }
.tw-tip {
  position: absolute; left: 0; top: 0; z-index: 3; width: 220px; pointer-events: none; padding: 0.6rem 0.75rem; border-radius: 0.8rem;
  background: rgb(var(--d-900) / 0.92); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(8px); box-shadow: 0 16px 34px -18px rgb(0 0 0 / 0.7);
}
.tw-tip-title { font-size: 13px; font-weight: 700; line-height: 1.3; color: rgb(var(--ink-strong)); }
.tw-tip-sub { margin-top: 0.25rem; display: flex; align-items: center; gap: 0.35rem; font-size: 11.5px; color: rgb(var(--d-400)); }
.tw-tip-mine { margin-top: 0.3rem; font-size: 11px; font-weight: 700; color: rgb(var(--accent-300)); }
.tw-empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 1rem; padding: 2rem; text-align: center; font-size: 14px; color: rgb(var(--d-400)); }
.tw-ghost { width: 9rem; height: 2.4rem; border-radius: 0.6rem; border: 2px dashed rgb(var(--accent-500) / 0.45); animation: tw-float 2.4s ease-in-out infinite; }
@keyframes tw-float { 50% { transform: translateY(-10px); } }
:global(html[data-theme="light"] .tw) { background: radial-gradient(90% 80% at 80% 100%, rgb(123 77 255 / 0.1), transparent 60%), #fff; }
@media (prefers-reduced-motion: reduce) { .tw-ghost { animation: none; } }
</style>
