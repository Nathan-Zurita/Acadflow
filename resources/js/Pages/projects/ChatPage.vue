<template>
  <div ref="rootEl" class="cp-root">
    <!-- Cabeçalho -->
    <header class="cp-head">
      <div class="min-w-0">
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">Conversa do grupo</h1>
        <p class="cp-sub">
          <span v-if="projectName" class="truncate">{{ projectName }}</span>
          <span v-if="projectName && peopleCount" aria-hidden="true">·</span>
          <span v-if="peopleCount">{{ peopleCount }} {{ peopleCount === 1 ? 'pessoa' : 'pessoas' }}</span>
          <span v-if="live" class="cp-live" title="As mensagens chegam na hora"><i />ao vivo</span>
        </p>
      </div>
    </header>

    <!-- Mensagens -->
    <section class="cp-list" role="log" aria-live="polite" aria-label="Mensagens do grupo">
      <div v-if="loadingOlder" class="cp-older">
        <span class="cp-spin" />Carregando mensagens anteriores
      </div>
      <p v-else-if="loaded && !hasMore && messages.length" class="cp-start">Começo da conversa</p>

      <!-- Carregando pela primeira vez -->
      <div v-if="!loaded" class="cp-skeleton" aria-hidden="true">
        <span v-for="n in 5" :key="n" class="cp-sk" :class="{ me: n % 2 === 0 }" :style="{ width: `${38 + (n * 13) % 34}%` }" />
      </div>

      <!-- Ninguém falou ainda -->
      <div v-else-if="!messages.length" class="cp-empty">
        <span class="cp-empty-art" aria-hidden="true">
          <svg viewBox="0 0 48 48"><path d="M8 12a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H22l-8 7v-7a6 6 0 0 1-6-6z" /><path d="M17 17h14M17 22.5h9" /></svg>
          <i /><i /><i />
        </span>
        <p class="font-display text-lg font-extrabold text-strong">Ninguém falou ainda.</p>
        <p class="text-sm text-dark-400">Comece a conversa do grupo.</p>
        <p class="cp-empty-tip">Dica: digite <kbd>#</kbd> para citar uma tarefa do projeto.</p>
      </div>

      <template v-for="row in rows" :key="row.key">
        <div v-if="row.kind === 'day'" class="cp-day"><span>{{ row.label }}</span></div>
        <div v-else class="cp-row" :class="{ me: row.m.mine, first: row.first, fresh: freshIds.has(row.m.id) }">
          <div class="cp-bubble">
            <small v-if="row.first && !row.m.mine" class="cp-name" :style="{ color: nameColor(row.m.user?.id) }">
              {{ row.m.user ? firstName(row.m.user.name) : 'Ex-membro' }}
            </small>
            <p class="cp-text">{{ row.m.body }}</p>
            <RouterLink
              v-if="row.m.task" class="cp-task" :to="taskLink(row.m.task.id)"
              :title="`Abrir a tarefa ${row.m.task.title} no Kanban`"
            >
              <span class="cp-dot" :style="{ background: columnHex(row.m.task.column_color) }" />
              <b class="cp-task-title">{{ row.m.task.title }}</b>
              <span class="cp-task-col">{{ row.m.task.column_label }}</span>
            </RouterLink>
            <time class="cp-time" :datetime="row.m.created_at">{{ timeOf(row.m.created_at) }}</time>
          </div>
        </div>
      </template>

      <!-- Espaço para o campo de mensagem, que fica preso embaixo -->
      <div class="cp-spacer" :style="{ height: `${composerHeight + 16}px` }" />
    </section>

    <!-- Campo de mensagem (fora do conteúdo que se mexe na troca de tela) -->
    <Teleport to="body">
      <div ref="dockEl" class="cp-dock" :style="dockStyle">
        <button v-if="unseen > 0" type="button" class="cp-unseen" @click="scrollToBottom(true)">
          {{ unseen }} {{ unseen === 1 ? 'mensagem nova' : 'mensagens novas' }}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        </button>

        <p v-if="typingText" class="cp-typing" aria-live="polite"><i /><i /><i />{{ typingText }}</p>

        <!-- Lista de tarefas ao digitar # -->
        <div v-if="picker.open" class="cp-picker" role="listbox" aria-label="Citar uma tarefa">
          <p class="cp-picker-head">Citar tarefa<span v-if="picker.query"> · "{{ picker.query }}"</span></p>
          <p v-if="tasksLoading" class="cp-picker-empty">Carregando tarefas…</p>
          <p v-else-if="!pickerItems.length" class="cp-picker-empty">Nenhuma tarefa com esse nome.</p>
          <button
            v-for="(t, i) in pickerItems" :key="t.id" type="button" role="option" class="cp-pick"
            :class="{ on: i === picker.index }" :aria-selected="i === picker.index"
            @mousedown.prevent="chooseTask(t)" @mouseenter="picker.index = i"
          >
            <span class="cp-dot" :style="{ background: columnHex(t.color) }" />
            <span class="cp-pick-title">{{ t.title }}</span>
            <span class="cp-pick-col">{{ t.label }}</span>
          </button>
        </div>

        <form class="cp-composer" @submit.prevent="send">
          <div v-if="cited" class="cp-cited">
            <span class="cp-dot" :style="{ background: columnHex(cited.color) }" />
            <span class="cp-cited-title">{{ cited.title }}</span>
            <span class="cp-pick-col">{{ cited.label }}</span>
            <button type="button" class="cp-cited-x" aria-label="Tirar a tarefa citada" @click="cited = null">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div class="cp-input-row">
            <button type="button" class="cp-hash" title="Citar uma tarefa" aria-label="Citar uma tarefa" @mousedown.prevent @click="startHash">#</button>
            <textarea
              ref="inputEl" v-model="text" rows="1" class="cp-input" maxlength="2000"
              :placeholder="cited ? 'Diga algo sobre essa tarefa…' : 'Mensagem para o grupo…'"
              aria-label="Mensagem para o grupo"
              @input="onInput" @keydown="onKeydown" @click="detectHash" @blur="closePickerSoon"
            />
            <button type="submit" class="cp-send" :disabled="!canSend" aria-label="Enviar mensagem" @mousedown.prevent>
              <svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
            </button>
          </div>
        </form>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import echo from '@/echo'
