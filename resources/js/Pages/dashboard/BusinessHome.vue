<template>
  <div class="bh">
    <!-- Cabeçalho curto: data, o que é seu e as duas ações principais -->
    <header class="bh-head">
      <div class="bh-head-copy">
        <h1>Dashboard</h1>
        <p class="bh-sum">
          {{ dateLabel }}<template v-if="!loadingTasks"> · {{ plural(openTotal, 'tarefa aberta', 'tarefas abertas') }} no seu nome</template><template v-if="!loadingToday && activeProjects.length"> · {{ plural(activeProjects.length, 'projeto em andamento', 'projetos em andamento') }}</template>
        </p>
      </div>
      <div class="bh-head-actions">
        <button type="button" class="bh-btn" @click="pomo.openFocus()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          Modo foco
        </button>
        <button type="button" class="bh-btn primary" @click="newTask">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Nova tarefa<kbd>N</kbd>
        </button>
      </div>
    </header>

    <!-- Indicadores: cada um filtra a lista "Precisa de você" -->
    <div class="bh-kpis" role="group" aria-label="Filtrar a lista Precisa de você">
      <button
        v-for="k in kpis" :key="k.key" type="button" class="bh-kpi"
        :class="[{ on: filter === k.key }, k.count && k.alert ? 'alert' : '']"
        :aria-pressed="filter === k.key" @click="setFilter(k.key)"
      >
        <span class="bh-kpi-label">{{ k.label }}</span>
        <span class="bh-kpi-n">
          <span v-if="loadingQueue" class="bh-skel-n" aria-hidden="true" />
          <template v-else>{{ k.count }}</template>
        </span>
        <span class="bh-kpi-hint">{{ k.hint }}</span>
      </button>
    </div>

    <div class="bh-grid">
      <!-- Fila única do que pede ação, por urgência -->
      <section class="bh-card bh-queue" aria-labelledby="bh-q-title">
        <div class="bh-card-head">
          <h2 id="bh-q-title">Precisa de você</h2>
          <span class="bh-count">{{ loadingQueue ? '…' : shown.length + hiddenCount }}</span>
          <span v-if="filter !== 'all'" class="bh-filter">
            {{ FILTER_LABEL[filter] }}
            <button type="button" class="bh-link" @click="setFilter('all')">Mostrar tudo</button>
          </span>
          <span class="bh-keys" aria-hidden="true"><kbd>J</kbd><kbd>K</kbd> navegar · <kbd>X</kbd> concluir · <kbd>A</kbd> aprovar</span>
        </div>

        <div v-if="loadingQueue" class="bh-skel-list" aria-hidden="true"><span v-for="i in 4" :key="i" /></div>
        <p v-else-if="loadError" class="bh-error">
          Não foi possível carregar o seu dia.
          <button type="button" class="bh-link" @click="reload">Tentar de novo</button>
        </p>
        <TransitionGroup
          v-else-if="shown.length" ref="listEl" tag="ul" name="bh-row" class="bh-list"
          aria-label="Itens que precisam de você, do mais urgente ao menos urgente"
          aria-describedby="bh-keys-help" @keydown="onListKey"
        >
          <li v-for="it in shown" :key="it.key" class="bh-row" :class="{ done: it.done }" :data-key="it.key">
            <span class="bh-tag" :class="it.tone">{{ it.tag }}</span>
            <button type="button" class="bh-row-main" @click="open(it)">
              <b>{{ it.title }}</b>
              <span>{{ it.meta }}</span>
            </button>
            <span class="bh-when" :class="it.tone === 'bad' ? 'bad' : ''">{{ it.when }}</span>
            <div class="bh-row-acts">
              <template v-if="it.task">
                <button type="button" class="bh-act" :disabled="it.done" :aria-label="`Concluir ${it.title}`" @click="complete(it)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>Concluir
                </button>
              </template>
              <template v-else-if="it.approval">
                <button type="button" class="bh-act" :aria-expanded="rejecting === it.id" @click="toggleReject(it.id)">Reprovar</button>
                <button type="button" class="bh-act primary" @click="approve(it.approval)">Aprovar</button>
              </template>
              <template v-else-if="it.note">
                <button type="button" class="bh-act" :aria-label="`Dispensar: ${it.title}`" @click="dismiss(it)">Dispensar</button>
              </template>
            </div>
            <form v-if="it.approval && rejecting === it.id" class="bh-reject" @submit.prevent="reject(it.approval)">
              <input
                ref="rejectInput" v-model="rejectNote" maxlength="500" :aria-label="`Motivo da reprovação de ${it.title}`"
                :placeholder="`O que falta? (só ${firstOf(it.approval.who) ?? 'a pessoa'} vê)`" @keydown.esc.stop="rejecting = 0"
              >
              <button type="submit" class="bh-act primary" :disabled="sending">Enviar</button>
            </form>
          </li>
        </TransitionGroup>
        <div v-else class="bh-empty">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></svg>
          <div><b>{{ emptyText.title }}</b><span>{{ emptyText.hint }}</span></div>
        </div>

        <div class="bh-card-foot">
          <RouterLink to="/my-tasks" class="bh-link">
            {{ hiddenCount ? `Mais ${hiddenCount} em Minhas tarefas` : 'Abrir Minhas tarefas' }}
          </RouterLink>
          <button v-if="approvals.length > 1 && (filter === 'all' || filter === 'approval')" type="button" class="bh-link" @click="approveAll">
            Aprovar todas ({{ approvals.length }})
          </button>
        </div>
        <p id="bh-keys-help" class="sr-only">Use J e K ou as setas para ir de um item a outro, X para concluir uma tarefa, A para aprovar e R para reprovar.</p>
      </section>

      <!-- Agenda: reuniões e entregas na mesma linha do tempo -->
      <section class="bh-card bh-agenda" aria-labelledby="bh-ag-title">
        <div class="bh-card-head">
          <h2 id="bh-ag-title">Agenda</h2>
          <RouterLink to="/calendar" class="bh-link bh-push">Abrir calendário</RouterLink>
        </div>
        <div v-if="loadingToday" class="bh-skel-list" aria-hidden="true"><span v-for="i in 3" :key="i" /></div>
        <ol v-else-if="agenda.length" class="bh-days">
          <li v-for="d in agenda" :key="d.key">
            <h3 class="bh-day" :class="{ now: d.isToday }">{{ d.label }}</h3>
            <ul>
              <li v-for="e in d.items" :key="e.key" class="bh-ev">
                <span class="bh-ev-ico" :class="e.kind" aria-hidden="true">
                  <svg v-if="e.kind === 'meet'" viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2.5" /><path d="M16 10.5l5-3v9l-5-3" /></svg>
                  <svg v-else viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
                </span>
                <RouterLink :to="e.to" class="bh-ev-main">
                  <b>{{ e.title }}</b>
                  <span>{{ e.meta }}</span>
                </RouterLink>
                <a v-if="e.link" :href="e.link" target="_blank" rel="noopener" class="bh-act" :aria-label="`Entrar na reunião ${e.title}`">Entrar</a>
                <span v-else class="bh-ev-when">{{ e.when }}</span>
              </li>
            </ul>
          </li>
        </ol>
        <p v-else class="bh-muted">Nenhuma reunião ou entrega pela frente.</p>
        <p class="bh-note">Reuniões dos próximos 7 dias e entregas dos próximos 30.</p>
      </section>
    </div>

    <!-- Carteira de projetos: status, progresso, prazo e equipe -->
    <section class="bh-card bh-projects" aria-labelledby="bh-pj-title">
      <div class="bh-card-head">
        <h2 id="bh-pj-title">Projetos</h2>
        <span class="bh-count">{{ loadingToday ? '…' : activeProjects.length }}</span>
        <label class="bh-sort bh-push">
          <span>Ordenar por</span>
          <select v-model="sortBy" aria-label="Ordenar projetos por">
            <option value="risk">Risco</option>
            <option value="deadline">Entrega</option>
            <option value="progress">Progresso</option>
            <option value="name">Nome</option>
          </select>
        </label>
        <RouterLink to="/projects" class="bh-link">Ver todos</RouterLink>
      </div>

      <div v-if="loadingToday" class="bh-skel-list" aria-hidden="true"><span v-for="i in 3" :key="i" /></div>
      <div v-else-if="sortedProjects.length" class="bh-table-wrap">
        <table class="bh-table">
          <thead>
            <tr>
              <th scope="col">Projeto</th>
              <th scope="col">Progresso</th>
              <th scope="col">Entrega</th>
              <th scope="col" class="c-pace">Ritmo</th>
              <th scope="col" class="c-late">Atrasadas</th>
              <th scope="col">Status</th>
              <th scope="col" class="c-team">Equipe</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in sortedProjects" :key="p.id" @click="router.push(`/projects/${p.id}`)">
              <th scope="row">
                <span class="bh-pj">
                  <RouterLink :to="`/projects/${p.id}`" class="bh-pj-name" :title="p.name" @click.stop>{{ p.name }}</RouterLink>
                  <span v-if="p.is_leader" class="bh-role">Líder</span>
                </span>
              </th>
              <td>
                <span class="bh-prog">
                  <span class="bh-bar" role="progressbar" :aria-valuenow="p.progress" aria-valuemin="0" aria-valuemax="100" :aria-label="`Progresso de ${p.name}`"><i :style="{ width: `${p.progress}%` }" /></span>
                  <span class="bh-num">{{ p.progress }}%</span>
                </span>
              </td>
              <td>
                <template v-if="p.deadline">
                  <span class="bh-num">{{ fmtDay(p.deadline) }}</span>
                  <small class="bh-rel" :class="{ bad: daysTo(p.deadline) < 0 }">{{ relDays(p.deadline) }}</small>
                </template>
                <span v-else class="bh-dash">Sem prazo</span>
              </td>
              <td class="c-pace"><span :class="paceTone(p)">{{ paceText(p) }}</span></td>
              <td class="c-late"><span class="bh-num" :class="{ bad: p.late_tasks }">{{ p.late_tasks || '—' }}</span></td>
              <td><span class="bh-pill" :class="statusOf(p).tone" :title="statusOf(p).why">{{ statusOf(p).label }}</span></td>
              <td class="c-team">
                <span class="bh-avatars">
                  <UserAvatar v-for="m in p.members.slice(0, 4)" :key="m.id" :user="m" class="bh-av" :title="m.name" />
                  <span v-if="p.members.length > 4" class="bh-av more">+{{ p.members.length - 4 }}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="bh-empty">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h6l2 2h10v10H3z" /></svg>
        <div><b>Nenhum projeto em andamento</b><span>Crie um projeto ou entre numa equipe pelo convite.</span></div>
        <RouterLink to="/projects" class="bh-act bh-push">Ir para Projetos</RouterLink>
      </div>
      <p v-if="doneCount" class="bh-note">{{ plural(doneCount, 'projeto concluído fica', 'projetos concluídos ficam') }} em Projetos.</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type ComponentPublicInstance } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { dashboardApi, tasksApi } from '@/api/projects'
