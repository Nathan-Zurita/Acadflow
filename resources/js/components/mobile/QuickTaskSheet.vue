<template>
  <Teleport to="body">
    <Transition name="qt-fade">
      <div v-if="open" class="qt-backdrop" @click="close" />
    </Transition>
    <Transition name="qt-up">
      <form v-if="open" class="qt" :style="{ bottom: `${keyboard}px` }" role="dialog" aria-label="Nova tarefa" @submit.prevent="create">
        <span class="qt-handle" aria-hidden="true" />

        <!-- Projeto -->
        <label class="qt-proj">
          Nova tarefa em
          <span class="qt-proj-pick">
            <b>{{ projectName }}</b>
            <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
            <select v-model.number="projectId" aria-label="Projeto">
              <option v-for="p in projects.projects" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </span>
        </label>

        <input
          ref="titleEl" v-model="title" class="qt-title" maxlength="255" placeholder="O que precisa ser feito?"
          aria-label="Título da tarefa" enterkeyhint="done" autocomplete="off"
        >

        <!-- Prazo -->
        <div class="qt-row" role="group" aria-label="Prazo">
          <button v-for="d in dateChips" :key="d.key" type="button" class="qt-pill" :class="{ on: due === d.value }" @click="due = due === d.value ? null : d.value">{{ d.label }}</button>
          <label class="qt-pill qt-date" :class="{ on: due && !dateChips.some(d => d.value === due) }">
            {{ due && !dateChips.some(d => d.value === due) ? shortDate(due) : 'Escolher data' }}
            <input v-model="due" type="date" aria-label="Escolher data">
          </label>
        </div>

        <!-- Prioridade e coluna -->
        <div class="qt-row" role="group" aria-label="Prioridade">
          <button v-for="p in PRIORITIES" :key="p.k" type="button" class="qt-pill" :class="[{ on: priority === p.k }, p.k]" @click="priority = p.k">{{ p.l }}</button>
        </div>
        <div class="qt-row" role="group" aria-label="Coluna">
          <button v-for="c in columns" :key="c.key" type="button" class="qt-pill" :class="{ on: status === c.key }" @click="status = c.key">{{ c.label }}</button>
        </div>

        <!-- Quem faz -->
        <div class="qt-foot">
          <div class="qt-people" role="group" aria-label="Quem faz">
            <button
              v-for="m in members" :key="m.id" type="button" class="qt-av" :class="{ on: who.includes(m.id) }"
              :style="{ background: COLORS[m.id % COLORS.length] }" :title="m.name" :aria-pressed="who.includes(m.id)" @click="toggleWho(m.id)"
            >{{ m.name.charAt(0).toUpperCase() }}</button>
          </div>
          <button type="button" class="qt-more" @click="moreDetails">Mais detalhes</button>
          <button type="submit" class="qt-create" :disabled="!title.trim() || saving">{{ saving ? '…' : 'Criar' }}</button>
        </div>
      </form>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { columnsApi, projectsApi } from '@/api/projects'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import type { Project } from '@/types'

/**
 * Criar tarefa no celular em 3 toques: abre com o teclado e os atalhos de
 * prazo, prioridade, coluna e quem faz ficam colados nele.
 */
const props = defineProps<{ open: boolean; initialProjectId: number | null }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const router = useRouter()
const projects = useProjectsStore()
const tasks = useTasksStore()
const auth = useAuthStore()
const toast = useToast()

const projectId = ref<number | null>(null)
const title = ref('')
const due = ref<string | null>(null)
const priority = ref<'low' | 'medium' | 'high' | 'urgent'>('medium')
const status = ref('backlog')
const who = ref<number[]>([])
const saving = ref(false)
const titleEl = ref<HTMLInputElement | null>(null)
const columns = ref<{ key: string; label: string }[]>([])
const detail = ref<Project | null>(null)