import { messagesApi, type ProjectMessage } from '@/api/messages'
import { columnsApi, tasksApi } from '@/api/projects'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'

/**
 * Conversa do grupo: uma conversa por projeto, ao vivo. As mensagens chegam
 * pelo canal privado do projeto (o mesmo do Kanban, por isso nunca saímos dele);
 * "fulano está digitando" vai direto entre os navegadores (whisper). Digitar #
 * abre as tarefas do projeto; a escolhida vira um cartão na mensagem.
 */
const route = useRoute()
const toast = useToast()
const auth = useAuthStore()
const projects = useProjectsStore()
const projectId = Number(route.params.id)
const meId = computed(() => auth.user?.id ?? 0)
const meName = computed(() => auth.user?.display_name || auth.user?.name || 'Alguém')

const project = computed(() => (projects.currentProject?.id === projectId ? projects.currentProject : null))
const projectName = computed(() => project.value?.name ?? '')
const peopleCount = computed(() => project.value?.members?.length ?? 0)
const live = !!echo

/* ── Mensagens ──────────────────────────────────────────────────── */
const messages = ref<ProjectMessage[]>([])
const loaded = ref(false)
const hasMore = ref(false)
const loadingOlder = ref(false)
const unseen = ref(0)
const freshIds = reactive(new Set<number>())

function upsert(m: ProjectMessage) {
  const msg = { ...m, mine: !!m.user && m.user.id === meId.value }
  const list = messages.value
  const i = list.findIndex(x => x.id === msg.id)
  if (i >= 0) { list[i] = msg; return false }
  // Quase sempre entra no fim; se chegar fora de ordem, acha o lugar pelo id
  let at = list.length
  while (at > 0 && list[at - 1].id > msg.id) at--
  list.splice(at, 0, msg)
  return true
}