import { todayApi, type TodayData, type TodayProject } from '@/api/today'
import type { AppNotification } from '@/api/notifications'
import { useNotificationsStore } from '@/stores/notifications'
import { useRealtimeStore } from '@/stores/realtime'
import { useToast } from '@/composables/useToast'
import { useShortcuts } from '@/composables/useShortcuts'
import { undoableDelete } from '@/composables/useUndoDelete'
import { completeWithUndo } from '@/composables/useMobileTaskActions'
import { usePomodoro } from '@/composables/usePomodoro'
import UserAvatar from '@/components/ui/UserAvatar.vue'

/**
 * Início do plano Business (computador). Responde, nesta ordem:
 * 1. o que precisa de mim agora (uma fila só, por urgência, com a ação na linha);
 * 2. o que vem pela frente (reuniões e entregas numa agenda);
 * 3. algum projeto está em risco (carteira com status, ritmo e atrasos).
 * Cada informação aparece uma vez. Os números do topo filtram a fila.
 */

interface MyTask {
  id: number; title: string; status: string; due_date: string | null; is_overdue: boolean
  approval_status: string | null; project: { id: number; name: string }
}
type Approval = TodayData['approvals'][number]
type Filter = 'all' | 'late' | 'today' | 'approval' | 'week'
type Tone = 'bad' | 'accent' | 'warn' | 'muted'
interface QueueItem {
  key: string; id: number; rank: number; tag: string; tone: Tone
  title: string; meta: string; when: string; done?: boolean
  task?: MyTask; approval?: Approval; note?: AppNotification
}

