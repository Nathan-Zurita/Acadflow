<template>
  <div class="mt">
    <!-- Cabeçalho de uma linha -->
    <header class="mt-head">
      <div class="mt-head-copy">
        <h1>Minhas tarefas</h1>
        <p class="mt-sum">
          <template v-if="loading">Carregando…</template>
          <template v-else>{{ summary }}</template>
        </p>
      </div>
      <button type="button" class="mt-btn primary mt-new" @click="newTask">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        Nova tarefa<kbd>N</kbd>
      </button>
    </header>

    <!-- Ferramentas numa linha: busca, abertas/concluídas e filtros em chips -->
    <div class="mt-tools">
      <label class="mt-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          ref="searchEl" v-model="q" type="search" placeholder="Buscar por tarefa, projeto ou etiqueta"
          aria-label="Buscar tarefas" @keydown.esc="q = ''; searchEl?.blur()"
        >
        <kbd aria-hidden="true">/</kbd>
      </label>

      <div class="mt-seg" role="group" aria-label="Mostrar">
        <button type="button" :aria-pressed="tab === 'abertas'" @click="tab = 'abertas'">
          Abertas <span class="mt-n">{{ loading ? '…' : openTasks.length }}</span>
        </button>
        <button type="button" :aria-pressed="tab === 'concluidas'" @click="tab = 'concluidas'">Concluídas</button>
      </div>

      <span class="mt-chip" :class="{ on: projeto }">
        <select v-model="projeto" aria-label="Filtrar por projeto">
          <option value="">Projeto</option>
          <option v-for="p in projectOptions" :key="p.id" :value="String(p.id)">{{ p.name }}</option>
        </select>
      </span>
      <span v-if="tab === 'abertas'" class="mt-chip" :class="{ on: prazo }">
        <select v-model="prazo" aria-label="Filtrar por prazo">
          <option value="">Prazo</option>
          <option value="atrasadas">Atrasadas</option>
          <option value="hoje">Vencem hoje</option>
          <option value="7dias">Próximos 7 dias</option>
          <option value="sem-prazo">Sem prazo</option>
        </select>
      </span>
      <span class="mt-chip" :class="{ on: prioridade }">
        <select v-model="prioridade" aria-label="Filtrar por prioridade">
          <option value="">Prioridade</option>
          <option value="urgente">Urgente</option>
          <option value="alta">Alta</option>
          <option value="media">Média</option>
          <option value="baixa">Baixa</option>
        </select>
      </span>
      <button v-if="tab === 'abertas'" type="button" class="mt-chip toggle" :class="{ on: revisao }" :aria-pressed="revisao" @click="revisao = !revisao">
        Em revisão
      </button>
      <button v-if="hasFilters" type="button" class="mt-link" @click="clearFilters">Limpar filtros</button>

      <label v-if="tab === 'abertas'" class="mt-group-by">
        <span>Agrupar por</span>
        <select v-model="agrupar" aria-label="Agrupar tarefas por">
          <option value="prazo">Prazo</option>
          <option value="projeto">Projeto</option>
          <option value="status">Status</option>
        </select>
      </label>
    </div>

    <!-- Lista -->
    <section class="mt-card" :aria-busy="loading || loadingDone">
      <div v-if="tab === 'abertas' ? loading : loadingDone && !done.length" class="mt-skel" aria-hidden="true">
        <span v-for="i in 6" :key="i" />
      </div>

      <p v-else-if="loadError" class="mt-error">
        Não foi possível carregar as suas tarefas.
        <button type="button" class="mt-link" @click="reload">Tentar de novo</button>
      </p>

      <!-- Tudo em dia (fora do Business): o troféu animado de sempre -->
      <EmptyState
        v-else-if="celebrate"
        :lottie="trophyData"
        :lottie-size="160"
        :orb="false"
        title="Tudo em dia!"
        description="Você concluiu todas as suas tarefas. Bom trabalho!"
      />

      <!-- Vazios de uma linha -->
      <div v-else-if="!groups.length" class="mt-empty">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></svg>
        <div>
          <b>{{ emptyText.title }}</b>
          <span>{{ emptyText.hint }}</span>
        </div>
        <button v-if="hasFilters" type="button" class="mt-act mt-push" @click="clearFilters">Limpar filtros</button>
        <button v-else-if="tab === 'abertas'" type="button" class="mt-act mt-push" @click="newTask">Nova tarefa</button>
      </div>

      <div v-else ref="listEl" class="mt-groups" @keydown="onListKey">
        <section v-for="g in groups" :key="g.key" class="mt-group" :aria-labelledby="`mt-g-${g.key}`">
          <h2 class="mt-group-head">
            <button
              :id="`mt-g-${g.key}`" type="button" :aria-expanded="!collapsed.has(g.key)" :class="g.tone"
              @click="toggleGroup(g.key)"
            >
              <svg class="mt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
              {{ g.label }}
              <span class="mt-n">{{ g.items.length }}</span>
            </button>
          </h2>

          <template v-if="!collapsed.has(g.key)">
            <p v-if="!g.items.length" class="mt-group-empty">{{ g.empty }}</p>
            <TransitionGroup v-else tag="ul" name="mt-row" class="mt-rows">
              <li
                v-for="t in g.items" :key="t.id" class="mt-row"
                :class="{ done: isDone(t), sel: selected.has(t.id) }" :data-id="t.id"
                @click="onRowClick($event, t)"
              >
                <button
                  type="button" class="mt-check" role="checkbox" :aria-checked="isDone(t)"
                  :aria-label="isDone(t) ? `Reabrir ${t.title}` : `Concluir ${t.title}`"
                  :title="isDone(t) ? 'Reabrir' : 'Concluir'" @click.stop="isDone(t) && tab === 'concluidas' ? reopen(t) : complete(t)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                </button>

                <div class="mt-main">
                  <div class="mt-line">
                    <button type="button" class="mt-title" @click.stop="onTitleClick($event, t)">{{ t.title }}</button>
                    <span v-for="tag in t.tags.slice(0, 2)" :key="tag.id" class="mt-tag" :style="{ '--tag': tag.color }">{{ tag.name }}</span>
                  </div>
                  <p v-if="t.approval_status === 'rejected'" class="mt-sub bad">
                    Reprovada{{ t.rejection_note ? `: ${t.rejection_note}` : '' }}
                  </p>
                  <p v-else-if="inReview(t)" class="mt-sub warn">Em revisão · aguardando aprovação do líder</p>
                  <!-- Telas estreitas: projeto, status e prazo vão para esta linha -->
                  <p class="mt-sub narrow">
                    {{ shortName(t.project.name) }} · {{ statusText(t) }} ·
                    <span :class="dueTone(t)">{{ tab === 'concluidas' ? doneText(t) : dueText(t) }}</span>
                  </p>
                </div>

                <span class="mt-proj c-proj" :title="t.project.name">{{ shortName(t.project.name) }}</span>
                <span class="c-status"><span v-if="tab === 'abertas'" class="mt-pill" :class="{ warn: inReview(t) }">{{ statusText(t) }}</span></span>
                <span class="c-prio">
                  <span v-if="t.priority === 'urgent' || t.priority === 'high'" class="mt-flag" :class="t.priority" :title="`Prioridade ${PRIORITY[t.priority]}`">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
                    <span class="sr-only">Prioridade {{ PRIORITY[t.priority] }}</span>
                  </span>
                </span>
                <span class="c-due">
                  <template v-if="tab === 'concluidas'">
                    <span class="mt-due static" :title="t.completed_at ? fullDate(t.completed_at) : ''">{{ doneText(t) }}</span>
                  </template>
                  <template v-else>
                    <button
                      type="button" class="mt-due" :class="dueTone(t)" :title="t.due_date ? `Entrega: ${fullDate(t.due_date)}. Clique para mudar.` : 'Definir prazo'"
                      :aria-label="`Prazo de ${t.title}: ${dueText(t)}. Mudar prazo`" @click.stop="pickDate($event)"
                    >{{ dueText(t) }}</button>
                    <input
                      type="date" class="mt-date" tabindex="-1" aria-hidden="true" :value="t.due_date ?? ''"
                      @change="setDue(t, ($event.target as HTMLInputElement).value)"
                    >
                  </template>
                </span>
                <button
                  type="button" class="mt-more" aria-haspopup="menu" :aria-expanded="menu?.task.id === t.id"
                  :aria-label="`Mais ações para ${t.title}`" @click.stop="openMenu(t, $event)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
                </button>
              </li>
            </TransitionGroup>
          </template>
        </section>

        <div v-if="tab === 'concluidas' && doneHasMore" class="mt-more-wrap">
          <button type="button" class="mt-act" :disabled="loadingDone" @click="loadDone()">
            {{ loadingDone ? 'Carregando…' : 'Carregar mais' }}
          </button>
        </div>
      </div>
    </section>

    <p class="mt-keys" aria-hidden="true">
      <span><kbd>J</kbd><kbd>K</kbd> navegar</span>
      <span v-if="tab === 'abertas'"><kbd>X</kbd> concluir</span>
      <span><kbd>S</kbd> ou Shift+clique: selecionar</span>
      <span><kbd>Enter</kbd> abrir</span>
      <span><kbd>/</kbd> buscar</span>
    </p>

    <!-- Ações em massa -->
    <Transition name="mt-bar">
      <div v-if="selected.size" class="mt-bulk" role="region" aria-label="Ações nas tarefas selecionadas">
        <b>{{ plural(selected.size, 'selecionada', 'selecionadas') }}</b>
        <template v-if="tab === 'abertas'">
          <button type="button" class="mt-act primary" @click="bulkComplete">Concluir</button>
          <span class="mt-bulk-date">
            <button type="button" class="mt-act" @click="pickDate($event)">Mudar prazo</button>
            <input type="date" class="mt-date" tabindex="-1" aria-hidden="true" @change="bulkDue(($event.target as HTMLInputElement).value)">
          </span>
          <select class="mt-act" aria-label="Mudar prioridade das selecionadas" value="" @change="bulkPriority(($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''">
            <option value="" disabled>Prioridade</option>
            <option value="urgent">Urgente</option>
            <option value="high">Alta</option>
            <option value="medium">Média</option>
            <option value="low">Baixa</option>
          </select>
        </template>
        <button v-else type="button" class="mt-act primary" @click="bulkReopen">Reabrir</button>
        <button type="button" class="mt-link" @click="clearSelection">Limpar seleção <kbd>Esc</kbd></button>
      </div>
    </Transition>

    <!-- Menu da linha (um só, posicionado ao lado do botão) -->
    <div
      v-if="menu" ref="menuEl" class="mt-menu" role="menu" :aria-label="`Ações para ${menu.task.title}`"
      :style="{ top: `${menu.y}px`, left: `${menu.x}px` }" @keydown="onMenuKey"
    >
      <button type="button" role="menuitem" @click="runMenu(openTask)">Abrir</button>
      <button type="button" role="menuitem" @click="runMenu(goKanban)">Abrir no Kanban</button>
      <template v-if="tab === 'abertas'">
        <p class="mt-menu-label">Mover para</p>
        <p v-if="!columnsFor(menu.task.project.id)" class="mt-menu-note">Carregando…</p>
        <button
          v-for="c in (columnsFor(menu.task.project.id) ?? []).filter(c => c.key !== menu!.task.status)" :key="c.key"
          type="button" role="menuitem" @click="runMenu(t => moveTo(t, c.key, c.label))"
        >{{ c.label }}</button>
        <p class="mt-menu-label">Prioridade</p>
        <button
          v-for="(label, key) in PRIORITY" :key="key" type="button" role="menuitemradio"
          :aria-checked="menu.task.priority === key" @click="runMenu(t => setPriority(t, key as Priority))"
        >
          <svg class="mt-menu-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>{{ label }}
        </button>
      </template>
      <hr>
      <button type="button" role="menuitem" class="danger" @click="runMenu(remove)">Excluir tarefa</button>
    </div>

    <TaskModal
      v-if="selectedTask" :project-id="selectedTask.project.id" :task="selectedTask as any"
      @close="closeTask" @saved="onTaskSaved"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { columnsApi, dashboardApi, tasksApi } from '@/api/projects'
