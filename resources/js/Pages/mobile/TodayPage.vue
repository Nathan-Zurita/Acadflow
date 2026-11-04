<template>
  <div class="td">
    <!-- Topo: data, título grande e você -->
    <header class="td-top">
      <div>
        <p class="td-date">{{ dateLabel }}</p>
        <h1 class="td-title font-display">Hoje</h1>
      </div>
      <RouterLink to="/voce" class="td-me" aria-label="Você">
        <UserAvatar v-if="auth.user" :user="auth.user" class="h-10 w-10 rounded-full text-base" />
      </RouterLink>
    </header>

    <!-- Entregas chegando: o mais importante do dia vem primeiro -->
    <RouterLink
      v-for="d in today?.deliveries ?? []" :key="`d${d.id}`" :to="`/projects/${d.id}/lista`"
      class="td-deliv" :class="deliveryTone(d.deadline)"
    >
      <span class="td-deliv-tag"><i />{{ deliveryLabel(d.deadline) }}</span>
      <b class="font-display">{{ d.name }}</b>
      <span class="td-deliv-bar"><i :style="{ width: `${d.progress}%` }" /></span>
      <span class="td-deliv-info">
        {{ d.progress }}% pronto · {{ d.open_tasks }} {{ d.open_tasks === 1 ? 'tarefa aberta' : 'tarefas abertas' }}
        <template v-if="d.late_tasks"> · <em>{{ d.late_tasks }} atrasada{{ d.late_tasks > 1 ? 's' : '' }}</em></template>
      </span>
      <span class="td-deliv-go">Ver o que falta</span>
    </RouterLink>

    <!-- Resumo do dia -->
    <section v-if="totalToday > 0 || !today?.deliveries.length" class="td-day">
      <!-- Verde quando não sobra nada para hoje -->
      <div class="td-ring" :class="{ clear: !loading && (!totalToday || doneToday >= totalToday) }" :style="{ '--p': ringPct }">
        <b v-if="totalToday">{{ doneToday }}/{{ totalToday }}</b>
        <svg v-else-if="!loading" class="td-ok" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
      </div>
      <p>
        <strong>{{ headline }}</strong>
        {{ subline }}
      </p>
    </section>

    <div v-if="loading" class="td-skel">
      <span v-for="i in 4" :key="i" />
    </div>

    <template v-else>
      <!-- Esperando a sua aprovação (líder) -->
      <section v-if="today?.approvals.length">
        <h2 class="td-h">Esperando você aprovar<span>{{ today.approvals.length }}</span></h2>
        <div class="td-list">
          <RouterLink
            v-for="a in today.approvals.slice(0, 5)" :key="`a${a.id}`" class="td-row"
            :to="{ path: `/projects/${a.project.id}/kanban`, query: { tarefa: String(a.id) } }"
          >
            <span class="td-row-ic amber"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" /></svg></span>
            <span class="td-row-text"><b>{{ a.title }}</b><small>{{ a.who ? `${a.who} · ` : '' }}{{ a.project.name }}</small></span>
            <span class="td-row-go">Revisar</span>
          </RouterLink>
        </div>
      </section>

      <section v-for="g in groups" :key="g.key">
        <h2 class="td-h">{{ g.label }}<span>{{ g.items.length }}</span></h2>
        <TransitionGroup name="td-list" tag="div" class="td-list">
          <SwipeRow v-for="t in g.items.slice(0, 6)" :key="t.id" @right="complete(t)" @left="remove(t)">
            <MobileTaskItem
              :title="t.title" :sub="t.project.name" :due-date="t.due_date" :overdue="t.is_overdue"
              :done="t.status === 'done'" :waiting="t.approval_status === 'pending' || (t.status === 'review' && !t.approval_status)"
              @open="open(t)" @complete="complete(t)"
            />
          </SwipeRow>
        </TransitionGroup>
        <RouterLink v-if="g.items.length > 6" to="/my-tasks" class="td-more">Ver as {{ g.items.length }}</RouterLink>
      </section>

      <p v-if="!groups.length" class="td-none">
        Nenhuma tarefa no seu nome. Quando alguém te colocar numa, ela aparece aqui; ou toque no <b>+</b> para criar.
      </p>

      <!-- Próximas reuniões -->
      <section v-if="today?.meetings.length">
        <h2 class="td-h">Próximas reuniões<span>{{ today.meetings.length }}</span></h2>
        <div class="td-list">
          <component
            :is="isLink(m.location) ? 'a' : 'RouterLink'" v-for="m in today.meetings" :key="`m${m.id}`" class="td-row"
            v-bind="isLink(m.location) ? { href: m.location, target: '_blank', rel: 'noopener' } : { to: `/projects/${m.project.id}/meetings` }"
          >
            <span class="td-when"><b>{{ meetingDay(m.scheduled_at) }}</b><small>{{ meetingTime(m.scheduled_at) }}</small></span>
            <span class="td-row-text"><b>{{ m.title }}</b><small>{{ m.project.name }}{{ m.location && !isLink(m.location) ? ` · ${m.location}` : '' }}</small></span>
            <span v-if="isLink(m.location)" class="td-row-go">Entrar</span>
          </component>
        </div>
      </section>

      <!-- Projetos em cartões -->
      <section v-if="projects.projects.length">
        <h2 class="td-h">Seus projetos<RouterLink to="/projects">Ver todos</RouterLink></h2>
        <div class="td-projects">
          <RouterLink
            v-for="p in sortedProjects" :key="p.id" :to="`/projects/${p.id}/lista`" class="td-pc"
            :class="{ hot: phaseOf(p) === 'hot', late: phaseOf(p) === 'late' }"
          >
            <span class="td-mark" :style="{ background: COLORS[p.id % COLORS.length] }">{{ p.name.charAt(0).toUpperCase() }}</span>
            <b>{{ p.name }}</b>
            <span class="td-prog"><i :style="{ width: `${p.progress}%` }" /></span>
            <small>{{ deadlineLabel(p) }}</small>
          </RouterLink>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { dashboardApi } from '@/api/projects'
