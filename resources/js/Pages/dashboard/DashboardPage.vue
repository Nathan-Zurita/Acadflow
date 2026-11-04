<template>
  <div class="space-y-6 stagger-in">
    <!-- Hero: saudação + universo do semestre (cada projeto é um planeta) -->
    <section class="dash-hero relative overflow-hidden rounded-3xl border border-dark-700/70 bg-dark-900/60 backdrop-blur-xl">
      <span class="hero-blob hero-blob-1" aria-hidden="true" />
      <span class="hero-blob hero-blob-2" aria-hidden="true" />
      <div class="relative">
        <div class="pointer-events-none relative z-10 p-6 sm:p-8 lg:absolute lg:inset-y-0 lg:left-0 lg:flex lg:w-[44%] lg:flex-col lg:justify-center">
          <p class="text-xs font-semibold uppercase tracking-[0.14em] text-accent-400">{{ greetingPeriod }}</p>
          <h1 class="mt-2 font-display text-3xl font-extrabold leading-[1.05] tracking-tight text-strong sm:text-4xl">
            Olá, <span class="text-gradient">{{ firstName }}</span>!
          </h1>
          <p class="mt-3 max-w-md text-[15px] leading-relaxed text-dark-400">{{ heroMessage }}</p>
          <div class="mt-5 flex items-end gap-3">
            <span class="font-display text-5xl font-extrabold tabular-nums tracking-tight text-strong">{{ rateShown }}%</span>
            <span class="pb-2 text-sm leading-tight text-dark-400">das suas tarefas<br>concluídas</span>
          </div>
          <div class="pointer-events-auto mt-6 flex flex-wrap gap-2">
            <RouterLink :to="{ path: '/projects', query: { new: '1' } }" class="btn-primary text-sm whitespace-nowrap">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
              </svg>
              Novo Projeto
            </RouterLink>
            <RouterLink to="/my-tasks" class="btn-secondary text-sm">Minhas tarefas</RouterLink>
            <RouterLink to="/retrospectiva" class="wrapped-cta text-sm">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" /></svg>
              Retrospectiva do semestre
            </RouterLink>
          </div>
        </div>
        <UniverseView
          class="-mt-10 h-[310px] sm:mt-0 sm:h-[480px] lg:h-[560px]"
          :projects="universeProjects" :overall="overall"
          :hint="universeProjects.length ? 'Role para dar zoom · botão direito ou Shift move · clique num planeta para entrar' : ''"
          :open="openProject"
        />
      </div>
    </section>

    <!-- Stats skeleton -->
    <div v-if="loading" class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div v-for="i in 4" :key="i" class="card flex items-start gap-4">
        <Skeleton w="2.5rem" h="2.5rem" rounded="rounded-lg" />
        <div class="flex-1 space-y-2 py-0.5">
          <Skeleton w="3rem" h="1.5rem" />
          <Skeleton w="70%" h="0.7rem" />
        </div>
      </div>
    </div>

    <!-- Stats cards -->
    <div v-else class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard label="Projetos" :value="data?.stats.total_projects ?? 0" icon="folder" color="indigo" />
      <StatCard label="Tarefas Totais" :value="data?.stats.total_tasks ?? 0" icon="task" color="blue" />
      <StatCard label="Concluídas" :value="data?.stats.done_tasks ?? 0" icon="check" color="green"
        :sub="`${data?.stats.completion_rate ?? 0}% taxa`" />
      <StatCard label="Atrasadas" :value="data?.stats.overdue_tasks ?? 0" icon="warning" color="red" />
    </div>

    <!-- Conquistas e sequência de dias -->
    <AchievementGallery />

    <!-- Torre de entregas: cada tarefa concluída vira um bloco 3D -->
    <TowerSection />

    <!-- Row 1: chart + upcoming deadlines -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Weekly chart -->
      <div class="lg:col-span-2 card">
        <h3 class="text-sm font-semibold text-strong mb-4">Tarefas Concluídas — Últimos 7 dias</h3>
        <RevealChart v-if="!loading && weeklyOptions" type="area" :height="200" :options="weeklyOptions" :series="weeklySeries" />
        <Skeleton v-else h="200px" rounded="rounded-lg" />
      </div>

      <!-- Próximas entregas -->
      <div class="card">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-sm font-semibold text-strong">Próximas Entregas</h3>
          <RouterLink to="/my-tasks" class="text-xs text-accent-400 hover:text-accent-300">Ver todas →</RouterLink>
        </div>
        <div v-if="loading" class="space-y-2">
          <Skeleton v-for="i in 4" :key="i" h="2.5rem" rounded="rounded-lg" />
        </div>
        <div v-else-if="data?.upcoming?.length" class="space-y-2">
          <div
            v-for="t in data.upcoming" :key="t.id"
            class="flex items-center gap-2.5 p-2 rounded-lg hover:bg-dark-700/50 cursor-pointer transition-colors"
            @click="router.push(`/projects/${t.project.id}/kanban`)"
          >
            <div class="w-2 h-2 rounded-full flex-shrink-0" :class="urgencyDot(t)" />
            <div class="flex-1 min-w-0">
              <p class="text-xs font-medium text-dark-200 truncate">{{ t.title }}</p>
              <p class="text-[10px] text-dark-500 truncate">{{ t.project.name }}</p>
            </div>
            <span class="text-[10px] font-medium flex-shrink-0" :class="dueDateColor(t)">
              {{ dueDateLabel(t) }}
            </span>
          </div>
        </div>
        <p v-else class="text-sm text-dark-500 text-center py-6">Nenhuma entrega nos próximos 7 dias</p>
      </div>
    </div>

    <!-- Row 2: projects + activity -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Projects table -->
      <div class="lg:col-span-2 card">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-sm font-semibold text-strong">Projetos</h3>
          <RouterLink to="/projects" class="text-xs text-accent-400 hover:text-accent-300">Ver todos →</RouterLink>
        </div>
        <div v-if="loading" class="space-y-2">
          <Skeleton v-for="i in 4" :key="i" h="3rem" rounded="rounded-lg" />
        </div>
        <div v-else-if="data?.projects.length" class="space-y-1">
          <div v-for="p in data.projects.slice(0, 6)" :key="p.id"
            class="flex items-center gap-3 sm:gap-4 p-3 rounded-lg hover:bg-dark-700/50 transition-colors cursor-pointer"
            @click="openFromRow($event, p)">
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <p class="text-sm font-medium text-dark-100 truncate">{{ p.name }}</p>
                <span :class="['w-2 h-2 rounded-full flex-shrink-0', riskColor(p.risk_level)]" :title="`Risco: ${p.risk_level ?? 'baixo'}`" />
              </div>
              <p class="text-xs text-dark-500 mt-0.5">{{ p.tasks_count }} tarefa{{ p.tasks_count !== 1 ? 's' : '' }}</p>
            </div>
            <div class="w-16 sm:w-24 flex-shrink-0">
              <div class="flex items-center justify-between mb-1">
                <span class="text-xs text-dark-500">{{ p.progress }}%</span>
              </div>
              <div class="h-1.5 bg-dark-700 rounded-full overflow-hidden">
                <div class="h-full rounded-full transition-all"
                  :class="p.progress >= 75 ? 'bg-emerald-500' : p.progress >= 40 ? 'bg-accent-500' : 'bg-amber-500'"
                  :style="{ width: p.progress + '%' }" />
              </div>
            </div>
            <!-- No celular o selo apertava o nome do projeto até "TC…". -->
            <StatusBadge :status="p.status" class="hidden sm:inline-flex" />
          </div>
        </div>
        <EmptyState
          v-else
          title="Nenhum projeto ainda"
          description="Crie seu primeiro projeto para começar a organizar tarefas, prazos e sua equipe."
        >
          <template #action>
            <RouterLink to="/projects" class="btn-primary text-sm">
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" /></svg>
              Criar projeto
            </RouterLink>
          </template>
        </EmptyState>
      </div>

      <!-- Recent activity -->
      <div class="card">
        <h3 class="text-sm font-semibold text-strong mb-4">Atividade Recente</h3>
        <div v-if="loading" class="space-y-3">
          <Skeleton v-for="i in 5" :key="i" h="2.5rem" rounded="rounded-lg" />
        </div>
        <div v-else class="space-y-3">
          <template v-if="data?.recent_activity.length">
            <div v-for="log in data.recent_activity.slice(0, 8)" :key="log.id"
              class="flex items-start gap-2.5">
              <UserAvatar :user="log.user" class="w-6 h-6 rounded-full bg-dark-700 flex-shrink-0 text-xs font-semibold text-dark-300 mt-0.5" />
              <div class="flex-1 min-w-0">
                <p class="text-xs text-dark-300 leading-snug">
                  <span class="font-medium text-dark-100">{{ log.user?.name }}</span>
                  {{ actionLabel(log.action) }}
                  <span v-if="log.project" class="text-dark-500"> em {{ log.project.name }}</span>
                </p>
                <p class="text-[10px] text-dark-600 mt-0.5">{{ timeAgo(log.created_at) }}</p>
              </div>
            </div>
          </template>
          <p v-else class="text-xs text-dark-500 text-center py-4">Sem atividade recente</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, onUnmounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { dashboardApi } from '@/api/projects'
