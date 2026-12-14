<template>
  <div class="space-y-6 stagger-in" v-if="dashboard">
    <!-- Computador: a estrada até a entrega é o topo da página -->
    <template v-if="!isMobile">
      <header class="pd-head">
        <div class="min-w-0">
          <p class="pd-meta">
            <span v-if="dashboard.project.deadline">Entrega em {{ formatDeadline(dashboard.project.deadline) }}</span>
            <span v-else>Sem data de entrega</span>
            <span v-if="roadTasks" aria-hidden="true">·</span>
            <span v-if="roadTasks">{{ dashboard.project.progress }}% concluído</span>
          </p>
          <h1 class="mt-1 font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-strong">{{ dashboard.project.name }}</h1>
          <p v-if="dashboard.project.description" class="mt-1.5 max-w-3xl text-sm leading-relaxed text-dark-400 line-clamp-2">{{ dashboard.project.description }}</p>
        </div>
        <button v-if="isLeader" type="button" class="proj-edit" title="Editar projeto" aria-label="Editar projeto" @click="showEdit = true">
          <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
        </button>
      </header>

      <!-- Visual Business: o ritmo do grupo em 2D (prazo decorrido x trabalho feito) -->
      <section v-if="business" class="card biz-pace" aria-label="Ritmo da equipe">
        <template v-if="pace && copy">
          <div class="min-w-0">
            <p class="biz-k">Ritmo da equipe</p>
            <h2 class="biz-title" :class="{ behind: copy.behind }">{{ copy.title }}</h2>
            <p class="biz-lead">{{ copy.lead }}</p>
            <p v-if="undatedCount" class="biz-note">{{ undatedCount }} {{ undatedCount === 1 ? 'tarefa sem data não entra' : 'tarefas sem data não entram' }} no cálculo do prazo.</p>
          </div>
          <div class="biz-meters">
            <div class="biz-meter">
              <div class="biz-meter-head"><span>Prazo decorrido</span><b class="tabular-nums">{{ Math.round(pace.time * 100) }}%</b></div>
              <div class="biz-track" role="progressbar" aria-label="Prazo decorrido" :aria-valuenow="Math.round(pace.time * 100)" aria-valuemin="0" aria-valuemax="100">
                <i class="time" :style="{ width: `${pace.time * 100}%` }" />
              </div>
              <div class="biz-meter-foot"><span>{{ fmtShort(pace.start) }}</span><span>{{ pace.days_left >= 0 ? `${pace.days_left} ${pace.days_left === 1 ? 'dia restante' : 'dias restantes'}` : 'prazo vencido' }}</span><span>{{ fmtShort(pace.end) }}</span></div>
            </div>
            <div class="biz-meter">
              <div class="biz-meter-head"><span>Trabalho concluído</span><b class="tabular-nums">{{ Math.round(pace.work * 100) }}%</b></div>
              <div class="biz-track" role="progressbar" aria-label="Trabalho concluído" :aria-valuenow="Math.round(pace.work * 100)" aria-valuemin="0" aria-valuemax="100">
                <i class="work" :class="{ behind: copy.behind }" :style="{ width: `${pace.work * 100}%` }" />
              </div>
              <div class="biz-meter-foot"><span>{{ doneCount }} de {{ roadTasks?.length ?? 0 }} tarefas</span><span class="biz-chip" :class="{ behind: copy.behind }">{{ paceText(pace) }}</span></div>
            </div>
          </div>
        </template>
        <div v-else-if="roadLoaded && !pace" class="biz-empty">
          <div>
            <p class="biz-k">Ritmo da equipe</p>
            <h2 class="biz-title">Defina a data de entrega para acompanhar o ritmo.</h2>
            <p class="biz-lead">Com a data, a visão geral compara o prazo decorrido com o trabalho concluído.</p>
          </div>
          <button v-if="isLeader" type="button" class="btn-primary shrink-0" @click="showEdit = true">Definir data de entrega</button>
          <p v-else class="text-sm text-dark-400">Peça para quem lidera o projeto definir a data de entrega.</p>
        </div>
        <div v-else class="space-y-3"><Skeleton h="1.5rem" w="40%" /><Skeleton h="1rem" /><Skeleton h="1rem" w="80%" /></div>
      </section>

      <section v-else class="road-hero" aria-label="Estrada até a entrega">
        <template v-if="pace && roadData && copy">
          <DeliveryRoad ref="roadRef" :data="roadData" @open-task="openTaskById" />
          <div class="road-scrim" aria-hidden="true" />
          <div class="road-copy">
            <p class="road-eyebrow">Ritmo do grupo</p>
            <h2 class="road-title" :class="{ behind: copy.behind }">{{ copy.title }}</h2>
            <p class="road-lead">{{ copy.lead }}</p>
            <div class="road-legend">
              <span><i class="lg-today" />Hoje no calendário</span>
              <span><i class="lg-us" />Onde o trabalho está</span>
            </div>
            <div class="road-bottom">
              <p v-if="undatedCount" class="road-hint">{{ undatedCount }} {{ undatedCount === 1 ? 'tarefa sem data fica' : 'tarefas sem data ficam' }} fora da estrada.</p>
              <p class="road-hint">Role ou arraste para andar pela estrada · clique numa tarefa para abrir</p>
            </div>
          </div>
        </template>

        <!-- Sem prazo não tem estrada: convida a definir a data de entrega -->
        <div v-else-if="roadLoaded && !pace" class="road-empty">
          <svg class="road-empty-art" viewBox="0 0 520 300" aria-hidden="true">
            <defs>
              <linearGradient id="re-road" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stop-color="rgb(var(--accent-500))" stop-opacity="0.28" />
                <stop offset="1" stop-color="rgb(var(--accent-500))" stop-opacity="0" />
              </linearGradient>
            </defs>
            <g fill="rgb(var(--d-500))" opacity="0.5">
              <circle v-for="d in emptyDots" :key="d.k" :cx="d.x" :cy="d.y" :r="d.r" />
            </g>
            <path d="M150 300 C 230 220, 330 190, 300 120 S 250 40, 270 0 L 282 0 C 266 40, 318 92, 316 122 S 262 214, 370 300 Z" fill="url(#re-road)" />
            <path d="M260 300 C 300 230, 320 180, 305 122 S 268 40, 276 0" fill="none" stroke="rgb(var(--accent-400))" stroke-width="3" stroke-dasharray="10 12" stroke-linecap="round" opacity="0.7" />
            <g transform="translate(268 26)">
              <rect x="-26" y="-8" width="52" height="10" rx="2" fill="rgb(var(--d-600))" />
              <rect x="-24" y="2" width="3" height="26" fill="rgb(var(--d-600))" />
              <rect x="21" y="2" width="3" height="26" fill="rgb(var(--d-600))" />
              <text x="0" y="-16" text-anchor="middle" font-size="20" font-weight="800" fill="rgb(var(--accent-400))">?</text>
            </g>
          </svg>
          <div class="road-empty-copy">
            <p class="road-eyebrow">Ritmo do grupo</p>
            <h2 class="road-title">Sem data de entrega, não tem estrada.</h2>
            <p class="road-lead">
              Defina quando o trabalho será entregue e a estrada mostra, dia a dia, se o grupo vai chegar a tempo.
            </p>
            <button v-if="isLeader" type="button" class="btn-primary mt-5" @click="showEdit = true">Definir data de entrega</button>
            <p v-else class="mt-4 text-sm text-dark-400">Peça para quem lidera o projeto definir a data de entrega.</p>
          </div>
        </div>

        <div v-else class="road-loading" aria-hidden="true" />
      </section>

      <section class="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div class="card">
          <h3 class="text-sm font-semibold text-strong mb-3">{{ business ? 'Próximas tarefas' : 'Próximas na estrada' }}</h3>
          <ul v-if="nextTasks.length" class="pd-list">
            <li v-for="t in nextTasks" :key="t.id">
              <button type="button" class="pd-task" @click="openTaskFromList(t)">
                <UserAvatar :user="peopleOf(t)[0] ?? null" class="h-7 w-7 shrink-0 rounded-full text-[11px]" />
                <span class="min-w-0 flex-1 text-left">
                  <b>{{ t.title }}</b>
                  <span class="pd-sub" :style="{ '--c': statusColor(t.status) }"><i />{{ statusLabel(t.status, columns) }} · {{ whoLabel(t) }}</span>
                </span>
                <span class="pd-due" :class="{ late: t.is_overdue }">{{ t.due_date ? fmtShort(t.due_date) : 'Sem data' }}</span>
              </button>
            </li>
          </ul>
          <p v-else-if="roadTasks" class="text-sm text-dark-400">{{ roadTasks.length ? 'Tudo feito. Nenhuma tarefa aberta.' : 'Nenhuma tarefa ainda.' }}</p>
          <div v-else class="space-y-2"><Skeleton v-for="i in 3" :key="i" h="2.5rem" rounded="rounded-lg" /></div>
        </div>

        <div class="card">
          <h3 class="text-sm font-semibold text-strong mb-3">Quem está com o quê</h3>
          <ul v-if="roadTasks" class="pd-who">
            <li v-for="m in whoRows" :key="m.id">
              <UserAvatar :user="m" class="h-7 w-7 shrink-0 rounded-full text-[11px]" />
              <b>{{ m.name }}</b>
              <span>{{ m.open }} {{ m.open === 1 ? 'aberta' : 'abertas' }} · {{ m.done }} {{ m.done === 1 ? 'feita' : 'feitas' }}</span>
            </li>
            <li v-if="unassignedOpen">
              <span class="pd-nobody" aria-hidden="true">?</span>
              <b>Sem responsável</b>
              <span>{{ unassignedOpen }} {{ unassignedOpen === 1 ? 'aberta' : 'abertas' }}</span>
            </li>
          </ul>
          <div v-else class="space-y-2"><Skeleton v-for="i in 3" :key="i" h="2.25rem" rounded="rounded-lg" /></div>
        </div>
      </section>
    </template>

    <!-- Hero: o projeto como esfera viva (organizada pelo progresso) -->
    <section v-else class="proj-hero relative overflow-hidden rounded-3xl border border-dark-700/70 bg-dark-900/60 backdrop-blur-xl">
      <span v-if="!business" class="hero-blob hero-blob-1" aria-hidden="true" />
      <div class="relative grid items-center lg:grid-cols-[1fr_1.05fr]">
        <div class="relative z-10 p-6 sm:p-8">
          <div class="flex flex-wrap items-center gap-2">
            <RiskBadge :level="dashboard.risk_level" />
            <span v-if="dashboard.project.deadline" class="text-xs text-dark-400">Entrega em {{ formatDeadline(dashboard.project.deadline) }}</span>
            <!-- Editar nome, prazo e status do projeto -->
            <button v-if="isLeader" type="button" class="proj-edit" title="Editar projeto" aria-label="Editar projeto" @click="showEdit = true">
              <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
            </button>
          </div>
          <h1 class="mt-3 font-display text-3xl font-extrabold leading-[1.05] tracking-tight text-strong sm:text-4xl">{{ dashboard.project.name }}</h1>
          <p v-if="dashboard.project.description" class="mt-2 max-w-lg text-sm leading-relaxed text-dark-400 line-clamp-3">{{ dashboard.project.description }}</p>
          <!-- Contagem regressiva da entrega -->
          <DeadlineCountdown class="mt-4" :phase="dlPhase" :label="dlLabel" :parts="dlParts" />
          <div class="mt-5 flex items-end gap-3">
            <span class="font-display text-5xl font-extrabold tabular-nums tracking-tight text-strong">{{ dashboard.project.progress }}%</span>
            <span class="pb-2 text-sm leading-tight text-dark-400">do projeto<br>concluído</span>
          </div>
          <p v-if="!business" class="mt-2 text-sm text-dark-400">Cada ponto é uma tarefa; o que está concluído já está no lugar.</p>
        </div>
        <!-- Visual Business: os mesmos dados da esfera, em lista -->
        <ul v-if="business" class="biz-facts" aria-label="Resumo do projeto">
          <li v-for="(c, n) in projectChips" :key="n">
            <span class="biz-facts-ico" :style="{ color: c.color }" aria-hidden="true" v-html="c.icon" />
            <span><strong>{{ c.strong }}</strong>{{ c.rest }}</span>
          </li>
        </ul>
        <LivingOrbView
          v-else
          class="h-[300px] sm:h-[360px]" :fraction="projectFraction" shape="sphere" :chips="projectChips" :count="2800"
          :urgency="urgency" :late="dlPhase === 'late'" :countdown="orbCountdown"
        />
      </div>
    </section>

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
    <ProjectTreeCard v-if="!business" :project-id="projectId" :progress="dashboard.project.progress" :risk="dashboard.risk_level" />


    <ProjectModal v-if="showEdit" :project="dashboard.project" @close="showEdit = false" @updated="refresh" />

    <!-- Tarefa aberta pela estrada ou pelas listas -->
    <TaskModal
      v-if="selectedTask"
      :project-id="projectId"
      :task="selectedTask"
      :is-leader="isLeader"
      :columns="columns"
      @close="selectedTask = null"
      @saved="onTaskSaved"
      @roulette="onRoulette"
    />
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
import { ref, computed, onMounted, onUnmounted, watch, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import echo from '@/echo'
import { projectsApi, tasksApi, columnsApi, type ProjectPace } from '@/api/projects'
import type { Task, KanbanColumnDef } from '@/types'
import { useIsMobile } from '@/composables/useIsMobile'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import TaskModal from '@/components/tasks/TaskModal.vue'
import type { RoadData } from '@/components/project3d/deliveryRoad'
import {
  livePace, paceCopy, paceText, fmtShort, isoOf, today, statusColor, statusLabel, personColor, peopleOf, whoLabel,
} from '@/components/project3d/pace'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import StatCard from '@/components/ui/StatCard.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import RiskBadge from '@/components/ui/RiskBadge.vue'
import ProjectModal from '@/components/ui/ProjectModal.vue'
import { useTheme } from '@/composables/useTheme'
import LivingOrbView, { type OrbChip } from '@/components/orb/LivingOrbView.vue'
import { ORB_ICONS } from '@/components/orb/orbIcons'
import RevealChart from '@/components/charts/RevealChart.vue'
import DeadlineCountdown from '@/components/orb/DeadlineCountdown.vue'
import ProjectTreeCard from '@/components/orb/ProjectTreeCard.vue'
import { useDeadline } from '@/composables/useDeadline'
import { useDeadlineMood } from '@/composables/useDeadlineMood'
import { useBusinessUi } from '@/composables/useBusinessUi'

// Visual Business: sem cenas 3D, com as mesmas informações em 2D
const business = useBusinessUi()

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

/* ── Estrada até a entrega (só no computador) ────────────────── */
// A cena 3D (three.js) só é baixada no computador, quando a estrada aparece.
const DeliveryRoad = defineAsyncComponent(() => import('@/components/project3d/DeliveryRoad.vue'))
const isMobile = useIsMobile()
const roadRef = ref<{ focusTask: (id: number) => void } | null>(null)
const serverPace = ref<ProjectPace | null>(null)
const roadTasks = ref<Task[] | null>(null)
const roadLoaded = ref(false)
const columns = ref<KanbanColumnDef[]>([])
const selectedTask = ref<Task | null>(null)

async function loadPace() {
  try { serverPace.value = (await projectsApi.get(projectId)).data.pace } catch { serverPace.value = null }
  roadLoaded.value = true
}
async function loadTasks() {
  try { roadTasks.value = (await tasksApi.list(projectId)).data } catch { roadTasks.value ??= [] }
}
async function loadColumns() {
  try {
    const { data } = await columnsApi.list(projectId)
    if (data.length) columns.value = data.map(c => ({ status: c.key, label: c.label, color: c.color }))
  } catch { /* usa os nomes padrão */ }
}
let roadStarted = false
function startRoad() {
  if (roadStarted || isMobile.value) return
  roadStarted = true
  loadPace(); loadTasks(); loadColumns(); listen()
}
watch(isMobile, m => { if (!m) startRoad() })
onMounted(startRoad)

// Tarefas mudam ao vivo (Kanban de um colega, etc.): recarrega e o ritmo é recalculado.
// Só tira o próprio ouvinte ao sair: o canal do projeto continua das outras partes do app.
let listening = false
let reloadTimer = 0
function onTaskChanged() { clearTimeout(reloadTimer); reloadTimer = window.setTimeout(loadTasks, 500) }
function listen() {
  if (!echo || listening) return
  echo.private(`project.${projectId}`).listen('.task.changed', onTaskChanged)
  listening = true
}
onUnmounted(() => {
  clearTimeout(reloadTimer)
  if (echo && listening) echo.private(`project.${projectId}`).stopListening('.task.changed', onTaskChanged)
})

const pace = computed(() => (serverPace.value ? livePace(serverPace.value, roadTasks.value) : null))
const doneCount = computed(() => roadTasks.value?.filter(t => t.status === 'done').length ?? 0)
const copy = computed(() => (pace.value && roadTasks.value ? paceCopy(pace.value, doneCount.value, roadTasks.value.length, business.value) : null))
const undatedCount = computed(() => roadTasks.value?.filter(t => !t.due_date).length ?? 0)

const roadData = computed<RoadData | null>(() => {
  const p = pace.value, list = roadTasks.value, d = dashboard.value
  if (!p || !list || !d) return null
  return {
    projectId,
    projectName: d.project.name,
    start: p.start,
    end: p.end,
    today: isoOf(today()),
    time: p.time,
    work: p.work,
    daysLeft: p.days_left,
    pct: Math.round(p.work * 100),
    paceText: paceText(p),
    people: d.project.members.map(m => personColor(m.name)),
    tasks: list
      .filter(t => !!t.due_date)
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
      .map(t => ({
        id: t.id,
        title: t.title,
        date: t.due_date!.slice(0, 10),
        status: t.status,
        label: statusLabel(t.status, columns.value),
        color: statusColor(t.status),
        who: whoLabel(t),
        done: t.status === 'done',
        late: t.status !== 'done' && t.is_overdue,
      })),
  }
})

const nextTasks = computed(() =>
  (roadTasks.value ?? [])
    .filter(t => t.status !== 'done')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
    .slice(0, 4),
)
const whoRows = computed(() => {
  const list = roadTasks.value ?? []
  const members = dashboard.value?.project.members ?? []
  return members.map(m => {
    const mine = list.filter(t => peopleOf(t).some(p => p.id === m.id))
    const done = mine.filter(t => t.status === 'done').length
    return { id: m.id, name: m.name, avatar: m.avatar, open: mine.length - done, done }
  }).sort((a, b) => b.open - a.open || b.done - a.done)
})
const unassignedOpen = computed(() => (roadTasks.value ?? []).filter(t => t.status !== 'done' && !peopleOf(t).length).length)

function openTaskById(id: number) {
  const t = roadTasks.value?.find(x => x.id === id)
  if (t) selectedTask.value = t
}
function openTaskFromList(t: Task) {
  selectedTask.value = t
  roadRef.value?.focusTask(t.id)
}
async function onTaskSaved() {
  selectedTask.value = null
  await loadTasks()
  // Os números e gráficos da página acompanham, sem o esqueleto de carregamento
  store.fetchDashboard(projectId).catch(() => {})
}
// A roleta (sortear quem faz) mora no quadro: abre a tarefa lá.
function onRoulette(t: Task) {
  selectedTask.value = null
  router.push({ path: `/projects/${projectId}/kanban`, query: { tarefa: String(t.id) } })
}

// Bolinhas soltas no desenho do estado vazio (fixas, para não mudarem a cada render)
const emptyDots = Array.from({ length: 70 }, (_, k) => {
  const a = Math.sin(k * 12.9898) * 43758.5453, b = Math.sin(k * 78.233) * 12345.678
  return { k, x: (a - Math.floor(a)) * 520, y: 40 + (b - Math.floor(b)) * 260, r: 1 + ((a * 7) % 1 > 0.7 ? 0.8 : 0) }
})

async function refresh(): Promise<boolean> {
  loading.value = true
  showEdit.value = false
  // Mudou o prazo no lápis de editar: a estrada acompanha
  if (roadStarted) loadPace()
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

</script>

<style scoped>
.proj-edit { margin-left: auto; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; color: rgb(var(--d-300)); background: rgb(var(--d-800) / 0.7); border: 1px solid rgb(var(--d-700)); transition: color 0.2s, background-color 0.2s; }
.proj-edit:hover { color: rgb(var(--ink-strong)); background: rgb(var(--accent-500) / 0.18); }
.proj-edit svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.hero-blob { position: absolute; border-radius: 9999px; filter: blur(70px); pointer-events: none; opacity: 0.32; }
.hero-blob-1 { width: 440px; height: 440px; right: -100px; top: -140px; background: rgb(var(--accent-500)); }
:global(html[data-theme="light"] .proj-hero) { background: rgb(255 255 255 / 0.62); border-color: rgb(255 255 255 / 0.9); box-shadow: 0 30px 60px -34px rgb(60 30 140 / 0.35); }
:global(html[data-theme="light"] .proj-hero .hero-blob) { opacity: 0.2; }

/* ── Computador: cabeçalho + estrada ─────────────────────────── */
.pd-head { display: flex; align-items: flex-start; gap: 16px; }
.pd-head .proj-edit { margin-left: auto; flex: 0 0 auto; margin-top: 4px; }
.pd-meta { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400)); }

