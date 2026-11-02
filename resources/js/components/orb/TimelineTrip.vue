<template>
  <section class="tt card relative overflow-hidden !p-0" tabindex="0" aria-label="Linha do tempo 3D das entregas" @keydown="onKey">
    <div ref="host" class="tt-host h-[480px] sm:h-[560px]">
      <!-- Rótulo de cada portal -->
      <div
        v-for="(s, i) in stops" :key="s.key" :ref="el => { labelEls[i] = el as HTMLElement | null }"
        class="tt-label" :class="{ big: s.deadline, late: s.late, today: s.day === 0 }"
      >
        <span class="tt-label-date">{{ s.day === 0 ? 'Hoje' : s.dateLabel }}</span>
        <span class="tt-label-what">{{ s.deadline ? `Prazo final · ${s.deadline}` : `${s.items.length} entrega${s.items.length === 1 ? '' : 's'}` }}</span>
      </div>

      <!-- Onde estou + o que vem no próximo portal -->
      <div class="tt-panel">
        <p class="tt-where">
          <span class="tt-pin" />
          {{ whereLabel }}
        </p>
        <template v-if="focus">
          <p class="tt-next-title">
            {{ focus.day === 0 ? 'Hoje' : focus.day < 0 ? `${focus.dateLabel} · já passou` : `${focus.dateLabel} · ${inDays(focus.day)}` }}
          </p>
          <ul class="tt-items">
            <li v-if="focus.deadline" class="tt-item big"><span class="tt-dot" style="background:#ffd27a" />Prazo final do projeto {{ focus.deadline }}</li>
            <li v-for="it in focus.items.slice(0, 5)" :key="it.id" class="tt-item" :class="{ done: it.status === 'done', late: it.is_overdue && it.status !== 'done' }">
              <span class="tt-dot" :style="{ background: it.status === 'done' ? '#22c55e' : it.is_overdue ? '#ef4444' : '#a78bfa' }" />
              <span class="truncate">{{ it.title }}</span>
              <span class="tt-proj">{{ it.project.name }}</span>
            </li>
            <li v-if="focus.items.length > 5" class="tt-more">+{{ focus.items.length - 5 }} entregas</li>
          </ul>
        </template>
        <p v-else-if="loaded" class="text-sm text-dark-400">Nenhuma entrega no caminho. Estrada livre.</p>

        <div class="mt-3 flex gap-1.5">
          <button type="button" class="tt-btn" aria-label="Entrega anterior" @click="trip?.step(-1)">
            <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <button type="button" class="tt-btn grow" @click="goToday">Hoje</button>
          <button type="button" class="tt-btn grow primary" @click="trip?.step(1)">
            Próxima entrega
            <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      </div>
      <p class="tt-hint">Role para viajar no tempo · ← → para pular de entrega</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { calendarApi, projectsApi } from '@/api/projects'
import type { CalendarTask, Project } from '@/types'
import { Timeline, type StopLabel } from './timeline'

/**
 * Viagem pelo tempo: a estrada 3D com um portal por dia de entrega, de duas
 * semanas atrás até os próximos meses. O painel mostra o portal mais perto à
 * frente; o prazo final de cada projeto é um portal dourado.
 */
interface Stop {
  key: string; day: number; date: Date; dateLabel: string
  items: CalendarTask[]; deadline: string | null; late: boolean
}

const host = ref<HTMLElement | null>(null)
const trip = shallowRef<Timeline | null>(null)
const stops = ref<Stop[]>([])
const loaded = ref(false)
const labelEls: (HTMLElement | null)[] = []
const here = ref(0)

const DAY_MS = 86_400_000
const today = new Date(); today.setHours(0, 0, 0, 0)
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayOf = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / DAY_MS) }
const inDays = (d: number) => (d === 1 ? 'amanhã' : `daqui a ${d} dias`)

// Portal em foco: o primeiro à frente de onde estou
const focus = computed(() => stops.value.find(s => s.day >= Math.round(here.value)) ?? stops.value[stops.value.length - 1] ?? null)
const whereLabel = computed(() => {
  const d = Math.round(here.value)
  const date = new Date(today.getTime() + d * DAY_MS).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
  return d === 0 ? `Você está em hoje, ${date}` : d > 0 ? `Viajando: ${date} (${inDays(d)})` : `Voltando: ${date} (${-d} dia${d === -1 ? '' : 's'} atrás)`
})

function place(labels: StopLabel[], day: number) {
  here.value = day
  // Só os 3 próximos portais à frente ganham nome (os distantes se amontoariam no centro)
  let shown = 0
  for (const l of labels) {
    const el = labelEls[l.index]
    if (!el) continue
    const on = l.visible && shown < 3
    if (on) shown++
    el.style.opacity = on ? '1' : '0'
    el.style.transform = `translate(${l.x}px, ${l.y}px) translate(-50%, -100%) scale(${l.scale})`
  }
}

function goToday() { trip.value?.goToDay(0) }
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowRight') { e.preventDefault(); trip.value?.step(1) }
  if (e.key === 'ArrowLeft') { e.preventDefault(); trip.value?.step(-1) }
}

