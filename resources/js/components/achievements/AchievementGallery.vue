<template>
  <section id="conquistas" class="card scroll-mt-24">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 class="text-sm font-semibold text-strong">Conquistas</h3>
        <p class="text-xs text-dark-400">{{ unlocked }} de {{ items.length }} desbloqueadas · maior sequência: {{ best }} dia{{ best === 1 ? '' : 's' }}</p>
      </div>
      <div class="flex items-center gap-3">
        <div class="h-1.5 w-40 overflow-hidden rounded-full bg-dark-700">
          <div class="h-full rounded-full bg-gradient-to-r from-accent-500 to-pink-500 transition-all duration-700" :style="{ width: (items.length ? unlocked / items.length * 100 : 0) + '%' }" />
        </div>
        <div class="ag-view" role="group" aria-label="Como ver as conquistas">
          <button type="button" :class="{ on: view === 'case' }" @click="setView('case')">Vitrine</button>
          <button type="button" :class="{ on: view === 'list' }" @click="setView('list')">Lista</button>
        </div>
      </div>
    </div>

    <!-- Vitrine 3D: um troféu por conquista; as que faltam são de vidro fosco -->
    <div v-if="view === 'case' && items.length && !caseFailed" ref="caseEl" class="ag-case">
      <div v-if="hoverItem" class="ag-tip" :style="{ transform: `translate(${tip.x}px, ${tip.y}px) translate(-50%, -100%)` }">
        <strong>{{ hoverItem.title }}</strong>
        <span>{{ hoverItem.text }}</span>
        <em v-if="hoverItem.unlocked">{{ TIERS[hoverItem.tier]?.label }} · clique para ver a medalha</em>
        <em v-else>Falta pouco: {{ hoverItem.progress }} de {{ hoverItem.target }}</em>
      </div>
    </div>

    <div v-else class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      <button
        v-for="a in items" :key="a.key" type="button" class="medal" :class="[a.tier, { locked: !a.unlocked }]"
        :title="a.unlocked ? `${a.title}: ${a.text}` : `${a.text} (${a.progress}/${a.target})`"
        @click="a.unlocked && replay(a)" @pointermove="tilt" @pointerleave="untilt"
      >
        <span class="coin">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="ACH_ICONS[a.icon] ?? ACH_ICONS.check" /></svg>
          <svg v-if="!a.unlocked" class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </span>
        <span class="name">{{ a.title }}</span>
        <span v-if="!a.unlocked" class="bar"><span :style="{ width: a.progress / a.target * 100 + '%' }" /></span>
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import type { AchievementItem } from '@/api/projects'
import { ACH_ICONS, TIERS, achievementsState } from './achievements'
import { TrophyCase } from './trophyCase'

/**
 * Conquistas: na vitrine 3D (um troféu por conquista) ou na lista de medalhas.
 * Clicar numa conquistada repete a animação da medalha. Troféu ganho desde a
 * última visita é "forjado" na vitrine.
 */
const items = computed(() => achievementsState.data?.items ?? [])
const unlocked = computed(() => items.value.filter(a => a.unlocked).length)
const best = computed(() => achievementsState.data?.streak.best ?? 0)

/* ── vitrine 3D ─────────────────────────────────────────────────── */
const VIEW_KEY = 'acadflow:trophy-view', SEEN_KEY = 'acadflow:trophies-seen'
const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* sem armazenamento */ } } }
const view = ref<'case' | 'list'>(store.get(VIEW_KEY) === 'list' ? 'list' : 'case')
function setView(v: 'case' | 'list') { view.value = v; store.set(VIEW_KEY, v) }
const caseEl = ref<HTMLElement | null>(null)
const trophyCase = shallowRef<TrophyCase | null>(null)
const caseFailed = ref(false)
const hoverKey = ref<string | null>(null)
const tip = reactive({ x: 0, y: 0 })
const hoverItem = computed(() => items.value.find(a => a.key === hoverKey.value) ?? null)