.road-hero {
  position: relative; height: 440px; border-radius: 26px; overflow: hidden; isolation: isolate;
  border: 1px solid rgb(var(--d-700)); background: rgb(16 14 31);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.2), 0 30px 60px -34px rgb(0 0 0 / 0.6);
}
:global(html[data-theme="light"] .road-hero) { background: rgb(241 236 253); border-color: rgb(255 255 255 / 0.9); box-shadow: 0 30px 60px -34px rgb(60 30 140 / 0.35); }
/* Véu à esquerda para o texto ler bem sobre a cena (mesma cor do fundo da cena) */
.road-scrim { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: linear-gradient(90deg, rgb(16 14 31 / 0.92) 0%, rgb(16 14 31 / 0.6) 26%, rgb(16 14 31 / 0) 46%); }
:global(html[data-theme="light"] .road-scrim) { background: linear-gradient(90deg, rgb(241 236 253 / 0.94) 0%, rgb(241 236 253 / 0.62) 26%, rgb(241 236 253 / 0) 46%); }
.road-copy { position: absolute; left: 30px; top: 28px; bottom: 26px; width: min(380px, 40%); z-index: 2; display: flex; flex-direction: column; gap: 12px; pointer-events: none; }
.road-eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgb(var(--accent-400)); }
.road-title { font-family: 'Bricolage Grotesque', Geist, ui-sans-serif, system-ui, sans-serif; font-size: 34px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; color: rgb(var(--ink-strong)); }
.road-title.behind { color: #f0506e; }
:global(html[data-theme="light"] .road-title.behind) { color: #d42346; }
.road-lead { margin: 0; max-width: 34ch; font-size: 15px; line-height: 1.5; color: rgb(var(--d-300)); }
.road-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 12.5px; color: rgb(var(--d-300)); }
.road-legend span { display: inline-flex; align-items: center; gap: 7px; }
.road-legend i { width: 12px; height: 12px; border-radius: 99px; }
.road-legend i.lg-today { width: 4px; height: 14px; border-radius: 2px; background: #ffd166; }
.road-legend i.lg-us { background: rgb(var(--accent-500)); box-shadow: 0 0 10px rgb(var(--accent-500)); }
.road-bottom { margin-top: auto; display: grid; gap: 4px; }
.road-hint { font-size: 12px; color: rgb(var(--d-500)); }
.road-loading { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgb(var(--accent-500) / 0.06) 50%, transparent 70%); background-size: 200% 100%; animation: road-shimmer 1.6s linear infinite; }
@keyframes road-shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .road-loading { animation: none; } }

