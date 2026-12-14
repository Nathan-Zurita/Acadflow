<template>
  <div class="space-y-4 stagger-in">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">Kanban</h1>
        <p class="text-dark-400 text-sm">{{ store.tasks.length }} tarefa{{ store.tasks.length !== 1 ? 's' : '' }}</p>
        <!-- Contagem regressiva da entrega -->
        <DeadlineCountdown v-if="!business" compact class="mt-2" :phase="dlPhase" :label="dlLabel" :parts="dlParts" />
      </div>
      <!-- Quem do grupo está no projeto agora -->
      <OnlineAvatars :members="presence.members.value" :me-id="presence.meId" class="order-last sm:order-none" />
      <div class="flex items-center gap-2 sm:gap-3 flex-wrap">
        <div
          v-if="isLeader && pendingApprovals > 0"
          class="flex items-center gap-2 text-xs text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 rounded-xl px-3 py-2"
        >
          <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
          </svg>
          {{ pendingApprovals }} aguardando aprovação
        </div>

        <button v-if="isLeader && store.tasks.length" type="button" @click="openRoulette(null)"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-dark-800/70 hover:bg-dark-700/70 text-dark-200 border border-dark-700 transition-colors"
          title="Sortear quem pega uma tarefa">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 3v9l6.4 6.4M12 12 5.6 18.4M12 12H3" />
          </svg>
          {{ business ? 'Sortear responsável' : 'Roleta' }}
        </button>
        <button @click="showAi = true"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-accent-600/15 hover:bg-accent-600/25 text-accent-300 border border-accent-500/30 transition-colors">
          Gerar tarefas com IA
        </button>
        <button @click="showCreate = true" class="btn-primary">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
          Nova Tarefa
        </button>
      </div>
    </div>

    <!-- Visual Business: resumo 2D do projeto (progresso, prazo e próximos passos) no lugar da esfera -->
    <ProjectPulse
      v-if="business" :tasks="store.tasks" :project-id="projectId" :deadline="currentProject?.id === projectId ? currentProject.deadline : null"
      :phase="dlPhase" :label="dlLabel" @open="openTask"
    />

    <!-- Filtros -->
    <div class="space-y-3">
      <!-- Search (100% da largura) -->
      <div class="relative w-full">
        <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input aria-label="Buscar tarefas"
          v-model="filterSearchInput"
          placeholder="Buscar tarefas..."
          class="w-full text-sm bg-dark-800 border border-dark-700 rounded-xl pl-9 pr-3 py-2 text-dark-200 placeholder-dark-600 focus:outline-none focus:border-accent-500"
        />
      </div>

      <!-- Prioridade + Membro (50% cada) -->
      <div class="grid grid-cols-2 gap-2">
        <select aria-label="Filtrar por prioridade" v-model="filterPriority" class="w-full text-sm bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-dark-300 focus:outline-none focus:border-accent-500">
          <option value="">Prioridade</option>
          <option value="urgent">Urgente</option>
          <option value="high">Alta</option>
          <option value="medium">Média</option>
          <option value="low">Baixa</option>
        </select>
        <select aria-label="Filtrar por membro" v-model="filterAssignee" class="w-full text-sm bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-dark-300 focus:outline-none focus:border-accent-500">
          <option value="">Membro</option>
          <option v-for="m in currentProject?.members ?? []" :key="m.id" :value="m.id">{{ m.name.split(' ')[0] }}</option>
        </select>
      </div>

      <!-- Filtros rápidos de urgência + limpar -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="qf in quickFilters" :key="qf.value"
          @click="filterQuick = filterQuick === qf.value ? '' : qf.value"
          :class="['text-xs px-2.5 py-1.5 rounded-lg border transition-colors',
            filterQuick === qf.value
              ? qf.activeClass
              : 'border-dark-700 text-dark-400 hover:text-dark-200 hover:border-dark-600']">
          {{ qf.label }}
        </button>
        <button
          v-if="filterSearchInput || filterPriority || filterAssignee || filterQuick"
          @click="filterSearchInput = ''; filterSearch = ''; filterPriority = ''; filterAssignee = ''; filterQuick = ''"
          class="text-xs text-dark-500 hover:text-dark-300 px-2 py-1.5 rounded-lg hover:bg-dark-700 transition-colors ml-auto"
        >Limpar</button>
      </div>
    </div>
    <p v-if="!selectedTask && !showCreate" class="hidden lg:block text-[10px] text-dark-600">Pressione <kbd class="px-1 py-0.5 rounded bg-dark-700 text-dark-400 font-mono">N</kbd> para nova tarefa</p>

    <!-- Celular: abas das colunas (uma coluna por vez, deslizando) -->
    <div class="kb-pager sm:hidden" role="tablist" aria-label="Colunas do Kanban">
      <span class="kb-pager-glow" :style="pagerGlow" aria-hidden="true" />
      <button
        v-for="(col, i) in columns" :key="col.status" :ref="el => { pagerEls[i] = el as HTMLElement | null }"
        type="button" role="tab" class="kb-pager-tab" :class="{ on: activeCol === i }" :aria-selected="activeCol === i"
        @click="goToColumn(i)"
      >
        {{ col.label }}<span class="kb-pager-n">{{ (board[col.status] ?? []).length }}</span>
      </button>
    </div>

    <!-- Board -->
    <div ref="boardRef" class="kanban-board min-h-[60vh]" :class="{ 'kb-final': ['final', 'today', 'late'].includes(dlPhase) }" style="-webkit-overflow-scrolling:touch" @pointermove="shareCursor" @pointerleave="presence.sendCursor(null)" @click.capture="swallowClick" @scroll.passive="onBoardScroll">
      <KanbanColumn
        v-for="col in columns" :key="col.status"
        :column="col"
        :columns="columns"
        :tasks="board[col.status] ?? []"
        :project-id="projectId"
        :is-leader="isLeader"
        @task-click="openTask"
        @task-delete="deleteTask"
        @task-nudge="nudgeTask"
        @quick-add="handleQuickAdd(col.status)"
        @status-change="handleStatusChange"
        @approval-change="handleApprovalChange"
        :dragging-id="drag?.task.id ?? null"
        @card-down="onCardDown"
      />
    </div>

    <TaskModal
      v-if="showCreate || selectedTask"
      :project-id="projectId"
      :task="selectedTask ?? undefined"
      :default-status="createStatus"
      :is-leader="isLeader"
      :columns="columns"
      @close="closeModal"
      @saved="onTaskSaved"
      @roulette="t => { closeModal(); openRoulette(t.id) }"
    />

    <!-- Roleta 3D: o líder gira; quem está online assiste ao vivo -->
    <RouletteModal
      v-if="rouletteOpen || rouletteWatch"
      :key="rouletteWatch ? `w-${rouletteWatch.th0}` : 'spin'"
      :project-id="projectId"
      :members="currentProject?.members ?? []"
      :tasks="store.tasks"
      :initial-task-id="rouletteTaskId"
      :watch="rouletteWatch"
      :online-count="presence.others.value.length"
      :broadcast="presence.sendRoulette"
      :columns="columns"
      :project-name="currentProject?.name"
      @close="rouletteOpen = false; rouletteWatch = null"
    />

    <AiPlanModal
      v-if="showAi"
      :project-id="projectId"
      @close="showAi = false"
      @created="onAiCreated"
    />

    <!-- Cursores dos colegas ao vivo -->
    <LiveCursors :cursors="presence.cursors.value" :board="boardRef" />

    <!-- Mini-esfera do projeto: recebe as partículas das tarefas concluídas (fora do visual Business) -->
    <ProjectHud
      v-if="!business"
      ref="hudRef" :done="doneCount" :total="store.tasks.length" :overdue="overdueCount"
      :urgency="urgency" :mood="mascotMood" :late="dlPhase === 'late'" :countdown="hudCountdown" :deadline-label="dlPhase === 'none' || dlPhase === 'calm' || dlPhase === 'done' ? '' : dlLabel"
      :to="`/projects/${projectId}`"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { trackEvent } from '@/analytics'
