<template>
  <div class="pl">
    <div v-if="store.loading && !store.tasks.length" class="pl-skel"><span v-for="i in 5" :key="i" /></div>

    <template v-else>
      <section v-for="g in groups" :key="g.col.status" class="pl-group">
        <button type="button" class="pl-head" :aria-expanded="!isClosed(g.col.status)" @click="toggle(g.col.status)">
          <span class="pl-dot" :class="dotClass(g.col)" />
          {{ g.col.label }}
          <span class="pl-n">{{ g.items.length }}</span>
          <svg class="pl-chev" :class="{ open: !isClosed(g.col.status) }" viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
        </button>
        <div class="pl-body" :class="{ open: !isClosed(g.col.status) }">
          <div class="pl-inner">
            <TransitionGroup name="pl-list" tag="div" class="pl-list">
              <SwipeRow
                v-for="t in g.items" :key="t.id" :can-right="g.col.status !== 'done'"
                @right="complete(t)" @left="remove(t)"
              >
                <MobileTaskItem
                  :title="t.title" :sub="subOf(t)" :due-date="t.due_date" :overdue="t.is_overdue"
                  :done="t.status === 'done'" :waiting="t.approval_status === 'pending' || (t.status === 'review' && !t.approval_status)"
                  :who="whoOf(t)?.name.charAt(0).toUpperCase()" :who-color="whoOf(t) ? COLORS[whoOf(t)!.id % COLORS.length] : undefined"
                  @open="selected = t" @complete="complete(t)"
                />
              </SwipeRow>
            </TransitionGroup>
            <p v-if="!g.items.length" class="pl-none">Nada aqui.</p>
          </div>
        </div>
      </section>

      <div v-if="!store.tasks.length" class="pl-empty">
        <p class="font-display">O projeto ainda não tem tarefas</p>
        <span>Toque no + lá embaixo para criar a primeira.</span>
      </div>
    </template>

    <TaskModal
      v-if="selected"
      :project-id="projectId" :task="selected" :is-leader="isLeader" :columns="columns"
      @close="selected = null" @saved="selected = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { columnsApi } from '@/api/projects'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import { completeWithUndo, deleteWithUndo } from '@/composables/useMobileTaskActions'
import SwipeRow from '@/components/mobile/SwipeRow.vue'
import MobileTaskItem from '@/components/mobile/MobileTaskItem.vue'
import TaskModal from '@/components/tasks/TaskModal.vue'
import echo from '@/echo'
import type { KanbanColumnDef, Task } from '@/types'

/**
 * Projeto em lista (celular): as tarefas agrupadas por coluna, em grupos que
 * abrem e fecham. No celular rende mais que o quadro; arrastar a tarefa para a
 * direita conclui e para a esquerda apaga.
 */
const route = useRoute()
const projectId = Number(route.params.id)
const store = useTasksStore()
const projects = useProjectsStore()
const auth = useAuthStore()
const selected = ref<Task | null>(null)

const columns = ref<KanbanColumnDef[]>([
  { status: 'backlog', label: 'Backlog', color: 'text-slate-400' },
  { status: 'pending', label: 'Pendente', color: 'text-yellow-400' },
  { status: 'in_progress', label: 'Em andamento', color: 'text-blue-400' },
  { status: 'review', label: 'Revisão', color: 'text-purple-400' },
  { status: 'done', label: 'Concluída', color: 'text-emerald-400' },
])

const isLeader = computed(() => {
  const p = projects.currentProject
  if (!p) return false
  return p.is_owner || p.members.some(m => m.id === auth.user?.id && m.role === 'leader')
})

// O que está em andamento vem primeiro; concluídas por último (e fechadas)
const ORDER = ['in_progress', 'review', 'pending', 'backlog']
const groups = computed(() => {
  const cols = [...columns.value].sort((a, b) => {
    const ia = a.status === 'done' ? 99 : (ORDER.indexOf(a.status) + 1 || 50)
    const ib = b.status === 'done' ? 99 : (ORDER.indexOf(b.status) + 1 || 50)
    return ia - ib
  })
  return cols.map(col => ({
    col,
    items: store.tasks.filter(t => t.status === col.status).sort((a, b) => a.position - b.position),
  })).filter(g => g.items.length || g.col.status !== 'done')
})