import { useAuthStore } from '@/stores/auth'
import { useRealtimeStore } from '@/stores/realtime'
import StatCard from '@/components/ui/StatCard.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useTimeAgo } from '@/composables/useTimeAgo'
import { useTheme } from '@/composables/useTheme'
import UniverseView from '@/components/orb/UniverseView.vue'
import AchievementGallery from '@/components/achievements/AchievementGallery.vue'
import TowerSection from '@/components/orb/TowerSection.vue'
import { expandInto } from '@/components/orb/expand'
import type { UniverseProject } from '@/components/orb/universe'
import RevealChart from '@/components/charts/RevealChart.vue'

// Gráficos acompanham o tema (claro/noturno)
const { isDark } = useTheme()

const auth = useAuthStore()
const router = useRouter()
const realtimeStore = useRealtimeStore()
const loading = ref(true)
const data = ref<any>(null)

function chartAccent(): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim()
  return raw ? `rgb(${raw.split(/\s+/).join(',')})` : '#6366f1'
}

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    const res = await dashboardApi.global()
    data.value = res.data
  } finally {
    loading.value = false
  }
}

onMounted(() => load())

// Tempo real: recarrega silenciosamente quando uma tarefa/membro do usuário muda
let staleTimer: ReturnType<typeof setTimeout> | null = null
watch(() => realtimeStore.dashboardStaleTick, () => {
  if (staleTimer) clearTimeout(staleTimer)
  staleTimer = setTimeout(() => load(true), 400)
})
onUnmounted(() => { if (staleTimer) clearTimeout(staleTimer) })

