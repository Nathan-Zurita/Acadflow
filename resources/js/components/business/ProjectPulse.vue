<template>
  <section class="pp card" aria-label="Resumo do projeto">
    <!-- Progresso -->
    <div class="pp-cell">
      <ProgressRing :value="ratio" :size="56" :stroke="6" :tone="overdue ? 'warn' : 'accent'" :label="`${pct}% das tarefas concluídas`">
        <span class="pp-pct tabular-nums">{{ pct }}%</span>
      </ProgressRing>
      <div class="min-w-0">
        <p class="pp-k">Progresso</p>
        <p class="pp-v">{{ done }} de {{ total }} {{ total === 1 ? 'tarefa concluída' : 'tarefas concluídas' }}</p>
        <p v-if="overdue" class="pp-s bad">{{ overdue }} {{ overdue === 1 ? 'atrasada' : 'atrasadas' }}</p>
        <p v-else class="pp-s">Nenhuma atrasada</p>
      </div>
    </div>

    <!-- Prazo -->
    <div class="pp-cell">
      <span class="pp-ico" :class="deadlineTone" aria-hidden="true">
        <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
      </span>
      <div class="min-w-0">
        <p class="pp-k">Prazo</p>
        <template v-if="deadline">
          <p class="pp-v">Entrega em {{ deadlineDate }}</p>
          <p class="pp-s" :class="deadlineTone">{{ deadlineText }}</p>
        </template>
        <template v-else>
          <p class="pp-v">Sem data de entrega</p>
          <p class="pp-s">Defina na visão geral do projeto</p>
        </template>
      </div>
    </div>

    <!-- Próximos passos -->
    <div class="pp-next">
      <div class="pp-next-head">
        <p class="pp-k">Próximos passos</p>
        <RouterLink :to="`/projects/${projectId}`" class="pp-link">Visão geral</RouterLink>
      </div>
      <ul v-if="nextTasks.length" class="pp-list">
        <li v-for="t in nextTasks" :key="t.id">
          <button type="button" class="pp-task" @click="emit('open', t)">
            <UserAvatar :user="t.assignees?.[0] ?? t.assignee ?? null" class="pp-av" />
            <span class="pp-task-title">{{ t.title }}</span>
            <span class="pp-due" :class="{ bad: t.is_overdue }">{{ t.due_date ? shortDate(t.due_date) : 'Sem data' }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="pp-s">{{ total ? 'Tudo concluído. Nenhuma tarefa aberta.' : 'Nenhuma tarefa ainda.' }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Task } from '@/types'
import type { DeadlinePhase } from '@/composables/useDeadline'
import UserAvatar from '@/components/ui/UserAvatar.vue'
import ProgressRing from './ProgressRing.vue'

/**
 * Resumo do projeto no topo do Kanban (visual Business), no lugar da esfera e
 * do mascote: progresso, prazo e as próximas tarefas abertas.
 */
const props = defineProps<{
  tasks: Task[]
  projectId: number
  deadline: string | null | undefined
  phase: DeadlinePhase
  label: string
}>()
const emit = defineEmits<{ open: [task: Task] }>()

const total = computed(() => props.tasks.length)
const done = computed(() => props.tasks.filter(t => t.status === 'done').length)
const overdue = computed(() => props.tasks.filter(t => t.status !== 'done' && t.is_overdue).length)
const ratio = computed(() => (total.value ? done.value / total.value : 0))
const pct = computed(() => Math.round(ratio.value * 100))

const shortDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
const deadlineDate = computed(() => (props.deadline ? shortDate(props.deadline) : ''))
const deadlineText = computed(() => ({
  none: '', calm: `Faltam ${props.label}`, near: `Faltam ${props.label}`, final: `Reta final: faltam ${props.label}`,
  today: 'A entrega é hoje', late: `Prazo vencido (${props.label})`, done: 'Todas as tarefas concluídas',
}[props.phase]))
const deadlineTone = computed(() => (props.phase === 'late' ? 'bad' : props.phase === 'final' || props.phase === 'today' ? 'warn' : props.phase === 'done' ? 'ok' : ''))

// Abertas, as atrasadas primeiro e depois pela data (sem data por último)
const nextTasks = computed(() => props.tasks
  .filter(t => t.status !== 'done')
  .sort((a, b) => Number(b.is_overdue) - Number(a.is_overdue) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  .slice(0, 3))
</script>

<style scoped>
.pp { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.6fr); gap: 1.25rem; padding: 1rem 1.25rem; }
.pp-cell { display: flex; align-items: center; gap: 0.85rem; min-width: 0; }
.pp-pct { font-size: 13px; font-weight: 700; color: rgb(var(--ink-strong)); }
.pp-k { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(var(--d-500)); }
.pp-v { margin-top: 2px; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.pp-s { margin-top: 1px; font-size: 12.5px; color: rgb(var(--d-400)); }
.bad { color: #f87171; }
.warn { color: #f59e0b; }
.ok { color: #22c55e; }
.pp-ico { display: grid; place-items: center; width: 56px; height: 56px; flex: none; border-radius: 14px; color: rgb(var(--accent-400)); background: rgb(var(--accent-500) / 0.1); border: 1px solid rgb(var(--accent-500) / 0.2); }
.pp-ico.bad { color: #f87171; background: rgb(239 68 68 / 0.1); border-color: rgb(239 68 68 / 0.25); }
.pp-ico.warn { color: #f59e0b; background: rgb(245 158 11 / 0.1); border-color: rgb(245 158 11 / 0.25); }
.pp-ico.ok { color: #22c55e; background: rgb(34 197 94 / 0.1); border-color: rgb(34 197 94 / 0.25); }
.pp-ico svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.pp-next { min-width: 0; padding-left: 1.25rem; border-left: 1px solid rgb(var(--d-700)); }
.pp-next-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.35rem; }
.pp-link { font-size: 12.5px; font-weight: 600; color: rgb(var(--accent-400)); }
.pp-link:hover { text-decoration: underline; }
.pp-list { display: grid; gap: 2px; }
.pp-task { display: flex; width: 100%; align-items: center; gap: 0.6rem; padding: 0.3rem 0.45rem; margin: 0 -0.45rem; border-radius: 0.5rem; text-align: left; }
.pp-task:hover { background: rgb(var(--d-700) / 0.5); }
.pp-av { width: 22px; height: 22px; flex: none; border-radius: 999px; font-size: 10px; }
.pp-task-title { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: rgb(var(--d-200)); }
.pp-due { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; color: rgb(var(--d-400)); }
@media (max-width: 1100px) {
  .pp { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .pp-next { grid-column: 1 / -1; padding-left: 0; padding-top: 0.85rem; border-left: 0; border-top: 1px solid rgb(var(--d-700)); }
}
@media (max-width: 560px) {
  .pp { grid-template-columns: minmax(0, 1fr); gap: 0.85rem; padding: 0.9rem 1rem; }
  .pp-ico { width: 44px; height: 44px; }
  .pp-task { min-height: 40px; }
}
</style>