const router = useRouter()
const toast = useToast()
const shortcuts = useShortcuts()
const pomo = usePomodoro()
const notifications = useNotificationsStore()
const realtimeStore = useRealtimeStore()

/* ── Dados ── */
const today = ref<TodayData | null>(null)
const approvals = ref<Approval[]>([])
const tasks = ref<MyTask[]>([])
const loadingToday = ref(true)
const loadingTasks = ref(true)
const loadError = ref(false)
const loadingQueue = computed(() => loadingToday.value || loadingTasks.value)
const pendingApproval = new Set<number>()

async function loadToday() {
  try {
    const { data } = await todayApi.get({ projects: true })
    today.value = data
    // Não traz de volta o que está esperando o "Desfazer" da aprovação
    approvals.value = data.approvals.filter(a => !pendingApproval.has(a.id))
    loadError.value = false
  } catch { loadError.value = !today.value } finally { loadingToday.value = false }
}
async function loadTasks() {
  try { tasks.value = (await dashboardApi.myTasks()).data as MyTask[] } catch { /* fila sem as tarefas */ } finally { loadingTasks.value = false }
}
function reload() {
  loadingToday.value = true
  void loadToday(); void loadTasks()
}
onMounted(() => { void loadToday(); void loadTasks() })

// Tempo real: recarrega quieto quando algo do usuário muda
let staleTimer: ReturnType<typeof setTimeout> | null = null
watch(() => realtimeStore.dashboardStaleTick, () => {
  if (staleTimer) clearTimeout(staleTimer)
  staleTimer = setTimeout(() => { void loadToday(); void loadTasks() }, 400)
})
onUnmounted(() => { if (staleTimer) clearTimeout(staleTimer) })

