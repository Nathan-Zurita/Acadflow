<template>
  <div class="home-pc stagger-in">
    <!-- Topo: resumo do dia + mesa de estudo 3D (cada objeto é uma ferramenta) -->
    <section class="hp-hero" aria-label="Sua mesa de estudo em 3D">
      <StudyDesk :meetings="today?.meetings ?? []" :approvals="approvals" @approvals="jump('approvals')" />
      <div class="hp-copy">
        <p class="hp-eyebrow">{{ greeting }}{{ firstName ? `, ${firstName}` : '' }}</p>
        <h1 class="hp-title font-display">{{ headline }}</h1>
        <p class="hp-lead">{{ lead }}</p>
        <div v-if="chips.length" class="hp-chips">
          <button v-for="c in chips" :key="c.to" type="button" class="hp-chip" :style="{ '--c': c.color }" @click="jump(c.to)">
            <i />{{ c.label }}
          </button>
        </div>
        <p class="hp-hint"><b>Sua mesa.</b> Cada objeto é uma ferramenta sua: passe o mouse e clique para usar. Arraste para girar.</p>
      </div>
    </section>

    <!-- Quadro do dia -->
    <section class="hp-board">
      <div class="hp-col">
        <div id="hp-deliveries" class="hp-panel" :class="{ flash: flashing === 'deliveries' }">
          <div class="hp-head">
            <h2>Entregas chegando</h2><span class="hp-n">{{ deliveries.length }}</span>
            <RouterLink to="/projects" class="hp-more">Ver projetos</RouterLink>
          </div>
          <div v-if="loadingToday" class="hp-skel"><span v-for="i in 2" :key="i" class="tall" /></div>
          <template v-else-if="deliveries.length">
            <RouterLink v-for="d in deliveries" :key="d.id" :to="`/projects/${d.id}`" class="hp-deliv" :style="{ '--c': paceOf(d).tone }">
              <div class="hp-deliv-top">
                <span class="hp-pdot" :style="{ '--c': colorOf(d.id) }"><i /></span>
                <h3>{{ d.name }}</h3>
                <span class="hp-pill" :class="{ hot: daysTo(d.deadline) <= 3 }">{{ deadlineLabel(d.deadline) }}</span>
              </div>
              <div class="hp-bar" aria-hidden="true"><i v-for="(s, i) in segments(d)" :key="i" :class="s" /></div>
              <div class="hp-deliv-foot">
                <span v-if="d.members.length" class="hp-avatars">
                  <UserAvatar v-for="m in d.members" :key="m.id" :user="m" class="hp-av" />
                </span>
                <span>{{ d.progress }}% · {{ plural(d.open_tasks, 'aberta', 'abertas') }}</span>
                <span class="hp-pace">{{ paceOf(d).text }}</span>
              </div>
              <span class="hp-deliv-go">Abrir a visão geral do projeto</span>
            </RouterLink>
          </template>
          <p v-else class="hp-empty">Nenhuma entrega nos próximos 7 dias. Bom momento para adiantar.</p>
        </div>

        <div id="hp-approvals" class="hp-panel" :class="{ flash: flashing === 'approvals' }">
          <div class="hp-head"><h2>Esperando você aprovar</h2><span class="hp-n">{{ approvals.length }}</span></div>
          <div v-if="loadingToday" class="hp-skel"><span v-for="i in 2" :key="i" /></div>
          <TransitionGroup v-else-if="approvals.length" name="hp-row" tag="div">
            <div v-for="a in approvals" :key="a.id" class="hp-appr">
              <UserAvatar :user="{ name: a.who ?? '?' }" class="hp-av lg" />
              <button type="button" class="hp-appr-main" @click="openTask(a.project.id, a.id)">
                <b>{{ a.title }}</b><span>{{ a.who ? `${a.who.split(' ')[0]} · ` : '' }}{{ shortName(a.project.name) }}</span>
              </button>
              <button type="button" class="hp-mini no" :aria-expanded="rejecting === a.id" @click="toggleReject(a.id)">Reprovar</button>
              <button type="button" class="hp-mini ok" @click="approve(a)">Aprovar</button>
              <form v-if="rejecting === a.id" class="hp-reject" @submit.prevent="reject(a)">
                <input
                  ref="rejectInput" v-model="rejectNote" maxlength="500" :aria-label="`Motivo da reprovação de ${a.title}`"
                  :placeholder="`O que falta? (só ${a.who?.split(' ')[0] ?? 'a pessoa'} vê)`" @keydown.esc="rejecting = 0"
                >
                <button type="submit" class="hp-mini ok" :disabled="sending">Enviar</button>
              </form>
            </div>
          </TransitionGroup>
          <p v-else class="hp-empty">Nada esperando você. Tudo revisado.</p>
        </div>
      </div>

      <div class="hp-col">
        <div id="hp-tasks" class="hp-panel" :class="{ flash: flashing === 'tasks' }">
          <div class="hp-head">
            <h2>Suas tarefas</h2><span class="hp-n">{{ openCount }}</span>
            <RouterLink to="/my-tasks" class="hp-more">Abrir Minhas tarefas</RouterLink>
          </div>
          <div v-if="loadingTasks" class="hp-skel"><span v-for="i in 4" :key="i" /></div>
          <template v-else>
            <p v-if="groups[0]?.key === 'later'" class="hp-sub hp-free">Nada seu vence esta semana. Dá para adiantar:</p>
            <template v-for="g in groups" :key="g.key">
              <div class="hp-group" :class="{ late: g.key === 'late' }">{{ g.label }}</div>
              <div
                v-for="t in g.items" :key="t.id" class="hp-task"
                :class="{ done: t.status === 'done' }"
              >
                <button type="button" class="hp-check" :aria-label="`Concluir ${t.title}`" :disabled="t.status === 'done'" @click="complete(t)">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                </button>
                <button type="button" class="hp-task-main" @click="openTask(t.project.id, t.id)">
                  <b>{{ t.title }}</b>
                  <span :style="{ '--c': colorOf(t.project.id) }"><i /><em>{{ shortName(t.project.name) }}</em></span>
                </button>
                <span class="hp-due" :class="g.key">{{ dueLabel(t, g.key) }}</span>
              </div>
            </template>
            <p v-if="!groups.length" class="hp-empty">Tudo em dia. Nenhuma tarefa aberta no seu nome.</p>
          </template>
          <button type="button" class="hp-add" @click="newTask">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            Adicionar tarefa<kbd>N</kbd>
          </button>
        </div>
      </div>

      <div class="hp-col hp-col-3">
        <div id="hp-meetings" class="hp-panel" :class="{ flash: flashing === 'meetings' }">
          <div class="hp-head"><h2>Próximas reuniões</h2></div>
          <div v-if="loadingToday" class="hp-skel"><span v-for="i in 2" :key="i" /></div>
          <template v-else-if="today?.meetings.length">
            <div v-for="m in today.meetings" :key="m.id" class="hp-meet">
              <div class="hp-leaf"><small>{{ meetDow(m.scheduled_at) }}</small><b>{{ meetDay(m.scheduled_at) }}</b></div>
              <RouterLink :to="`/projects/${m.project.id}/meetings`" class="hp-meet-main">
                <b>{{ m.title }}</b>
                <span>{{ meetTime(m.scheduled_at) }} · {{ m.location && !isLink(m.location) ? m.location : shortName(m.project.name) }}</span>
              </RouterLink>
              <a v-if="isLink(m.location)" :href="m.location!" target="_blank" rel="noopener" class="hp-mini ok">Entrar</a>
            </div>
          </template>
          <p v-else class="hp-empty">Nenhuma reunião nos próximos 7 dias.</p>
        </div>

        <div id="hp-streak" class="hp-panel">
          <div class="hp-head"><h2>Sequência</h2></div>
          <div class="hp-streak">
            <div class="hp-streak-n font-display">{{ streak.current }}</div>
            <div>
              <b>{{ streak.current === 1 ? 'dia seguido' : 'dias seguidos' }}</b>
              <div class="hp-sub">{{ streak.today || !streak.current ? 'concluindo pelo menos uma tarefa' : 'conclua uma tarefa hoje para manter' }}</div>
            </div>
          </div>
          <div class="hp-week" aria-label="Últimos 7 dias">
            <i v-for="d in week" :key="d.key" :class="{ on: d.on, today: d.today }" :title="d.title">{{ d.letter }}</i>
          </div>
          <p v-if="streak.best > streak.current" class="hp-sub hp-best">Seu recorde: {{ plural(streak.best, 'dia', 'dias') }}</p>
        </div>

        <div class="hp-panel">
          <div class="hp-head"><h2>Atalhos</h2></div>
          <div class="hp-keys">
            <kbd>Ctrl K</kbd><span>Buscar e fazer qualquer coisa</span>
            <kbd>N</kbd><span>Nova tarefa</span>
            <kbd>[</kbd><span>Recolher o menu</span>
            <kbd>Esc</kbd><span>Fechar painel</span>
            <kbd>?</kbd><span>Mostrar todos os atalhos</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Conquistas e sequência de dias -->
    <AchievementGallery />

    <!-- Torre de entregas: cada tarefa concluída vira um bloco 3D -->
    <TowerSection />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { dashboardApi, tasksApi } from '@/api/projects'
import { todayApi, type TodayData, type TodayDelivery } from '@/api/today'
import { useAuthStore } from '@/stores/auth'
import { useRealtimeStore } from '@/stores/realtime'
import { useToast } from '@/composables/useToast'
import { useShortcuts } from '@/composables/useShortcuts'
import { undoableDelete } from '@/composables/useUndoDelete'
import { completeWithUndo } from '@/composables/useMobileTaskActions'
import { achievementsState, checkAchievements } from '@/components/achievements/achievements'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import AchievementGallery from '@/components/achievements/AchievementGallery.vue'
import TowerSection from '@/components/orb/TowerSection.vue'

/**
 * Início no computador: em cima, o resumo do dia e a mesa de estudo 3D; embaixo,
 * o quadro com entregas chegando (e o ritmo do grupo), o que espera a sua
 * aprovação, suas tarefas, reuniões e a sequência.
 */
// O Three.js só carrega aqui, num pedaço à parte
const StudyDesk = defineAsyncComponent(() => import('@/components/home3d/StudyDesk.vue'))

interface MyTask {
  id: number; title: string; status: string; due_date: string | null; is_overdue: boolean
  approval_status: string | null; project: { id: number; name: string }
}
type Approval = TodayData['approvals'][number]

const auth = useAuthStore()
const router = useRouter()
const realtimeStore = useRealtimeStore()
const toast = useToast()
const shortcuts = useShortcuts() as ReturnType<typeof useShortcuts> & { openQuickTask?: (title?: string) => void }

const today = ref<TodayData | null>(null)
const approvals = ref<Approval[]>([])
const tasks = ref<MyTask[]>([])
const loadingToday = ref(true)
const loadingTasks = ref(true)

async function loadToday() {
  try {
    const { data } = await todayApi.get()
    today.value = data
    // Não traz de volta o que está esperando o "Desfazer" da aprovação
    approvals.value = data.approvals.filter(a => !pendingApproval.has(a.id))
  } catch { /* fica com o que já tinha */ } finally { loadingToday.value = false }
}
async function loadTasks() {
  try { tasks.value = (await dashboardApi.myTasks()).data as MyTask[] } catch { /* estado vazio */ } finally { loadingTasks.value = false }
}
onMounted(() => { void loadToday(); void loadTasks() })

// Tempo real: recarrega quieto quando uma tarefa/membro do usuário muda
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
function daysTo(date: string) {
  return Math.round((new Date(`${date.slice(0, 10)}T12:00:00`).getTime() - new Date(`${todayStr}T12:00:00`).getTime()) / 86_400_000)
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const shortDate = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`)
  .toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '').replace(',', '')
const shortName = (name: string) => name.split(' — ')[0]
const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
const colorOf = (id: number) => COLORS[id % COLORS.length]

/* ── Entregas e ritmo ── */
const deliveries = computed(() => today.value?.deliveries ?? [])
function deadlineLabel(deadline: string) {
  const d = daysTo(deadline)
  if (d < 0) return `Atrasada há ${plural(-d, 'dia', 'dias')}`
  if (d === 0) return 'Entrega hoje'
  if (d === 1) return `Entrega amanhã · ${shortDate(deadline)}`
  return `Entrega em ${d} dias · ${shortDate(deadline)}`
}
function paceOf(d: TodayDelivery) {
  const diff = d.pace?.diff_days ?? 0
  const dias = (n: number) => plural(n, 'dia', 'dias')
  if (diff <= -1) return { diff, text: `${dias(-diff)} atrás do ritmo`, tone: 'var(--hp-bad)' }
  if (diff >= 1) return { diff, text: `${dias(diff)} adiantados`, tone: 'var(--hp-ok)' }
  return { diff, text: 'No ritmo', tone: 'var(--hp-ok)' }
}
// Barrinha da entrega: um pedaço por tarefa (até 24), verde feita, âmbar em revisão
function segments(d: TodayDelivery) {
  const total = Math.max(1, d.total_tasks), n = Math.min(24, total)
  const done = Math.round((d.done_tasks / total) * n), review = Math.round((d.review_tasks / total) * n)
  return Array.from({ length: n }, (_, i) => (i < done ? 'done' : i < done + review ? 'review' : ''))
}

/* ── Aprovações ── */
const pendingApproval = new Set<number>()
function openTask(projectId: number, taskId: number) {
  router.push({ path: `/projects/${projectId}/kanban`, query: { tarefa: String(taskId) } })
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
    const who = a.who?.split(' ')[0]
    toast.success(who ? `Voltou para ${who}${note ? ' com o motivo' : ''}.` : 'Tarefa reprovada.')
  } catch {
    toast.error('Não foi possível reprovar agora. Tente de novo.')
  } finally {
    sending.value = false
  }
}

/* ── Suas tarefas ── */
// Concluída agora fica um instante riscada antes de sair da lista
const justDone = ref(new Set<number>())
const visible = computed(() => tasks.value.filter(t => t.status !== 'done' || justDone.value.has(t.id)))
const groups = computed(() => {
  const late = visible.value.filter(t => t.is_overdue)
  const dueToday = visible.value.filter(t => !t.is_overdue && t.due_date?.slice(0, 10) === todayStr)
  const week = visible.value.filter(t => {
    const d = t.due_date?.slice(0, 10)
    return !t.is_overdue && !!d && d > todayStr && d <= weekEnd
  })
  const out = [
    { key: 'late', label: late.length === 1 ? 'Atrasada' : 'Atrasadas', items: late },
    { key: 'today', label: 'Hoje', items: dueToday },
    { key: 'week', label: 'Esta semana', items: week },
  ].filter(g => g.items.length)
  // Semana livre: mostra as próximas para dar para adiantar
  if (!out.length) {
    const later = visible.value.filter(t => !t.is_overdue && (!t.due_date || t.due_date.slice(0, 10) > weekEnd)).slice(0, 4)
    if (later.length) out.push({ key: 'later', label: 'Mais pra frente', items: later })
  }
  return out
})
const openCount = computed(() => groups.value.reduce((s, g) => s + g.items.filter(t => t.status !== 'done').length, 0))
const todayCount = computed(() => groups.value.filter(g => g.key === 'late' || g.key === 'today').reduce((s, g) => s + g.items.filter(t => t.status !== 'done').length, 0))
function dueLabel(t: MyTask, group: string) {
  if (group === 'today') return 'hoje'
  if (!t.due_date) return ''
  if (group === 'late') { const d = -daysTo(t.due_date); return d === 1 ? 'ontem' : `há ${d} dias` }
  return daysTo(t.due_date) === 1 ? 'amanhã' : shortDate(t.due_date)
}
let refreshTimer: ReturnType<typeof setTimeout> | null = null
function setStatus(t: MyTask, status: string) {
  tasks.value = tasks.value.map(x => (x.id === t.id ? { ...x, status } : x))
  const s = new Set(justDone.value)
  if (status === 'done') {
    s.add(t.id)
    setTimeout(() => { const n = new Set(justDone.value); n.delete(t.id); justDone.value = n }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700)
  } else s.delete(t.id)
  justDone.value = s
  // Entregas, ritmo e sequência acompanham
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => { void loadToday(); void checkAchievements() }, 1500)
}
onUnmounted(() => { if (refreshTimer) clearTimeout(refreshTimer) })
function complete(t: MyTask) {
  completeWithUndo({ projectId: t.project.id, task: t, apply: s => setStatus(t, s) })
}
function newTask() {
  if (shortcuts.openQuickTask) shortcuts.openQuickTask()
  else shortcuts.openPalette()
}

/* ── Reuniões ── */
const isLink = (s: string | null) => !!s && /^https?:\/\//i.test(s)
const meetDow = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').toUpperCase()
const meetDay = (iso: string) => String(new Date(iso).getDate()).padStart(2, '0')
function meetTime(iso: string) {
  const d = new Date(iso), k = ymd(d)
  const day = k === todayStr ? 'Hoje' : k === ymd(new Date(Date.now() + 86_400_000)) ? 'Amanhã' : ''
  const h = d.getHours(), m = d.getMinutes()
  const time = m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
  return day ? `${day}, ${time}` : time
}

/* ── Sequência (o mesmo dado da chama no topo do app) ── */
const streak = computed(() => achievementsState.data?.streak ?? { current: 0, best: 0, today: false })
const week = computed(() => {
  const s = streak.value
  return Array.from({ length: 7 }, (_, i) => {
    const ago = 6 - i
    const d = new Date(Date.now() - ago * 86_400_000)
    // A sequência termina hoje (se já contou) ou ontem
    const on = s.current > 0 && (s.today ? ago < s.current : ago >= 1 && ago <= s.current)
    return {
      key: ymd(d), on, today: ago === 0,
      letter: d.toLocaleDateString('pt-BR', { weekday: 'narrow' }).toUpperCase(),
      title: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
    }
  })
})

/* ── Topo: saudação, título com o resumo do dia e atalhos para os painéis ── */
const firstName = computed(() => auth.user?.display_name || auth.user?.name?.split(' ')[0] || '')
const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' })()
const WORDS = ['Nenhuma', 'Uma', 'Duas', 'Três', 'Quatro', 'Cinco']
const word = (n: number) => WORDS[n] ?? String(n)
const headline = computed(() => {
  if (loadingToday.value) return 'Montando o seu dia…'
  const late = deliveries.value.filter(d => daysTo(d.deadline) < 0).length
  if (late) return `${word(late)} ${late === 1 ? 'entrega atrasada' : 'entregas atrasadas'}.`
  const n = deliveries.value.length
  if (n) return `${word(n)} ${n === 1 ? 'entrega' : 'entregas'} nesta semana.`
  if (todayCount.value) return `${word(todayCount.value)} ${todayCount.value === 1 ? 'tarefa' : 'tarefas'} para hoje.`
  return 'Semana tranquila por aqui.'
})
const lead = computed(() => {
  if (loadingToday.value) return ''
  const parts = deliveries.value.slice(0, 2).map(d => {
    const name = shortName(d.name)
    if (!d.total_tasks) return `${name} ainda não tem tarefas: vale dividir as partes hoje.`
    if (!d.done_tasks && !d.review_tasks) return `${name} ainda não começou: que tal concluir a primeira tarefa?`
    const p = paceOf(d)
    if (p.diff <= -1) return `${name} está ${p.text}.`
    if (p.diff >= 1) return `${name} está ${plural(p.diff, 'dia adiantado', 'dias adiantados')}.`
    return `${name} está no ritmo.`
  })
  if (parts.length) return parts.join(' ')
  const late = groups.value.find(g => g.key === 'late')?.items.length ?? 0
  if (late) return `Você tem ${plural(late, 'tarefa atrasada', 'tarefas atrasadas')}. Dá para colocar em dia.`
  return 'Nenhuma entrega nos próximos 7 dias. Bom momento para adiantar.'
})
const chips = computed(() => {
  const out: Array<{ to: string; label: string; color: string }> = []
  if (todayCount.value) out.push({ to: 'tasks', label: `${plural(todayCount.value, 'tarefa', 'tarefas')} hoje`, color: 'rgb(var(--accent-500))' })
  if (approvals.value.length) out.push({ to: 'approvals', label: `${approvals.value.length} esperando você`, color: 'var(--hp-warn)' })
  const m = today.value?.meetings[0]
  if (m) {
    const d = new Date(m.scheduled_at)
    const dow = ymd(d) === todayStr ? 'hoje' : d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
    out.push({ to: 'meetings', label: `Reunião ${dow} ${meetTime(m.scheduled_at).split(', ').pop()}`, color: 'var(--hp-sky)' })
  }
  return out
})

// Rola até o painel e dá um destaque
const flashing = ref('')
let flashTimer: ReturnType<typeof setTimeout> | null = null
function jump(id: string) {
  const el = document.getElementById(`hp-${id}`); if (!el) return
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  flashing.value = ''
  requestAnimationFrame(() => { flashing.value = id })
  if (flashTimer) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { flashing.value = '' }, 1400)
}
onUnmounted(() => { if (flashTimer) clearTimeout(flashTimer) })
</script>

<style scoped>
.home-pc {
  --hp-ok: #22c55e; --hp-bad: #f0506e; --hp-warn: #f5a524; --hp-sky: #38bdf8; --hp-pink: #ff5fa2;
  --hp-hero-a: #19133a; --hp-hero-b: #0d0b1b;
  display: flex; flex-direction: column; gap: 18px;
}

/* ── Topo com a mesa ── */
.hp-hero {
  position: relative; height: 420px; border-radius: 26px; overflow: hidden; isolation: isolate;
  border: 1px solid rgb(var(--d-700)); background: radial-gradient(120% 140% at 70% 10%, var(--hp-hero-a), var(--hp-hero-b) 70%);
  box-shadow: 0 24px 60px -30px rgb(0 0 0 / 0.75);
}
.hp-copy { position: absolute; left: 28px; top: 26px; bottom: 26px; width: min(360px, 42%); display: flex; flex-direction: column; gap: 12px; pointer-events: none; z-index: 2; }
.hp-copy > * { pointer-events: auto; }
.hp-eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgb(var(--accent-400)); }
.hp-title { font-size: 34px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; color: rgb(var(--ink-strong)); text-wrap: balance; }
.hp-lead { font-size: 15px; max-width: 34ch; color: rgb(var(--d-300)); }
.hp-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.hp-chip {
  display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 11px; border-radius: 999px;
  font-size: 12.5px; font-weight: 600; color: rgb(var(--d-300)); background: rgb(var(--d-900) / 0.78);
  border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(10px); transition: color 0.2s, border-color 0.2s;
}
.hp-chip:hover { color: rgb(var(--ink-strong)); border-color: rgb(var(--d-600)); }
.hp-chip i { width: 7px; height: 7px; border-radius: 99px; background: var(--c); }
.hp-hint { margin-top: auto; font-size: 12px; color: rgb(var(--d-400)); max-width: 40ch; }
.hp-hint b { color: rgb(var(--d-300)); }

/* ── Quadro ── */
.hp-board { display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr) minmax(0, 0.86fr); gap: 18px; align-items: start; }
.hp-col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.hp-panel { min-width: 0; padding: 18px; border-radius: 20px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); scroll-margin: 96px; }
.hp-panel.flash { animation: hp-flash 1.2s ease; }
@keyframes hp-flash { 0%, 100% { box-shadow: none; } 30% { box-shadow: 0 0 0 4px rgb(var(--accent-500) / 0.18), 0 0 0 1px rgb(var(--accent-500)); } }
.hp-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.hp-head h2 { font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 16px; font-weight: 700; color: rgb(var(--ink-strong)); }
.hp-n { padding: 1px 8px; border-radius: 99px; font-size: 12px; font-weight: 700; color: rgb(var(--d-400)); background: rgb(var(--d-900)); }
.hp-more { margin-left: auto; font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400)); }
.hp-more:hover { color: rgb(var(--ink-strong)); }
.hp-empty { font-size: 13px; color: rgb(var(--d-400)); }
.hp-sub { font-size: 12.5px; color: rgb(var(--d-400)); }
.hp-skel { display: grid; gap: 8px; }
.hp-skel span { height: 44px; border-radius: 12px; background: rgb(var(--d-900)); animation: hp-pulse 1.4s ease-in-out infinite; }
.hp-skel span.tall { height: 110px; border-radius: 16px; }
@keyframes hp-pulse { 50% { opacity: 0.5; } }

/* Entregas */
.hp-deliv { display: block; padding: 14px; border-radius: 16px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: border-color 0.2s, transform 0.2s, box-shadow 0.2s; }
.hp-deliv + .hp-deliv { margin-top: 10px; }
.hp-deliv:hover { border-color: rgb(var(--d-600)); transform: translateY(-2px); box-shadow: 0 24px 60px -30px rgb(0 0 0 / 0.75); }
.hp-deliv-top { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; }
.hp-deliv-top h3 { flex: 1 1 calc(100% - 30px); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 700; color: rgb(var(--ink-strong)); }
.hp-pdot { flex: none; display: grid; place-items: center; width: 18px; height: 18px; }
.hp-pdot i { width: 9px; height: 9px; border-radius: 3px; background: var(--c); box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 22%, transparent); }
.hp-pill { --pc: rgb(var(--accent-400)); margin: 6px 0 0 26px; height: 22px; padding: 0 9px; border-radius: 99px; display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 700; color: var(--pc); background: color-mix(in srgb, var(--pc) 16%, transparent); }
.hp-pill.hot { --pc: var(--hp-bad); }
.hp-bar { display: flex; gap: 3px; margin: 12px 0 10px; }
.hp-bar i { flex: 1; height: 6px; border-radius: 3px; background: rgb(var(--d-700)); }
.hp-bar i.done { background: var(--hp-ok); }
.hp-bar i.review { background: var(--hp-warn); }
.hp-deliv-foot { display: flex; align-items: center; gap: 10px; font-size: 12.5px; color: rgb(var(--d-400)); }
.hp-pace { margin-left: auto; font-weight: 600; color: var(--c); white-space: nowrap; }
.hp-deliv-go { display: none; margin-top: 10px; font-size: 12.5px; font-weight: 600; color: rgb(var(--accent-400)); }
.hp-deliv-go::after { content: ' ›'; }
.hp-deliv:hover .hp-deliv-go, .hp-deliv:focus-visible .hp-deliv-go { display: block; }
.hp-avatars { display: flex; }
.hp-av { flex: none; width: 24px; height: 24px; border-radius: 99px; font-size: 10.5px; font-weight: 700; }
.hp-avatars .hp-av { margin-left: -6px; box-shadow: 0 0 0 2px rgb(var(--d-900)); }
.hp-avatars .hp-av:first-child { margin-left: 0; }
.hp-av.lg { width: 28px; height: 28px; font-size: 12px; }

/* Aprovações */
.hp-appr { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid rgb(var(--d-700)); }
.hp-appr:first-child { border-top: 0; padding-top: 0; }
.hp-appr-main { flex: 1; min-width: 0; text-align: left; }
.hp-appr-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: rgb(var(--ink-strong)); }
.hp-appr-main span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.hp-appr-main:hover b { color: rgb(var(--accent-400)); }
.hp-mini { flex: none; display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 9px; font-size: 12.5px; font-weight: 700; transition: background 0.2s, color 0.2s, border-color 0.2s; }
.hp-mini.ok { color: var(--hp-ok); background: color-mix(in srgb, var(--hp-ok) 16%, transparent); }
.hp-mini.ok:hover { color: #fff; background: var(--hp-ok); }
.hp-mini.no { color: rgb(var(--d-400)); border: 1px solid rgb(var(--d-700)); }
.hp-mini.no:hover, .hp-mini.no[aria-expanded="true"] { color: var(--hp-bad); border-color: var(--hp-bad); }
.hp-mini:disabled { opacity: 0.6; }
.hp-reject { display: flex; gap: 6px; width: 100%; }
.hp-reject input {
  flex: 1; min-width: 0; height: 34px; padding: 0 10px; border-radius: 9px; font: inherit; font-size: 13px;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); outline: none;
}
.hp-reject input:focus { border-color: rgb(var(--accent-500)); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.18); }
.hp-row-enter-active, .hp-row-leave-active { transition: opacity 0.3s, transform 0.3s; }
.hp-row-enter-from, .hp-row-leave-to { opacity: 0; transform: translateX(16px); }

/* Suas tarefas */
.hp-group { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: rgb(var(--d-400)); }
.hp-head + .hp-group, .hp-free + .hp-group { margin-top: 0; }
.hp-free { margin-bottom: 12px; }
.hp-group.late { color: var(--hp-bad); }
.hp-task { display: flex; align-items: center; gap: 10px; margin: 0 -8px; padding: 6px 8px; border-radius: 12px; transition: background 0.15s, opacity 0.4s; }
.hp-task:hover { background: rgb(var(--d-900)); }
.hp-check { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; border: 2px solid rgb(var(--d-600)); color: transparent; transition: all 0.2s; }
.hp-check:hover { color: var(--hp-ok); border-color: var(--hp-ok); }
.hp-task.done .hp-check { color: #fff; background: var(--hp-ok); border-color: var(--hp-ok); }
.hp-task.done .hp-task-main b { text-decoration: line-through; color: rgb(var(--d-400)); }
.hp-task-main { flex: 1; min-width: 0; text-align: left; }
.hp-task-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: rgb(var(--ink-strong)); }
.hp-task-main span { display: flex; align-items: center; gap: 6px; font-size: 12px; color: rgb(var(--d-400)); }
.hp-task-main span em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: normal; }
.hp-task-main span i { flex: none; width: 7px; height: 7px; border-radius: 2px; background: var(--c); }
.hp-due { flex: none; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }
.hp-due.late { color: var(--hp-bad); }
.hp-due.today { color: rgb(var(--accent-400)); }
.hp-add { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 10px; padding: 9px 10px; border-radius: 12px; font-weight: 500; color: rgb(var(--d-400)); border: 1px dashed rgb(var(--d-600)); transition: color 0.2s, border-color 0.2s; }
.hp-add:hover { color: rgb(var(--ink-strong)); border-color: rgb(var(--accent-500)); }
.hp-add kbd { margin-left: auto; }
kbd { padding: 2px 6px; border-radius: 6px; font-family: "Geist Mono", ui-monospace, monospace; font-size: 11px; white-space: nowrap; color: rgb(var(--d-300)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); }

/* Reuniões */
.hp-meet { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid rgb(var(--d-700)); }
.hp-meet:first-child { border-top: 0; padding-top: 0; }
.hp-leaf { flex: none; width: 46px; overflow: hidden; text-align: center; border-radius: 11px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-600)); }
.hp-leaf small { display: block; padding: 2px 0; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; color: #fff; background: rgb(var(--accent-500)); }
.hp-leaf b { display: block; font-family: "Bricolage Grotesque", Geist, sans-serif; font-size: 19px; line-height: 1.5; color: rgb(var(--ink-strong)); }
.hp-meet-main { flex: 1; min-width: 0; }
.hp-meet-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: rgb(var(--ink-strong)); }
.hp-meet-main span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: rgb(var(--d-400)); }
.hp-meet-main:hover b { color: rgb(var(--accent-400)); }

/* Sequência */
.hp-streak { display: flex; align-items: center; gap: 14px; }
.hp-streak b { color: rgb(var(--ink-strong)); }
.hp-streak-n { font-size: 38px; font-weight: 800; line-height: 1; color: var(--hp-pink); }
.hp-week { display: flex; gap: 5px; margin-top: 10px; }
.hp-week i { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; font-size: 10px; font-style: normal; font-weight: 700; color: rgb(var(--d-400)); background: rgb(var(--d-700)); }
.hp-week i.on { color: #fff; background: var(--hp-pink); }
.hp-week i.today { outline: 2px solid var(--hp-pink); outline-offset: 2px; }
.hp-best { margin-top: 10px; }

/* Atalhos */
.hp-keys { display: grid; grid-template-columns: auto 1fr; gap: 9px 12px; align-items: center; font-size: 13px; color: rgb(var(--d-300)); }
.hp-keys kbd { justify-self: start; }

@media (max-width: 1180px) {
  .hp-board { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .hp-col-3 { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
}
@media (max-width: 860px) {
  .hp-board { grid-template-columns: minmax(0, 1fr); }
  .hp-hero { height: 560px; }
  .hp-copy { width: auto; left: 22px; right: 22px; top: 22px; bottom: 22px; }
  .hp-title { font-size: 27px; }
}
@media (prefers-reduced-motion: reduce) {
  .hp-panel.flash, .hp-skel span { animation: none; }
  .hp-deliv:hover { transform: none; }
}
</style>

<style>
/* Tema claro: tons e fundo do topo (fora do scoped para alcançar o <html>) */
html[data-theme="light"] .home-pc {
  --hp-ok: #15903f; --hp-bad: #d42346; --hp-warn: #b8730a; --hp-sky: #0284c7; --hp-pink: #e23f7c;
  --hp-hero-a: #ece4ff; --hp-hero-b: #faf7ff;
}
html[data-theme="light"] .home-pc .hp-hero { box-shadow: 0 24px 50px -30px rgb(60 30 140 / 0.28); }
html[data-theme="light"] .home-pc .hp-deliv:hover { box-shadow: 0 24px 50px -30px rgb(60 30 140 / 0.28); }
</style>
