<template>
  <Teleport to="body">
    <Transition name="qm-fade">
      <div v-if="quickTaskOpen" class="qm-wrap" @mousedown.self="closeQuickTask">
        <form class="qm" role="dialog" aria-modal="true" aria-label="Nova tarefa" @submit.prevent="create">
          <input
            ref="titleEl" v-model="title" class="qm-title" maxlength="255" placeholder="O que precisa ser feito?"
            aria-label="Título da tarefa" autocomplete="off" spellcheck="false" @keydown="onTitleKey"
          >

          <div class="qm-row">
            <span class="qm-label">Projeto</span>
            <div class="qm-opts" role="radiogroup" aria-label="Projeto">
              <button
                v-for="p in visibleProjects" :key="p.id" type="button" role="radio" class="qm-opt"
                :class="{ on: p.id === projectId }" :aria-checked="p.id === projectId" :style="{ '--c': colorOf(p.id) }"
                @click="pick(p.id)"
              ><i aria-hidden="true" /><span class="qm-name">{{ p.name }}</span></button>
              <label v-if="hiddenProjects.length" class="qm-opt qm-more">
                +{{ hiddenProjects.length }}
                <select :value="''" aria-label="Outros projetos" @change="pick(Number(($event.target as HTMLSelectElement).value))">
                  <option value="" disabled>Outros projetos</option>
                  <option v-for="p in hiddenProjects" :key="p.id" :value="p.id">{{ p.name }}</option>
                </select>
              </label>
              <span v-if="!candidates.length" class="qm-empty">{{ projects.loading ? 'Carregando projetos…' : 'Você ainda não tem projetos ativos.' }}</span>
            </div>
          </div>

          <div class="qm-row">
            <span class="qm-label">Prazo</span>
            <div class="qm-opts" role="radiogroup" aria-label="Prazo">
              <button
                v-for="d in dues" :key="d.key" type="button" role="radio" class="qm-opt"
                :class="{ on: due === d.key }" :aria-checked="due === d.key" :title="d.value ? longDate(d.value) : undefined"
                @click="due = d.key; titleEl?.focus()"
              >{{ d.label }}</button>
            </div>
          </div>

          <div class="qm-foot">
            <span><kbd>Tab</kbd> trocar projeto</span>
            <span><kbd>Enter</kbd> criar</span>
            <button type="submit" class="qm-create" :disabled="!title.trim() || !projectId || saving">
              <span v-if="saving" class="qm-spin" aria-hidden="true" />
              {{ saving ? 'Criando…' : 'Criar tarefa' }}
            </button>
          </div>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { columnsApi, tasksApi } from '@/api/projects'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { useShortcuts } from '@/composables/useShortcuts'
import type { Task } from '@/types'

/**
 * Nova tarefa rápida no computador (tecla N, Ctrl+K ou a mesa do Início).
 * Só o essencial: título, projeto e prazo. Tab troca o projeto, Enter cria.
 * O celular continua com a folha de baixo (QuickTaskSheet).
 */
const { quickTaskOpen, quickTaskDraft, closeQuickTask } = useShortcuts()
const router = useRouter()
const projects = useProjectsStore()
const tasks = useTasksStore()
const auth = useAuthStore()
const toast = useToast()

type DueKey = 'today' | 'tomorrow' | 'friday' | 'none'

const title = ref('')
const projectId = ref<number | null>(null)
const due = ref<DueKey>('today')
const saving = ref(false)
const titleEl = ref<HTMLInputElement | null>(null)

const MAX_CHIPS = 6
const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
const colorOf = (id: number) => COLORS[id % COLORS.length]

/** Projetos onde dá para criar: os que não acabaram. */
const candidates = computed(() => projects.projects.filter(p => p.status !== 'completed' && p.status !== 'cancelled'))
const visibleProjects = computed(() => {
  const list = candidates.value.slice(0, MAX_CHIPS)
  const sel = candidates.value.find(p => p.id === projectId.value)
  if (sel && !list.includes(sel)) list[list.length - 1] = sel
  return list
})
const hiddenProjects = computed(() => candidates.value.filter(p => !visibleProjects.value.includes(p)))
const selected = computed(() => candidates.value.find(p => p.id === projectId.value) ?? null)