const KEY = `acadflow.list.closed.${projectId}`
const closed = ref<string[]>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '["done"]') } catch { return ['done'] } })())
const isClosed = (s: string) => closed.value.includes(s)
function toggle(s: string) {
  closed.value = isClosed(s) ? closed.value.filter(x => x !== s) : [...closed.value, s]
  try { localStorage.setItem(KEY, JSON.stringify(closed.value)) } catch { /* só nesta visita */ }
}

const DOTS: Record<string, string> = { backlog: 'bg-slate-500', pending: 'bg-yellow-500', in_progress: 'bg-blue-500', review: 'bg-purple-500', done: 'bg-emerald-500' }
const dotClass = (c: KanbanColumnDef) => DOTS[c.status] ?? c.color?.replace('text-', 'bg-').replace(/-\d+$/, '-500') ?? 'bg-slate-500'
const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']
const whoOf = (t: Task) => t.assignees?.[0] ?? t.assignee ?? null
function subOf(t: Task) {
  if (t.approval_status === 'pending' || (t.status === 'review' && !t.approval_status)) return 'esperando o líder'
  const n = t.assignees?.length ?? 0
  if (n > 1) return `${t.assignees[0].name.split(' ')[0]} e mais ${n - 1}`
  return whoOf(t)?.name.split(' ')[0] ?? 'sem responsável'
}

function complete(t: Task) {
  completeWithUndo({
    projectId, task: t,
    apply: s => { const x = store.tasks.find(y => y.id === t.id); if (x) x.status = s },
  })
}
function remove(t: Task) {
  deleteWithUndo({ projectId, task: t, remove: () => store.removeTask(t.id), restore: () => store.upsertTask(t) })
}

// Ao vivo: o que os colegas mudam aparece na lista (só tira o próprio ouvinte ao sair).
function onTaskChanged(e: { action: string; payload: any }) {
  if (e.action === 'created' || e.action === 'updated') store.upsertTask(e.payload as Task)
  else if (e.action === 'deleted') store.removeTask(e.payload.id)
  else if (e.action === 'reordered') store.applyReorder(e.payload.tasks)
}
onUnmounted(() => echo?.private(`project.${projectId}`).stopListening('.task.changed', onTaskChanged))

onMounted(async () => {
  store.fetchTasks(projectId).catch(() => {})
  echo?.private(`project.${projectId}`).listen('.task.changed', onTaskChanged)
  try {
    const { data } = await columnsApi.list(projectId)
    if (data.length) columns.value = data.map(c => ({ status: c.key, label: c.label, color: c.color }))
  } catch { /* fica com as padrão */ }
})
</script>

<style scoped>
.pl { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.pl-head { display: flex; width: 100%; align-items: center; gap: 8px; min-height: 44px; padding: 0 4px; font-size: 14px; font-weight: 800; color: rgb(var(--ink-strong)); }
.pl-dot { width: 9px; height: 9px; border-radius: 99px; }
.pl-n { padding: 1px 8px; border-radius: 999px; font-size: 11.5px; color: rgb(var(--d-300)); background: rgb(var(--d-800)); }
.pl-chev { margin-left: auto; width: 18px; height: 18px; fill: none; stroke: rgb(var(--d-400)); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
.pl-chev.open { transform: rotate(180deg); }
.pl-body { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.32s cubic-bezier(0.22, 1, 0.36, 1); }
.pl-body.open { grid-template-rows: 1fr; }
.pl-inner { min-height: 0; overflow: hidden; }
.pl-list { display: grid; gap: 7px; padding-bottom: 6px; }
.pl-none { padding: 4px 6px 10px; font-size: 12.5px; color: rgb(var(--d-500)); }
.pl-list-enter-active, .pl-list-leave-active { transition: opacity 0.25s, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.pl-list-enter-from, .pl-list-leave-to { opacity: 0; transform: translateY(-6px); }
.pl-list-move { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.pl-skel { display: grid; gap: 8px; }
.pl-skel span { height: 58px; border-radius: 16px; background: rgb(var(--d-800)); animation: pl-pulse 1.4s ease-in-out infinite; }
@keyframes pl-pulse { 50% { opacity: 0.5; } }
.pl-empty { display: grid; justify-items: center; gap: 4px; padding: 36px 12px; text-align: center; }
.pl-empty p { font-size: 17px; font-weight: 800; color: rgb(var(--ink-strong)); }
.pl-empty span { font-size: 13px; color: rgb(var(--d-400)); }
</style>