import { undoableDelete } from '@/composables/useUndoDelete'
import { useRealtime } from '@/composables/useRealtime'
import { confetti } from '@/components/orb/confetti'
import ProjectHud from '@/components/orb/ProjectHud.vue'
import ProjectPulse from '@/components/business/ProjectPulse.vue'
import { useBusinessUi } from '@/composables/useBusinessUi'
import RouletteModal from '@/components/tasks/RouletteModal.vue'
import type { MascotMood } from '@/components/orb/mascot'
import DeadlineCountdown from '@/components/orb/DeadlineCountdown.vue'
import { useDeadline } from '@/composables/useDeadline'
import { useDeadlineMood } from '@/composables/useDeadlineMood'
import OnlineAvatars from '@/components/presence/OnlineAvatars.vue'
import LiveCursors from '@/components/presence/LiveCursors.vue'
import { useProjectPresence, type RouletteWhisper } from '@/composables/useProjectPresence'
import { checkAchievements } from '@/components/achievements/achievements'
import { tasksApi, columnsApi } from '@/api/projects'
import type { Task, TaskStatus, KanbanColumnDef } from '@/types'
import KanbanColumn from '@/components/kanban/KanbanColumn.vue'
import TaskModal from '@/components/tasks/TaskModal.vue'
import AiPlanModal from '@/components/tasks/AiPlanModal.vue'

const route         = useRoute()
const router        = useRouter()
const store         = useTasksStore()
const projectsStore = useProjectsStore()
const authStore     = useAuthStore()
const toast         = useToast()
const realtime      = useRealtime()
const projectId     = Number(route.params.id)

const { currentProject } = storeToRefs(projectsStore)
// Visual profissional (projeto de dono no Business): resumo 2D, sem esfera, mascote nem confete
const business = useBusinessUi()

// Contagem regressiva da entrega: relógio no cabeçalho, mini-esfera agitada e fundo quente
const { phase: dlPhase, urgency, fractionLeft, parts: dlParts, label: dlLabel } = useDeadline(
  computed(() => (currentProject.value?.id === projectId ? currentProject.value.deadline : null)),
  computed(() => currentProject.value?.created_at),
  computed(() => store.tasks.length > 0 && store.tasks.every(t => t.status === 'done')),
)
const hudCountdown = computed(() => (dlPhase.value === 'none' || dlPhase.value === 'done' ? null : fractionLeft.value))
useDeadlineMood(projectId, computed(() => currentProject.value?.name), dlPhase, urgency)