/* ── Datas ── */
const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const todayStr = ymd(new Date())
const weekEnd = ymd(new Date(Date.now() + 7 * 86_400_000))
const atNoon = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`)
const daysTo = (date: string) => Math.round((atNoon(date).getTime() - atNoon(todayStr).getTime()) / 86_400_000)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const shortName = (name: string) => name.split(' — ')[0]
const firstOf = (name: string | null) => name?.split(' ')[0] ?? null
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const dateLabel = cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))
const thisYear = new Date().getFullYear()
function fmtDay(date: string) {
  const d = atNoon(date)
  const s = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace(' de ', ' ').replace('.', '')
  return d.getFullYear() === thisYear ? s : `${s} ${d.getFullYear()}`
}
function relDays(date: string) {
  const n = daysTo(date)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`
}
const weekday = (date: string) => cap(atNoon(date).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '').replace(',', ''))
function ago(iso: string) {
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  return relDays(ymd(new Date(iso)))
}
function clock(iso: string) {
  const d = new Date(iso), h = d.getHours(), m = d.getMinutes()
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

/* ── Fila "Precisa de você" ── */
const justDone = ref(new Set<number>())
const openTasks = computed(() => tasks.value.filter(t => t.status !== 'done' || justDone.value.has(t.id)))
const openTotal = computed(() => tasks.value.filter(t => t.status !== 'done').length)
const isToday = (t: MyTask) => !t.is_overdue && t.due_date?.slice(0, 10) === todayStr
const isWeek = (t: MyTask) => { const d = t.due_date?.slice(0, 10); return !t.is_overdue && !!d && d > todayStr && d <= weekEnd }

const NOTE_TAG: Record<string, string> = { task_mention: 'Menção', task_comment: 'Comentário', task_rejected: 'Reprovada', task_nudge: 'Cutucão' }
const notes = computed(() => notifications.items
  .filter(n => !n.read_at && n.type in NOTE_TAG && n.data?.project_id)
  .slice(0, 5))

function taskItem(t: MyTask, kind: 'late' | 'today' | 'week'): QueueItem {
  const due = t.due_date?.slice(0, 10) ?? ''
  const base = { key: `t${t.id}`, id: t.id, title: t.title, task: t, done: t.status === 'done' }
  if (kind === 'late') {
    const d = due ? -daysTo(due) : 0
    return { ...base, rank: 0 - d / 1000, tag: 'Atrasada', tone: 'bad', meta: `${shortName(t.project.name)} · venceu ${due ? fmtDay(due) : ''}`, when: d <= 1 ? 'ontem' : `há ${d} dias` }
  }
  if (kind === 'today') return { ...base, rank: 2, tag: 'Hoje', tone: 'accent', meta: shortName(t.project.name), when: 'hoje' }
  return { ...base, rank: 4 + daysTo(due) / 100, tag: 'Esta semana', tone: 'muted', meta: shortName(t.project.name), when: weekday(due) }
}
const lists = computed(() => {
  const late = openTasks.value.filter(t => t.is_overdue).map(t => taskItem(t, 'late'))
  const dueToday = openTasks.value.filter(isToday).map(t => taskItem(t, 'today'))
  const week = openTasks.value.filter(isWeek).map(t => taskItem(t, 'week'))
  const appr: QueueItem[] = approvals.value.map(a => ({
    key: `a${a.id}`, id: a.id, rank: 1, tag: 'Aprovação', tone: 'warn', approval: a,
    title: a.title, meta: `${firstOf(a.who) ?? 'Sem responsável'} · ${shortName(a.project.name)}`, when: 'em revisão',
  }))
  const note: QueueItem[] = notes.value.map(n => ({
    key: `n${n.id}`, id: n.id, rank: 3, tag: NOTE_TAG[n.type], tone: n.type === 'task_rejected' ? 'bad' : 'muted', note: n,
    title: n.message || n.title, meta: n.title, when: ago(n.created_at),
  }))
  return { late, today: dueToday, week, approval: appr, note }
})

const filter = ref<Filter>('all')
const FILTER_LABEL: Record<Filter, string> = { all: '', late: 'Só atrasadas', today: 'Só de hoje', approval: 'Só aprovações', week: 'Só desta semana' }
function setFilter(f: Filter) { filter.value = filter.value === f ? 'all' : f }

const MAX_ROWS = 10
const ordered = computed<QueueItem[]>(() => {
  const l = lists.value
  if (filter.value !== 'all') return l[filter.value]
  return [...l.late, ...l.approval, ...l.today, ...l.note, ...l.week].sort((a, b) => a.rank - b.rank)
})
const shown = computed(() => ordered.value.slice(0, MAX_ROWS))
const hiddenCount = computed(() => Math.max(0, ordered.value.length - MAX_ROWS))

const kpis = computed(() => [
  { key: 'late' as const, label: 'Atrasadas', hint: 'venceram, no seu nome', count: lists.value.late.filter(i => !i.done).length, alert: true },
  { key: 'today' as const, label: 'Para hoje', hint: 'vencem hoje', count: lists.value.today.filter(i => !i.done).length, alert: false },
  { key: 'approval' as const, label: 'Aguardando você', hint: 'para aprovar', count: approvals.value.length, alert: false },
  { key: 'week' as const, label: 'Esta semana', hint: 'vencem nos próximos 7 dias', count: lists.value.week.filter(i => !i.done).length, alert: false },
])

const emptyText = computed(() => {
  const next = tasks.value
    .filter(t => t.status !== 'done' && t.due_date && t.due_date.slice(0, 10) > weekEnd)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))[0]
  const hint = next ? `Próxima: ${next.title}, ${fmtDay(next.due_date!)}.` : 'Nada atrasado, para hoje ou esperando a sua aprovação.'
  switch (filter.value) {
    case 'late': return { title: 'Nenhuma tarefa atrasada', hint: 'Tudo o que é seu está dentro do prazo.' }
    case 'today': return { title: 'Nada vence hoje', hint }
    case 'approval': return { title: 'Nada esperando a sua aprovação', hint: 'Quando alguém mandar uma tarefa para revisão, ela aparece aqui.' }
    case 'week': return { title: 'Nada vence nos próximos 7 dias', hint }
    default: return { title: 'Tudo em dia', hint }
  }
})

/* ── Ações da fila ── */
function openTask(projectId: number, taskId: number) {
  router.push({ path: `/projects/${projectId}/kanban`, query: { tarefa: String(taskId) } })
}
function open(it: QueueItem) {
  if (it.task) return openTask(it.task.project.id, it.task.id)
  if (it.approval) return openTask(it.approval.project.id, it.approval.id)
  if (it.note) {
    const n = it.note
    void notifications.markRead(n.id).catch(() => {})
    const pid = Number(n.data?.project_id), tid = Number(n.data?.task_id)
    if (tid) openTask(pid, tid)
    else router.push(`/projects/${pid}`)
  }
}

let refreshTimer: ReturnType<typeof setTimeout> | null = null
function setStatus(t: MyTask, status: string) {
  tasks.value = tasks.value.map(x => (x.id === t.id ? { ...x, status } : x))
  const s = new Set(justDone.value)
  if (status === 'done') {
    s.add(t.id)
    // Fica um instante riscada antes de sair da lista
    setTimeout(() => { const n = new Set(justDone.value); n.delete(t.id); justDone.value = n }, reducedMotion() ? 0 : 650)
  } else s.delete(t.id)
  justDone.value = s
  // Progresso e ritmo dos projetos acompanham
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => { void loadToday() }, 1500)
}
onUnmounted(() => { if (refreshTimer) clearTimeout(refreshTimer) })
function complete(it: QueueItem) {
  const t = it.task
  if (!t || t.status === 'done') return
  completeWithUndo({ projectId: t.project.id, task: t, apply: s => setStatus(t, s) })
}