const errMsg = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback

async function loadLatest(initial = false) {
  try {
    const { data } = await messagesApi.list(projectId)
    const nearBottom = isNearBottom()
    let added = 0
    for (const m of data.messages) if (upsert(m)) added++
    if (initial) {
      hasMore.value = data.has_more
      loaded.value = true
      await nextTick()
      scrollToBottom(false)
      requestAnimationFrame(() => {
        scrollToBottom(false)
        // Tela alta e poucas mensagens: já traz as anteriores
        const sc = scroller()
        if (hasMore.value && sc.scrollHeight <= sc.clientHeight + 120) loadOlder()
      })
    } else if (added) {
      await nextTick()
      if (nearBottom) scrollToBottom(true)
      else unseen.value += added
    }
  } catch (e) {
    if (initial) { loaded.value = true; toast.error(errMsg(e, 'Não foi possível carregar a conversa.')) }
  }
}

async function loadOlder() {
  if (loadingOlder.value || !hasMore.value || !messages.value.length) return
  const sc = scroller()
  loadingOlder.value = true
  try {
    const { data } = await messagesApi.list(projectId, messages.value[0].id)
    const prevHeight = sc.scrollHeight, prevTop = sc.scrollTop
    for (const m of data.messages) upsert(m)
    hasMore.value = data.has_more
    loadingOlder.value = false
    await nextTick()
    // Mantém a pessoa exatamente onde estava lendo
    sc.scrollTop = prevTop + (sc.scrollHeight - prevHeight)
  } catch (e) {
    toast.error(errMsg(e, 'Não foi possível carregar as mensagens anteriores.'))
  } finally {
    loadingOlder.value = false
  }
}

/* ── Enviar ─────────────────────────────────────────────────────── */
const text = ref('')
const sending = ref(false)
const canSend = computed(() => !!text.value.trim() && !sending.value)

async function send() {
  const body = text.value.trim()
  if (!body || sending.value) return
  if (body.length > 2000) { toast.error('A mensagem pode ter até 2000 caracteres.'); return }
  const task = cited.value
  sending.value = true
  text.value = ''; cited.value = null; closePicker()
  await nextTick(); autoGrow()
  try {
    const { data } = await messagesApi.send(projectId, body, task?.id)
    upsert(data)
    flash(data.id)
    await nextTick()
    scrollToBottom(true)
  } catch (e) {
    // Devolve o texto para não perder o que foi escrito
    if (!text.value) text.value = body
    if (!cited.value) cited.value = task
    await nextTick(); autoGrow()
    toast.error(errMsg(e, 'Não foi possível enviar a mensagem.'))
  } finally {
    sending.value = false
    inputEl.value?.focus()
  }
}

function flash(id: number) {
  freshIds.add(id)
  setTimeout(() => freshIds.delete(id), 700)
}

/* ── Ao vivo ────────────────────────────────────────────────────── */
const channelName = `project.${projectId}`
const channel = echo ? echo.private(channelName) : null

function onMessage(m: ProjectMessage) {
  if (!m || typeof m.id !== 'number') return
  const nearBottom = isNearBottom()
  const isNew = upsert(m)
  if (m.user) stopTyping(m.user.id)
  if (!isNew) return
  flash(m.id)
  nextTick(() => {
    if (nearBottom || (m.user && m.user.id === meId.value)) scrollToBottom(true)
    else unseen.value++
  })
}

/* Digitando: avisa no máximo a cada 2,5 s; o aviso some sozinho depois de 3 s. */
const typers = ref<Array<{ id: number; name: string }>>([])
const typerTimers = new Map<number, ReturnType<typeof setTimeout>>()
let lastTypingSent = 0

function onTyping(e: { id?: number; name?: string }) {
  if (!e?.id || e.id === meId.value) return
  const id = e.id
  if (!typers.value.some(t => t.id === id)) typers.value.push({ id, name: firstName(e.name || 'Alguém') })
  clearTimeout(typerTimers.get(id))
  typerTimers.set(id, setTimeout(() => stopTyping(id), 3000))
}