const ymd = (d: Date) => d.toLocaleDateString('sv-SE')
const dues = computed(() => {
  const now = new Date()
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1)
  const friday = new Date(now); friday.setDate(now.getDate() + ((5 - now.getDay() + 7) % 7 || 7))
  return [
    { key: 'today' as const, label: 'Hoje', value: ymd(now) },
    { key: 'tomorrow' as const, label: 'Amanhã', value: ymd(tomorrow) },
    { key: 'friday' as const, label: 'Sexta', value: ymd(friday) },
    { key: 'none' as const, label: 'Sem prazo', value: null },
  ]
})
const longDate = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

function pick(id: number) {
  if (!id) return
  projectId.value = id
  titleEl.value?.focus()
}

function defaultProject(): number | null {
  const cur = projects.currentProject?.id
  if (cur && candidates.value.some(p => p.id === cur)) return cur
  return candidates.value[0]?.id ?? null
}

watch(quickTaskOpen, async open => {
  if (!open) return
  title.value = quickTaskDraft.value
  due.value = 'today'
  projectId.value = defaultProject()
  if (!projects.projects.length) {
    projects.fetchProjects().then(() => { if (!projectId.value) projectId.value = defaultProject() }).catch(() => {})
  }
  await nextTick()
  titleEl.value?.focus()
}, { immediate: true })

function onTitleKey(e: KeyboardEvent) {
  if (e.key === 'Tab') {
    const list = candidates.value
    if (list.length < 2) return
    e.preventDefault()
    const i = Math.max(0, list.findIndex(p => p.id === projectId.value))
    projectId.value = list[(i + (e.shiftKey ? list.length - 1 : 1)) % list.length].id
  }
}

// Primeira coluna do quadro de cada projeto (o quadro pode ter colunas próprias).
const firstColumn = new Map<number, string>()
async function firstColumnOf(id: number): Promise<string | undefined> {
  if (firstColumn.has(id)) return firstColumn.get(id)
  try {
    const { data } = await columnsApi.list(id)
    const key = [...data].sort((a, b) => a.position - b.position)[0]?.key
    if (key) firstColumn.set(id, key)
    return key
  } catch { return undefined }
}