function approve(a: Approval) {
  let at = -1
  pendingApproval.add(a.id)
  undoableDelete({
    message: `Aprovada: "${a.title}"`,
    remove: () => { at = approvals.value.findIndex(x => x.id === a.id); approvals.value = approvals.value.filter(x => x.id !== a.id) },
    restore: () => {
      pendingApproval.delete(a.id)
      if (approvals.value.some(x => x.id === a.id)) return
      const list = [...approvals.value]; list.splice(Math.max(0, at), 0, a); approvals.value = list
    },
    commit: () => tasksApi.approveTask(a.project.id, a.id).finally(() => { pendingApproval.delete(a.id); void loadToday() }),
    error: 'Não foi possível aprovar. A tarefa voltou para a lista.',
  })
}
function approveAll() {
  const batch = [...approvals.value]
  if (!batch.length) return
  batch.forEach(a => pendingApproval.add(a.id))
  undoableDelete({
    message: `${plural(batch.length, 'tarefa aprovada', 'tarefas aprovadas')}`,
    remove: () => { approvals.value = approvals.value.filter(x => !batch.some(b => b.id === x.id)) },
    restore: () => {
      batch.forEach(a => pendingApproval.delete(a.id))
      approvals.value = [...batch, ...approvals.value.filter(x => !batch.some(b => b.id === x.id))]
    },
    commit: async () => {
      const res = await Promise.allSettled(batch.map(a => tasksApi.approveTask(a.project.id, a.id)))
      batch.forEach(a => pendingApproval.delete(a.id))
      void loadToday()
      const failed = res.filter(r => r.status === 'rejected').length
      if (failed) toast.error(`${plural(failed, 'tarefa não foi aprovada', 'tarefas não foram aprovadas')}. Elas voltaram para a lista.`)
    },
    error: 'Não foi possível aprovar. As tarefas voltaram para a lista.',
  })
}

const rejecting = ref(0)
const rejectNote = ref('')
const rejectInput = ref<HTMLInputElement[] | null>(null)
const sending = ref(false)
async function toggleReject(id: number) {
  rejecting.value = rejecting.value === id ? 0 : id
  rejectNote.value = ''
  await nextTick()
  rejectInput.value?.[0]?.focus()
}
async function reject(a: Approval) {
  if (sending.value) return
  sending.value = true
  const note = rejectNote.value.trim()
  try {
    await tasksApi.rejectTask(a.project.id, a.id, note || undefined)
    approvals.value = approvals.value.filter(x => x.id !== a.id)
    rejecting.value = 0
    const who = firstOf(a.who)
    toast.success(who ? `Voltou para ${who}${note ? ' com o motivo' : ''}.` : 'Tarefa reprovada.')
  } catch {
    toast.error('Não foi possível reprovar agora. Tente de novo.')
  } finally {
    sending.value = false
  }
}
function dismiss(it: QueueItem) {
  if (it.note) void notifications.markRead(it.note.id).catch(() => toast.error('Não foi possível dispensar agora.'))
}
function newTask() {
  if (shortcuts.openQuickTask) shortcuts.openQuickTask()
  else shortcuts.openPalette()
}

/* ── Teclado na fila: J/K (ou setas) navegam, X conclui, A aprova, R reprova ── */
const listEl = ref<ComponentPublicInstance | null>(null)
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function rowButtons(): HTMLButtonElement[] {
  const el = listEl.value?.$el as HTMLElement | undefined
  return el ? [...el.querySelectorAll<HTMLButtonElement>('.bh-row-main')] : []
}
function focusRow(i: number) {
  const btns = rowButtons()
  if (!btns.length) return
  btns[Math.max(0, Math.min(btns.length - 1, i))].focus()
}
function onListKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea, select')) return
  const row = target.closest<HTMLElement>('.bh-row')
  if (!row) return
  const idx = rowButtons().findIndex(b => row.contains(b))
  const it = shown.value.find(x => x.key === row.dataset.key)
  const key = e.key.toLowerCase()
  if (key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); focusRow(idx + 1) }
  else if (key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); focusRow(idx - 1) }
  else if (key === 'x' && it?.task) { e.preventDefault(); complete(it); void nextTick(() => focusRow(idx + 1)) }
  else if (key === 'a' && it?.approval) { e.preventDefault(); approve(it.approval); void nextTick(() => focusRow(idx)) }
  else if (key === 'r' && it?.approval) { e.preventDefault(); void toggleReject(it.id) }
}