import { useProjectsStore } from '@/stores/projects'
import { useRealtimeStore } from '@/stores/realtime'
import { useToast } from '@/composables/useToast'
import { useShortcuts } from '@/composables/useShortcuts'
import { undoableDelete } from '@/composables/useUndoDelete'
import TaskModal from '@/components/tasks/TaskModal.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Minhas tarefas (todos os planos): a caixa de entrada de trabalho. Lista densa
 * agrupada por prazo (ou projeto/status), ação na linha (concluir, prazo,
 * menu), seleção para ações em massa, teclado e desfazer em tudo.
 * Os filtros ficam no endereço da página (dá para voltar e compartilhar).
 * Fora do Business, "Tudo em dia" ganha o troféu animado.
 */

type Priority = 'low' | 'medium' | 'high' | 'urgent'
interface Row {
  id: number; title: string; status: string; status_label?: string; priority: Priority
  due_date: string | null; is_overdue: boolean; completed_at: string | null
  approval_status: string | null; rejection_note: string | null
  project: { id: number; name: string }; tags: Array<{ id: number; name: string; color: string }>
}
interface Group { key: string; label: string; tone?: string; empty?: string; items: Row[] }

const route = useRoute()
const router = useRouter()
const toast = useToast()
const shortcuts = useShortcuts()
const projectsStore = useProjectsStore()
const realtimeStore = useRealtimeStore()