const weeklySeries = computed(() => [{
  name: 'Concluídas',
  data: data.value?.weekly_completions.map((d: any) => d.count) ?? [],
}])

const weeklyOptions = computed(() => {
  if (!data.value) return null
  return {
    chart: { toolbar: { show: false }, background: 'transparent' },
    theme: { mode: isDark.value ? 'dark' : 'light' },
    colors: [chartAccent()],
    fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.4, opacityTo: 0, stops: [0, 100] } },
    stroke: { curve: 'smooth', width: 2 },
    xaxis: {
      categories: data.value.weekly_completions.map((d: any) => {
        return new Date(d.date + 'T00:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
      }),
      labels: { style: { colors: '#64748b', fontSize: '11px' } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: '#64748b', fontSize: '11px' } }, min: 0 },
    grid: { borderColor: isDark.value ? '#2a2540' : '#e6e0f5', strokeDashArray: 4 },
    tooltip: { theme: isDark.value ? 'dark' : 'light' },
    dataLabels: { enabled: false },
  }
})

function riskColor(level?: string) {
  return { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-emerald-500' }[level ?? 'low'] ?? 'bg-dark-500'
}

function urgencyDot(task: any) {
  if (task.is_overdue) return 'bg-red-500'
  const diff = (new Date(task.due_date + 'T23:59:59').getTime() - Date.now()) / 86400000
  if (diff < 1) return 'bg-amber-500'
  if (diff <= 3) return 'bg-yellow-500'
  return 'bg-emerald-500'
}

/* ── Hero: saudação, mensagem do dia e esfera do progresso ─────────── */
const firstName = computed(() => auth.user?.display_name || auth.user?.name?.split(' ')[0] || '')
const greetingPeriod = computed(() => {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
})
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const heroMessage = computed(() => {
  const st = data.value?.stats
  if (!st) return 'Montando o seu resumo…'
  if (!st.total_tasks) return 'Seu semestre ainda está no caos. Crie um projeto e deixe a IA montar o primeiro plano.'
  if (st.overdue_tasks) return `Você tem ${plural(st.overdue_tasks, 'tarefa atrasada', 'tarefas atrasadas')}. Dá para colocar em dia.`
  const next = data.value.upcoming?.[0]
  if (next) return `${plural(data.value.upcoming.length, 'entrega', 'entregas')} nos próximos 7 dias. A próxima é "${next.title}".`
  return 'Tudo em dia. Cada tarefa concluída organiza mais um pedaço da esfera.'
})
const rate = computed(() => Math.round(data.value?.stats?.completion_rate ?? 0))
// Universo: cada projeto vira um planeta; luas = entregas próximas dele
const universeProjects = computed<UniverseProject[]>(() => (data.value?.projects ?? []).map((p: any) => ({
  id: p.id,
  name: p.name,
  progress: p.progress ?? 0,
  tasks: p.tasks_count ?? 0,
  risk: p.risk_level ?? 'low',
  moons: (data.value?.upcoming ?? []).filter((t: any) => t.project?.id === p.id).length,
})))
const overall = computed(() => (data.value?.stats?.completion_rate ?? 0) / 100)
function openProject(id: number) { return router.push(`/projects/${id}`) }
// A linha clicada cresce e vira a página do projeto
function openFromRow(e: MouseEvent, p: { id: number; name: string }) {
  expandInto(e.currentTarget as HTMLElement, () => router.push(`/projects/${p.id}`), p.name)
}
// Porcentagem que conta até o valor real
const rateShown = ref(0)
watch(rate, (to) => {
  const from = rateShown.value, t0 = performance.now()
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 900)
    rateShown.value = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)))
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
})
function dueDateLabel(task: any) {
  if (task.is_overdue) return 'Atrasada'
  const diff = (new Date(task.due_date + 'T23:59:59').getTime() - Date.now()) / 86400000
  if (diff < 1) return 'Hoje'
  if (diff < 2) return 'Amanhã'
  return `${Math.ceil(diff)}d`
}