/* ── Agenda: reuniões (7 dias) e entregas (30 dias) por dia ── */
const projects = computed<TodayProject[]>(() => today.value?.projects ?? [])
const agenda = computed(() => {
  type Ev = { key: string; date: string; sort: string; kind: 'meet' | 'deliv'; title: string; meta: string; to: string; link: string | null; when: string }
  const evs: Ev[] = []
  for (const m of today.value?.meetings ?? []) {
    const link = m.location && /^https?:\/\//i.test(m.location) ? m.location : null
    evs.push({
      key: `m${m.id}`, date: ymd(new Date(m.scheduled_at)), sort: m.scheduled_at, kind: 'meet', title: m.title,
      meta: `${clock(m.scheduled_at)} · ${m.location && !link ? m.location : shortName(m.project.name)}`,
      to: `/projects/${m.project.id}/meetings`, link, when: clock(m.scheduled_at),
    })
  }
  for (const p of projects.value) {
    if (!p.deadline || p.status === 'completed' || p.progress >= 100) continue
    const n = daysTo(p.deadline)
    if (n < 0 || n > 30) continue
    evs.push({
      key: `d${p.id}`, date: p.deadline.slice(0, 10), sort: `${p.deadline.slice(0, 10)}T23:59`, kind: 'deliv',
      title: `Entrega: ${shortName(p.name)}`, meta: `${p.progress}% concluído · ${plural(p.open_tasks, 'tarefa aberta', 'tarefas abertas')}`,
      to: `/projects/${p.id}`, link: null, when: relDays(p.deadline),
    })
  }
  evs.sort((a, b) => (a.sort < b.sort ? -1 : 1))
  const days: Array<{ key: string; label: string; isToday: boolean; items: Ev[] }> = []
  for (const e of evs.slice(0, 7)) {
    let d = days.find(x => x.key === e.date)
    if (!d) {
      const n = daysTo(e.date)
      const label = n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : cap(atNoon(e.date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', ''))
      d = { key: e.date, label, isToday: n === 0, items: [] }
      days.push(d)
    }
    d.items.push(e)
  }
  return days
})

/* ── Projetos: status calculado, ritmo e ordenação (lembrada no navegador) ── */
const activeProjects = computed(() => projects.value.filter(p => p.status !== 'completed'))
const doneCount = computed(() => projects.value.length - activeProjects.value.length)
interface Status { label: string; tone: 'bad' | 'warn' | 'ok' | 'muted'; rank: number; why: string }
function statusOf(p: TodayProject): Status {
  const late = p.late_tasks ? plural(p.late_tasks, 'tarefa atrasada', 'tarefas atrasadas') : ''
  if (p.status === 'paused') return { label: 'Pausado', tone: 'muted', rank: 5, why: 'O projeto está pausado.' }
  if (p.total_tasks && p.progress >= 100) return { label: 'Pronto', tone: 'ok', rank: 6, why: 'Todas as tarefas concluídas.' }
  if (p.deadline && daysTo(p.deadline) < 0) return { label: 'Atrasado', tone: 'bad', rank: 0, why: `A entrega era ${fmtDay(p.deadline)}.` }
  if (!p.deadline) return { label: 'Sem prazo', tone: 'muted', rank: 4, why: 'Defina uma data de entrega para acompanhar o ritmo.' }
  const diff = p.pace?.diff_days ?? 0
  if (diff <= -2) return { label: 'Em risco', tone: 'warn', rank: 1, why: `${plural(-diff, 'dia', 'dias')} atrás do ritmo${late ? ` e ${late}` : ''}.` }
  if (p.late_tasks) return { label: 'Atenção', tone: 'warn', rank: 2, why: `No ritmo, mas com ${late}.` }
  return { label: 'No prazo', tone: 'ok', rank: 3, why: 'Trabalho feito acompanha o tempo que passou.' }
}
function paceText(p: TodayProject) {
  if (!p.pace) return '—'
  const d = p.pace.diff_days
  if (d >= 1) return plural(d, 'dia adiantado', 'dias adiantados')
  if (d <= -1) return `${plural(-d, 'dia', 'dias')} atrás`
  return 'No ritmo'
}
const paceTone = (p: TodayProject) => (p.pace && p.pace.diff_days <= -2 ? 'bad' : p.pace && p.pace.diff_days >= 1 ? 'ok' : '')

type Sort = 'risk' | 'deadline' | 'progress' | 'name'
const SORT_KEY = 'acadflow:biz-home-sort'
const sortBy = ref<Sort>((['risk', 'deadline', 'progress', 'name'] as const).find(s => s === localStorage.getItem(SORT_KEY)) ?? 'risk')
watch(sortBy, v => { try { localStorage.setItem(SORT_KEY, v) } catch { /* navegação privada */ } })
const byDeadline = (a: TodayProject, b: TodayProject) =>
  (a.deadline ?? '9999') < (b.deadline ?? '9999') ? -1 : (a.deadline ?? '9999') > (b.deadline ?? '9999') ? 1 : 0
const sortedProjects = computed(() => {
  const list = [...activeProjects.value]
  switch (sortBy.value) {
    case 'deadline': return list.sort(byDeadline)
    case 'progress': return list.sort((a, b) => a.progress - b.progress)
    case 'name': return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    default: return list.sort((a, b) => statusOf(a).rank - statusOf(b).rank || byDeadline(a, b))
  }
})
</script>

<style scoped>
.bh {
  --bh-bad: #f0506e; --bh-warn: #f5a524; --bh-ok: #22c55e;
  display: flex; flex-direction: column; gap: 20px; max-width: 1480px;
}

/* Cabeçalho */
.bh-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; }
.bh-head-copy { flex: 1 1 320px; min-width: 0; }
.bh-head h1 { font-size: 24px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; color: rgb(var(--ink-strong)); }
.bh-sum { margin-top: 4px; font-size: 13.5px; color: rgb(var(--d-400)); }
.bh-head-actions { display: flex; gap: 8px; }
.bh-btn {
  display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px; border-radius: 10px;
  font-size: 13.5px; font-weight: 600; color: rgb(var(--d-200)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}
.bh-btn:hover { border-color: rgb(var(--d-600)); color: rgb(var(--ink-strong)); }
.bh-btn.primary { color: #fff; background: rgb(var(--accent-600)); border-color: transparent; }
.bh-btn.primary:hover { background: rgb(var(--accent-500)); }
.bh-btn svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bh-btn.primary kbd { color: #fff; background: rgb(255 255 255 / 0.16); border-color: transparent; }

/* Indicadores (filtros) */
.bh-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.bh-kpi {
  display: grid; gap: 2px; padding: 14px 16px; border-radius: 14px; text-align: left;
  background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); transition: border-color 0.15s, background-color 0.15s;
}
.bh-kpi:hover { border-color: rgb(var(--d-600)); }
.bh-kpi.on { border-color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.08); }
.bh-kpi-label { font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.bh-kpi-n { min-height: 34px; font-size: 26px; line-height: 1.3; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--ink-strong)); }
.bh-kpi.alert .bh-kpi-n, .bh-kpi.alert .bh-kpi-label { color: var(--bh-bad); }
.bh-kpi-hint { font-size: 12px; color: rgb(var(--d-400)); }
.bh-skel-n { display: inline-block; width: 34px; height: 24px; margin-top: 5px; border-radius: 6px; background: rgb(var(--d-700)); animation: bh-pulse 1.4s ease-in-out infinite; }

/* Grade principal */
.bh-grid { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); gap: 20px; }
.bh-card { min-width: 0; padding: 18px 20px; border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }
.bh-card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin-bottom: 10px; }
.bh-card-head h2 { font-size: 15px; font-weight: 700; color: rgb(var(--ink-strong)); }
.bh-count { min-width: 24px; padding: 1px 8px; border-radius: 99px; text-align: center; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.bh-push { margin-left: auto; }
.bh-filter { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: rgb(var(--d-300)); }
.bh-keys { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: rgb(var(--d-400)); }
.bh-link { font-size: 12.5px; font-weight: 600; color: rgb(var(--accent-400)); border-radius: 6px; }
.bh-link:hover { color: rgb(var(--accent-300)); text-decoration: underline; text-underline-offset: 3px; }
.bh-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding-top: 12px; border-top: 1px solid rgb(var(--d-700)); }
.bh-note { margin-top: 12px; font-size: 12px; color: rgb(var(--d-400)); }
.bh-muted { font-size: 13px; color: rgb(var(--d-400)); }
.bh-error { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 0; font-size: 13.5px; color: rgb(var(--d-300)); }

