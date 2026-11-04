<template>
  <Transition name="fs">
    <section v-if="visible" class="fs" :class="`fs-${phase}`" aria-label="Reta final do projeto">
      <span class="fs-glow" aria-hidden="true" />

      <div class="fs-top">
        <span class="fs-badge"><span class="fs-dot" />{{ phase === 'late' ? 'Prazo passou' : phase === 'today' ? 'É hoje' : 'Reta final' }}</span>
        <button type="button" class="fs-close" aria-label="Esconder até amanhã" title="Esconder até amanhã" @click="dismiss">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>

      <div class="fs-main">
        <!-- Relógio da entrega -->
        <div class="fs-clock" role="timer" :aria-label="phase === 'late' ? `Entrega ${label}` : `Faltam ${label} para a entrega`">
          <template v-if="phase === 'late'">
            <b class="fs-late">{{ label }}</b>
          </template>
          <template v-else>
            <div v-for="u in units" :key="u.k" class="fs-unit">
              <span class="fs-num"><Transition name="fs-flip" mode="out-in"><span :key="u.v">{{ String(u.v).padStart(2, '0') }}</span></Transition></span>
              <span class="fs-cap">{{ u.cap }}</span>
            </div>
          </template>
        </div>

        <!-- O que falta -->
        <div class="fs-summary">
          <p class="fs-headline">
            <template v-if="!open.length">Tudo pronto. Só falta entregar.</template>
            <template v-else>Faltam <strong>{{ open.length }} {{ open.length === 1 ? 'tarefa' : 'tarefas' }}</strong><template v-if="late.length">, <span class="fs-red">{{ late.length }} {{ late.length === 1 ? 'atrasada' : 'atrasadas' }}</span></template>.</template>
          </p>
          <div class="fs-progress"><i :style="{ width: `${progress}%` }" /><span>{{ progress }}% pronto</span></div>
        </div>
      </div>

      <!-- Quem está com o quê -->
      <ul v-if="people.length" class="fs-people">
        <li v-for="(p, i) in people" :key="p.id" :style="{ '--i': i }">
          <span class="fs-av" :style="{ background: COLORS[p.id % COLORS.length] }">{{ p.name.charAt(0).toUpperCase() }}</span>
          <span class="fs-name">{{ p.first }}</span>
          <span class="fs-count">{{ p.open }}</span>
          <span v-if="p.late" class="fs-late-tag">{{ p.late }} atrasada{{ p.late > 1 ? 's' : '' }}</span>
        </li>
        <li v-if="unassigned" class="fs-nobody"><span class="fs-name">Sem dono</span><span class="fs-count">{{ unassigned }}</span></li>
      </ul>

      <RouterLink v-if="!onKanban && open.length" :to="`/projects/${project.id}/kanban`" class="fs-cta">Ver o que falta no Kanban</RouterLink>
    </section>
  </Transition>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { tasksApi } from '@/api/projects'
import { useDeadline } from '@/composables/useDeadline'
import { useTasksStore } from '@/stores/tasks'
import echo from '@/echo'
import type { Project, Task } from '@/types'

/**
 * Modo reta final: nos 3 últimos dias antes da entrega (e no dia, e depois se
 * atrasar), as telas do projeto mostram o relógio, o que falta e quem está com
 * cada tarefa. Dá para esconder até o dia seguinte.
 */
const props = defineProps<{ project: Project }>()
const route = useRoute()

const tasks = ref<Task[]>([])
const { phase, parts, label } = useDeadline(
  computed(() => props.project.deadline),
  computed(() => props.project.created_at),
  computed(() => props.project.status === 'completed' || props.project.progress >= 100),
)

const DISMISS_KEY = computed(() => `acadflow.fs.${props.project.id}.${new Date().toDateString()}`)
const dismissed = ref(false)
function readDismissed() { try { dismissed.value = !!localStorage.getItem(DISMISS_KEY.value) } catch { dismissed.value = false } }
function dismiss() {
  dismissed.value = true
  try { localStorage.setItem(DISMISS_KEY.value, '1') } catch { /* só nesta visita */ }
}