.road-empty { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; background: radial-gradient(120% 140% at 70% 10%, rgb(var(--accent-500) / 0.14), transparent 70%); }
.road-empty-copy { padding: 0 0 0 36px; max-width: 440px; }
.road-empty-copy .road-title { margin-top: 10px; font-size: 30px; }
.road-empty-copy .road-lead { margin-top: 10px; }
.road-empty-art { width: 100%; height: 100%; order: 2; }

/* Painéis embaixo da estrada */
.pd-list { display: grid; gap: 2px; }
.pd-task { display: flex; width: 100%; align-items: center; gap: 10px; padding: 7px 8px; margin: 0 -8px; width: calc(100% + 16px); border-radius: 12px; transition: background-color 0.15s; }
.pd-task:hover, .pd-task:focus-visible { background: rgb(var(--d-750)); outline: none; }
.pd-task b { display: block; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pd-sub { display: flex; align-items: center; gap: 6px; font-size: 12px; color: rgb(var(--d-400)); }
.pd-sub i { width: 7px; height: 7px; border-radius: 2px; background: var(--c); flex: 0 0 auto; }
.pd-due { flex: 0 0 auto; font-size: 12px; font-weight: 600; color: rgb(var(--d-400)); font-variant-numeric: tabular-nums; }
.pd-due.late { color: #f0506e; }
.pd-who li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid rgb(var(--d-700)); }
.pd-who li:first-child { border-top: 0; padding-top: 0; }
.pd-who b { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pd-who li > span:last-child { font-size: 12.5px; color: rgb(var(--d-400)); font-variant-numeric: tabular-nums; }
.pd-nobody { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 99px; font-size: 12px; font-weight: 700; color: rgb(var(--d-400)); border: 1px dashed rgb(var(--d-600)); }

/* ── Visual Business: ritmo em 2D no lugar da estrada 3D ─────── */
.biz-pace { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 28px 40px; align-items: center; padding: 26px 28px; }
.biz-k { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); }
.biz-title { margin-top: 8px; font-family: 'Bricolage Grotesque', Geist, ui-sans-serif, system-ui, sans-serif; font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.015em; color: rgb(var(--ink-strong)); }
.biz-title.behind { color: #e5484d; }
.biz-lead { margin-top: 8px; max-width: 46ch; font-size: 14.5px; line-height: 1.55; color: rgb(var(--d-300)); }
.biz-note { margin-top: 10px; font-size: 12.5px; color: rgb(var(--d-400)); }
.biz-meters { display: grid; gap: 22px; }
.biz-meter-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 13px; font-weight: 600; color: rgb(var(--d-300)); }
.biz-meter-head b { font-size: 18px; font-weight: 800; color: rgb(var(--ink-strong)); }
.biz-track { margin-top: 8px; height: 10px; border-radius: 99px; overflow: hidden; background: rgb(var(--d-700)); }
.biz-track i { display: block; height: 100%; border-radius: inherit; transition: width 0.5s ease; }
.biz-track i.time { background: rgb(var(--d-400)); }
.biz-track i.work { background: rgb(var(--accent-500)); }
.biz-track i.work.behind { background: #e5484d; }
.biz-meter-foot { margin-top: 8px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; color: rgb(var(--d-400)); font-variant-numeric: tabular-nums; }
.biz-chip { padding: 2px 9px; border-radius: 99px; font-weight: 700; color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.12); }
.biz-chip.behind { color: #e5484d; background: rgb(229 72 77 / 0.12); }
.biz-empty { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px; }
@media (max-width: 1100px) { .biz-pace { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .biz-track i { transition: none; } }

/* Celular: os dados da esfera em lista */
.biz-facts { display: grid; gap: 10px; padding: 0 24px 24px; }
@media (min-width: 640px) { .biz-facts { padding: 0 32px 32px; grid-template-columns: 1fr 1fr; } }
@media (min-width: 1024px) { .biz-facts { padding: 32px; grid-template-columns: 1fr; } }
.biz-facts li { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-800) / 0.6); font-size: 14px; color: rgb(var(--d-300)); }
.biz-facts li strong { font-weight: 700; color: rgb(var(--ink-strong)); }
.biz-facts-ico { display: grid; place-items: center; width: 22px; height: 22px; flex: 0 0 auto; }
.biz-facts-ico :deep(svg) { width: 22px; height: 22px; }
</style>
