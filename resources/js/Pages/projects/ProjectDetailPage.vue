<template>
  <div class="space-y-6 stagger-in" v-if="dashboard">
    <!-- Hero: o projeto como esfera viva (organizada pelo progresso) -->
    <section class="proj-hero relative overflow-hidden rounded-3xl border border-dark-700/70 bg-dark-900/60 backdrop-blur-xl">
      <span class="hero-blob hero-blob-1" aria-hidden="true" />
      <div class="relative grid items-center lg:grid-cols-[1fr_1.05fr]">
        <div class="relative z-10 p-6 sm:p-8">
          <div class="flex flex-wrap items-center gap-2">
            <RiskBadge :level="dashboard.risk_level" />
            <span v-if="dashboard.project.deadline" class="text-xs text-dark-400">Entrega em {{ formatDeadline(dashboard.project.deadline) }}</span>
          </div>
          <h1 class="mt-3 font-display text-3xl font-extrabold leading-[1.05] tracking-tight text-strong sm:text-4xl">{{ dashboard.project.name }}</h1>
          <p v-if="dashboard.project.description" class="mt-2 max-w-lg text-sm leading-relaxed text-dark-400 line-clamp-3">{{ dashboard.project.description }}</p>
          <!-- Contagem regressiva da entrega -->
          <DeadlineCountdown class="mt-4" :phase="dlPhase" :label="dlLabel" :parts="dlParts" />
          <div class="mt-5 flex items-end gap-3">
            <span class="font-display text-5xl font-extrabold tabular-nums tracking-tight text-strong">{{ dashboard.project.progress }}%</span>
            <span class="pb-2 text-sm leading-tight text-dark-400">do projeto<br>concluído</span>
          </div>
          <!-- Formas: a esfera vira a visão escolhida e o botão leva até ela -->
          <div class="mt-5 inline-flex flex-wrap gap-1 rounded-2xl border border-dark-700 bg-dark-900/60 p-1">
            <button
              v-for="s in SHAPES" :key="s.key" type="button"
              class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors"
              :class="shape === s.key ? 'bg-dark-100 text-dark-950' : 'text-dark-400 hover:text-strong'"
              :aria-pressed="shape === s.key" @click="shape = s.key"
            >
              <span class="h-4 w-4" v-html="s.icon" />{{ s.label }}
            </button>
          </div>
          <p class="mt-2 text-sm text-dark-400">
            {{ currentShape.cap }}
            <RouterLink v-if="currentShape.to" :to="currentShape.to" class="font-semibold text-accent-400 hover:text-accent-300">{{ currentShape.cta }} →</RouterLink>
          </p>
        </div>
        <LivingOrbView
          class="h-[300px] sm:h-[360px]" :fraction="projectFraction" :shape="shape" :chips="projectChips" :count="2800"
          :urgency="urgency" :late="dlPhase === 'late'" :countdown="orbCountdown"
        />
      </div>
    </section>

    <!-- Quick nav + Editar -->
    <div class="flex gap-1 flex-wrap">
      <RouterLink :to="`/projects/${projectId}/kanban`" class="btn-secondary text-xs">
        Kanban
      </RouterLink>
      <RouterLink :to="`/projects/${projectId}/members`" class="btn-secondary text-xs">
        Membros
      </RouterLink>
      <RouterLink :to="`/projects/${projectId}/files`" class="btn-secondary text-xs">
        Arquivos
      </RouterLink>
      <button @click="showEdit = true" class="btn-warning text-xs">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
        Editar
      </button>
    </div>

    <!-- Stats -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard label="Total de Tarefas" :value="dashboard.tasks_total" icon="task" color="blue" />
      <StatCard label="Concluídas" :value="dashboard.tasks_done" icon="check" color="green"
        :sub="`${Math.round(dashboard.tasks_done / Math.max(dashboard.tasks_total, 1) * 100)}%`" />
      <StatCard label="Atrasadas" :value="dashboard.tasks_overdue" icon="warning" color="red" />
      <div class="card">
        <p class="text-xs text-dark-400 mb-1">Progresso</p>
        <p class="text-2xl font-bold text-strong">{{ dashboard.project.progress }}%</p>
        <div class="h-1.5 bg-dark-700 rounded-full overflow-hidden mt-2">
          <div class="h-full bg-accent-500 rounded-full transition-all duration-700"
            :style="{ width: dashboard.project.progress + '%' }" />
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Tasks by status donut -->
      <div class="card">
        <h3 class="text-sm font-semibold text-strong mb-4">Tarefas por Status</h3>
        <RevealChart v-if="dashboard.tasks_total > 0" type="donut" :height="220" :options="donutOptions" :series="donutSeries" />
        <div v-else class="flex flex-col items-center justify-center gap-2 text-dark-500" style="height: 220px">
          <svg class="w-9 h-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
          <p class="text-sm">Nenhuma tarefa</p>
        </div>
      </div>

      <!-- Weekly burndown -->
      <div class="card">
        <h3 class="text-sm font-semibold text-strong mb-4">Conclusões da Semana</h3>
        <RevealChart v-if="hasWeeklyCompletions" type="bar" :height="220" :options="barOptions" :series="barSeries" />
        <div v-else class="flex flex-col items-center justify-center gap-2 text-dark-500" style="height: 220px">
          <svg class="w-9 h-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          <p class="text-sm">Ainda não possui conclusões</p>
        </div>
      </div>
    </div>

    <!-- Árvore 3D: cada tarefa é uma folha, flor, broto ou folha seca -->
    <ProjectTreeCard :project-id="projectId" :progress="dashboard.project.progress" :risk="dashboard.risk_level" />

    <!-- Timeline -->
    <div class="card">
      <h3 class="text-sm font-semibold text-strong mb-4">Timeline do Projeto</h3>
      <div class="space-y-3">
        <TimelineItem
          v-for="item in timelineItems" :key="item.label"
          :label="item.label"
          :progress="item.progress"
          :count="item.count"
          :total="item.total"
        />
      </div>
    </div>

    <!-- Members + Activity -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div class="card">
        <h3 class="text-sm font-semibold text-strong mb-4">Membros do Projeto</h3>
        <div class="space-y-3">
          <MemberRow v-for="s in dashboard.member_stats" :key="s.user.id" :stat="s"
            :is-leader="dashboard.project.owner?.id === s.user.id" />
        </div>
      </div>

      <div class="card">
        <h3 class="text-sm font-semibold text-strong mb-4">Atividade Recente</h3>
        <div class="space-y-3">
          <div v-for="log in dashboard.recent_activity" :key="log.id" class="flex items-start gap-2.5">
            <UserAvatar :user="log.user" class="w-6 h-6 rounded-full bg-dark-700 text-xs font-semibold text-dark-300 flex-shrink-0 mt-0.5" />
            <div>
              <p class="text-xs text-dark-300">
                <span class="font-medium text-dark-100">{{ log.user?.name }}</span>
                {{ actionLabel(log.action) }}
                <span v-if="log.data?.title" class="text-dark-400"> "{{ log.data.title }}"</span>
              </p>
              <p class="text-xs text-dark-600 mt-0.5">{{ timeAgo(log.created_at) }}</p>
            </div>
          </div>
          <p v-if="!dashboard.recent_activity.length" class="text-xs text-dark-500 text-center py-4">Sem atividade</p>
        </div>
      </div>
    </div>

    <ProjectModal v-if="showEdit" :project="dashboard.project" @close="showEdit = false" @updated="refresh" />
  </div>

  <div v-else-if="loading" class="space-y-6">
    <Skeleton w="16rem" h="2rem" />
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Skeleton v-for="i in 4" :key="i" h="6rem" rounded="rounded-xl" />
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Skeleton h="16rem" rounded="rounded-xl" />
      <Skeleton h="16rem" rounded="rounded-xl" />
    </div>
  </div>

  <div v-else class="flex flex-col items-center justify-center py-24 text-center">
    <div class="w-14 h-14 rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
      <svg class="w-7 h-7 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      </svg>
    </div>
    <p class="text-strong font-medium mb-1">Não foi possível carregar o projeto</p>
    <p class="text-dark-500 text-sm mb-6">Verifique se o servidor está rodando e tente novamente.</p>
    <button @click="refresh" class="btn-primary">Tentar novamente</button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import StatCard from '@/components/ui/StatCard.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import RiskBadge from '@/components/ui/RiskBadge.vue'