function dueDateColor(task: any) {
  if (task.is_overdue) return 'text-red-400'
  const diff = (new Date(task.due_date + 'T23:59:59').getTime() - Date.now()) / 86400000
  if (diff < 1) return 'text-amber-400'
  if (diff <= 3) return 'text-yellow-400'
  return 'text-dark-400'
}

function actionLabel(action: string) {
  const map: Record<string, string> = {
    created_task: 'criou uma tarefa',
    updated_task: 'atualizou uma tarefa',
    commented_task: 'comentou em uma tarefa',
    updated_project: 'atualizou o projeto',
    submitted_approval: 'enviou tarefa para aprovação',
    approved_task: 'aprovou uma tarefa',
    rejected_task: 'reprovou uma tarefa',
  }
  return map[action] ?? action
}

const { timeAgo } = useTimeAgo()
</script>

<style scoped>
/* Manchas de cor atrás do hero (mesma aurora da página inicial) */
.hero-blob { position: absolute; border-radius: 9999px; filter: blur(70px); pointer-events: none; opacity: 0.35; }
.hero-blob-1 { width: 420px; height: 420px; right: -80px; top: -120px; background: rgb(var(--accent-500)); }
.hero-blob-2 { width: 340px; height: 340px; left: 30%; bottom: -200px; background: #ff5fa2; opacity: 0.2; }
:global(html[data-theme="light"] .dash-hero) { background: rgb(255 255 255 / 0.62); border-color: rgb(255 255 255 / 0.9); box-shadow: 0 30px 60px -34px rgb(60 30 140 / 0.35); }
:global(html[data-theme="light"] .dash-hero .hero-blob) { opacity: 0.22; }
</style>

<style scoped>
/* Botão da retrospectiva: borda em degradê que gira devagar */
.wrapped-cta {
  position: relative; display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.5rem 0.95rem; border-radius: 0.6rem; font-weight: 600; color: rgb(var(--ink-strong));
  background: linear-gradient(rgb(var(--d-900)), rgb(var(--d-900))) padding-box,
              conic-gradient(from var(--wr-ang, 0deg), #7b4dff, #ff5fa2, #ffb547, #3ec7ff, #7b4dff) border-box;
  border: 1.5px solid transparent; animation: wr-spin 5s linear infinite;
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.wrapped-cta:hover { transform: translateY(-2px); }
@property --wr-ang { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes wr-spin { to { --wr-ang: 360deg; } }
@media (prefers-reduced-motion: reduce) { .wrapped-cta { animation: none; } }
</style>
