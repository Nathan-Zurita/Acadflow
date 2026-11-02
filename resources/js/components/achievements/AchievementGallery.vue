<template>
  <section id="conquistas" class="card scroll-mt-24">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 class="text-sm font-semibold text-strong">Conquistas</h3>
        <p class="text-xs text-dark-400">{{ unlocked }} de {{ items.length }} desbloqueadas · maior sequência: {{ best }} dia{{ best === 1 ? '' : 's' }}</p>
      </div>
      <div class="h-1.5 w-40 overflow-hidden rounded-full bg-dark-700">
        <div class="h-full rounded-full bg-gradient-to-r from-accent-500 to-pink-500 transition-all duration-700" :style="{ width: (items.length ? unlocked / items.length * 100 : 0) + '%' }" />
      </div>
    </div>
    <div class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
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
import { computed } from 'vue'
import type { AchievementItem } from '@/api/projects'
import { ACH_ICONS, achievementsState } from './achievements'

/** Galeria de conquistas: medalhas que inclinam com o mouse; clicar numa conquistada repete a animação. */
const items = computed(() => achievementsState.data?.items ?? [])
const unlocked = computed(() => items.value.filter(a => a.unlocked).length)
const best = computed(() => achievementsState.data?.streak.best ?? 0)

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