import MemberRow from '@/components/ui/MemberRow.vue'
import TimelineItem from '@/components/ui/TimelineItem.vue'
import ProjectModal from '@/components/ui/ProjectModal.vue'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import { useTimeAgo } from '@/composables/useTimeAgo'
import { useTheme } from '@/composables/useTheme'
import LivingOrbView, { type OrbChip } from '@/components/orb/LivingOrbView.vue'
import { ORB_ICONS } from '@/components/orb/orbIcons'
import type { OrbShape } from '@/components/orb/livingOrb'
import RevealChart from '@/components/charts/RevealChart.vue'
import DeadlineCountdown from '@/components/orb/DeadlineCountdown.vue'
import ProjectTreeCard from '@/components/orb/ProjectTreeCard.vue'
import { useDeadline } from '@/composables/useDeadline'
import { useDeadlineMood } from '@/composables/useDeadlineMood'

// Gráficos acompanham o tema (claro/noturno)
const { isDark } = useTheme()

const route = useRoute()
const router = useRouter()
const store = useProjectsStore()
const authStore = useAuthStore()
const projectId = Number(route.params.id)
const loading = ref(true)
const showEdit = ref(false)

function chartAccent(): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim()
  return raw ? `rgb(${raw.split(/\s+/).join(',')})` : '#6366f1'
}