const PRIORITY: Record<Priority, string> = { urgent: 'Urgente', high: 'Alta', medium: 'Média', low: 'Baixa' }
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
const PRIORITY_QS: Record<string, Priority> = { urgente: 'urgent', alta: 'high', media: 'medium', baixa: 'low' }
const STATUS_ORDER = ['backlog', 'pending', 'in_progress', 'review']

/* ── Filtros no endereço ── */
const qs = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '')
const tab = ref<'abertas' | 'concluidas'>(qs('aba') === 'concluidas' ? 'concluidas' : 'abertas')
const q = ref(qs('q'))
const projeto = ref(qs('projeto'))
const prazo = ref(['atrasadas', 'hoje', '7dias', 'sem-prazo'].includes(qs('prazo')) ? qs('prazo') : '')
const prioridade = ref(qs('prioridade') in PRIORITY_QS ? qs('prioridade') : '')
const revisao = ref(qs('revisao') === '1')
const agrupar = ref<'prazo' | 'projeto' | 'status'>((['projeto', 'status'] as const).find(v => v === qs('agrupar')) ?? 'prazo')

watch([tab, q, projeto, prazo, prioridade, revisao, agrupar], () => {
  const query: Record<string, string> = {}
  if (tab.value === 'concluidas') query.aba = 'concluidas'
  if (q.value.trim()) query.q = q.value.trim()
  if (projeto.value) query.projeto = projeto.value
  if (prazo.value) query.prazo = prazo.value
  if (prioridade.value) query.prioridade = prioridade.value
  if (revisao.value) query.revisao = '1'
  if (agrupar.value !== 'prazo') query.agrupar = agrupar.value
  void router.replace({ query })
})
const hasFilters = computed(() => !!(q.value.trim() || projeto.value || prioridade.value ||
  (tab.value === 'abertas' && (prazo.value || revisao.value))))
function clearFilters() { q.value = ''; projeto.value = ''; prazo.value = ''; prioridade.value = ''; revisao.value = false }

/* ── Dados ── */
const open = ref<Row[]>([])
const done = ref<Row[]>([])
const loading = ref(true)
const loadError = ref(false)
const loadingDone = ref(false)
const doneHasMore = ref(false)
let donePage = 0

// Gravações em andamento: enquanto houver, uma recarga não sobrescreve o que está na tela
let inflight = 0
async function loadOpen() {
  try {
    const { data } = await dashboardApi.myTasks()
    if (inflight) { refreshSoon(); return }
    open.value = (data as Row[]).filter(t => t.status !== 'done' || justDone.value.has(t.id))
    hasDone.value = (data as Row[]).some(t => t.status === 'done')
    loadError.value = false
  } catch { loadError.value = !open.value.length } finally { loading.value = false }
}
async function loadDone(reset = false) {
  if (reset) donePage = 0
  loadingDone.value = true
  try {
    const { data } = await dashboardApi.myTasksDone(donePage + 1)
    if (reset && inflight) { refreshSoon(); return }
    donePage++
    done.value = reset ? (data.data as Row[]) : [...done.value, ...(data.data as Row[])]
    doneHasMore.value = data.has_more
  } catch {
    toast.error('Não foi possível carregar as concluídas.')
  } finally { loadingDone.value = false }
}
function reload() { loading.value = true; void loadOpen(); if (tab.value === 'concluidas') void loadDone(true) }
onMounted(() => { void loadOpen(); if (tab.value === 'concluidas') void loadDone(true) })
watch(tab, v => { clearSelection(); if (v === 'concluidas') void loadDone(true) })

// Tempo real e depois de mudanças: recarrega quieto (aprovação, progresso, ordem)
let staleTimer: ReturnType<typeof setTimeout> | null = null
function refreshSoon(ms = 1200) {
  if (staleTimer) clearTimeout(staleTimer)
  staleTimer = setTimeout(() => { void loadOpen(); if (tab.value === 'concluidas') void loadDone(true) }, ms)
}
watch(() => realtimeStore.dashboardStaleTick, () => refreshSoon(400))
onUnmounted(() => { if (staleTimer) clearTimeout(staleTimer) })