/* Linhas da fila */
.bh-list { display: flex; flex-direction: column; }
.bh-row {
  display: grid; grid-template-columns: 84px minmax(0, 1fr) auto auto; align-items: center; gap: 4px 14px;
  margin: 0 -10px; padding: 10px; border-radius: 10px; border-top: 1px solid rgb(var(--d-700));
  transition: background-color 0.15s, opacity 0.2s;
}
.bh-row:first-child { border-top-color: transparent; }
.bh-row:hover, .bh-row:focus-within { background: rgb(var(--d-900) / 0.6); }
.bh-row:focus-within + .bh-row, .bh-row:hover + .bh-row { border-top-color: transparent; }
.bh-tag { justify-self: start; display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 6px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
.bh-tag.bad { color: var(--bh-bad); background: color-mix(in srgb, var(--bh-bad) 14%, transparent); }
.bh-tag.warn { color: var(--bh-warn); background: color-mix(in srgb, var(--bh-warn) 15%, transparent); }
.bh-tag.accent { color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.14); }
.bh-tag.muted { color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.bh-row-main { min-width: 0; padding: 2px 0; text-align: left; border-radius: 6px; }
.bh-row-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.bh-row-main span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.bh-row-main:hover b { color: rgb(var(--accent-400)); }
.bh-row.done .bh-row-main b { text-decoration: line-through; color: rgb(var(--d-400)); }
.bh-when { font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; color: rgb(var(--d-400)); }
.bh-when.bad { color: var(--bh-bad); }
.bh-row-acts { display: flex; gap: 6px; }
.bh-act {
  display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; white-space: nowrap;
  font-size: 12.5px; font-weight: 600; color: rgb(var(--d-200)); background: transparent; border: 1px solid rgb(var(--d-600));
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}
.bh-act:hover { border-color: rgb(var(--d-500)); color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); }
.bh-act[aria-expanded="true"] { border-color: var(--bh-bad); color: var(--bh-bad); }
.bh-act.primary { color: #fff; background: rgb(var(--accent-600)); border-color: transparent; }
.bh-act.primary:hover { background: rgb(var(--accent-500)); }
.bh-act:disabled { opacity: 0.55; cursor: default; }
.bh-act svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.bh-reject { grid-column: 2 / -1; display: flex; gap: 8px; margin-top: 6px; }
.bh-reject input {
  flex: 1; min-width: 0; height: 34px; padding: 0 10px; border-radius: 8px; font: inherit; font-size: 13px;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); outline: none;
}
.bh-reject input:focus { border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.18); }
.bh-row-leave-active { transition: opacity 0.18s ease; }
.bh-row-leave-to { opacity: 0; }
.bh-row-enter-active { transition: opacity 0.18s ease; }
.bh-row-enter-from { opacity: 0; }