const dashboard = computed(() => store.currentDashboard)

// Contagem regressiva da entrega: agita a esfera, mostra o relógio e esquenta o fundo
const { phase: dlPhase, urgency, fractionLeft, parts: dlParts, label: dlLabel } = useDeadline(
  computed(() => dashboard.value?.project.deadline),
  computed(() => dashboard.value?.project.created_at),
  computed(() => (dashboard.value?.project.progress ?? 0) >= 100),
)
const orbCountdown = computed(() => (dlPhase.value === 'none' || dlPhase.value === 'done' ? null : fractionLeft.value))
useDeadlineMood(projectId, computed(() => dashboard.value?.project.name), dlPhase, urgency)

/* ── Hero: esfera do projeto ─────────────────────────────────── */
const shape = ref<OrbShape>('sphere')
const SHAPES = computed(() => [
  { key: 'sphere' as OrbShape, icon: ORB_ICONS.globe, label: 'Plano', cap: 'Cada ponto é uma tarefa; o que está concluído já está no lugar.' },
  { key: 'kanban' as OrbShape, icon: ORB_ICONS.kanban, label: 'Kanban', cap: 'As colunas do quadro do grupo.', cta: 'Abrir o Kanban', to: `/projects/${projectId}/kanban` },
  { key: 'calendar' as OrbShape, icon: ORB_ICONS.calendar, label: 'Calendário', cap: 'Prazos e reuniões do mês.', cta: 'Abrir o calendário', to: '/calendar' },
  { key: 'team' as OrbShape, icon: ORB_ICONS.users, label: 'Equipe', cap: 'O projeto no centro e o grupo em órbita.', cta: 'Ver os membros', to: `/projects/${projectId}/members` },
])
const currentShape = computed(() => SHAPES.value.find(s => s.key === shape.value)!)
const projectFraction = computed(() => {
  const d = dashboard.value
  if (!d?.tasks_total) return 0
  // Sempre com um núcleo de esfera (30%) para a forma ser reconhecível
  return 0.3 + 0.7 * Math.min(1, d.tasks_done / d.tasks_total)
})
const projectChips = computed<OrbChip[]>(() => {
  const d = dashboard.value
  if (!d) return []
  const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`
  return [
    { icon: ORB_ICONS.check, color: '#16a34a', strong: `${d.tasks_done} de ${d.tasks_total}`, rest: ' concluídas' },
    d.tasks_overdue
      ? { icon: ORB_ICONS.alert, color: '#ef4444', strong: n(d.tasks_overdue, 'atrasada', 'atrasadas') }
      : { icon: ORB_ICONS.check, color: '#0ea5e9', strong: 'Nada', rest: ' atrasado' },
    { icon: ORB_ICONS.users, color: '#ff5fa2', strong: n(d.member_stats?.length ?? 0, 'membro', 'membros') },
    ...(d.project.deadline ? [{ icon: ORB_ICONS.calendar, color: '#7b4dff', strong: 'Entrega', rest: ` em ${formatDeadline(d.project.deadline)}` }] : []),
  ]
})
function formatDeadline(date: string) {
  return new Date(date.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

const isLeader = computed(() => {
  const project = store.currentProject
  if (!project) return false
  if (project.is_owner) return true
  const uid = authStore.user?.id
  return project.members.some(m => m.id === uid && m.role === 'leader')
})

onMounted(async () => {
  if (!await refresh()) return
  if (!isLeader.value) {
    router.replace(`/projects/${projectId}/kanban`)
  }
})

async function refresh(): Promise<boolean> {
  loading.value = true
  showEdit.value = false
  try {
    await store.fetchDashboard(projectId)
    return true
  } catch {
    // Projeto apagado ou sem acesso: volta para a lista em vez de tela quebrada.
    router.replace('/projects')
    return false
  } finally {
    loading.value = false
  }
}



const statusLabels: Record<string, string> = {
  backlog: 'Backlog', pending: 'Pendente', in_progress: 'Em andamento', review: 'Revisão', done: 'Concluída',
}
const statusColors = ['#64748b', '#eab308', '#6366f1', '#8b5cf6', '#10b981']

const donutSeries = computed(() => {
  if (!dashboard.value) return []
  const s = dashboard.value.tasks_by_status
  return Object.values(s).map(Number)
})
const donutOptions = computed(() => ({
  chart: { background: 'transparent', toolbar: { show: false } },
  theme: { mode: isDark.value ? 'dark' : 'light' },
  labels: Object.keys(dashboard.value?.tasks_by_status ?? {}).map(k => statusLabels[k] ?? k),
  colors: statusColors,
  legend: { position: 'bottom', labels: { colors: '#94a3b8' } },
  plotOptions: { pie: { donut: { size: '65%' } } },
  tooltip: { theme: isDark.value ? 'dark' : 'light' },
  dataLabels: { enabled: false },
}))

type WeeklyEntry = { date: string; count: number }
const hasWeeklyCompletions = computed(() =>
  (dashboard.value?.weekly_completions ?? []).some((d: WeeklyEntry) => d.count > 0)
)
const barSeries = computed(() => [{
  name: 'Concluídas',
  data: dashboard.value?.weekly_completions.map((d: WeeklyEntry) => d.count) ?? [],
}])
const barOptions = computed(() => ({
  chart: { background: 'transparent', toolbar: { show: false } },
  theme: { mode: isDark.value ? 'dark' : 'light' },
  colors: [chartAccent()],
  xaxis: {
    categories: dashboard.value?.weekly_completions.map((d: WeeklyEntry) =>
      new Date(d.date + 'T00:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
    ) ?? [],
    labels: { style: { colors: '#64748b', fontSize: '11px' } },
    axisBorder: { show: false }, axisTicks: { show: false },
  },
  yaxis: { labels: { style: { colors: '#64748b', fontSize: '11px' } } },
  grid: { borderColor: isDark.value ? '#2a2540' : '#e6e0f5' },
  plotOptions: { bar: { borderRadius: 4 } },
  dataLabels: { enabled: false },
  tooltip: { theme: isDark.value ? 'dark' : 'light' },
}))

const timelineItems = computed(() => {
  if (!dashboard.value) return []
  const s = dashboard.value.tasks_by_status
  const total = dashboard.value.tasks_total
  return [
    { label: 'Backlog', progress: total ? Math.round(((s.backlog ?? 0) / total) * 100) : 0, count: s.backlog ?? 0, total },
    { label: 'Em andamento', progress: total ? Math.round(((s.in_progress ?? 0) / total) * 100) : 0, count: s.in_progress ?? 0, total },
    { label: 'Revisão', progress: total ? Math.round(((s.review ?? 0) / total) * 100) : 0, count: s.review ?? 0, total },
    { label: 'Concluída', progress: total ? Math.round(((s.done ?? 0) / total) * 100) : 0, count: s.done ?? 0, total },
  ]
})

function actionLabel(action: string) {
  const m: Record<string, string> = {
    created_task: 'criou uma tarefa', updated_task: 'atualizou uma tarefa',
    commented_task: 'comentou em', updated_project: 'atualizou o projeto',
  }
  return m[action] ?? action
}

const { timeAgo } = useTimeAgo()
</script>

<style scoped>
.hero-blob { position: absolute; border-radius: 9999px; filter: blur(70px); pointer-events: none; opacity: 0.32; }
.hero-blob-1 { width: 440px; height: 440px; right: -100px; top: -140px; background: rgb(var(--accent-500)); }
:global(html[data-theme="light"] .proj-hero) { background: rgb(255 255 255 / 0.62); border-color: rgb(255 255 255 / 0.9); box-shadow: 0 30px 60px -34px rgb(60 30 140 / 0.35); }
:global(html[data-theme="light"] .proj-hero .hero-blob) { opacity: 0.2; }
</style>