const active = computed(() => phase.value === 'final' || phase.value === 'today' || phase.value === 'late')
const visible = computed(() => active.value && !dismissed.value)
const onKanban = computed(() => route.path.endsWith('/kanban'))

// No Kanban as tarefas já estão carregadas (e ao vivo): reaproveita em vez de pedir de novo.
const taskStore = useTasksStore()
const source = computed(() => (onKanban.value && taskStore.tasks.length ? taskStore.tasks : tasks.value))
const open = computed(() => source.value.filter(t => t.status !== 'done'))
const late = computed(() => open.value.filter(t => t.is_overdue))
const progress = computed(() => Math.round(props.project.progress ?? 0))

const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
const people = computed(() => {
  const map = new Map<number, { id: number; name: string; first: string; open: number; late: number }>()
  for (const t of open.value) {
    const who = [...(t.assignees ?? []), ...(t.assignee ? [t.assignee] : [])].filter((u, i, a) => a.findIndex(x => x.id === u.id) === i)
    for (const u of who) {
      const p = map.get(u.id) ?? { id: u.id, name: u.name, first: u.name.split(' ')[0], open: 0, late: 0 }
      p.open++
      if (t.is_overdue) p.late++
      map.set(u.id, p)
    }
  }
  return [...map.values()].sort((a, b) => b.late - a.late || b.open - a.open)
})
const unassigned = computed(() => open.value.filter(t => !t.assignee && !(t.assignees ?? []).length).length)

const units = computed(() => {
  const { d, h, m, s } = parts.value
  return d > 0
    ? [{ k: 'd', v: d, cap: d === 1 ? 'dia' : 'dias' }, { k: 'h', v: h, cap: 'horas' }, { k: 'm', v: m, cap: 'min' }]
    : [{ k: 'h', v: h, cap: 'horas' }, { k: 'm', v: m, cap: 'min' }, { k: 's', v: s, cap: 'seg' }]
})

async function load() {
  if (!active.value || onKanban.value) return
  try { tasks.value = (await tasksApi.list(props.project.id)).data } catch { /* o painel fica só com o relógio */ }
}

// Mudou alguma tarefa (aqui ou de um colega): atualiza o que falta. Só tira o
// próprio ouvinte ao sair: o canal do projeto continua do Kanban e das outras telas.
let listening: number | null = null
function listen(id: number) {
  if (!echo) return
  if (listening !== null) echo.private(`project.${listening}`).stopListening('.task.changed', onChange)
  echo.private(`project.${id}`).listen('.task.changed', onChange)
  listening = id
}
let refreshTimer = 0
function onChange() { clearTimeout(refreshTimer); refreshTimer = window.setTimeout(load, 600) }

watch(() => props.project.id, id => { readDismissed(); tasks.value = []; load(); listen(id) })
watch([active, onKanban], ([a]) => { if (a) load() })
onMounted(() => {
  readDismissed()
  load()
  listen(props.project.id)
})
onUnmounted(() => {
  clearTimeout(refreshTimer)
  if (echo && listening !== null) echo.private(`project.${listening}`).stopListening('.task.changed', onChange)
})
</script>

<style scoped>
.fs {
  --tone: 245 158 11;
  position: relative; overflow: hidden; margin-bottom: 1.25rem; padding: 1rem 1.1rem 1.1rem; border-radius: 1.4rem;
  background: linear-gradient(135deg, rgb(var(--tone) / 0.16), rgb(255 95 162 / 0.1) 60%, rgb(var(--d-900) / 0.6));
  border: 1px solid rgb(var(--tone) / 0.4); box-shadow: 0 24px 50px -30px rgb(var(--tone) / 0.7);
}
.fs-today, .fs-late { --tone: 239 68 68; }
.fs-glow { position: absolute; right: -60px; top: -80px; width: 240px; height: 240px; border-radius: 50%; background: radial-gradient(circle, rgb(var(--tone) / 0.35), transparent 70%); animation: fs-breathe 3.2s ease-in-out infinite; pointer-events: none; }
.fs-top { position: relative; display: flex; align-items: center; justify-content: space-between; }
.fs-badge { display: inline-flex; align-items: center; gap: 7px; padding: 4px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #fff; background: rgb(var(--tone)); box-shadow: 0 6px 18px -8px rgb(var(--tone)); }
.fs-dot { width: 7px; height: 7px; border-radius: 99px; background: #fff; animation: fs-blink 1.2s steps(2) infinite; }
.fs-close { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; color: rgb(var(--d-400)); transition: background-color 0.2s, color 0.2s; }
.fs-close:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-800) / 0.7); }
.fs-close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }

.fs-main { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 0.9rem 1.5rem; margin-top: 0.8rem; }
.fs-clock { display: flex; gap: 8px; }
.fs-unit { display: grid; justify-items: center; gap: 3px; }
.fs-num {
  display: grid; place-items: center; min-width: 58px; height: 58px; padding: 0 8px; border-radius: 16px;
  font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 30px; font-weight: 800; font-variant-numeric: tabular-nums; color: rgb(var(--ink-strong));
  background: rgb(var(--d-900) / 0.75); border: 1px solid rgb(var(--tone) / 0.35); box-shadow: inset 0 -10px 20px -14px rgb(var(--tone) / 0.6);
}
.fs-cap { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: rgb(var(--d-400)); }
.fs-late { font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 22px; font-weight: 800; color: #f87171; }
.fs-summary { flex: 1 1 220px; min-width: 0; }
.fs-headline { margin: 0 0 8px; font-size: 15px; color: rgb(var(--d-200)); }
.fs-headline strong { color: rgb(var(--ink-strong)); }
.fs-red { font-weight: 800; color: #f87171; }
.fs-progress { position: relative; height: 22px; border-radius: 999px; overflow: hidden; background: rgb(var(--d-800) / 0.8); }
.fs-progress i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, rgb(var(--accent-500)), #ff5fa2); transition: width 0.8s cubic-bezier(0.22, 1, 0.36, 1); }
.fs-progress span { position: absolute; inset: 0; display: grid; place-items: center; font-size: 11.5px; font-weight: 800; color: #fff; text-shadow: 0 1px 4px rgb(0 0 0 / 0.5); }

.fs-people { position: relative; display: flex; flex-wrap: wrap; gap: 6px; margin: 0.9rem 0 0; padding: 0; list-style: none; }
.fs-people li {
  display: inline-flex; align-items: center; gap: 7px; padding: 4px 10px 4px 4px; border-radius: 999px;
  background: rgb(var(--d-900) / 0.7); border: 1px solid rgb(var(--d-700)); animation: fs-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: calc(var(--i, 0) * 50ms);
}
.fs-av { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 99px; font-size: 11px; font-weight: 800; color: #fff; }
.fs-name { font-size: 13px; font-weight: 700; color: rgb(var(--ink-strong)); }
.fs-count { min-width: 20px; padding: 1px 6px; border-radius: 99px; font-size: 11.5px; font-weight: 800; text-align: center; color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.fs-late-tag { font-size: 11px; font-weight: 800; color: #f87171; }
.fs-nobody { padding-left: 10px !important; border-style: dashed !important; }
.fs-cta { position: relative; display: inline-flex; margin-top: 0.9rem; padding: 9px 14px; border-radius: 12px; font-size: 13.5px; font-weight: 800; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); }

.fs-flip-enter-active, .fs-flip-leave-active { transition: transform 0.25s, opacity 0.25s; }
.fs-flip-enter-from { transform: translateY(-40%); opacity: 0; }
.fs-flip-leave-to { transform: translateY(40%); opacity: 0; }
.fs-enter-active { transition: opacity 0.4s, transform 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
.fs-leave-active { transition: opacity 0.25s, transform 0.25s; }
.fs-enter-from, .fs-leave-to { opacity: 0; transform: translateY(-10px) scale(0.98); }
@keyframes fs-breathe { 50% { transform: scale(1.15); opacity: 0.7; } }
@keyframes fs-blink { 50% { opacity: 0.2; } }
@keyframes fs-in { from { opacity: 0; transform: translateY(6px); } }
@media (max-width: 480px) {
  .fs-num { min-width: 50px; height: 50px; font-size: 25px; border-radius: 14px; }
}
@media (prefers-reduced-motion: reduce) { .fs-glow, .fs-dot, .fs-people li { animation: none; } }
</style>