const PRIORITIES = [{ k: 'low', l: 'Baixa' }, { k: 'medium', l: 'Média' }, { k: 'high', l: 'Alta' }, { k: 'urgent', l: 'Urgente' }] as const
const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']

const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const dateChips = computed(() => {
  const now = new Date()
  const friday = new Date(now)
  friday.setDate(now.getDate() + ((5 - now.getDay() + 7) % 7 || 7))
  return [
    { key: 'today', label: 'Hoje', value: ymd(now) },
    { key: 'tomorrow', label: 'Amanhã', value: ymd(new Date(Date.now() + 86_400_000)) },
    { key: 'friday', label: 'Sexta', value: ymd(friday) },
  ]
})
const shortDate = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

const project = computed(() => detail.value ?? projects.projects.find(p => p.id === projectId.value) ?? null)
const projectName = computed(() => project.value?.name ?? 'Escolha o projeto')
const members = computed(() => project.value?.members ?? [])
function toggleWho(id: number) { who.value = who.value.includes(id) ? who.value.filter(x => x !== id) : [...who.value, id] }

async function loadProject(id: number | null) {
  detail.value = null
  columns.value = []
  if (!id) return
  // Quem faz: por padrão você (se for do grupo)
  try {
    const p = projects.currentProject?.id === id ? projects.currentProject : (await projectsApi.get(id)).data
    detail.value = p
    who.value = p.members.some(m => m.id === auth.user?.id) && auth.user ? [auth.user.id] : []
  } catch { /* sem membros */ }
  try {
    const { data } = await columnsApi.list(id)
    columns.value = data.map(c => ({ key: c.key, label: c.label }))
    status.value = columns.value[0]?.key ?? 'backlog'
  } catch {
    columns.value = [{ key: 'backlog', label: 'Backlog' }, { key: 'pending', label: 'Pendente' }, { key: 'in_progress', label: 'Em andamento' }]
  }
}

watch(() => props.open, async o => {
  if (!o) return
  title.value = ''; due.value = null; priority.value = 'medium'
  if (!projects.projects.length) projects.fetchProjects().catch(() => {})
  projectId.value = props.initialProjectId ?? projects.currentProject?.id ?? projects.projects[0]?.id ?? null
  await nextTick()
  titleEl.value?.focus()
})
watch(projectId, id => loadProject(id))
// A lista de projetos chegou depois de abrir: escolhe o primeiro
watch(() => projects.projects.length, n => { if (props.open && !projectId.value && n) projectId.value = projects.projects[0].id })

// iPhone: o teclado cobre o que está fixo embaixo; sobe o painel junto com ele
const keyboard = ref(0)
function onViewport() {
  const vv = window.visualViewport
  keyboard.value = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
}
watch(() => props.open, o => {
  const vv = window.visualViewport
  if (!vv) return
  if (o) { vv.addEventListener('resize', onViewport); vv.addEventListener('scroll', onViewport); onViewport() }
  else { vv.removeEventListener('resize', onViewport); vv.removeEventListener('scroll', onViewport); keyboard.value = 0 }
})
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', onViewport)
  window.visualViewport?.removeEventListener('scroll', onViewport)
})

function close() { emit('close') }

async function create() {
  const id = projectId.value
  if (!id || !title.value.trim() || saving.value) return
  saving.value = true
  try {
    const t = await tasks.createTask(id, {
      title: title.value.trim(), status: status.value, priority: priority.value,
      due_date: due.value, assignee_ids: who.value,
    })
    navigator.vibrate?.([10, 30, 10])
    close()
    toast.show(`"${t.title}" criada.`, 'success', 4000, {
      label: 'Ver',
      run: () => router.push({ path: `/projects/${id}/kanban`, query: { tarefa: String(t.id) } }),
    })
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível criar a tarefa.')
  } finally { saving.value = false }
}

function moreDetails() {
  const id = projectId.value
  close()
  if (id) router.push({ path: `/projects/${id}/kanban`, query: { nova: '1' } })
}
</script>