const showCreate   = ref(false)
const showAi       = ref(false)
const createStatus = ref<TaskStatus>('backlog')
const selectedTask = ref<Task | null>(null)

// filtros
const filterSearchInput = ref('')
const filterSearch      = ref('')
const filterPriority    = ref('')
const filterAssignee    = ref<number | ''>('')
const filterQuick       = ref('')

const quickFilters = [
  { value: 'overdue', label: 'Atrasadas', activeClass: 'bg-red-500/15 border-red-500/30 text-red-400' },
  { value: 'today',   label: 'Hoje',      activeClass: 'bg-amber-500/15 border-amber-500/30 text-amber-400' },
  { value: 'week',    label: 'Essa semana', activeClass: 'bg-green-500/15 border-green-500/30 text-green-400' },
]

let searchDebounce: ReturnType<typeof setTimeout> | null = null
watch(filterSearchInput, (val) => {
  if (searchDebounce) clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => { filterSearch.value = val }, 250)
})

const isLeader = computed(() => {
  if (!currentProject.value) return false
  if (currentProject.value.is_owner) return true
  const uid = authStore.user?.id
  return currentProject.value.members.some(m => m.id === uid && m.role === 'leader')
})

const pendingApprovals = computed(() =>
  store.tasks.filter(t => t.approval_status === 'pending' || (t.status === 'review' && !t.approval_status)).length
)

// Colunas do Kanban — carregadas da API (configuráveis por projeto).
// Fallback com as 5 padrão enquanto a requisição não retorna.
const columns = ref<KanbanColumnDef[]>([
  { status: 'backlog',     label: 'Backlog',      color: 'text-slate-400' },
  { status: 'pending',     label: 'Pendente',     color: 'text-yellow-400' },
  { status: 'in_progress', label: 'Em andamento', color: 'text-blue-400' },
  { status: 'review',      label: 'Revisão',      color: 'text-purple-400' },
  { status: 'done',        label: 'Concluída',    color: 'text-emerald-400' },
])

async function loadColumns() {
  try {
    const { data } = await columnsApi.list(projectId)
    if (data.length) {
      columns.value = data.map(c => ({ status: c.key, label: c.label, color: c.color }))
      // Garante uma chave no board para cada coluna.
      for (const col of columns.value) {
        if (!board[col.status]) board[col.status] = []
      }
    }
  } catch { /* mantém o fallback padrão */ }
}

const filteredTasks = computed(() => {
  let tasks = store.tasks
  if (filterSearch.value.trim()) {
    const q = filterSearch.value.toLowerCase()
    tasks = tasks.filter(t => t.title.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q))
  }
  if (filterPriority.value) {
    tasks = tasks.filter(t => t.priority === filterPriority.value)
  }
  if (filterAssignee.value) {
    tasks = tasks.filter(t =>
      t.assignees?.some(a => a.id === filterAssignee.value) || t.assignee?.id === filterAssignee.value
    )
  }
  if (filterQuick.value === 'overdue') {
    tasks = tasks.filter(t => t.due_date && new Date(t.due_date + 'T23:59:59') < new Date())
  } else if (filterQuick.value === 'today') {
    tasks = tasks.filter(t => {
      if (!t.due_date) return false
      return new Date(t.due_date + 'T23:59:59').toDateString() === new Date().toDateString()
    })
  } else if (filterQuick.value === 'week') {
    tasks = tasks.filter(t => {
      if (!t.due_date) return false
      const diff = (new Date(t.due_date + 'T23:59:59').getTime() - Date.now()) / 86400000
      return diff >= 0 && diff <= 7
    })
  }
  return tasks
})

const filteredByStatus = computed(() => {
  const map: Partial<Record<TaskStatus, Task[]>> = {}
  for (const col of columns.value) {
    map[col.status] = filteredTasks.value
      .filter(t => t.status === col.status)
      .sort((a, b) => a.position - b.position)
  }
  return map
})

// Espelho mutável do board para o vuedraggable. É reconstruído a partir do
// estado canônico (store.tasks) sempre que ele muda — inclusive via WebSocket.
const board = reactive<Record<TaskStatus, Task[]>>({
  backlog: [], pending: [], in_progress: [], review: [], done: [],
})

watch(filteredByStatus, (val) => {
  for (const col of columns.value) {
    board[col.status] = (val[col.status] ?? []).slice()
  }
}, { immediate: true })

// ── Tempo real do board (com fallback de polling se o Reverb estiver off) ──
let pollInterval: ReturnType<typeof setInterval> | null = null

function startPolling() {
  if (pollInterval) return
  pollInterval = setInterval(async () => {
    if (!document.hidden && !selectedTask.value && !showCreate.value) {
      await store.fetchTasks(projectId)
    }
  }, 15000)
}

function stopPolling() {
  if (pollInterval) { clearInterval(pollInterval); pollInterval = null }
}

function onVisibilityChange() {
  if (document.hidden) stopPolling()
  else { store.fetchTasks(projectId); startPolling() }
}