function stopTyping(id: number) {
  clearTimeout(typerTimers.get(id))
  typerTimers.delete(id)
  typers.value = typers.value.filter(t => t.id !== id)
}

function sendTyping() {
  if (!channel || !text.value.trim()) return
  const now = Date.now()
  if (now - lastTypingSent < 2500) return
  lastTypingSent = now
  try { channel.whisper('typing', { id: meId.value, name: meName.value }) } catch { /* sem tempo real: segue sem aviso */ }
}

const typingText = computed(() => {
  const t = typers.value
  if (!t.length) return ''
  if (t.length === 1) return `${t[0].name} está digitando`
  if (t.length === 2) return `${t[0].name} e ${t[1].name} estão digitando`
  return 'Várias pessoas estão digitando'
})

/* ── Citar tarefa com # ─────────────────────────────────────────── */
interface PickTask { id: number; title: string; label: string; color: string | null }
const tasks = ref<PickTask[] | null>(null)
const tasksLoading = ref(false)
const cited = ref<PickTask | null>(null)
const picker = reactive({ open: false, query: '', start: -1, index: 0 })

async function ensureTasks() {
  if (tasks.value || tasksLoading.value) return
  tasksLoading.value = true
  try {
    const [t, c] = await Promise.all([tasksApi.list(projectId), columnsApi.list(projectId).catch(() => ({ data: [] }))])
    const cols = new Map(c.data.map(col => [col.key, col]))
    tasks.value = t.data.map(task => ({
      id: task.id,
      title: task.title,
      label: cols.get(task.status)?.label ?? task.status,
      color: cols.get(task.status)?.color ?? null,
    }))
  } catch {
    tasks.value = []
    toast.error('Não foi possível carregar as tarefas do projeto.')
  } finally {
    tasksLoading.value = false
  }
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

const pickerItems = computed(() => {
  const all = tasks.value ?? []
  const q = norm(picker.query)
  if (!q) return all.slice(0, 8)
  const starts: PickTask[] = [], has: PickTask[] = []
  for (const t of all) {
    const n = norm(t.title)
    if (n.startsWith(q)) starts.push(t)
    else if (n.includes(q)) has.push(t)
  }
  return [...starts, ...has].slice(0, 8)
})

watch(() => picker.query, () => { picker.index = 0 })

function detectHash() {
  const el = inputEl.value
  if (!el) return
  const caret = el.selectionStart ?? text.value.length
  const before = text.value.slice(0, caret)
  const m = before.match(/(?:^|\s)#([^\n#]{0,40})$/)
  if (!m) { closePicker(); return }
  picker.query = m[1]
  picker.start = caret - m[1].length - 1
  if (!picker.open) { picker.open = true; picker.index = 0 }
  ensureTasks()
}

function closePicker() {
  picker.open = false
  picker.query = ''
  picker.start = -1
}

function closePickerSoon() {
  setTimeout(() => { if (document.activeElement !== inputEl.value) closePicker() }, 120)
}

async function chooseTask(t: PickTask) {
  const el = inputEl.value
  const caret = el?.selectionStart ?? text.value.length
  const start = picker.start >= 0 ? picker.start : caret
  // Tira o "#busca" do texto; a tarefa vira o chip acima do campo
  let head = text.value.slice(0, start)
  const tail = text.value.slice(caret)
  if (head.endsWith(' ') && tail.startsWith(' ')) head = head.slice(0, -1)
  text.value = head + tail
  cited.value = t
  closePicker()
  await nextTick()
  autoGrow()
  el?.focus()
  el?.setSelectionRange(head.length, head.length)
}

async function startHash() {
  const el = inputEl.value
  if (!el) return
  const caret = el.selectionStart ?? text.value.length
  const head = text.value.slice(0, caret)
  const glue = head && !/\s$/.test(head) ? ' #' : '#'
  text.value = head + glue + text.value.slice(caret)
  await nextTick()
  el.focus()
  const pos = head.length + glue.length
  el.setSelectionRange(pos, pos)
  autoGrow()
  detectHash()
}

/* ── Campo de mensagem ──────────────────────────────────────────── */
const inputEl = ref<HTMLTextAreaElement | null>(null)

function autoGrow() {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`
}

function onInput() {
  autoGrow()
  detectHash()
  sendTyping()
}

function onKeydown(e: KeyboardEvent) {
  if (picker.open && pickerItems.value.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); picker.index = (picker.index + 1) % pickerItems.value.length; return }
    if (e.key === 'ArrowUp') { e.preventDefault(); picker.index = (picker.index - 1 + pickerItems.value.length) % pickerItems.value.length; return }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); chooseTask(pickerItems.value[picker.index]); return }
  }
  if (picker.open && e.key === 'Escape') { e.preventDefault(); closePicker(); return }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() }
}

/* ── Rolagem ────────────────────────────────────────────────────── */
const rootEl = ref<HTMLElement | null>(null)
const dockEl = ref<HTMLElement | null>(null)
const composerHeight = ref(76)
const dockStyle = reactive<{ left: string; width: string }>({ left: '16px', width: 'calc(100% - 32px)' })

function scroller(): HTMLElement {
  return (rootEl.value?.closest('main') as HTMLElement | null) ?? (document.scrollingElement as HTMLElement)
}

function isNearBottom() {
  const sc = scroller()
  return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140
}

function scrollToBottom(smooth: boolean) {
  const sc = scroller()
  sc.scrollTo({ top: sc.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  unseen.value = 0
}

function onScroll() {
  const sc = scroller()
  if (sc.scrollTop < 120) loadOlder()
  if (unseen.value && isNearBottom()) unseen.value = 0
}

/* O campo fica preso na tela, alinhado à coluna da conversa. */
function syncDock() {
  const r = rootEl.value?.getBoundingClientRect()
  if (r && r.width) { dockStyle.left = `${r.left}px`; dockStyle.width = `${r.width}px` }
  if (dockEl.value) composerHeight.value = dockEl.value.offsetHeight
}

let ro: ResizeObserver | null = null
let poll: ReturnType<typeof setInterval> | null = null
let scrollTarget: HTMLElement | null = null
let prevAnchor = ''

function onFocusBack() {
  if (document.visibilityState === 'visible') loadLatest()
}

onMounted(async () => {
  scrollTarget = scroller()
  scrollTarget.addEventListener('scroll', onScroll, { passive: true })
  // O navegador não "segura" a rolagem sozinho: quem mantém a posição ao
  // carregar as anteriores é o loadOlder (senão a tela pularia duas vezes)
  prevAnchor = scrollTarget.style.overflowAnchor
  scrollTarget.style.overflowAnchor = 'none'
  syncDock()
  ro = new ResizeObserver(syncDock)
  if (rootEl.value) ro.observe(rootEl.value)
  if (dockEl.value) ro.observe(dockEl.value)
  window.addEventListener('resize', syncDock)
  // A troca de tela desliza o conteúdo; alinha de novo quando ela termina
  setTimeout(syncDock, 350)
  document.addEventListener('visibilitychange', onFocusBack)

  if (channel) {
    channel.listen('.message.sent', onMessage)
    channel.listenForWhisper('typing', onTyping)
  } else {
    // Sem tempo real: confere de tempos em tempos
    poll = setInterval(() => loadLatest(), 12000)
  }

  await loadLatest(true)
})

onBeforeUnmount(() => {
  scrollTarget?.removeEventListener('scroll', onScroll)
  if (scrollTarget) scrollTarget.style.overflowAnchor = prevAnchor
  ro?.disconnect()
  window.removeEventListener('resize', syncDock)
  document.removeEventListener('visibilitychange', onFocusBack)
  if (poll) clearInterval(poll)
  typerTimers.forEach(t => clearTimeout(t))
  if (channel) {
    // Nunca sai do canal: ele é o mesmo do Kanban
    channel.stopListening('.message.sent', onMessage)
    channel.stopListeningForWhisper('typing', onTyping)
  }
})

/* ── Apresentação ───────────────────────────────────────────────── */
type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; m: ProjectMessage; first: boolean }

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

function dayLabel(d: Date) {
  const today = new Date()
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1)
  if (dayKey(d) === dayKey(today)) return 'Hoje'
  if (dayKey(d) === dayKey(yesterday)) return 'Ontem'
  return d.toLocaleDateString('pt-BR', d.getFullYear() === today.getFullYear()
    ? { day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
}

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  let lastDay = ''
  let prev: ProjectMessage | null = null
  for (const m of messages.value) {
    const d = new Date(m.created_at)
    const k = dayKey(d)
    if (k !== lastDay) {
      out.push({ kind: 'day', key: `d-${k}`, label: dayLabel(d) })
      lastDay = k
      prev = null
    }
    const sameRun = !!prev && prev.user?.id === m.user?.id
      && d.getTime() - new Date(prev.created_at).getTime() < 5 * 60 * 1000
    out.push({ kind: 'msg', key: `m-${m.id}`, m, first: !sameRun })
    prev = m
  }
  return out
})

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
const taskLink = (taskId: number) => ({ path: `/projects/${projectId}/kanban`, query: { tarefa: String(taskId) } })

const NAME_COLORS = ['#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6', '#f97316', '#8b5cf6', '#ef4444', '#06b6d4', '#84cc16']
const nameColor = (id?: number) => (id ? NAME_COLORS[id % NAME_COLORS.length] : 'rgb(var(--d-400))')

// Cor da coluna do Kanban vem como classe ("text-blue-400"); aqui vira cor de verdade.
const COLUMN_HEX: Record<string, string> = {
  slate: '#94a3b8', gray: '#9ca3af', zinc: '#a1a1aa', yellow: '#facc15', amber: '#fbbf24', orange: '#fb923c',
  red: '#f87171', rose: '#fb7185', pink: '#f472b6', fuchsia: '#e879f9', purple: '#c084fc', violet: '#a78bfa',
  indigo: '#818cf8', blue: '#60a5fa', sky: '#38bdf8', cyan: '#22d3ee', teal: '#2dd4bf', emerald: '#34d399',
  green: '#4ade80', lime: '#a3e635',
}
function columnHex(color: string | null | undefined) {
  if (!color) return '#9b5cff'
  if (color.startsWith('#')) return color
  const name = color.match(/(?:text|bg)-([a-z]+)-\d{2,3}/)?.[1]
  return (name && COLUMN_HEX[name]) || '#9b5cff'
}
</script>

<style scoped>
.cp-root { max-width: 820px; margin: 0 auto; }
.cp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; }
.cp-sub { margin-top: 0.15rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-size: 13px; color: rgb(var(--d-400)); min-width: 0; }
.cp-live { display: inline-flex; align-items: center; gap: 0.35rem; margin-left: 0.25rem; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: rgb(var(--ink-strong)); background: rgb(34 197 94 / 0.12); border: 1px solid rgb(34 197 94 / 0.3); }
.cp-live i { width: 6px; height: 6px; border-radius: 999px; background: #22c55e; box-shadow: 0 0 8px #22c55e; animation: cp-pulse 2s infinite; }

.cp-list { display: flex; flex-direction: column; gap: 3px; }
.cp-older, .cp-start { display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.5rem 0 0.75rem; font-size: 12px; color: rgb(var(--d-400)); }
.cp-spin { width: 13px; height: 13px; border-radius: 999px; border: 2px solid rgb(var(--d-700)); border-top-color: rgb(var(--accent-500)); animation: cp-rot 0.8s linear infinite; }

.cp-day { display: flex; justify-content: center; margin: 0.9rem 0 0.5rem; position: sticky; top: 0; z-index: 2; pointer-events: none; }
.cp-day span { padding: 3px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(8px); }

.cp-row { display: flex; justify-content: flex-start; }
.cp-row.first { margin-top: 0.45rem; }
.cp-row.me { justify-content: flex-end; }
.cp-bubble {
  position: relative; max-width: min(82%, 560px); padding: 0.5rem 0.8rem 0.4rem; border-radius: 18px;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
  overflow-wrap: anywhere;
}
.cp-row:not(.me).first .cp-bubble { border-top-left-radius: 6px; }
.cp-row.me .cp-bubble { color: #fff; background: linear-gradient(135deg, #7b4dff, #9b5cff); border-color: transparent; box-shadow: 0 8px 22px -14px #7b4dff; }
.cp-row.me.first .cp-bubble { border-top-right-radius: 6px; }
.cp-row.fresh .cp-bubble { animation: cp-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
.cp-name { display: block; margin-bottom: 1px; font-size: 11.5px; font-weight: 800; }
.cp-text { font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
.cp-time { display: block; margin-top: 2px; text-align: right; font-size: 10.5px; color: rgb(var(--d-400)); }
.cp-row.me .cp-time { color: rgb(255 255 255 / 0.7); }

.cp-task {
  display: flex; align-items: center; gap: 0.5rem; margin-top: 0.4rem; padding: 0.5rem 0.6rem; border-radius: 12px;
  font-size: 12.5px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: transform 0.15s, border-color 0.15s;
}
.cp-task:hover { border-color: rgb(var(--accent-500) / 0.6); transform: translateY(-1px); }
.cp-row.me .cp-task { background: rgb(255 255 255 / 0.14); border-color: rgb(255 255 255 / 0.22); color: #fff; }
.cp-row.me .cp-task:hover { border-color: rgb(255 255 255 / 0.5); }
.cp-dot { flex: 0 0 auto; width: 9px; height: 9px; border-radius: 999px; box-shadow: 0 0 0 3px rgb(255 255 255 / 0.06); }
.cp-task-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.cp-task-col, .cp-pick-col {
  margin-left: auto; flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
  color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.14);
}
.cp-row.me .cp-task-col { color: #fff; background: rgb(255 255 255 / 0.2); }

.cp-skeleton { display: flex; flex-direction: column; gap: 0.6rem; padding-top: 0.5rem; }
.cp-sk { height: 38px; border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); animation: cp-shimmer 1.4s ease-in-out infinite; }
.cp-sk.me { align-self: flex-end; background: rgb(123 77 255 / 0.18); border-color: transparent; }

.cp-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.25rem; padding: 3.5rem 1rem 2rem; }
.cp-empty-art { position: relative; display: grid; place-items: center; width: 84px; height: 84px; margin-bottom: 0.75rem; border-radius: 28px; background: radial-gradient(circle at 30% 25%, rgb(255 255 255 / 0.25), transparent 50%), linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 18px 40px -18px #7b4dff; animation: cp-float 4s ease-in-out infinite; }
.cp-empty-art svg { width: 44px; height: 44px; fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.cp-empty-art i { position: absolute; bottom: -10px; width: 7px; height: 7px; border-radius: 999px; background: rgb(var(--accent-500)); animation: cp-blink 1.2s infinite; }
.cp-empty-art i:nth-of-type(1) { left: 28px; }
.cp-empty-art i:nth-of-type(2) { left: 39px; animation-delay: 0.2s; }
.cp-empty-art i:nth-of-type(3) { left: 50px; animation-delay: 0.4s; }
.cp-empty-tip { margin-top: 0.75rem; font-size: 12.5px; color: rgb(var(--d-400)); }
.cp-empty-tip kbd { padding: 1px 6px; border-radius: 6px; font-weight: 800; color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }

/* Campo preso embaixo: no celular, logo acima da barra de baixo do app */
.cp-dock { position: fixed; z-index: 35; bottom: calc(var(--mtb-top) + 10px); display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.cp-dock > * { pointer-events: auto; }
@media (min-width: 1024px) { .cp-dock { bottom: calc(16px + env(safe-area-inset-bottom)); } }

.cp-composer {
  display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 20px;
  background: rgb(var(--d-800) / 0.92); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 14px 40px -18px rgb(0 0 0 / 0.55);
}
.cp-composer:focus-within { border-color: rgb(var(--accent-500) / 0.55); }
.cp-input-row { display: flex; align-items: flex-end; gap: 6px; }
.cp-input {
  flex: 1 1 auto; min-width: 0; min-height: 40px; max-height: 150px; resize: none; padding: 9px 4px; border: 0; outline: none; background: transparent;
  font-size: 16px; line-height: 1.4; color: rgb(var(--ink-strong));
}
.cp-input::placeholder { color: rgb(var(--d-400)); }
@media (min-width: 1024px) { .cp-input { font-size: 14.5px; } }
.cp-hash {
  flex: 0 0 auto; width: 40px; height: 40px; border-radius: 13px; font-size: 17px; font-weight: 800;
  color: rgb(var(--d-400)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: color 0.15s, border-color 0.15s;
}
.cp-hash:hover { color: rgb(var(--accent-500)); border-color: rgb(var(--accent-500) / 0.5); }
.cp-send {
  flex: 0 0 auto; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; color: #fff;
  background: linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 8px 20px -10px #ff5fa2; transition: transform 0.15s, opacity 0.15s;
}
.cp-send:hover:not(:disabled) { transform: translateY(-1px); }
.cp-send:disabled { opacity: 0.4; box-shadow: none; }
.cp-send svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }

.cp-cited { display: flex; align-items: center; gap: 0.5rem; margin: 2px 2px 0; padding: 0.4rem 0.4rem 0.4rem 0.65rem; border-radius: 13px; font-size: 12.5px; color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--accent-500) / 0.35); }
.cp-cited-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.cp-cited-x { flex: 0 0 auto; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 8px; color: rgb(var(--d-400)); }
.cp-cited-x:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.cp-cited-x svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }

.cp-picker {
  max-height: min(320px, 45vh); overflow-y: auto; padding: 6px; border-radius: 18px;
  background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); box-shadow: 0 18px 44px -18px rgb(0 0 0 / 0.6);
  animation: cp-up 0.18s ease-out;
}
.cp-picker-head { padding: 4px 8px 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); }
.cp-picker-empty { padding: 10px 8px; font-size: 13px; color: rgb(var(--d-400)); }
.cp-pick { display: flex; width: 100%; align-items: center; gap: 0.55rem; padding: 0.55rem 0.6rem; border-radius: 12px; text-align: left; font-size: 13.5px; color: rgb(var(--ink-strong)); }
.cp-pick.on { background: rgb(var(--accent-500) / 0.14); }
.cp-pick-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }

.cp-typing { display: flex; align-items: center; gap: 3px; align-self: flex-start; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); }
.cp-typing i { width: 5px; height: 5px; border-radius: 999px; background: rgb(var(--d-400)); animation: cp-blink 1.2s infinite; }
.cp-typing i:nth-of-type(2) { animation-delay: 0.2s; }
.cp-typing i:nth-of-type(3) { animation-delay: 0.4s; margin-right: 4px; }

.cp-unseen {
  align-self: center; display: inline-flex; align-items: center; gap: 0.35rem; padding: 5px 12px; border-radius: 999px;
  font-size: 12px; font-weight: 700; color: #fff; background: linear-gradient(135deg, #7b4dff, #9b5cff); box-shadow: 0 10px 24px -12px #7b4dff;
  animation: cp-up 0.2s ease-out;
}
.cp-unseen svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }

@keyframes cp-blink { 0%, 80%, 100% { opacity: 0.25; } 40% { opacity: 1; } }
@keyframes cp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
@keyframes cp-rot { to { transform: rotate(360deg); } }
@keyframes cp-in { from { opacity: 0; transform: translateY(8px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes cp-up { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes cp-float { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-6px) rotate(3deg); } }
@keyframes cp-shimmer { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cp-row.fresh .cp-bubble, .cp-empty-art, .cp-sk, .cp-picker, .cp-unseen { animation: none; }
}
</style>