async function create() {
  const id = projectId.value
  const name = title.value.trim()
  if (!name) { titleEl.value?.focus(); return }
  if (!id || saving.value) return
  saving.value = true
  try {
    const p = selected.value
    const me = auth.user?.id
    const status = await firstColumnOf(id)
    const payload: Partial<Task> & { assignee_ids?: number[] } = {
      title: name,
      due_date: dues.value.find(d => d.key === due.value)?.value ?? null,
      ...(status ? { status } : {}),
      // Quem cria pelo atalho fica com a tarefa (se for do grupo), como no celular.
      ...(me && p?.members?.some(m => m.id === me) ? { assignee_ids: [me] } : {}),
    }
    // A lista de tarefas aberta é de um projeto só: só entra nela se for o mesmo.
    const t = projects.currentProject?.id === id
      ? await tasks.createTask(id, payload)
      : (await tasksApi.create(id, payload)).data
    closeQuickTask()
    toast.show(`Criada em ${p?.name ?? 'seu projeto'}.`, 'success', 4500, {
      label: 'Ver',
      run: () => router.push({ path: `/projects/${id}/kanban`, query: { tarefa: String(t.id) } }),
    })
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível criar a tarefa.')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.qm-wrap {
  position: fixed; inset: 0; z-index: 205; display: flex; justify-content: center; align-items: flex-start;
  padding: 14vh 16px 16px; background: rgb(8 6 20 / 0.45); backdrop-filter: blur(4px);
}
html[data-theme="light"] .qm-wrap { background: rgb(40 24 90 / 0.18); }
.qm {
  width: min(620px, 100%); display: flex; flex-direction: column; gap: 14px; padding: 18px;
  border-radius: 20px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700));
  box-shadow: 0 40px 90px -30px rgb(0 0 0 / 0.6);
}
html[data-theme="light"] .qm { box-shadow: 0 40px 80px -30px rgb(60 30 140 / 0.35); }
.qm-title {
  height: 48px; border: 0; outline: none; background: transparent; padding: 0;
  font-size: 19px; font-weight: 600; color: rgb(var(--ink-strong));
}
.qm-title::placeholder { color: rgb(var(--d-500)); }
.qm-row { display: flex; align-items: flex-start; gap: 8px; }
.qm-label { flex: none; width: 60px; padding-top: 6px; font-size: 12.5px; color: rgb(var(--d-400)); }
.qm-opts { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
.qm-opt {
  position: relative; display: inline-flex; align-items: center; gap: 6px; height: 30px; max-width: 240px; padding: 0 11px;
  border-radius: 999px; border: 1px solid rgb(var(--d-700)); font-size: 12.5px; font-weight: 600; color: rgb(var(--d-400));
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: border-color 0.15s, background-color 0.15s, color 0.15s;
}
.qm-opt:hover { color: rgb(var(--d-200)); border-color: rgb(var(--d-600)); }
.qm-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.qm-opt i { flex: none; width: 7px; height: 7px; border-radius: 2px; background: var(--c); }
.qm-opt.on { border-color: rgb(var(--accent-500)); color: rgb(var(--ink-strong)); background: rgb(var(--accent-500) / 0.16); }
.qm-opt:focus-visible { outline: 2px solid rgb(var(--accent-500)); outline-offset: 2px; }
.qm-more select { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.qm-empty { padding-top: 6px; font-size: 12.5px; color: rgb(var(--d-500)); }
.qm-foot {
  display: flex; align-items: center; gap: 14px; padding-top: 12px; border-top: 1px solid rgb(var(--d-700));
  font-size: 12px; color: rgb(var(--d-400));
}
.qm-foot kbd {
  display: inline-flex; align-items: center; justify-content: center; min-width: 1.4rem; margin-right: 4px; padding: 0.1rem 0.35rem;
  border-radius: 0.3rem; border: 1px solid rgb(var(--d-600)); border-bottom-width: 2px; background: rgb(var(--d-800));
  font-size: 10.5px; font-weight: 600; color: rgb(var(--d-300));
}
.qm-create {
  display: inline-flex; align-items: center; gap: 8px; margin-left: auto; height: 36px; padding: 0 16px; border-radius: 11px;
  font-size: 13.5px; font-weight: 700; color: #fff; background: rgb(var(--accent-500));
  box-shadow: 0 10px 24px -12px rgb(var(--accent-500)); transition: background-color 0.15s, opacity 0.15s;
}
.qm-create:hover:not(:disabled) { background: rgb(var(--accent-600)); }
.qm-create:disabled { opacity: 0.45; box-shadow: none; cursor: not-allowed; }
.qm-spin { width: 14px; height: 14px; border-radius: 999px; border: 2px solid rgb(255 255 255 / 0.35); border-top-color: #fff; animation: qm-rot 0.7s linear infinite; }
@keyframes qm-rot { to { transform: rotate(360deg); } }

.qm-fade-enter-active, .qm-fade-leave-active { transition: opacity 0.2s ease; }
.qm-fade-enter-active .qm, .qm-fade-leave-active .qm { transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1); }
.qm-fade-enter-from, .qm-fade-leave-to { opacity: 0; }
.qm-fade-enter-from .qm, .qm-fade-leave-to .qm { transform: translateY(-8px) scale(0.98); }
@media (prefers-reduced-motion: reduce) {
  .qm-fade-enter-active .qm, .qm-fade-leave-active .qm { transition: none; }
}
</style>