import { todayApi, type TodayData } from '@/api/today'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { completeWithUndo, deleteWithUndo } from '@/composables/useMobileTaskActions'
import SwipeRow from '@/components/mobile/SwipeRow.vue'
import MobileTaskItem from '@/components/mobile/MobileTaskItem.vue'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import type { Project } from '@/types'

/**
 * "Hoje" (celular): abre direto no seu dia. Atrasadas, o que vence hoje e o
 * resto da semana; arrastar para a direita conclui, para a esquerda apaga.
 */
interface MyTask {
  id: number; title: string; status: string; due_date: string | null; is_overdue: boolean
  approval_status: string | null; project: { id: number; name: string }
}

const auth = useAuthStore()
const projects = useProjectsStore()
const router = useRouter()
const tasks = ref<MyTask[]>([])
const loading = ref(true)

const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const todayStr = ymd(new Date())
const weekEnd = ymd(new Date(Date.now() + 7 * 86_400_000))
const dateLabel = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())

// Concluídas hoje ficam na tela (riscadas) até sair dela, para o anel fazer sentido.
const completedNow = ref(new Set<number>())
const open_ = computed(() => tasks.value.filter(t => t.status !== 'done' || completedNow.value.has(t.id)))
const overdue = computed(() => open_.value.filter(t => t.is_overdue && t.status !== 'done'))
const dueToday = computed(() => open_.value.filter(t => t.due_date?.slice(0, 10) === todayStr && (!t.is_overdue || t.status === 'done')))
const thisWeek = computed(() => open_.value.filter(t => {
  const d = t.due_date?.slice(0, 10)
  return d && d > todayStr && d <= weekEnd && t.status !== 'done'
}))
const later = computed(() => open_.value.filter(t => {
  const d = t.due_date?.slice(0, 10)
  return t.status !== 'done' && !t.is_overdue && (!d || d > weekEnd)
}))
const groups = computed(() => [
  { key: 'late', label: 'Atrasadas', items: overdue.value },
  { key: 'today', label: 'Para hoje', items: dueToday.value },
  { key: 'week', label: 'Esta semana', items: thisWeek.value },
  { key: 'later', label: 'Mais pra frente', items: later.value },
].filter(g => g.items.length))