function onTaskChanged(e: { action: string; payload: any }) {
  if (e.action === 'created' || e.action === 'updated') store.upsertTask(e.payload as Task)
  else if (e.action === 'deleted') store.removeTask(e.payload.id)
  else if (e.action === 'reordered') store.applyReorder(e.payload.tasks)
}

function onKeyDown(e: KeyboardEvent) {
  if (
    e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
    !(e.target instanceof HTMLInputElement) &&
    !(e.target instanceof HTMLTextAreaElement) &&
    !(e.target instanceof HTMLSelectElement)
  ) {
    // No Kanban, "n" cria tarefa: impede o atalho global (paleta) de abrir junto.
    e.preventDefault()
    e.stopPropagation()
    showCreate.value = true
  }
}

// ── Auto-scroll do quadro ao arrastar perto das bordas da tela ──
// Implementação própria (o autoscroll nativo do SortableJS é pouco confiável).
// Rastreamos o ponteiro em listeners na FASE DE CAPTURA em window (disparam
// antes de qualquer handler do SortableJS e não podem ser bloqueados), e um
// laço de rAF rola o quadro na horizontal e o container de scroll vertical.
const boardRef = ref<HTMLElement | null>(null)

// ── Celular: uma coluna por vez. As abas acompanham o deslizar e levam à coluna. ──
const activeCol = ref(0)
const pagerEls = ref<(HTMLElement | null)[]>([])
const pagerGlow = ref<Record<string, string | number>>({ opacity: 0 })
function updateGlow() {
  const el = pagerEls.value[activeCol.value]
  pagerGlow.value = el ? { width: `${el.offsetWidth}px`, transform: `translateX(${el.offsetLeft}px)` } : { opacity: 0 }
}
watch([activeCol, () => columns.value.length], () => nextTick(updateGlow))
onMounted(() => nextTick(updateGlow))
function colEls(): HTMLElement[] {
  return Array.from(boardRef.value?.querySelectorAll<HTMLElement>(':scope > [data-col-status]') ?? [])
}
function onBoardScroll() {
  const board = boardRef.value
  const cols = colEls()
  if (!board || !cols.length) return
  const mid = board.scrollLeft + board.clientWidth / 2
  let best = 0
  cols.forEach((c, i) => { if (Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(cols[best].offsetLeft + cols[best].offsetWidth / 2 - mid)) best = i })
  if (best !== activeCol.value) {
    activeCol.value = best
    navigator.vibrate?.(6)
    pagerEls.value[best]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }
}
function goToColumn(i: number) {
  const col = colEls()[i]
  if (!col || !boardRef.value) return
  const pad = parseFloat(getComputedStyle(boardRef.value).paddingLeft) || 0
  boardRef.value.scrollTo({ left: col.offsetLeft - pad, behavior: 'smooth' })
}
let dragRAF: number | null = null
let isDragging = false
let ptrX = -1        // -1 = posição ainda desconhecida (evita rolagem espúria)
let ptrY = -1
let vScroller: HTMLElement | null = null

const H_EDGE = 110   // distância (px) da borda horizontal para começar a rolar
const V_EDGE = 90    // idem, vertical
const SCROLL_MAX = 28 // velocidade máxima (px/frame)
const CAP = { capture: true, passive: true } as const

function readPointer(e: PointerEvent | TouchEvent | MouseEvent | DragEvent) {
  const t = (e as TouchEvent).touches?.[0] ?? (e as TouchEvent).changedTouches?.[0]
  const x = t ? t.clientX : (e as PointerEvent).clientX
  const y = t ? t.clientY : (e as PointerEvent).clientY
  if (typeof x === 'number' && !Number.isNaN(x)) ptrX = x
  if (typeof y === 'number' && !Number.isNaN(y)) ptrY = y
}

function edgeSpeed(dist: number, edge: number) {
  return Math.ceil(Math.min(1, Math.max(0, edge - dist) / edge) * SCROLL_MAX)
}

// O quadro rolou com o ponteiro parado na borda: recalcula onde o cartão cai
function syntheticMove() {
  if (ptrX >= 0) trackDrop(ptrX, ptrY)
}

/* ── Arrastar cartões (o mesmo jeito do Kanban da página inicial) ───────
   Enquanto arrasta, nada pula: o cartão pego fica apagado no lugar, uma cópia
   segue o ponteiro e uma linha mostra onde ele vai cair. Ao soltar, a cópia
   desliza até a vaga e a coluna se acomoda numa animação só. No toque,
   segurar um instante pega o cartão (antes disso, mexer o dedo rola a tela). */
interface CardDrag { task: Task; active: boolean; ox: number; oy: number; ghost: HTMLElement | null; from: TaskStatus }
const drag = ref<CardDrag | null>(null)
// A vaga é acompanhada fora do Vue (linha e destaque mexidos direto no DOM):
// mudar estado reativo a cada movimento redesenhava o Kanban inteiro e pesava.
let dropCol: TaskStatus | null = null
let dropBefore: number | null = null
let dropList: HTMLElement | null = null
let dropLine: HTMLElement | null = null
let suppressClick = false