.bh-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 14px 0 6px; }
.bh-empty > svg { flex: none; width: 28px; height: 28px; fill: none; stroke: rgb(var(--d-400)); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bh-queue .bh-empty > svg { stroke: var(--bh-ok); }
.bh-empty div { display: grid; min-width: 0; }
.bh-empty b { font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.bh-empty span { font-size: 13px; color: rgb(var(--d-400)); }

/* Esqueletos com o formato das linhas */
.bh-skel-list { display: grid; gap: 8px; }
.bh-skel-list span { height: 48px; border-radius: 10px; background: rgb(var(--d-900)); animation: bh-pulse 1.4s ease-in-out infinite; }
@keyframes bh-pulse { 50% { opacity: 0.5; } }

/* Agenda */
.bh-days { display: grid; gap: 12px; }
.bh-day { margin-bottom: 4px; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); }
.bh-day.now { color: rgb(var(--accent-400)); }
.bh-ev { display: flex; align-items: center; gap: 10px; padding: 7px 0; }
.bh-ev + .bh-ev { border-top: 1px solid rgb(var(--d-700)); }
.bh-ev-ico { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.bh-ev-ico svg { width: 15px; height: 15px; fill: none; stroke: rgb(var(--d-300)); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bh-ev-ico.deliv svg { stroke: rgb(var(--accent-400)); }
.bh-ev-main { flex: 1; min-width: 0; border-radius: 6px; }
.bh-ev-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13.5px; font-weight: 600; color: rgb(var(--ink-strong)); }
.bh-ev-main span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.bh-ev-main:hover b { color: rgb(var(--accent-400)); }
.bh-ev-when { flex: none; font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }

/* Projetos */
.bh-sort { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: rgb(var(--d-400)); }
.bh-sort select {
  height: 30px; padding: 0 28px 0 10px; border-radius: 8px; font: inherit; font-size: 12.5px; font-weight: 600;
  color: rgb(var(--d-200)); background-color: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600));
}
.bh-table-wrap { margin: 0 -10px; overflow-x: auto; }
.bh-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.bh-table thead th { padding: 8px 10px; text-align: left; white-space: nowrap; font-size: 12px; font-weight: 600; color: rgb(var(--d-400)); border-bottom: 1px solid rgb(var(--d-700)); }
.bh-table tbody th, .bh-table td { padding: 12px 10px; text-align: left; vertical-align: middle; font-weight: 400; color: rgb(var(--d-200)); border-top: 1px solid rgb(var(--d-700)); }
.bh-table tbody tr:first-child th, .bh-table tbody tr:first-child td { border-top: 0; }
.bh-table tbody tr { cursor: pointer; transition: background-color 0.15s; }
.bh-table tbody tr:hover { background: rgb(var(--d-900) / 0.6); }
/* A coluna do nome cede espaço e corta com reticências, sem rolagem lateral */
.bh-table tbody th { width: 36%; max-width: 0; }
.bh-pj { display: flex; align-items: center; gap: 8px; min-width: 0; }
.bh-pj-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: rgb(var(--ink-strong)); border-radius: 4px; }
.bh-pj-name:hover { color: rgb(var(--accent-400)); }
.bh-role { flex: none; padding: 1px 6px; border-radius: 5px; font-size: 11px; font-weight: 600; color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.bh-prog { display: flex; align-items: center; gap: 10px; min-width: 130px; }
.bh-bar { flex: 1; max-width: 120px; height: 6px; overflow: hidden; border-radius: 3px; background: rgb(var(--d-700)); }
.bh-bar i { display: block; height: 100%; border-radius: 3px; background: rgb(var(--accent-500)); }
.bh-num { font-variant-numeric: tabular-nums; }
.bh-rel { display: block; font-size: 12px; color: rgb(var(--d-400)); }
.bh-dash { color: rgb(var(--d-400)); }
.bad { color: var(--bh-bad) !important; }
.ok { color: var(--bh-ok); }
.bh-pill { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 99px; white-space: nowrap; font-size: 12px; font-weight: 700; }
.bh-pill.bad { color: var(--bh-bad); background: color-mix(in srgb, var(--bh-bad) 14%, transparent); }
.bh-pill.warn { color: var(--bh-warn); background: color-mix(in srgb, var(--bh-warn) 15%, transparent); }
.bh-pill.ok { color: var(--bh-ok); background: color-mix(in srgb, var(--bh-ok) 14%, transparent); }
.bh-pill.muted { color: rgb(var(--d-300)); background: rgb(var(--d-900)); }
.bh-avatars { display: flex; }
.bh-av { flex: none; width: 26px; height: 26px; margin-left: -6px; border-radius: 99px; font-size: 11px; font-weight: 700; box-shadow: 0 0 0 2px rgb(var(--d-800)); }
.bh-av:first-child { margin-left: 0; }
.bh-av.more { display: grid; place-items: center; color: rgb(var(--d-300)); background: rgb(var(--d-700)); }

kbd { padding: 1px 5px; border-radius: 5px; font-family: "Geist Mono", ui-monospace, monospace; font-size: 11px; color: rgb(var(--d-300)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); }

/* Foco visível em tudo que é clicável */
.bh :is(button, a, select, [tabindex]):focus-visible { outline: 2px solid rgb(var(--accent-400)); outline-offset: 2px; }

/* Larguras médias: menos colunas, sem sobrar buraco */
@media (max-width: 1320px) { .c-team { display: none; } }
@media (max-width: 1180px) {
  .bh-grid { grid-template-columns: minmax(0, 1fr); }
  .bh-keys { display: none; }
}
@media (max-width: 1080px) {
  .c-pace { display: none; }
  .bh-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .c-late { display: none; }
  .bh-row { grid-template-columns: minmax(0, 1fr) auto; }
  .bh-tag { grid-column: 1 / -1; }
  .bh-when { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .bh-skel-list span, .bh-skel-n { animation: none; }
  .bh-row-leave-active, .bh-row-enter-active { transition: none; }
}
</style>

<style>
/* Tema claro: tons de status com contraste suficiente sobre fundo claro */
html[data-theme="light"] .bh { --bh-bad: #c81e44; --bh-warn: #a15c00; --bh-ok: #12803a; }
</style>