const totalToday = computed(() => dueToday.value.length + overdue.value.length)
const doneToday = computed(() => dueToday.value.filter(t => t.status === 'done').length)
const ringPct = computed(() => (loading.value ? 0 : totalToday.value ? Math.round((doneToday.value / totalToday.value) * 100) : 100))
const pending = computed(() => totalToday.value - doneToday.value)
const headline = computed(() => {
  if (loading.value) return 'Carregando seu dia…'
  if (!totalToday.value) return thisWeek.value.length || later.value.length ? 'Hoje está livre' : 'Tudo em dia'
  if (!pending.value) return 'Dia fechado!'
  return `Falta${pending.value > 1 ? 'm' : ''} ${pending.value} tarefa${pending.value > 1 ? 's' : ''} hoje`
})
const subline = computed(() => {
  if (loading.value) return ''
  if (overdue.value.length) return `${overdue.value.length > 1 ? `${overdue.value.length} estão atrasadas` : 'Uma está atrasada'}. Bora colocar em dia?`
  if (!totalToday.value && thisWeek.value.length) return `${thisWeek.value.length} para os próximos dias.`
  if (!totalToday.value && later.value.length) return 'Nada vence esta semana. Dá para adiantar.'
  if (!pending.value && totalToday.value) return 'Mandou bem. O resto da semana te espera.'
  return totalToday.value ? 'Arraste para a direita para concluir.' : 'Nenhuma entrega sua chegando.'
})

function setStatus(t: MyTask, status: string) {
  const i = tasks.value.findIndex(x => x.id === t.id)
  if (i >= 0) tasks.value[i] = { ...tasks.value[i], status }
  if (status === 'done') completedNow.value.add(t.id)
  else completedNow.value.delete(t.id)
  completedNow.value = new Set(completedNow.value)
}
function complete(t: MyTask) {
  completeWithUndo({ projectId: t.project.id, task: t, apply: s => setStatus(t, s) })
}
function remove(t: MyTask) {
  let before = tasks.value
  deleteWithUndo({
    projectId: t.project.id, task: t,
    remove: () => { before = tasks.value; tasks.value = tasks.value.filter(x => x.id !== t.id) },
    restore: () => { tasks.value = before.some(x => x.id === t.id) ? before : [...tasks.value, t] },
  })
}
function open(t: MyTask) { router.push({ path: `/projects/${t.project.id}/kanban`, query: { tarefa: String(t.id) } }) }

// Projetos: reta final primeiro, depois pelo prazo
const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
function daysLeft(p: Project) {
  return p.deadline ? daysTo(p.deadline) : null
}
function phaseOf(p: Project) {
  const d = daysLeft(p)
  if (d === null || p.progress >= 100) return 'calm'
  return d < 0 ? 'late' : d <= 3 ? 'hot' : 'calm'
}
function deadlineLabel(p: Project) {
  const d = daysLeft(p)
  if (p.progress >= 100) return 'Concluído'
  if (d === null) return `${p.progress}% pronto`
  if (d < 0) return `Atrasado há ${-d} dia${d < -1 ? 's' : ''}`
  if (d === 0) return 'Entrega hoje'
  return d <= 3 ? `Reta final · ${d} dia${d > 1 ? 's' : ''}` : `Entrega em ${d} dias`
}
const sortedProjects = computed(() => [...projects.projects].sort((a, b) => (daysLeft(a) ?? 999) - (daysLeft(b) ?? 999)))

// ── Entregas, aprovações e reuniões (rota /api/today) ──
const today = ref<TodayData | null>(null)
// Dias de calendário até a entrega (hoje = 0, amanhã = 1, ontem = -1)
function daysTo(deadline: string) {
  return Math.round((new Date(`${deadline.slice(0, 10)}T12:00:00`).getTime() - new Date(`${ymd(new Date())}T12:00:00`).getTime()) / 86_400_000)
}
function deliveryLabel(deadline: string) {
  const d = daysTo(deadline)
  if (d < 0) return `Atrasado há ${-d} dia${d < -1 ? 's' : ''}`
  if (d === 0) return 'Entrega hoje'
  if (d === 1) return 'Entrega amanhã'
  return `Entrega em ${d} dias`
}
const deliveryTone = (deadline: string) => (daysTo(deadline) <= 0 ? 'urgent' : daysTo(deadline) <= 3 ? 'hot' : '')
const isLink = (s: string | null) => !!s && /^https?:\/\//i.test(s)
function meetingDay(iso: string) {
  const d = new Date(iso)
  const t = ymd(new Date())
  const k = ymd(d)
  if (k === t) return 'Hoje'
  if (k === ymd(new Date(Date.now() + 86_400_000))) return 'Amanhã'
  return d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
}
const meetingTime = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