/* ── Datas e textos ── */
const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const todayStr = ymd(new Date())
const atNoon = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`)
const daysTo = (date: string) => Math.round((atNoon(date).getTime() - atNoon(todayStr).getTime()) / 86_400_000)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const shortName = (name: string) => name.split(' — ')[0]
const thisYear = new Date().getFullYear()
function dayMonth(d: Date) {
  const s = d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace(' de ', ' ').replace('.', '')
  return d.getFullYear() === thisYear ? s : `${s} ${d.getFullYear()}`
}
const fullDate = (v: string) => (v.length > 10 ? new Date(v) : atNoon(v)).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
function dueText(t: Row) {
  if (!t.due_date) return 'Sem prazo'
  const n = daysTo(t.due_date)
  if (n < -1) return `há ${-n} dias`
  if (n === -1) return 'ontem'
  if (n === 0) return 'Hoje'
  if (n === 1) return 'Amanhã'
  if (n <= 6) return atNoon(t.due_date).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', '')
  return dayMonth(atNoon(t.due_date))
}
function dueTone(t: Row) {
  if (tab.value === 'concluidas' || !t.due_date) return 'muted'
  const n = daysTo(t.due_date)
  return n < 0 ? 'bad' : n === 0 ? 'accent' : ''
}
const doneText = (t: Row) => (t.completed_at ? `Concluída em ${dayMonth(new Date(t.completed_at))}` : 'Concluída')
const statusText = (t: Row) => t.status_label || t.status
const inReview = (t: Row) => t.approval_status === 'pending' || (t.status === 'review' && t.approval_status !== 'approved')
const isDone = (t: Row) => t.status === 'done'

/* ── Filtragem e grupos ── */
const justDone = ref(new Set<number>())
const openTasks = computed(() => open.value.filter(t => t.status !== 'done'))
const projectOptions = computed(() => {
  const map = new Map<number, { id: number; name: string }>()
  for (const t of [...open.value, ...done.value]) map.set(t.project.id, t.project)
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
})

function matches(t: Row) {
  const term = q.value.trim().toLowerCase()
  if (term && !`${t.title} ${t.project.name} ${t.tags.map(x => x.name).join(' ')}`.toLowerCase().includes(term)) return false
  if (projeto.value && t.project.id !== Number(projeto.value)) return false
  if (prioridade.value && t.priority !== PRIORITY_QS[prioridade.value]) return false
  if (tab.value === 'concluidas') return true
  if (revisao.value && !inReview(t)) return false
  if (prazo.value) {
    const n = t.due_date ? daysTo(t.due_date) : null
    if (prazo.value === 'atrasadas' && !(n !== null && n < 0)) return false
    if (prazo.value === 'hoje' && n !== 0) return false
    if (prazo.value === '7dias' && !(n !== null && n >= 0 && n <= 7)) return false
    if (prazo.value === 'sem-prazo' && n !== null) return false
  }
  return true
}
const byDue = (a: Row, b: Row) =>
  (a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : (a.due_date ?? '9999') > (b.due_date ?? '9999') ? 1
    : PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]

const visibleOpen = computed(() => open.value.filter(t => (t.status !== 'done' || justDone.value.has(t.id)) && matches(t)).sort(byDue))
const visibleDone = computed(() => done.value.filter(t => t.status === 'done' && matches(t)))

const groups = computed<Group[]>(() => {
  if (tab.value === 'concluidas') {
    const out: Group[] = []
    const weekStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
    const thisWeek = weekStart(new Date()).getTime()
    for (const t of visibleDone.value) {
      let key = 'none', label = 'Sem data'
      if (t.completed_at) {
        const w = weekStart(new Date(t.completed_at))
        const diff = Math.round((thisWeek - w.getTime()) / (7 * 86_400_000))
        key = `w${ymd(w)}`
        label = diff === 0 ? 'Esta semana' : diff === 1 ? 'Semana passada' : `Semana de ${dayMonth(w)}`
      }
      let g = out.find(x => x.key === key)
      if (!g) { g = { key, label, items: [] }; out.push(g) }
      g.items.push(t)
    }
    return out
  }

  const list = visibleOpen.value
  if (agrupar.value === 'projeto') {
    const map = new Map<number, Group>()
    for (const t of list) {
      if (!map.has(t.project.id)) map.set(t.project.id, { key: `p${t.project.id}`, label: t.project.name, items: [] })
      map.get(t.project.id)!.items.push(t)
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  }
  if (agrupar.value === 'status') {
    const map = new Map<string, Group & { rank: number }>()
    for (const t of list) {
      const label = statusText(t)
      if (!map.has(label)) {
        const i = STATUS_ORDER.indexOf(t.status)
        map.set(label, { key: `s${label}`, label, items: [], rank: i === -1 ? 50 : i, tone: t.status === 'review' ? 'warn' : '' })
      }
      map.get(label)!.items.push(t)
    }
    return [...map.values()].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, 'pt-BR'))
  }

  const buckets: Group[] = [
    { key: 'late', label: 'Atrasadas', tone: 'bad', empty: 'Nada atrasado.', items: [] },
    { key: 'today', label: 'Hoje', tone: 'accent', empty: 'Nada vence hoje.', items: [] },
    { key: 'tomorrow', label: 'Amanhã', items: [] },
    { key: 'week', label: 'Esta semana', items: [] },
    { key: 'later', label: 'Mais tarde', items: [] },
    { key: 'none', label: 'Sem prazo', items: [] },
  ]
  for (const t of list) {
    const n = t.due_date ? daysTo(t.due_date) : null
    const key = n === null ? 'none' : n < 0 ? 'late' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : n <= 7 ? 'week' : 'later'
    buckets.find(b => b.key === key)!.items.push(t)
  }
  // Sem filtros, "Atrasadas" e "Hoje" aparecem mesmo vazios: tranquiliza em uma linha
  const keepEmpty = !hasFilters.value && list.length > 0
  return buckets.filter(b => b.items.length || (keepEmpty && (b.key === 'late' || b.key === 'today')))
})

const summary = computed(() => {
  const late = openTasks.value.filter(t => t.due_date && daysTo(t.due_date) < 0).length
  const review = openTasks.value.filter(inReview).length
  const parts = [plural(openTasks.value.length, 'aberta', 'abertas')]
  if (late) parts.push(plural(late, 'atrasada', 'atrasadas'))
  if (review) parts.push(`${review} em revisão`)
  return parts.join(' · ')
})
// "Tudo em dia": já concluiu algo, nada aberto e sem filtros. O troféu só fora do Business.
const business = useBusinessUi()
const hasDone = ref(false)
const celebrate = computed(() => !business.value && tab.value === 'abertas' && !hasFilters.value && !openTasks.value.length && hasDone.value)
const trophyData = ref<object | undefined>(undefined)
watch(celebrate, v => {
  if (v && !trophyData.value) void import('@/assets/lottie/success-trophy.json').then(m => { trophyData.value = (m as { default: object }).default })
}, { immediate: true })
const emptyText = computed(() => {
  if (hasFilters.value) return { title: 'Nenhuma tarefa com esses filtros', hint: 'Mude ou limpe os filtros para ver o resto.' }
  if (tab.value === 'concluidas') return { title: 'Nenhuma tarefa concluída ainda', hint: 'O que você concluir aparece aqui, da mais recente para a mais antiga.' }
  return { title: 'Nenhuma tarefa aberta no seu nome', hint: 'Tudo o que é seu está concluído.' }
})

/* ── Grupos recolhidos (lembrados no navegador) ── */
const COLLAPSE_KEY = 'acadflow:biz-mytasks-collapsed'
const collapsed = ref(new Set<string>((() => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]') as string[] } catch { return [] } })()))
function toggleGroup(key: string) {
  const s = new Set(collapsed.value)
  if (s.has(key)) s.delete(key); else s.add(key)
  collapsed.value = s
  try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...s])) } catch { /* navegação privada */ }
}

/* ── Mudanças com desfazer ── */
type Patch = Partial<Pick<Row, 'status' | 'status_label' | 'priority' | 'due_date'>>
const rowById = (id: number) => open.value.find(t => t.id === id) ?? done.value.find(t => t.id === id)
function patchLocal(id: number, patch: Patch) {
  const apply = (list: Row[]) => list.map(t => (t.id === id ? { ...t, ...patch } : t))
  open.value = apply(open.value)
  done.value = apply(done.value)
}
const toApi = (p: Patch) => {
  const out: Record<string, unknown> = {}
  if (p.status !== undefined) out.status = p.status
  if (p.priority !== undefined) out.priority = p.priority
  if (p.due_date !== undefined) out.due_date = p.due_date
  return out
}
/**
 * Aplica a mesma mudança em várias tarefas, na hora, e já oferece "Desfazer".
 * A gravação corre em paralelo; se o servidor recusar alguma, ela volta como estava.
 */
function change(ids: number[], patch: Patch, message: string) {
  // Guarda (e depois reverte) só os campos desta mudança: desfazer um prazo
  // não pode regravar a prioridade ou o status com um valor antigo
  const keys = Object.keys(patch) as (keyof Patch)[]
  const before = new Map<number, { values: Patch; projectId: number }>()
  for (const id of ids) {
    const t = rowById(id)
    if (!t) continue
    const values: Patch = {}
    for (const k of keys) (values as Record<string, unknown>)[k] = t[k]
    before.set(id, { values, projectId: t.project.id })
    patchLocal(id, patch)
  }
  if (!before.size) return
  const restoreLocal = (id: number) => {
    patchLocal(id, before.get(id)!.values)
    const n = new Set(justDone.value); n.delete(id); justDone.value = n
  }

  let undone = false
  inflight++
  // Promise das tarefas que o servidor aceitou
  const saved = Promise.allSettled([...before].map(([id, b]) => tasksApi.update(b.projectId, id, toApi(patch) as never)))
    .then(results => {
      const failed = [...before.keys()].filter((_, i) => results[i].status === 'rejected')
      if (failed.length && !undone) {
        failed.forEach(restoreLocal)
        if (failed.length === before.size) toast.dismiss(toastId)
        toast.error(failed.length === before.size ? 'Não foi possível salvar. Voltou como estava.' : `${plural(failed.length, 'tarefa não foi alterada', 'tarefas não foram alteradas')}.`)
      }
      return [...before.keys()].filter(id => !failed.includes(id))
    })
    .finally(() => { inflight--; if (!undone) refreshSoon() })

  const toastId = toast.show(message, 'success', 6000, {
    label: 'Desfazer',
    run: () => {
      if (undone) return
      undone = true
      ;[...before.keys()].forEach(restoreLocal)
      inflight++
      // Espera a gravação terminar para reverter só o que foi gravado
      void saved.then(okIds => Promise.allSettled(okIds.map(id => {
        const b = before.get(id)!
        return tasksApi.update(b.projectId, id, toApi(b.values) as never)
      }))).then(res => {
        if (res.some(r => r.status === 'rejected')) toast.error('Não foi possível desfazer uma das mudanças.')
      }).finally(() => { inflight--; refreshSoon() })
    },
  })
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function markDone(ids: number[]) {
  // Fica um instante riscada antes de sair da lista
  const s = new Set(justDone.value); ids.forEach(id => s.add(id)); justDone.value = s
  setTimeout(() => { const n = new Set(justDone.value); ids.forEach(id => n.delete(id)); justDone.value = n }, reducedMotion() ? 0 : 650)
}
function complete(t: Row) {
  if (t.status === 'done') return
  markDone([t.id])
  void change([t.id], { status: 'done', status_label: 'Concluída' }, `"${t.title}" concluída.`)
}
function bulkComplete() {
  const ids = [...selected.value].filter(id => rowById(id)?.status !== 'done')
  clearSelection()
  if (!ids.length) return
  markDone(ids)
  void change(ids, { status: 'done', status_label: 'Concluída' }, plural(ids.length, 'tarefa concluída', 'tarefas concluídas'))
}

/** Reabrir: volta para "Pendente" (ou a primeira coluna aberta do projeto). */
async function reopenTarget(projectId: number) {
  const cols = await ensureColumns(projectId)
  return cols.find(c => c.key === 'pending') ?? cols.find(c => c.key !== 'done') ?? { key: 'pending', label: 'Pendente' }
}
async function reopen(t: Row) {
  const target = await reopenTarget(t.project.id)
  void change([t.id], { status: target.key, status_label: target.label }, `"${t.title}" reaberta.`)
}
async function bulkReopen() {
  const rows = [...selected.value].map(rowById).filter((t): t is Row => !!t)
  clearSelection()
  const byProject = new Map<number, number[]>()
  rows.forEach(t => byProject.set(t.project.id, [...(byProject.get(t.project.id) ?? []), t.id]))
  for (const [pid, ids] of byProject) {
    const target = await reopenTarget(pid)
    void change(ids, { status: target.key, status_label: target.label }, plural(ids.length, 'tarefa reaberta', 'tarefas reabertas'))
  }
}

function setDue(t: Row, value: string) {
  const v = value || null
  if (v === t.due_date) return
  void change([t.id], { due_date: v }, v ? `Prazo de "${t.title}": ${dayMonth(atNoon(v))}.` : `"${t.title}" ficou sem prazo.`)
}
function bulkDue(value: string) {
  const ids = [...selected.value]
  if (!ids.length) return
  clearSelection()
  const v = value || null
  void change(ids, { due_date: v }, v ? `Prazo de ${plural(ids.length, 'tarefa', 'tarefas')}: ${dayMonth(atNoon(v))}.` : 'Prazos removidos.')
}
function setPriority(t: Row, p: Priority) {
  if (p === t.priority) return
  void change([t.id], { priority: p }, `Prioridade de "${t.title}": ${PRIORITY[p]}.`)
}
function bulkPriority(p: string) {
  if (!(p in PRIORITY)) return
  const ids = [...selected.value]
  clearSelection()
  void change(ids, { priority: p as Priority }, `Prioridade ${PRIORITY[p as Priority]} em ${plural(ids.length, 'tarefa', 'tarefas')}.`)
}
function moveTo(t: Row, key: string, label: string) {
  if (key === 'done') { complete(t); return }
  void change([t.id], { status: key, status_label: label }, `"${t.title}" foi para ${label}.`)
}
function remove(t: Row) {
  const prevOpen = open.value, prevDone = done.value
  undoableDelete({
    message: `"${t.title}" excluída.`,
    remove: () => { open.value = open.value.filter(x => x.id !== t.id); done.value = done.value.filter(x => x.id !== t.id) },
    restore: () => {
      if (!open.value.some(x => x.id === t.id) && prevOpen.some(x => x.id === t.id)) open.value = [...open.value, t]
      if (!done.value.some(x => x.id === t.id) && prevDone.some(x => x.id === t.id)) done.value = [...done.value, t]
    },
    commit: () => tasksApi.delete(t.project.id, t.id),
    error: 'Não foi possível excluir a tarefa. Ela voltou para a lista.',
  })
}

/* ── Colunas do Kanban por projeto (para "Mover para") ── */
const columns = ref(new Map<number, Array<{ key: string; label: string }>>())
const columnsFor = (projectId: number) => columns.value.get(projectId)
async function ensureColumns(projectId: number) {
  const have = columns.value.get(projectId)
  if (have) return have
  try {
    const { data } = await columnsApi.list(projectId)
    const list = data.map(c => ({ key: c.key, label: c.label }))
    const m = new Map(columns.value); m.set(projectId, list); columns.value = m
    return list
  } catch { return [] }
}

/* ── Abrir tarefa (painel ao lado), sem trocar o projeto do menu lateral ── */
const selectedTask = ref<Row | null>(null)
let projectBefore: typeof projectsStore.currentProject = null
function openTask(t: Row) {
  projectBefore = projectsStore.currentProject
  selectedTask.value = t
}
function closeTask() {
  selectedTask.value = null
  // O painel carrega o projeto da tarefa; fora de um projeto, o menu lateral volta a ser o de antes
  if (route.name === 'my-tasks' && projectsStore.currentProject?.id !== projectBefore?.id) {
    projectsStore.currentProject = projectBefore
  }
}
function onTaskSaved() { closeTask(); refreshSoon(0) }
function goKanban(t: Row) { void router.push({ path: `/projects/${t.project.id}/kanban`, query: { tarefa: String(t.id) } }) }
function newTask() {
  if (shortcuts.openQuickTask) shortcuts.openQuickTask()
  else shortcuts.openPalette()
}

/* ── Seleção: Ctrl/Cmd+clique alterna, Shift+clique seleciona o intervalo, S no teclado ── */
const selected = ref(new Set<number>())
let anchor: number | null = null
const visibleIds = computed(() => groups.value.flatMap(g => (collapsed.value.has(g.key) ? [] : g.items.map(t => t.id))))
function toggleSelect(id: number) {
  const s = new Set(selected.value)
  if (s.has(id)) s.delete(id); else s.add(id)
  selected.value = s
  anchor = id
}
function selectRange(id: number) {
  if (anchor === null) return toggleSelect(id)
  const ids = visibleIds.value
  const a = ids.indexOf(anchor), b = ids.indexOf(id)
  if (a === -1 || b === -1) return toggleSelect(id)
  const s = new Set(selected.value)
  ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => s.add(x))
  selected.value = s
}
function clearSelection() { selected.value = new Set(); anchor = null }
function onRowClick(e: MouseEvent, t: Row) {
  if ((e.target as HTMLElement).closest('button, input, select, a')) return
  onTitleClick(e, t)
}
function onTitleClick(e: MouseEvent, t: Row) {
  if (e.shiftKey) { e.preventDefault(); selectRange(t.id); return }
  if (e.ctrlKey || e.metaKey) { toggleSelect(t.id); return }
  if (selected.value.size) { toggleSelect(t.id); return }
  openTask(t)
}

/* ── Prazo: abre o calendário do próprio navegador ── */
function pickDate(e: MouseEvent) {
  const input = (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLInputElement>('input.mt-date')
  if (!input) return
  try { input.showPicker() } catch { input.focus(); input.click() }
}

/* ── Menu da linha ── */
const menu = ref<{ task: Row; x: number; y: number; trigger: HTMLElement } | null>(null)
const menuEl = ref<HTMLElement | null>(null)
async function openMenu(t: Row, e: MouseEvent) {
  const trigger = e.currentTarget as HTMLElement
  if (menu.value?.task.id === t.id) { closeMenu(); return }
  const r = trigger.getBoundingClientRect()
  menu.value = { task: t, x: r.right - 220, y: r.bottom + 4, trigger }
  await nextTick()
  placeMenu(r)
  menuEl.value?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus()
  // As colunas do "Mover para" podem chegar depois e mudar a altura
  await ensureColumns(t.project.id)
  if (menu.value?.task.id !== t.id) return
  await nextTick()
  placeMenu(r)
}
// Abaixo do botão; se não couber, acima; se nem assim, encostado na borda (com rolagem).
// No celular, desconta a barra de navegação de baixo.
function placeMenu(r: DOMRect) {
  const el = menuEl.value
  if (!el || !menu.value) return
  const h = el.offsetHeight, w = el.offsetWidth
  const bottom = innerHeight - (innerWidth < 1024 ? 96 : 8)
  const x = Math.max(8, Math.min(r.right - w, innerWidth - w - 8))
  let y = r.bottom + 4
  if (y + h > bottom) y = r.top - h - 4 >= 8 ? r.top - h - 4 : Math.max(8, bottom - h)
  menu.value = { ...menu.value, x, y }
}
function closeMenu(refocus = false) {
  const trigger = menu.value?.trigger
  menu.value = null
  if (refocus) trigger?.focus()
}
// Pega a tarefa antes de fechar o menu (fechar apaga a referência)
function runMenu(fn: (t: Row) => void) {
  const t = menu.value?.task
  closeMenu(true)
  if (t) fn(t)
}
function onMenuKey(e: KeyboardEvent) {
  const items = [...(menuEl.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus() }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus() }
  else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus() }
  else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus() }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true) }
  else if (e.key === 'Tab') closeMenu()
}
function onDocPointer(e: MouseEvent) {
  if (!menu.value) return
  const target = e.target as Node
  if (menuEl.value?.contains(target) || menu.value.trigger.contains(target)) return
  closeMenu()
}
function onScroll() { if (menu.value) closeMenu() }

/* ── Teclado na lista ── */
const listEl = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const titleButtons = () => [...(listEl.value?.querySelectorAll<HTMLButtonElement>('.mt-title') ?? [])]
function focusRow(i: number) {
  const btns = titleButtons()
  if (btns.length) btns[Math.max(0, Math.min(btns.length - 1, i))].focus()
}
function onListKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input, select, textarea')) return
  const row = target.closest<HTMLElement>('.mt-row')
  if (!row) return
  const id = Number(row.dataset.id)
  const t = rowById(id)
  const idx = titleButtons().findIndex(b => row.contains(b))
  const key = e.key.toLowerCase()
  if (key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); focusRow(idx + 1) }
  else if (key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); focusRow(idx - 1) }
  else if (key === 'x' && t && tab.value === 'abertas') { e.preventDefault(); complete(t); void nextTick(() => focusRow(idx + 1)) }
  else if (key === 's' && t) { e.preventDefault(); e.shiftKey ? selectRange(id) : toggleSelect(id) }
}
// "/" busca nesta tela (o Ctrl+K continua abrindo a busca geral); Esc limpa a seleção
function isTyping(el: Element | null) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable)
}
function onWindowKey(e: KeyboardEvent) {
  if (selectedTask.value || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === '/' && !isTyping(document.activeElement)) {
    e.preventDefault(); e.stopImmediatePropagation()
    searchEl.value?.focus()
  } else if (e.key === 'Escape' && selected.value.size && !menu.value && !isTyping(document.activeElement)) {
    clearSelection()
  }
}
onMounted(() => {
  window.addEventListener('keydown', onWindowKey, true)
  document.addEventListener('mousedown', onDocPointer)
  window.addEventListener('scroll', onScroll, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKey, true)
  document.removeEventListener('mousedown', onDocPointer)
  window.removeEventListener('scroll', onScroll, true)
})
</script>

<style scoped>
.mt {
  --mt-bad: #f0506e; --mt-warn: #f5a524; --mt-ok: #22c55e;
  display: flex; flex-direction: column; gap: 14px; max-width: 1480px; padding-bottom: 64px;
}

/* Cabeçalho */
.mt-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; }
.mt-head-copy { flex: 1 1 280px; min-width: 0; }
.mt-head h1 { font-size: 24px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.mt-sum { margin-top: 4px; font-size: 13.5px; color: rgb(var(--d-400)); }
.mt-btn {
  display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px; border-radius: 10px;
  font-size: 13.5px; font-weight: 600; color: rgb(var(--d-200)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
  transition: background-color 0.15s, border-color 0.15s;
}
.mt-btn.primary { color: #fff; background: rgb(var(--accent-600)); border-color: transparent; }
.mt-btn.primary:hover { background: rgb(var(--accent-500)); }
.mt-btn svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.mt-btn.primary kbd { color: #fff; background: rgb(255 255 255 / 0.16); border-color: transparent; }

/* Ferramentas */
.mt-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.mt-search {
  flex: 1 1 260px; max-width: 420px; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px;
  border-radius: 10px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); transition: border-color 0.15s, box-shadow 0.15s;
}
.mt-search:focus-within { border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.18); }
.mt-search svg { flex: none; width: 16px; height: 16px; fill: none; stroke: rgb(var(--d-400)); stroke-width: 2; stroke-linecap: round; }
.mt-search input { flex: 1; min-width: 0; height: 100%; font: inherit; font-size: 13.5px; color: rgb(var(--ink-strong)); background: transparent; border: 0; outline: none; }
.mt-search input::placeholder { color: rgb(var(--d-500)); }
.mt-search input::-webkit-search-cancel-button { display: none; }
.mt-seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 10px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.mt-seg button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 7px; font-size: 13px; font-weight: 600; color: rgb(var(--d-400)); transition: background-color 0.15s, color 0.15s; }
.mt-seg button:hover { color: rgb(var(--d-200)); }
.mt-seg button[aria-pressed="true"] { color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.mt-n { min-width: 20px; padding: 0 6px; border-radius: 99px; text-align: center; font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.mt-chip {
  position: relative; display: inline-flex; align-items: center; height: 32px; border-radius: 99px; font-size: 12.5px; font-weight: 600;
  color: rgb(var(--d-300)); border: 1px solid rgb(var(--d-600)); background: transparent; transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}
.mt-chip:hover { border-color: rgb(var(--d-500)); color: rgb(var(--d-200)); }
.mt-chip.on { color: rgb(var(--accent-300)); border-color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.1); }
.mt-chip select {
  appearance: none; height: 100%; padding: 0 28px 0 12px; border-radius: 99px; font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer;
  /* Do tamanho do texto escolhido (não do nome de projeto mais longo) */
  field-sizing: content; max-width: 220px; text-overflow: ellipsis;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238b8fa3' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 9px center; background-size: 13px;
}
.mt-chip select option { color: initial; }
.mt-chip.toggle { padding: 0 12px; }
.mt-group-by { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: rgb(var(--d-400)); }
.mt-group-by select { height: 32px; padding: 0 26px 0 10px; border-radius: 8px; font: inherit; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-200)); background-color: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600)); }
.mt-link { font-size: 12.5px; font-weight: 600; color: rgb(var(--accent-400)); border-radius: 6px; }
.mt-link:hover { color: rgb(var(--accent-300)); text-decoration: underline; text-underline-offset: 3px; }

/* Lista */
.mt-card { min-width: 0; padding: 6px 12px 10px; border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.mt-group + .mt-group { margin-top: 4px; }
.mt-group-head button {
  display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 6px; border-radius: 8px;
  font-size: 13px; font-weight: 700; color: rgb(var(--d-200));
}
.mt-group-head button:hover { background: rgb(var(--d-900) / 0.6); }
.mt-group-head button.bad { color: var(--mt-bad); }
.mt-group-head button.accent { color: rgb(var(--accent-400)); }
.mt-group-head button.warn { color: var(--mt-warn); }
.mt-chev { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; transform: rotate(90deg); transition: transform 0.15s; }
.mt-group-head button[aria-expanded="false"] .mt-chev { transform: rotate(0deg); }
.mt-group-empty { padding: 4px 10px 10px 36px; font-size: 13px; color: rgb(var(--d-400)); }

.mt-row {
  position: relative; display: grid; align-items: center; gap: 4px 12px; min-height: 48px; padding: 6px 8px; border-radius: 10px;
  grid-template-columns: 24px minmax(0, 1fr) 160px 132px 22px 104px 30px; border-top: 1px solid rgb(var(--d-700));
  cursor: pointer; transition: background-color 0.15s, opacity 0.2s;
}
.mt-rows .mt-row:first-child { border-top-color: transparent; }
.mt-row:hover, .mt-row:focus-within { background: rgb(var(--d-900) / 0.6); }
.mt-row:hover + .mt-row, .mt-row:focus-within + .mt-row, .mt-row.sel + .mt-row { border-top-color: transparent; }
.mt-row.sel { background: rgb(var(--accent-500) / 0.1); box-shadow: inset 2px 0 0 rgb(var(--accent-500)); }

.mt-check {
  display: grid; place-items: center; width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid rgb(var(--d-500));
  transition: background-color 0.15s, border-color 0.15s;
}
.mt-check svg { width: 13px; height: 13px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; opacity: 0; transition: opacity 0.15s; }
.mt-check:hover { border-color: var(--mt-ok); }
.mt-check:hover svg { opacity: 0.35; stroke: var(--mt-ok); }
.mt-row.done .mt-check { background: var(--mt-ok); border-color: transparent; }
.mt-row.done .mt-check svg { opacity: 1; stroke: #fff; }

.mt-main { min-width: 0; }
.mt-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.mt-title {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; border-radius: 4px;
  font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong));
}
.mt-title:hover { color: rgb(var(--accent-400)); }
.mt-row.done .mt-title { text-decoration: line-through; color: rgb(var(--d-400)); }
.mt-tag { flex: none; padding: 1px 7px; border-radius: 99px; font-size: 11px; font-weight: 600; color: var(--tag); background: color-mix(in srgb, var(--tag) 14%, transparent); }
.mt-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.mt-sub.bad { color: var(--mt-bad); }
.mt-sub.warn { color: var(--mt-warn); }
.mt-sub.narrow { display: none; }
.mt-proj { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: rgb(var(--d-400)); }
.mt-pill { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; height: 22px; line-height: 22px; padding: 0 9px; border-radius: 99px; font-size: 12px; font-weight: 600; color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.mt-pill.warn { color: var(--mt-warn); background: color-mix(in srgb, var(--mt-warn) 15%, transparent); }
.mt-flag { display: grid; place-items: center; }
.mt-flag svg { width: 15px; height: 15px; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.mt-flag.urgent svg { stroke: var(--mt-bad); fill: color-mix(in srgb, var(--mt-bad) 30%, transparent); }
.mt-flag.high svg { stroke: var(--mt-warn); }
.c-due { position: relative; text-align: right; }
.mt-due { padding: 3px 6px; margin-right: -6px; border-radius: 6px; font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; color: rgb(var(--d-300)); }
button.mt-due:hover { background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); }
.mt-due.static { font-weight: 500; color: rgb(var(--d-400)); }
.bad { color: var(--mt-bad) !important; }
.accent { color: rgb(var(--accent-400)); }
.muted { color: rgb(var(--d-400)); font-weight: 500; }
.mt-date { position: absolute; right: 0; bottom: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none; border: 0; padding: 0; }
.mt-more { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 7px; color: rgb(var(--d-400)); opacity: 0; transition: opacity 0.15s, background-color 0.15s; }
.mt-more svg { width: 16px; height: 16px; fill: currentColor; }
.mt-row:hover .mt-more, .mt-row:focus-within .mt-more, .mt-more[aria-expanded="true"] { opacity: 1; }
.mt-more:hover, .mt-more[aria-expanded="true"] { background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); }
@media (hover: none) { .mt-more { opacity: 1; } }

.mt-row-leave-active, .mt-row-enter-active { transition: opacity 0.18s ease; }
.mt-row-leave-to, .mt-row-enter-from { opacity: 0; }

.mt-more-wrap { display: flex; justify-content: center; padding: 12px 0 4px; }
.mt-act {
  display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; white-space: nowrap;
  font-size: 12.5px; font-weight: 600; color: rgb(var(--d-200)); background: transparent; border: 1px solid rgb(var(--d-600));
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}
.mt-act:hover { border-color: rgb(var(--d-500)); color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); }
.mt-act.primary { color: #fff; background: rgb(var(--accent-600)); border-color: transparent; }
.mt-act.primary:hover { background: rgb(var(--accent-500)); }
select.mt-act { padding-right: 26px; font: inherit; font-size: 12.5px; font-weight: 600; background-color: transparent; }
.mt-push { margin-left: auto; }

.mt-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 16px 8px; }
.mt-empty > svg { flex: none; width: 28px; height: 28px; fill: none; stroke: var(--mt-ok); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.mt-empty div { display: grid; min-width: 0; }
.mt-empty b { font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.mt-empty span { font-size: 13px; color: rgb(var(--d-400)); }
.mt-error { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 8px; font-size: 13.5px; color: rgb(var(--d-300)); }
.mt-skel { display: grid; gap: 8px; padding: 8px 0; }
.mt-skel span { height: 44px; border-radius: 10px; background: rgb(var(--d-900)); animation: mt-pulse 1.4s ease-in-out infinite; }
@keyframes mt-pulse { 50% { opacity: 0.5; } }

.mt-keys { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: rgb(var(--d-400)); }
.mt-keys span { display: inline-flex; align-items: center; gap: 4px; }
@media (hover: none) { .mt-keys { display: none; } }

/* Barra de ações em massa */
.mt-bulk {
  position: sticky; bottom: 16px; z-index: 30; align-self: center; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px;
  padding: 8px 10px 8px 16px; border-radius: 14px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600));
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.28);
}
.mt-bulk b { margin-right: 4px; font-size: 13px; font-weight: 700; color: rgb(var(--ink-strong)); }
.mt-bulk-date { position: relative; }
.mt-bar-enter-active, .mt-bar-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.mt-bar-enter-from, .mt-bar-leave-to { opacity: 0; transform: translateY(8px); }

/* Menu da linha */
.mt-menu {
  position: fixed; z-index: 60; width: 220px; max-height: min(420px, calc(100vh - 16px)); overflow-y: auto; padding: 6px;
  border-radius: 12px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-600)); box-shadow: 0 16px 40px rgb(0 0 0 / 0.32);
}
.mt-menu button { display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; padding: 0 10px; border-radius: 7px; text-align: left; font-size: 13px; color: rgb(var(--d-200)); }
.mt-menu button:hover, .mt-menu button:focus-visible { background: rgb(var(--d-700)); color: rgb(var(--ink-strong)); outline: none; }
.mt-menu button.danger { color: var(--mt-bad); }
.mt-menu-label { padding: 6px 10px 2px; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-400)); }
.mt-menu-note { padding: 4px 10px; font-size: 12.5px; color: rgb(var(--d-400)); }
.mt-menu-check { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; opacity: 0; }
.mt-menu [aria-checked="true"] .mt-menu-check { opacity: 1; }
.mt-menu hr { margin: 6px 4px; border: 0; border-top: 1px solid rgb(var(--d-700)); }

kbd { padding: 1px 5px; border-radius: 5px; font-family: "Geist Mono", ui-monospace, monospace; font-size: 11px; color: rgb(var(--d-300)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); }
.mt-search kbd { flex: none; }
.mt :is(button, a, select, input):focus-visible { outline: 2px solid rgb(var(--accent-400)); outline-offset: 2px; }
.mt-search input:focus-visible { outline: none; }

/* Larguras médias e celular */
@media (max-width: 1240px) { .mt-row { grid-template-columns: 24px minmax(0, 1fr) 120px 120px 22px 96px 30px; } }
@media (max-width: 1080px) {
  .mt-row { grid-template-columns: 24px minmax(0, 1fr) 120px 22px 96px 30px; }
  .c-proj { display: none; }
}
@media (max-width: 760px) {
  .mt-row { grid-template-columns: 24px minmax(0, 1fr) 30px; align-items: start; padding: 10px 6px; }
  .mt-check { margin-top: 1px; }
  .c-proj, .c-status, .c-prio, .c-due { display: none; }
  .mt-sub.narrow { display: block; }
  .mt-group-by { margin-left: 0; }
  .mt-search { max-width: none; flex-basis: 100%; }
  .mt-search kbd { display: none; }
  /* O "+" da barra de baixo já cria tarefa */
  .mt-head .mt-new { display: none; }
  /* Os seletores ficam em 16px no celular (evita o zoom do iPhone); os demais acompanham */
  .mt-chip, .mt-seg button, .mt-group-by { font-size: 15px; }
  .mt-chip { height: 38px; }
  .mt-seg button { height: 32px; }
}
/* Com a barra de navegação de baixo, o menu precisa caber acima dela */
@media (max-width: 1023px) {
  .mt-menu { max-height: min(420px, calc(100dvh - 112px)); }
}
/* Sem teclado físico, atalhos não ajudam */
@media (hover: none) {
  .mt-head kbd, .mt-keys { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .mt-skel span { animation: none; }
  .mt-row-leave-active, .mt-row-enter-active, .mt-bar-enter-active, .mt-bar-leave-active { transition: none; }
}
</style>

<style>
html[data-theme="light"] .mt { --mt-bad: #c81e44; --mt-warn: #a15c00; --mt-ok: #12803a; }
/* Fora do Business, o título usa a fonte de destaque, como Projetos e Calendário */
html:not([data-ui="business"]) .mt-head h1 { font-family: "Bricolage Grotesque", Geist, ui-sans-serif, system-ui, sans-serif; font-weight: 800; letter-spacing: -0.02em; }
</style>