function clearDrop() {
  dropList?.classList.remove('kanban-list-over')
  dropLine?.remove()
  dropCol = null; dropBefore = null; dropList = null; dropLine = null
}

function moveGhost(x: number, y: number) {
  const d = drag.value
  // Mesma pegada da página inicial: a cópia segue o ponteiro levemente inclinada, sem balançar
  if (d?.ghost) d.ghost.style.transform = `translate(${x - d.ox}px, ${y - d.oy}px) rotate(2.5deg)`
}

function trackDrop(x: number, y: number) {
  const d = drag.value
  if (!d?.active) return
  const hit = document.elementFromPoint(x, y) as HTMLElement | null
  const colEl = hit?.closest<HTMLElement>('[data-col-status]')
  if (!colEl || !boardRef.value?.contains(colEl)) { clearDrop(); return }
  const list = colEl.querySelector<HTMLElement>('.kanban-list')!
  const cards = [...list.querySelectorAll<HTMLElement>('[data-task-id]')].filter(el => Number(el.dataset.taskId) !== d.task.id)
  const after = cards.find(el => { const b = el.getBoundingClientRect(); return y < b.top + b.height / 2 })
  const lr = list.getBoundingClientRect()
  const top = after ? after.getBoundingClientRect().top - lr.top - 5
    : cards.length ? cards[cards.length - 1].getBoundingClientRect().bottom - lr.top + 3 : 6
  dropCol = colEl.dataset.colStatus as TaskStatus
  dropBefore = after ? Number(after.dataset.taskId) : null
  // Linha e destaque: mexidos direto, só quando a coluna muda (e a linha só sobe/desce)
  if (dropList !== list) {
    dropList?.classList.remove('kanban-list-over')
    list.classList.add('kanban-list-over')
    dropList = list
    if (!dropLine) { dropLine = document.createElement('div'); dropLine.className = 'kanban-drop-line' }
    list.appendChild(dropLine)
  }
  dropLine!.style.top = `${top}px`
}

function beginDrag(card: HTMLElement, task: Task, x: number, y: number) {
  const r = card.getBoundingClientRect()
  // A cópia que segue o ponteiro fica no body (fora do scroll e das transformações do quadro)
  const ghost = card.cloneNode(true) as HTMLElement
  ghost.removeAttribute('data-task-id')
  ghost.classList.remove('kanban-place')
  ghost.classList.add('kanban-ghost-card')
  ghost.style.cssText = `position:fixed;left:0;top:0;width:${r.width}px;margin:0;z-index:80;pointer-events:none;`
  document.body.appendChild(ghost)
  drag.value = { task, active: true, ox: x - r.left, oy: y - r.top, ghost, from: task.status }
  moveGhost(x, y)
  trackDrop(x, y)
  onDragStart(task.id)
}

function onCardDown(e: PointerEvent, task: Task) {
  if (e.button !== 0 || drag.value) return
  if ((e.target as HTMLElement).closest('.kanban-no-drag, select, button, textarea, input, a, option, label')) return
  const card = (e.currentTarget as HTMLElement | null) ?? (e.target as HTMLElement).closest<HTMLElement>('[data-task-id]')
  if (!card) return
  const x0 = e.clientX, y0 = e.clientY, pid = e.pointerId
  let lx = x0, ly = y0
  let hold: ReturnType<typeof setTimeout> | null = null

  // Só o ponteiro que pegou o cartão conduz o arraste (outro dedo/mouse não interfere)
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== pid) return
    lx = ev.clientX; ly = ev.clientY
    if (e.pointerType === 'touch') {
      if (hold) { if (Math.abs(lx - x0) + Math.abs(ly - y0) > 8) stop(false); return }
    } else if (!drag.value) {
      if (Math.abs(lx - x0) + Math.abs(ly - y0) < 5) return
      beginDrag(card, task, x0, y0)
    }
    ptrX = lx; ptrY = ly
    moveGhost(lx, ly)
    trackDrop(lx, ly)
  }
  const up = (ev: PointerEvent) => { if (ev.pointerId === pid) stop(true) }
  const cancel = (ev: PointerEvent) => { if (ev.pointerId === pid) stop(false) }
  const stop = (drop: boolean) => {
    if (hold) clearTimeout(hold)
    hold = null
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel)
    if (drag.value?.active) { suppressClick = true; setTimeout(() => { suppressClick = false }, 0) }
    void finishDrag(drop)
  }

  if (e.pointerType === 'touch') {
    hold = setTimeout(() => { hold = null; navigator.vibrate?.(12); beginDrag(card, task, lx, ly) }, 320)
  } else {
    e.preventDefault()
  }
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cancel)
}

// No toque, enquanto um cartão é arrastado a página não rola
const blockTouchScroll = (e: TouchEvent) => { if (drag.value?.active) e.preventDefault() }
onMounted(() => addEventListener('touchmove', blockTouchScroll, { passive: false }))
onUnmounted(() => { removeEventListener('touchmove', blockTouchScroll); drag.value?.ghost?.remove() })

// Depois de arrastar, o clique de soltar não abre a tarefa
function swallowClick(e: MouseEvent) {
  if (suppressClick) { e.stopPropagation(); e.preventDefault(); suppressClick = false }
}