onMounted(async () => {
  const from = new Date(today.getTime() - 14 * DAY_MS), to = new Date(today.getTime() + 150 * DAY_MS)
  let tasks: CalendarTask[] = [], projects: Project[] = []
  try {
    ;[tasks, projects] = await Promise.all([
      calendarApi.range(iso(from), iso(to)).then(r => r.data),
      projectsApi.list().then(r => r.data).catch(() => [] as Project[]),
    ])
  } catch { /* sem dados: estrada vazia */ }

  // Um portal por dia: tarefas com entrega naquele dia + prazo final de projeto
  const byDay = new Map<number, Stop>()
  const ensure = (day: number) => {
    let s = byDay.get(day)
    if (!s) {
      const date = new Date(today.getTime() + day * DAY_MS)
      s = { key: iso(date), day, date, dateLabel: date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }), items: [], deadline: null, late: false }
      byDay.set(day, s)
    }
    return s
  }
  for (const t of tasks) if (t.due_date) { const d = dayOf(t.due_date); if (d >= -14 && d <= 150) ensure(d).items.push(t) }
  for (const p of projects) if (p.deadline && p.status !== 'completed') { const d = dayOf(p.deadline); if (d >= -14 && d <= 150) ensure(d).deadline = p.name }
  const list = [...byDay.values()].sort((a, b) => a.day - b.day)
  for (const s of list) s.late = s.day < 0 && s.items.some(i => i.status !== 'done')
  stops.value = list
  loaded.value = true

  await nextTick()
  if (!host.value) return
  const color = (s: Stop) => s.deadline ? '#ffb547'
    : s.day === 0 ? '#ffffff'
      : s.late ? '#ff4d6d'
        : s.items.every(i => i.status === 'done') ? '#22c55e'
          : s.items.length >= 3 ? '#ff5fa2' : '#a78bfa'
  try {
    trip.value = new Timeline(host.value, list.map(s => ({ day: s.day, color: color(s), big: !!s.deadline })), {
      fromDay: -14, toDay: Math.max(30, (list[list.length - 1]?.day ?? 0) + 8), onFrame: place,
    })
  } catch { /* sem WebGL: fica o painel */ }
})
onBeforeUnmount(() => trip.value?.destroy())
</script>

<style scoped>
.tt { background: radial-gradient(120% 90% at 50% 100%, rgb(123 77 255 / 0.25), transparent 60%), #07060f; outline: none; }
.tt-host { position: relative; overflow: hidden; touch-action: none; }
.tt-host :deep(.timeline-canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tt-label {
  position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; display: flex; flex-direction: column; align-items: center;
  padding: 0.3rem 0.65rem; border-radius: 0.7rem; white-space: nowrap; transform-origin: 50% 100%;
  background: rgb(10 8 22 / 0.75); border: 1px solid rgb(167 139 250 / 0.4); backdrop-filter: blur(6px); transition: opacity 0.2s;
}
.tt-label.big { border-color: rgb(255 210 122 / 0.6); }
.tt-label.late { border-color: rgb(255 77 109 / 0.6); }
.tt-label.today { border-color: rgb(255 255 255 / 0.7); }
.tt-label-date { font-size: 13px; font-weight: 800; color: #fff; }
.tt-label-what { font-size: 11px; color: #c4b5ff; }
.tt-label.big .tt-label-what { color: #ffd27a; }
.tt-label.late .tt-label-what { color: #ff9aaa; }
.tt-panel {
  position: absolute; left: 1rem; bottom: 1rem; z-index: 3; width: min(22rem, calc(100% - 2rem)); padding: 0.9rem 1rem; border-radius: 1.1rem;
  background: rgb(12 10 26 / 0.82); border: 1px solid rgb(255 255 255 / 0.1); backdrop-filter: blur(12px); color: #e9e6ff;
  box-shadow: 0 20px 50px -24px rgb(0 0 0 / 0.8);
}
.tt-where { display: flex; align-items: center; gap: 0.45rem; font-size: 12px; color: #b9b2e6; }
.tt-pin { width: 8px; height: 8px; border-radius: 999px; background: #7b4dff; box-shadow: 0 0 10px #7b4dff; }
.tt-next-title { margin-top: 0.4rem; font-family: theme('fontFamily.display'); font-weight: 800; font-size: 1.15rem; color: #fff; }
.tt-items { margin-top: 0.35rem; display: flex; flex-direction: column; gap: 0.25rem; }
.tt-item { display: flex; align-items: center; gap: 0.45rem; min-width: 0; font-size: 13px; color: #e9e6ff; }
.tt-item.done { color: #9aa0b5; text-decoration: line-through; }
.tt-item.late { color: #ffb3bf; }
.tt-item.big { font-weight: 700; color: #ffd27a; }
.tt-dot { width: 7px; height: 7px; flex: 0 0 auto; border-radius: 999px; }
.tt-proj { margin-left: auto; flex: 0 0 auto; max-width: 8rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: #8d86b8; }
.tt-more { font-size: 12px; color: #8d86b8; }
.tt-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; height: 2.1rem; padding: 0 0.7rem; border-radius: 0.7rem;
  font-size: 12.5px; font-weight: 700; color: #e9e6ff; background: rgb(255 255 255 / 0.07); border: 1px solid rgb(255 255 255 / 0.1);
}
.tt-btn:hover { background: rgb(255 255 255 / 0.13); }
.tt-btn.grow { flex: 1; }
.tt-btn.primary { background: linear-gradient(135deg, #7b4dff, #c13cff); border-color: transparent; }
.tt-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.tt-hint { position: absolute; right: 1rem; top: 0.9rem; z-index: 3; margin: 0; font-size: 12px; color: rgb(233 230 255 / 0.55); pointer-events: none; }
@media (max-width: 640px) { .tt-hint { display: none; } }
</style>