function mountCase() {
  trophyCase.value?.destroy(); trophyCase.value = null
  if (!caseEl.value || !items.value.length) return
  try {
    trophyCase.value = new TrophyCase(caseEl.value, {
      onHover: (key, x, y) => { hoverKey.value = key; tip.x = x; tip.y = y },
      onPick: key => { const a = items.value.find(i => i.key === key); if (a?.unlocked) replay(a) },
    })
    trophyCase.value.setItems(items.value.map(a => ({ key: a.key, icon: a.icon, tier: a.tier, unlocked: a.unlocked, progress: a.progress, target: a.target })))
    forgeNew()
  } catch { caseFailed.value = true }
}
/** Troféus ganhos que este navegador ainda não viu na vitrine: forja um de cada vez. */
function forgeNew() {
  let seen: string[] = []
  try { seen = JSON.parse(store.get(SEEN_KEY) ?? '[]') } catch { /* lista estragada: começa de novo */ }
  const first = seen.length === 0 && !store.get(SEEN_KEY)
  const fresh = items.value.filter(a => a.unlocked && !seen.includes(a.key))
  store.set(SEEN_KEY, JSON.stringify(items.value.filter(a => a.unlocked).map(a => a.key)))
  if (first) return // primeira vez: tudo já está na vitrine, sem forjar todos de uma vez
  fresh.forEach((a, i) => setTimeout(() => trophyCase.value?.forge(a.key), 600 + i * 1400))
}
watch([view, () => items.value.map(a => `${a.key}${a.unlocked ? 1 : 0}${a.progress}`).join()], async () => {
  if (view.value !== 'case') { trophyCase.value?.destroy(); trophyCase.value = null; return }
  await nextTick(); mountCase()
}, { immediate: true })
onBeforeUnmount(() => trophyCase.value?.destroy())

function replay(a: AchievementItem) { achievementsState.queue.push({ ...a, new: false }) }
function tilt(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
  el.style.setProperty('--rx', `${-y * 22}deg`); el.style.setProperty('--ry', `${x * 26}deg`)
}
function untilt(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement
  el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg')
}
</script>

<style scoped>
.ag-view { display: flex; padding: 2px; border-radius: 0.6rem; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.ag-view button { padding: 0.2rem 0.6rem; border-radius: 0.45rem; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-400)); }
.ag-view button.on { color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.ag-case { position: relative; height: 360px; margin: 0 -0.5rem; overflow: hidden; border-radius: 1rem; background: radial-gradient(80% 70% at 50% 45%, rgb(123 77 255 / 0.18), transparent 70%), #0d0a1c; }
.ag-case :deep(.trophy-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ag-tip {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: grid; gap: 1px; max-width: 14rem; padding: 0.45rem 0.7rem; border-radius: 0.7rem; text-align: center;
  background: rgb(10 7 24 / 0.85); border: 1px solid rgb(255 255 255 / 0.12); backdrop-filter: blur(8px); color: #fff;
}
.ag-tip strong { font-size: 12.5px; }
.ag-tip span { font-size: 11px; color: rgb(255 255 255 / 0.7); }
.ag-tip em { font-style: normal; font-size: 10.5px; font-weight: 700; color: #c4b5fd; }
.medal { display: grid; justify-items: center; gap: 0.45rem; padding: 0.75rem 0.25rem; border-radius: 1rem; perspective: 500px; transition: background 0.2s; }
.medal:hover { background: rgb(var(--d-800) / 0.6); }
.coin {
  position: relative; width: 3.6rem; height: 3.6rem; border-radius: 999px; display: grid; place-items: center;
  color: rgb(40 24 10 / 0.85);
  background: radial-gradient(circle at 35% 30%, #fff, var(--c1) 35%, var(--c2));
  box-shadow: inset 0 0 0 3px rgb(255 255 255 / 0.45), inset 0 -4px 8px rgb(0 0 0 / 0.25), 0 8px 18px -8px var(--c2);
  transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
  transition: transform 0.25s ease-out;
}
.coin::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(115deg, transparent 35%, rgb(255 255 255 / 0.55) 50%, transparent 65%); background-size: 250% 100%; background-position: 120% 0; transition: background-position 0.6s ease; }
.medal:hover .coin::after { background-position: -20% 0; }
.coin > svg { width: 1.6rem; height: 1.6rem; }
.bronze { --c1: #f6b98a; --c2: #9a4f22; }
.silver { --c1: #eef0fa; --c2: #7d84a3; }
.gold { --c1: #ffe48f; --c2: #c98a10; }
.locked .coin { filter: grayscale(1) brightness(0.55); opacity: 0.7; }
.lock { position: absolute; right: -2px; bottom: -2px; width: 1.25rem; height: 1.25rem; padding: 3px; border-radius: 999px; color: rgb(var(--d-200)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600)); }
.name { font-size: 11.5px; font-weight: 600; line-height: 1.2; text-align: center; color: rgb(var(--d-200)); }
.locked .name { color: rgb(var(--d-500)); }
.bar { width: 70%; height: 3px; border-radius: 99px; background: rgb(var(--d-700)); overflow: hidden; }
.bar span { display: block; height: 100%; background: rgb(var(--accent-500)); }
</style>