onMounted(async () => {
  projects.fetchProjects().catch(() => {})
  todayApi.get().then(r => { today.value = r.data }).catch(() => {})
  try { tasks.value = (await dashboardApi.myTasks()).data as MyTask[] } catch { /* estado vazio */ } finally { loading.value = false }
})
</script>

<style scoped>
.td { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.td-top { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 10px; }
.td-date { font-size: 13px; color: rgb(var(--d-400)); }
.td-title { font-size: 34px; font-weight: 800; line-height: 1.05; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.td-me { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 999px; box-shadow: 0 0 0 2px rgb(var(--accent-500) / 0.5); }

.td-day {
  display: flex; align-items: center; gap: 16px; padding: 16px; border-radius: 22px;
  background: linear-gradient(135deg, rgb(var(--accent-500) / 0.28), rgb(255 95 162 / 0.12)); border: 1px solid rgb(var(--accent-500) / 0.3);
}
.td-ring { --p: 0; position: relative; flex: none; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; background: conic-gradient(#ff5fa2 calc(var(--p) * 1%), rgb(255 255 255 / 0.12) 0); transition: --p 0.6s; }
.td-ring::before { content: ''; position: absolute; inset: 7px; border-radius: 50%; background: rgb(var(--d-900)); }
.td-ring.clear { background: conic-gradient(#22c55e calc(var(--p) * 1%), rgb(255 255 255 / 0.12) 0); box-shadow: 0 0 24px -6px rgb(34 197 94 / 0.55); }
.td-ring.clear .td-ok { stroke: #22c55e; }
.td-ok { position: relative; width: 28px; height: 28px; fill: none; stroke: #ff5fa2; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.td-ring b { position: relative; font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 19px; font-weight: 800; color: rgb(var(--ink-strong)); }
.td-day p { font-size: 13.5px; line-height: 1.4; color: rgb(var(--d-300)); }
.td-day strong { display: block; font-size: 16px; color: rgb(var(--ink-strong)); }

.td-h { display: flex; align-items: center; justify-content: space-between; margin: 18px 4px 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-500)); }
.td-h span { padding: 1px 8px; border-radius: 999px; font-size: 11px; letter-spacing: 0; background: rgb(var(--d-800)); color: rgb(var(--d-300)); }
.td-h a { font-size: 12.5px; letter-spacing: 0; text-transform: none; color: rgb(var(--accent-400)); }
.td-list { display: grid; gap: 7px; }
.td-more { display: block; margin-top: 8px; text-align: center; font-size: 13px; font-weight: 700; color: rgb(var(--accent-400)); }
.td-list-enter-active, .td-list-leave-active { transition: opacity 0.25s, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.td-list-enter-from, .td-list-leave-to { opacity: 0; transform: translateY(-6px); }

.td-skel { display: grid; gap: 8px; margin-top: 18px; }
.td-skel span { height: 58px; border-radius: 16px; background: rgb(var(--d-800)); animation: td-pulse 1.4s ease-in-out infinite; }
@keyframes td-pulse { 50% { opacity: 0.5; } }


.td-projects { display: flex; gap: 10px; margin: 0 -1rem; padding: 0 1rem 4px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.td-projects::-webkit-scrollbar { display: none; }
.td-pc {
  flex: none; width: 160px; padding: 13px; border-radius: 20px; scroll-snap-align: start;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: transform 0.15s;
}
.td-pc:active { transform: scale(0.97); }
.td-pc.hot { border-color: rgb(245 158 11 / 0.55); background: linear-gradient(160deg, rgb(245 158 11 / 0.16), rgb(var(--d-900))); }
.td-pc.late { border-color: rgb(239 68 68 / 0.5); background: linear-gradient(160deg, rgb(239 68 68 / 0.14), rgb(var(--d-900))); }
.td-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 11px; font-weight: 800; color: #fff; }
.td-pc b { display: -webkit-box; height: 36px; margin: 9px 0 9px; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 13.5px; line-height: 1.3; color: rgb(var(--ink-strong)); }
.td-prog { display: block; height: 5px; border-radius: 9px; background: rgb(var(--d-700)); overflow: hidden; }
.td-prog i { display: block; height: 100%; border-radius: 9px; background: linear-gradient(90deg, rgb(var(--accent-500)), #ff5fa2); }
.td-pc small { display: block; margin-top: 7px; font-size: 11.5px; font-weight: 600; color: rgb(var(--d-400)); }
.td-pc.hot small { color: #f59e0b; }
.td-pc.late small { color: #ef4444; }
/* Entrega chegando */
.td-deliv {
  --tone: 123 77 255;
  position: relative; display: grid; gap: 7px; margin-bottom: 10px; padding: 16px; border-radius: 22px; overflow: hidden;
  background: linear-gradient(135deg, rgb(var(--tone) / 0.22), rgb(var(--d-900)) 70%); border: 1px solid rgb(var(--tone) / 0.45);
  box-shadow: 0 18px 40px -26px rgb(var(--tone) / 0.9); -webkit-tap-highlight-color: transparent; transition: transform 0.15s;
}
.td-deliv:active { transform: scale(0.985); }
.td-deliv.hot { --tone: 245 158 11; }
.td-deliv.urgent { --tone: 239 68 68; }
.td-deliv-tag { display: inline-flex; align-items: center; gap: 7px; justify-self: start; padding: 4px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #fff; background: rgb(var(--tone)); }
.td-deliv-tag i { width: 7px; height: 7px; border-radius: 99px; background: #fff; animation: td-blink 1.2s steps(2) infinite; }
.td-deliv b { font-size: 21px; font-weight: 800; line-height: 1.2; color: rgb(var(--ink-strong)); }
.td-deliv-bar { height: 7px; border-radius: 99px; overflow: hidden; background: rgb(var(--d-700) / 0.8); }
.td-deliv-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, rgb(var(--accent-500)), #ff5fa2); }
.td-deliv-info { font-size: 13px; color: rgb(var(--d-300)); }
.td-deliv-info em { font-style: normal; font-weight: 800; color: #ef4444; }
.td-deliv-go { justify-self: start; margin-top: 2px; font-size: 13px; font-weight: 800; color: rgb(var(--ink-strong)); }
.td-deliv-go::after { content: ' ›'; }
@keyframes td-blink { 50% { opacity: 0.25; } }

/* Linhas de aprovação e reunião */
.td-row { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 10px 12px; border-radius: 16px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700) / 0.9); -webkit-tap-highlight-color: transparent; }
.td-row:active { background: rgb(var(--d-800)); }
.td-row-ic { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 12px; }
.td-row-ic.amber { color: #f59e0b; background: rgb(245 158 11 / 0.15); }
.td-row-ic svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.td-row-text { flex: 1; min-width: 0; display: grid; }
.td-row-text b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; color: rgb(var(--ink-strong)); }
.td-row-text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: rgb(var(--d-400)); }
.td-row-go { flex: none; padding: 6px 12px; border-radius: 11px; font-size: 12.5px; font-weight: 800; color: #fff; background: rgb(var(--accent-500)); }
.td-when { flex: none; display: grid; justify-items: center; width: 52px; padding: 6px 0; border-radius: 12px; background: rgb(14 165 233 / 0.14); }
.td-when b { font-size: 12px; font-weight: 800; text-transform: capitalize; color: #0ea5e9; }
.td-when small { font-size: 13px; font-weight: 800; color: rgb(var(--ink-strong)); }
.td-none { margin: 14px 4px 0; padding: 14px; border-radius: 16px; font-size: 13.5px; line-height: 1.5; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.6); border: 1px dashed rgb(var(--d-700)); }
.td-none b { color: rgb(var(--ink-strong)); }
</style>