<style scoped>
.qt-backdrop { position: fixed; inset: 0; z-index: 62; background: rgb(0 0 0 / 0.5); backdrop-filter: blur(3px); }
.qt {
  position: fixed; left: 0; right: 0; z-index: 63; max-width: 560px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px;
  padding: 10px 16px calc(14px + env(safe-area-inset-bottom)); border-radius: 24px 24px 0 0;
  background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); border-bottom: 0; box-shadow: 0 -20px 60px -20px rgb(0 0 0 / 0.6);
  transition: bottom 0.2s ease-out;
}
.qt-handle { justify-self: center; width: 40px; height: 5px; border-radius: 999px; background: rgb(var(--d-600)); }
.qt-proj { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: rgb(var(--d-400)); }
.qt-proj-pick { position: relative; display: inline-flex; align-items: center; gap: 2px; max-width: 70%; }
.qt-proj-pick b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: rgb(var(--ink-strong)); }
.qt-proj-pick svg { flex: none; width: 15px; height: 15px; fill: none; stroke: rgb(var(--d-400)); stroke-width: 2.2; stroke-linecap: round; }
.qt-proj-pick select { position: absolute; inset: 0; opacity: 0; font-size: 16px; }
.qt-title { width: 100%; padding: 4px 0; border: 0; outline: 0; background: transparent; font-size: 19px; font-weight: 700; color: rgb(var(--ink-strong)); }
.qt-title::placeholder { color: rgb(var(--d-500)); font-weight: 600; }
.qt-row { display: flex; gap: 6px; margin: 0 -16px; padding: 0 16px; overflow-x: auto; scrollbar-width: none; }
.qt-row::-webkit-scrollbar { display: none; }
.qt-pill {
  position: relative; flex: none; display: inline-flex; align-items: center; min-height: 36px; padding: 0 13px; border-radius: 999px;
  font-size: 13px; font-weight: 700; color: rgb(var(--d-200)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
  -webkit-tap-highlight-color: transparent; transition: background-color 0.15s, border-color 0.15s, transform 0.15s;
}
.qt-pill:active { transform: scale(0.95); }
.qt-pill.on { color: #fff; background: rgb(var(--accent-500) / 0.35); border-color: rgb(var(--accent-500)); }
.qt-pill.high.on { background: rgb(245 158 11 / 0.3); border-color: #f59e0b; }
.qt-pill.urgent.on { background: rgb(239 68 68 / 0.3); border-color: #ef4444; }
.qt-date input { position: absolute; inset: 0; opacity: 0; font-size: 16px; }
.qt-foot { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.qt-people { display: flex; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; padding: 3px 2px; }
.qt-people::-webkit-scrollbar { display: none; }
.qt-av { flex: none; display: grid; place-items: center; width: 34px; height: 34px; margin-right: -4px; border-radius: 999px; font-size: 13px; font-weight: 800; color: #fff; border: 2px solid rgb(var(--d-900)); opacity: 0.35; transition: opacity 0.15s, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1); }
.qt-av.on { opacity: 1; transform: scale(1.08); z-index: 1; box-shadow: 0 0 0 2px rgb(var(--accent-400)); }
.qt-more { flex: none; font-size: 13px; font-weight: 700; color: rgb(var(--d-400)); }
.qt-create { flex: none; min-height: 42px; padding: 0 20px; border-radius: 14px; font-size: 15px; font-weight: 800; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-500)), #ff5fa2); box-shadow: 0 10px 22px -10px #ff5fa2; }
.qt-create:disabled { opacity: 0.45; box-shadow: none; }
.qt-fade-enter-active, .qt-fade-leave-active { transition: opacity 0.25s; }
.qt-fade-enter-from, .qt-fade-leave-to { opacity: 0; }
.qt-up-enter-active, .qt-up-leave-active { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.qt-up-enter-from, .qt-up-leave-to { transform: translateY(100%); }
</style>