async function finishDrag(drop: boolean) {
  const d = drag.value
  if (!d) return
  const target = drop && d.active ? dropCol : null
  const before = dropBefore
  clearDrop()
  if (target) {
    // Move no espelho do quadro e salva (status e posição de todas as colunas)
    for (const col of columns.value) {
      const i = board[col.status]?.findIndex(t => t.id === d.task.id) ?? -1
      if (i >= 0) board[col.status].splice(i, 1)
    }
    const list = board[target] ?? (board[target] = [])
    const at = before != null ? list.findIndex(t => t.id === before) : -1
    list.splice(at < 0 ? list.length : at, 0, d.task)
    scheduleBoardPersist()
  }
  onDragEnd()
  // Como na página inicial: a cópia some na hora e o cartão "brota" na vaga
  // (outra coluna) ou desliza até ela (mesma coluna), pelas animações da lista.
  d.ghost?.remove()
  drag.value = null
}

function autoScrollFrame() {
  if (!isDragging) { dragRAF = null; return }
  if (ptrX >= 0) {
    const board = boardRef.value
    const vw = window.innerWidth
    let moved = false
    if (board) {
      let dx = 0
      if (ptrX < H_EDGE)           dx = -edgeSpeed(ptrX, H_EDGE)
      else if (ptrX > vw - H_EDGE) dx = edgeSpeed(vw - ptrX, H_EDGE)
      if (dx) { board.scrollLeft += dx; moved = true }
    }
    if (vScroller) {
      const r = vScroller.getBoundingClientRect()
      let dy = 0
      if (ptrY < r.top + V_EDGE)         dy = -edgeSpeed(ptrY - r.top, V_EDGE)
      else if (ptrY > r.bottom - V_EDGE) dy = edgeSpeed(r.bottom - ptrY, V_EDGE)
      if (dy) { vScroller.scrollTop += dy; moved = true }
    }
    if (moved) syntheticMove()
  }
  dragRAF = requestAnimationFrame(autoScrollFrame)
}


/* ── Presença ao vivo: meu cursor e o cartão que estou arrastando ── */
const presence = useProjectPresence(projectId)

// Roleta: o líder abre pelo cabeçalho ou pela tarefa; o giro de um colega abre aqui para assistir
const rouletteOpen = ref(false)
const rouletteTaskId = ref<number | null>(null)
const rouletteWatch = ref<RouletteWhisper | null>(null)
function openRoulette(taskId: number | null) {
  rouletteTaskId.value = taskId
  rouletteWatch.value = null
  rouletteOpen.value = true
}
// Cutucão: o cartão treme (aqui e para quem está online); quem foi cutucado vê o mascote se assustar
function shakeCard(taskId: number, label: string) {
  const el = boardRef.value?.querySelector<HTMLElement>(`[data-task-id="${taskId}"]`)
  if (!el) return
  el.dataset.nudgeBy = label
  el.classList.remove('card-nudged'); void el.offsetWidth; el.classList.add('card-nudged')
  setTimeout(() => el.classList.remove('card-nudged'), 1700)
}
async function nudgeTask(task: Task) {
  const people = (task.assignees?.length ? task.assignees : task.assignee ? [task.assignee] : []).filter(p => p.id !== presence.meId)
  try {
    await tasksApi.nudge(projectId, task.id)
    shakeCard(task.id, 'Você cutucou')
    toast.success(`Cutucão enviado para ${people.map(p => p.name.split(' ')[0]).join(', ')}!`)
    presence.sendNudge(task.id, people.map(p => p.id))
  } catch (e: any) {
    toast.info(e?.response?.data?.message ?? 'Não foi possível cutucar agora.')
  }
}
presence.onNudge(p => {
  const first = p.byName.split(' ')[0]
  shakeCard(p.taskId, `${first} cutucou`)
  if (!p.targets.includes(presence.meId)) return
  // Sem mascote no visual Business: o aviso chega como notificação na tela
  if (business.value) toast.info(`${first} pediu atenção para uma tarefa sua.`)
  else hudRef.value?.surprise(`${first} te cutucou!`)
})

presence.onRoulette(p => {
  if (rouletteOpen.value) return // já estou com a minha roleta aberta
  rouletteWatch.value = p
})
function shareCursor(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  // Cursores ao vivo só no plano pago do dono do grupo (gastam muitas mensagens).
  if (currentProject.value?.live_cursors === false) return
  const col = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-col-status]')
  if (!col) { presence.sendCursor(null); return }
  const r = col.getBoundingClientRect()
  presence.sendCursor(col.dataset.colStatus ?? null, (e.clientX - r.left) / r.width, e.clientY - r.top)
}

function onDragStart(draggedId: number) {
  isDragging = true
  presence.sendDrag(draggedId)
  ptrX = -1; ptrY = -1
  vScroller = boardRef.value?.closest('main') ?? null
  // desliga o scroll-snap durante o arraste para o autoscroll ficar suave
  if (boardRef.value) boardRef.value.style.scrollSnapType = 'none'
  window.addEventListener('pointermove', readPointer, CAP)
  window.addEventListener('touchmove', readPointer, CAP)
  window.addEventListener('mousemove', readPointer, CAP)
  window.addEventListener('dragover', readPointer, CAP)
  if (dragRAF == null) dragRAF = requestAnimationFrame(autoScrollFrame)
}

function onDragEnd() {
  if (isDragging) presence.sendDrag(null)
  isDragging = false
  if (dragRAF != null) { cancelAnimationFrame(dragRAF); dragRAF = null }
  if (boardRef.value) boardRef.value.style.scrollSnapType = ''
  window.removeEventListener('pointermove', readPointer, CAP)
  window.removeEventListener('touchmove', readPointer, CAP)
  window.removeEventListener('mousemove', readPointer, CAP)
  window.removeEventListener('dragover', readPointer, CAP)
}

onMounted(async () => {
  store.fetchTasks(projectId)
  loadColumns()
  if (!currentProject.value || currentProject.value.id !== projectId) {
    await projectsStore.fetchProject(projectId)
  }
  document.addEventListener('keydown', onKeyDown)
  // "Nova tarefa" do + do celular (aqui mesmo ou vindo de outra tela com ?nova=1)
  window.addEventListener('acadflow:new-task', openNewTask)
  if (route.query.nova) {
    openNewTask()
    router.replace({ query: { ...route.query, nova: undefined } })
  }
  // Vindo de um aviso, do "Hoje" ou da conversa (?tarefa=ID): abre a tarefa quando carregar.
  const wanted = Number(route.query.tarefa)
  if (wanted) {
    router.replace({ query: { ...route.query, tarefa: undefined } })
    let found = false
    const stop = watch(() => store.tasks, list => {
      const t = !found && list.find(x => x.id === wanted)
      if (t) { found = true; selectedTask.value = t }
    }, { immediate: true })
    setTimeout(() => stop(), 8000)
  }

  if (realtime.enabled) {
    realtime.privateChannel(`project.${projectId}`)?.listen('.task.changed', onTaskChanged)
  } else {
    startPolling()
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
})

onUnmounted(() => {
  stopPolling()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('acadflow:new-task', openNewTask)
  onDragEnd() // garante remoção dos listeners de autoscroll e do rAF
  // useRealtime sai dos canais automaticamente no onUnmounted
})

// ── Persistência da ordenação manual (drag) ──
let persistTimer: ReturnType<typeof setTimeout> | null = null

function scheduleBoardPersist() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(persistBoard, 60)
}

function persistBoard() {
  const celebrated: number[] = []
  const updates: Array<{ id: number; status: TaskStatus; position: number }> = []
  // Com filtro ativo o board só tem as tarefas visíveis: as ocultas entram
  // depois delas, na ordem atual, para as posições não colidirem.
  const visibleIds = new Set(columns.value.flatMap(c => (board[c.status] ?? []).map(t => t.id)))
  for (const col of columns.value) {
    const hidden = store.tasks
      .filter(t => t.status === col.status && !visibleIds.has(t.id))
      .sort((a, b) => a.position - b.position)
    ;[...board[col.status], ...hidden].forEach((task, index) => {
      if (col.status === 'done' && task.status !== 'done') celebrated.push(task.id)
      task.status = col.status
      task.position = index
      updates.push({ id: task.id, status: col.status, position: index })
    })
  }
  if (celebrated.length) celebrate(celebrated[0])
  if (updates.length) {
    tasksApi.reorder(projectId, updates)
      .then(() => celebrated.forEach(() => trackEvent('task_completed', { entity_type: 'task', completion_method: 'kanban_drag' })))
      .catch(() => toast.error('Erro ao salvar a ordem.'))
  }
}

async function handleStatusChange(task: Task, status: TaskStatus) {
  const st = store.tasks.find(t => t.id === task.id)
  if (!st) return
  const newPos = store.tasks.filter(t => t.status === status && t.id !== task.id).length
  const finished = status === 'done' && st.status !== 'done'
  st.status = status
  st.position = newPos
  if (finished) { await nextTick(); celebrate(task.id) }
  try {
    await tasksApi.reorder(projectId, [{ id: task.id, status, position: newPos }])
    if (finished) trackEvent('task_completed', { entity_type: 'task', completion_method: 'kanban_status' })
  } catch {
    toast.error('Erro ao mover tarefa.')
  }
}

function handleApprovalChange(taskId: number, status: string, note?: string) {
  const task = store.tasks.find(t => t.id === taskId)
  if (!task) return
  task.approval_status = status as Task['approval_status']
  task.rejection_note  = note ?? null
}

function deleteTask(task: Task) {
  if (selectedTask.value?.id === task.id) closeModal()
  undoableDelete({
    message: `"${task.title}" excluída.`,
    remove: () => store.removeTask(task.id),
    restore: () => store.upsertTask(task),
    commit: () => tasksApi.delete(projectId, task.id),
    error: 'Não foi possível excluir a tarefa. Ela voltou para o quadro.',
  })
}

function openTask(task: Task) { selectedTask.value = task }

function openNewTask() {
  createStatus.value = columns.value[0]?.status ?? 'backlog'
  showCreate.value = true
}

function handleQuickAdd(status: TaskStatus) {
  createStatus.value = status
  showCreate.value = true
}

function closeModal() {
  showCreate.value = false
  selectedTask.value = null
}

async function onTaskSaved() {
  closeModal()
  if (!realtime.enabled) await store.fetchTasks(projectId)
}

/* ── Comemoração ao concluir ─────────────────────────────────────
   Confete onde a pessoa soltou o cartão; com tudo concluído, uma festa maior. */
const lastPointer = { x: innerWidth / 2, y: innerHeight / 3 }
const trackPointer = (e: PointerEvent) => { lastPointer.x = e.clientX; lastPointer.y = e.clientY }
onMounted(() => addEventListener('pointermove', trackPointer, { passive: true }))
onUnmounted(() => removeEventListener('pointermove', trackPointer))
const hudRef = ref<InstanceType<typeof ProjectHud> | null>(null)
const doneCount = computed(() => store.tasks.filter(t => t.status === 'done').length)
const overdueCount = computed(() => store.tasks.filter(t => t.status !== 'done' && t.is_overdue).length)

// Humor do mascote: feliz (algo concluído nas últimas 24h) > preocupado (atrasadas) > com sono (nada mexe há 3 dias)
const mascotMood = computed<MascotMood>(() => {
  const now = Date.now(), DAY = 86_400_000
  if (store.tasks.some(t => t.status === 'done' && now - new Date(t.updated_at).getTime() < DAY)) return 'happy'
  if (overdueCount.value > 0) return 'worried'
  const lastTouch = Math.max(0, ...store.tasks.map(t => new Date(t.updated_at).getTime()))
  if (store.tasks.length && now - lastTouch > 3 * DAY) return 'sleepy'
  return 'neutral'
})

// Tarefa concluída: o cartão brilha e vira partículas que voam até a esfera
function celebrate(taskId?: number) {
  // Visual Business: sem partículas nem confete; o aviso de "tudo concluído" continua
  if (business.value) {
    setTimeout(() => { void checkAchievements() }, 1400)
    const all = store.tasks
    if (all.length > 1 && all.every(t => t.status === 'done')) toast.success('Todas as tarefas do projeto foram concluídas.')
    return
  }
  const el = taskId != null ? boardRef.value?.querySelector<HTMLElement>(`[data-task-id="${taskId}"]`) : null
  const rect = el?.getBoundingClientRect() ?? new DOMRect(lastPointer.x - 40, lastPointer.y - 20, 80, 40)
  if (el) {
    el.classList.remove('kanban-dissolve'); void el.offsetWidth; el.classList.add('kanban-dissolve')
    el.addEventListener('animationend', () => el.classList.remove('kanban-dissolve'), { once: true })
  }
  if (hudRef.value) hudRef.value.absorb(rect, ['#4ade80', '#7b4dff', '#ff5fa2', '#3ec7ff'])
  else confetti(lastPointer.x, lastPointer.y)
  // Depois que as partículas chegam, confere se alguma conquista foi desbloqueada
  setTimeout(() => { void checkAchievements() }, 1400)
  const all = store.tasks
  if (all.length > 1 && all.every(t => t.status === 'done')) {
    setTimeout(() => confetti(innerWidth / 2, innerHeight / 3, 180), 900)
    toast.success('Todas as tarefas concluídas. Projeto fechado com chave de ouro!')
  }
}

async function onAiCreated() {
  setTimeout(() => { void checkAchievements() }, 2600)
  const before = new Set(store.tasks.map(t => t.id))
  await store.fetchTasks(projectId)
  await nextTick()
  if (business.value) return // as tarefas novas já estão no quadro, sem animação de chegada
  flyCardsIn(store.tasks.filter(t => !before.has(t.id)).map(t => t.id))
  hudRef.value?.surprise()
}

// Tarefas novas da IA: cada cartão voa do centro da tela até o seu lugar
function flyCardsIn(ids: number[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  ids.forEach((id, i) => {
    const el = boardRef.value?.querySelector<HTMLElement>(`[data-task-id="${id}"]`)
    if (!el) return
    el.style.opacity = '0'
    setTimeout(() => {
      const r = el.getBoundingClientRect()
      const ghost = el.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-task-id')
      ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;margin:0;z-index:75;pointer-events:none;opacity:1`
      document.body.appendChild(ghost)
      const sx = innerWidth / 2 - (r.left + r.width / 2), sy = innerHeight / 2 - (r.top + r.height / 2)
      const anim = ghost.animate([
        { transform: `translate(${sx}px, ${sy}px) scale(0.4) rotate(-8deg)`, opacity: 0, filter: 'blur(6px)' },
        { offset: 0.25, opacity: 1, filter: 'blur(0px)' },
        { offset: 0.85, transform: 'translate(0, 0) scale(1.06) rotate(1deg)', opacity: 1 },
        { transform: 'none', opacity: 1, filter: 'blur(0px)' },
      ], { duration: 780, easing: 'cubic-bezier(.2,.8,.2,1)' })
      const land = () => {
        ghost.remove()
        el.style.opacity = ''
        el.classList.add('kanban-land')
        el.addEventListener('animationend', () => el.classList.remove('kanban-land'), { once: true })
      }
      anim.onfinish = land
      anim.oncancel = land
    }, 250 + i * 140)
  })
}
</script>
